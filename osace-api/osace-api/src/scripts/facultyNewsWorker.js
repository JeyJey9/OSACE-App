// src/scripts/facultyNewsWorker.js
const { syncFacultyNews } = require('../features/FacultyNews/facultyNews.service');
const { recordWorkerStart, recordWorkerSuccess, recordWorkerError } = require('../utils/workerStatus');
const { logSystemError } = require('../utils/errorLogger');

const SYNC_INTERVAL_MS = 15 * 60 * 1000; // 15 minute
const STARTUP_DELAY_MS = 20 * 1000;      // 20 secunde după pornire

let isRunning = false;

async function runFacultyNewsSync(pool) {
  if (isRunning) return null;
  isRunning = true;
  recordWorkerStart('facultyNewsWorker');

  try {
    const result = await syncFacultyNews(pool, { sendNotifications: true });
    recordWorkerSuccess('facultyNewsWorker', {
      fetched: result.fetched,
      added: result.added,
      notified: result.notified,
      isInitialSeed: result.isInitialSeed,
    });

    if (result.added > 0 || result.isInitialSeed) {
      console.log(
        `[FacultyNewsWorker] Sincronizat: fetched=${result.fetched}, added=${result.added}, notified=${result.notified}, seed=${result.isInitialSeed}`
      );
    }
    return result;
  } catch (err) {
    console.error('[FacultyNewsWorker] Eroare la sincronizare:', err.message);
    recordWorkerError('facultyNewsWorker', err);
    logSystemError(pool, {
      level: 'warn',
      source: 'worker:facultyNews',
      message: `[FacultyNewsWorker] ${err.message}`,
      error: err,
    });
    return null;
  } finally {
    isRunning = false;
  }
}

function startFacultyNewsWorker(pool) {
  setTimeout(() => {
    runFacultyNewsSync(pool).catch(() => {});
  }, STARTUP_DELAY_MS).unref();

  setInterval(() => {
    runFacultyNewsSync(pool).catch(() => {});
  }, SYNC_INTERVAL_MS).unref();

  console.log('[FacultyNewsWorker] Programat la fiecare 15 minute (ace.ucv.ro/media/).');
}

module.exports = {
  startFacultyNewsWorker,
  runFacultyNewsSync,
};
