// src/services/videoPreviewService.js
// Serviciu ultra-sigur de generare preview-uri video 480p (H.264 8-bit +faststart) cu cache LRU pe disk.
// Conceput special pentru VPS modest (1 vCPU / 2 GB RAM / 20 GB disk):
// - Strict 1 job simultan (coadă globală, max 8 în așteptare)
// - nice -n 19 + ionice -c 3 + -threads 1 -preset ultrafast (nu încetinește API/Postgres)
// - Verificare spațiu liber pe disk înainte de download temporar + ștergere garantată în finally
// - Cache plafonat implicit la 1.5 GB cu curățare LRU automată

const fs = require('fs');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { pipeline } = require('stream/promises');

const CACHE_DIR =
  process.env.ARCHIVE_VIDEO_CACHE_DIR ||
  path.join(__dirname, '..', '..', '.video-preview-cache');

const CACHE_MAX_BYTES = (Number(process.env.ARCHIVE_VIDEO_CACHE_MAX_MB) || 1536) * 1024 * 1024; // 1.5 GB
const MAX_SOURCE_BYTES = (Number(process.env.ARCHIVE_VIDEO_MAX_SOURCE_MB) || 1536) * 1024 * 1024; // 1.5 GB
const MIN_FREE_DISK_BYTES = 2 * 1024 * 1024 * 1024; // Păstrează mereu minim 2 GB liberi pe VPS
const JOB_TIMEOUT_MS = (Number(process.env.ARCHIVE_VIDEO_JOB_TIMEOUT_SEC) || 360) * 1000; // 6 min max
const MAX_QUEUE_LENGTH = 8;

let ffmpegCheckCache = null;
let linuxNicenessTools = null;

// Active & queued jobs keyed by driveFileId
const jobStates = new Map(); // driveFileId -> { status, error, startedAt, updatedAt, sizeBytes }
const jobQueue = []; // [{ driveFileId, sourceSize, downloadStreamFn }]
let activeWorkerRunning = false;

function ensureCacheDir() {
  if (!fs.existsSync(CACHE_DIR)) {
    fs.mkdirSync(CACHE_DIR, { recursive: true });
  }
}

function sanitizeFileKey(driveFileId) {
  return String(driveFileId || '').replace(/[^a-zA-Z0-9_-]/g, '');
}

function getCachedFilePath(driveFileId) {
  const key = sanitizeFileKey(driveFileId);
  if (!key) return null;
  return path.join(CACHE_DIR, `${key}_480p.mp4`);
}

function checkFfmpegAvailable() {
  if (ffmpegCheckCache !== null) return ffmpegCheckCache;
  try {
    const res = spawnSync('ffmpeg', ['-version'], { stdio: 'ignore', timeout: 3000 });
    ffmpegCheckCache = res.status === 0;
  } catch {
    ffmpegCheckCache = false;
  }
  return ffmpegCheckCache;
}

function detectLinuxThrottleTools() {
  if (linuxNicenessTools !== null) return linuxNicenessTools;
  if (process.platform !== 'linux') {
    linuxNicenessTools = { nice: false, ionice: false };
    return linuxNicenessTools;
  }
  let hasNice = false;
  let hasIonice = false;
  try {
    hasNice = spawnSync('which', ['nice'], { stdio: 'ignore', timeout: 2000 }).status === 0;
  } catch {}
  try {
    hasIonice = spawnSync('which', ['ionice'], { stdio: 'ignore', timeout: 2000 }).status === 0;
  } catch {}
  linuxNicenessTools = { nice: hasNice, ionice: hasIonice };
  return linuxNicenessTools;
}

function getFreeDiskBytes() {
  try {
    ensureCacheDir();
    if (typeof fs.statfsSync === 'function') {
      const stat = fs.statfsSync(CACHE_DIR);
      return Number(stat.bavail) * Number(stat.bsize);
    }
  } catch {
    // Fallback if statfsSync not supported
  }
  return null;
}

function cleanupStaleTempFiles() {
  try {
    ensureCacheDir();
    const now = Date.now();
    const files = fs.readdirSync(CACHE_DIR);
    for (const f of files) {
      if (f.startsWith('tmp_') || f.endsWith('.part')) {
        const full = path.join(CACHE_DIR, f);
        try {
          const st = fs.statSync(full);
          if (now - st.mtimeMs > 15 * 60 * 1000) {
            fs.unlinkSync(full);
          }
        } catch {}
      }
    }
  } catch {}
}

