// src/utils/workerStatus.js

const workers = new Map();

function ensureEntry(name) {
  if (!workers.has(name)) {
    workers.set(name, {
      name,
      isRunning: false,
      lastRunAt: null,
      lastSuccessAt: null,
      lastError: null,
      lastErrorAt: null,
      runsCount: 0,
      errorsCount: 0,
      meta: {},
    });
  }
  return workers.get(name);
}

function recordWorkerStart(name) {
  const entry = ensureEntry(name);
  entry.isRunning = true;
  entry.lastRunAt = new Date().toISOString();
  entry.runsCount += 1;
}

function recordWorkerSuccess(name, meta = {}) {
  const entry = ensureEntry(name);
  entry.isRunning = false;
  entry.lastSuccessAt = new Date().toISOString();
  if (meta && typeof meta === 'object') {
    entry.meta = { ...entry.meta, ...meta };
  }
}

function recordWorkerError(name, err) {
  const entry = ensureEntry(name);
  entry.isRunning = false;
  entry.lastError = err && err.message ? err.message : String(err || 'Unknown error');
  entry.lastErrorAt = new Date().toISOString();
  entry.errorsCount += 1;
}

function getWorkersStatus() {
  return Array.from(workers.values());
}

module.exports = {
  recordWorkerStart,
  recordWorkerSuccess,
  recordWorkerError,
  getWorkersStatus,
};