function evictCacheIfNeeded(extraBytes = 0) {
  try {
    ensureCacheDir();
    const entries = [];
    let totalSize = 0;
    for (const name of fs.readdirSync(CACHE_DIR)) {
      if (!name.endsWith('_480p.mp4')) continue;
      const fullPath = path.join(CACHE_DIR, name);
      try {
        const st = fs.statSync(fullPath);
        if (st.isFile()) {
          entries.push({ fullPath, size: st.size, mtimeMs: st.mtimeMs });
          totalSize += st.size;
        }
      } catch {}
    }

    if (totalSize + extraBytes <= CACHE_MAX_BYTES) return;

    // Sort oldest accessed/modified first (LRU)
    entries.sort((a, b) => a.mtimeMs - b.mtimeMs);
    for (const item of entries) {
      if (totalSize + extraBytes <= CACHE_MAX_BYTES) break;
      try {
        fs.unlinkSync(item.fullPath);
        totalSize -= item.size;
      } catch {}
    }
  } catch (err) {
    console.error('[VideoPreview] Cache eviction error:', err.message);
  }
}

function hasCachedPreview(driveFileId) {
  const filePath = getCachedFilePath(driveFileId);
  if (!filePath) return false;
  try {
    const st = fs.statSync(filePath);
    return st.isFile() && st.size > 0;
  } catch {
    return false;
  }
}

function getPreviewStatus(driveFileId) {
  const available = checkFfmpegAvailable();
  const filePath = getCachedFilePath(driveFileId);

  if (filePath) {
    try {
      const st = fs.statSync(filePath);
      if (st.isFile() && st.size > 0) {
        return {
          available,
          status: 'ready',
          sizeBytes: st.size,
          error: null,
          queuePosition: 0,
        };
      }
    } catch {}
  }

  const state = jobStates.get(driveFileId);
  if (state) {
    const qIdx = jobQueue.findIndex((j) => j.driveFileId === driveFileId);
    return {
      available,
      status: state.status,
      sizeBytes: state.sizeBytes || null,
      error: state.error || null,
      queuePosition: qIdx >= 0 ? qIdx + 1 : 0,
    };
  }

  return {
    available,
    status: 'idle',
    sizeBytes: null,
    error: null,
    queuePosition: 0,
  };
}

function runFfmpegTranscode(inputPath, outputPath) {
  return new Promise((resolve, reject) => {
    const ffmpegArgs = [
      '-hide_banner',
      '-loglevel', 'error',
      '-y',
      '-threads', '1',
      '-i', inputPath,
      '-map', '0:v:0',
      '-map', '0:a:0?',
      // Scalează atât 16:9 cât și 9:16 (Reels) la latura lungă max 854px (~480p), dimensiuni pare
      '-vf', "scale='if(gt(iw,ih),min(854,iw),-2)':'if(gt(iw,ih),-2,min(854,ih))':flags=fast_bilinear",
      '-c:v', 'libx264',
      '-preset', 'ultrafast',
      '-tune', 'fastdecode',
      '-profile:v', 'main',
      '-level', '3.1',
      '-pix_fmt', 'yuv420p',
      '-crf', '28',
      '-maxrate', '950k',
      '-bufsize', '1900k',
      '-c:a', 'aac',
      '-b:a', '96k',
      '-ac', '2',
      '-movflags', '+faststart',
      '-f', 'mp4',
      outputPath,
    ];

    const tools = detectLinuxThrottleTools();
    let cmd = 'ffmpeg';
    let args = ffmpegArgs;
    if (tools.nice && tools.ionice) {
      cmd = 'ionice';
      args = ['-c', '3', 'nice', '-n', '19', 'ffmpeg', ...ffmpegArgs];
    } else if (tools.nice) {
      cmd = 'nice';
      args = ['-n', '19', 'ffmpeg', ...ffmpegArgs];
    }

    const child = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderrText = '';
    child.stderr.on('data', (chunk) => {
      if (stderrText.length < 1500) {
        stderrText += chunk.toString('utf8');
      }
    });

    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        child.kill('SIGKILL');
      } catch {}
    }, JOB_TIMEOUT_MS);

    child.on('error', (err) => {
      clearTimeout(timer);
      reject(err);
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      if (timedOut) {
        return reject(new Error('Generarea preview-ului a depășit limita de timp.'));
      }
      if (code !== 0) {
        return reject(new Error(stderrText.trim() || `ffmpeg a eșuat cu codul ${code}`));
      }
      return resolve();
    });
  });
}

async function processNextJob() {
  if (activeWorkerRunning) return;
  const job = jobQueue.shift();
  if (!job) return;

  activeWorkerRunning = true;
  const { driveFileId, sourceSize, downloadStreamFn } = job;
  const finalPath = getCachedFilePath(driveFileId);
  const stamp = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const tmpSourcePath = path.join(CACHE_DIR, `tmp_${sanitizeFileKey(driveFileId)}_${stamp}.src`);
  const tmpOutPath = path.join(CACHE_DIR, `tmp_${sanitizeFileKey(driveFileId)}_${stamp}.mp4.part`);

  jobStates.set(driveFileId, {
    status: 'processing',
    error: null,
    startedAt: Date.now(),
    updatedAt: Date.now(),
    sizeBytes: null,
  });

  try {
    ensureCacheDir();
    cleanupStaleTempFiles();

    // Dacă între timp a apărut în cache, oprim imediat
    if (hasCachedPreview(driveFileId)) {
      const st = fs.statSync(finalPath);
      jobStates.set(driveFileId, {
        status: 'ready',
        error: null,
        updatedAt: Date.now(),
        sizeBytes: st.size,
      });
      return;
    }

    const freeDisk = getFreeDiskBytes();
    const neededBytes = Math.max(Number(sourceSize || 0), 50 * 1024 * 1024) + MIN_FREE_DISK_BYTES;
    if (freeDisk !== null && freeDisk < neededBytes) {
      evictCacheIfNeeded(Math.max(Number(sourceSize || 0), 200 * 1024 * 1024));
      const freeAfter = getFreeDiskBytes();
      if (freeAfter !== null && freeAfter < neededBytes) {
        throw new Error('Spațiu temporar insuficient pe server pentru generarea preview-ului.');
      }
    }

    // 1. Descarcă fișierul original în fișier temporar (necesar pentru .mp4/.mov cu moov atom la final)
    const driveStream = await downloadStreamFn();
    await pipeline(driveStream, fs.createWriteStream(tmpSourcePath));

    // 2. Transcodează la 480p H.264 +faststart cu prioritate minimă (nice 19 / ionice idle / 1 thread)
    await runFfmpegTranscode(tmpSourcePath, tmpOutPath);

    // 3. Mutare atomică în cache + curățare LRU
    const outStat = fs.statSync(tmpOutPath);
    if (!outStat.isFile() || outStat.size === 0) {
      throw new Error('Fișierul preview generat este gol.');
    }

    evictCacheIfNeeded(outStat.size);
    fs.renameSync(tmpOutPath, finalPath);

    jobStates.set(driveFileId, {
      status: 'ready',
      error: null,
      updatedAt: Date.now(),
      sizeBytes: outStat.size,
    });
  } catch (err) {
    console.error(`[VideoPreview] Eroare transcodare ${driveFileId}:`, err.message);
    jobStates.set(driveFileId, {
      status: 'failed',
      error: err.message || 'Nu s-a putut genera preview-ul rapid.',
      updatedAt: Date.now(),
      sizeBytes: null,
    });
  } finally {
    try {
      if (fs.existsSync(tmpSourcePath)) fs.unlinkSync(tmpSourcePath);
    } catch {}
    try {
      if (fs.existsSync(tmpOutPath)) fs.unlinkSync(tmpOutPath);
    } catch {}
    activeWorkerRunning = false;
    // Pauză scurtă de 1.5s între job-uri pentru a lăsa CPU-ul complet liber pentru API
    if (jobQueue.length > 0) {
      setTimeout(() => {
        processNextJob().catch(() => {});
      }, 1500).unref();
    }
  }
}

/**
 * Pune în coadă generarea preview-ului 480p (idempotent/deduplicat).
 */
function enqueueVideoPreview({ driveFileId, sizeBytes = 0, downloadStreamFn }) {
  if (!checkFfmpegAvailable()) {
    const err = new Error('Transcodarea video (ffmpeg) nu este instalată pe server.');
    err.statusCode = 503;
    throw err;
  }

  const key = sanitizeFileKey(driveFileId);
  if (!key) {
    const err = new Error('ID fișier Drive invalid.');
    err.statusCode = 400;
    throw err;
  }

  const current = getPreviewStatus(driveFileId);
  if (current.status === 'ready' || current.status === 'processing' || current.status === 'queued') {
    return current;
  }

  const sourceSize = Number(sizeBytes || 0);
  if (sourceSize > MAX_SOURCE_BYTES) {
    const maxMb = Math.round(MAX_SOURCE_BYTES / (1024 * 1024));
    const err = new Error(`Fișierul depășește limita de ${maxMb} MB pentru generarea de preview 480p.`);
    err.statusCode = 413;
    throw err;
  }

  if (jobQueue.length >= MAX_QUEUE_LENGTH) {
    const err = new Error('Serverul procesează deja mai multe preview-uri video. Încearcă din nou în 1-2 minute.');
    err.statusCode = 429;
    throw err;
  }

  jobStates.set(driveFileId, {
    status: 'queued',
    error: null,
    updatedAt: Date.now(),
    sizeBytes: null,
  });
  jobQueue.push({ driveFileId, sourceSize, downloadStreamFn });

  setImmediate(() => {
    processNextJob().catch(() => {});
  });

  return getPreviewStatus(driveFileId);
}

/**
 * Servește un preview 480p din cache-ul local cu suport complet HTTP 206 Byte-Range.
 * Returnează true dacă a fost servit, false dacă nu există în cache.
 */
function streamCachedPreview(req, res, driveFileId, safeFilename = 'preview.mp4') {
  const filePath = getCachedFilePath(driveFileId);
  if (!filePath) return false;

  let stat;
  try {
    stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size === 0) return false;
  } catch {
    return false;
  }

  // Actualizează mtime pentru LRU (cel mult o dată pe minut ca să evităm write-uri inutile)
  const now = Date.now();
  if (now - stat.mtimeMs > 60 * 1000) {
    try {
      const d = new Date(now);
      fs.utimesSync(filePath, d, d);
    } catch {}
  }

  const totalSize = stat.size;
  const previewName = String(safeFilename || 'preview').replace(/\.[^.]+$/, '') + '_480p.mp4';

  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('Content-Type', 'video/mp4');
  res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(previewName)}"`);
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Accel-Buffering', 'no');
  res.setHeader('Cache-Control', 'private, max-age=600');
  res.removeHeader('X-Frame-Options');

  if (req.method === 'HEAD') {
    res.status(200);
    res.setHeader('Content-Length', String(totalSize));
    res.end();
    return true;
  }

  const rangeHeader = req.headers.range;
  let start = 0;
  let end = totalSize - 1;
  let statusCode = 200;

  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(String(rangeHeader).trim());
    if (!match) {
      res.setHeader('Content-Range', `bytes */${totalSize}`);
      res.status(416).end();
      return true;
    }

    const rawStart = match[1];
    const rawEnd = match[2];

    if (rawStart === '' && rawEnd !== '') {
      const suffix = parseInt(rawEnd, 10);
      start = Math.max(0, totalSize - suffix);
      end = totalSize - 1;
    } else {
      start = rawStart ? parseInt(rawStart, 10) : 0;
      end = rawEnd ? Math.min(parseInt(rawEnd, 10), totalSize - 1) : totalSize - 1;
    }

    if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || start >= totalSize || start > end) {
      res.setHeader('Content-Range', `bytes */${totalSize}`);
      res.status(416).end();
      return true;
    }

    statusCode = 206;
    res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
  }

  const chunkLength = end - start + 1;
  res.status(statusCode);
  res.setHeader('Content-Length', String(chunkLength));

  const stream = fs.createReadStream(filePath, { start, end });
  res.on('close', () => {
    stream.destroy();
  });
  stream.on('error', (err) => {
    console.error('[VideoPreview] Read cache stream error:', err.message);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Eroare la citirea preview-ului video.' });
    } else if (!res.writableEnded) {
      res.destroy();
    }
  });
  stream.pipe(res);
  return true;
}

module.exports = {
  CACHE_DIR,
  checkFfmpegAvailable,
  hasCachedPreview,
  getPreviewStatus,
  enqueueVideoPreview,
  streamCachedPreview,
};
