// src/utils/eventHours.js
// Helpers for activity hours multiplier validation & awarded-hours computation

const MIN_HOURS_MULTIPLIER = 0.5;
const MAX_HOURS_MULTIPLIER = 10;

function parseHoursMultiplier(raw) {
  if (raw === undefined || raw === null || raw === '') {
    return { valid: true, value: 1 };
  }
  const normalizedStr = String(raw).trim().replace(',', '.');
  if (normalizedStr === '') {
    return { valid: true, value: 1 };
  }
  const num = Number(normalizedStr);
  if (!Number.isFinite(num) || num < MIN_HOURS_MULTIPLIER || num > MAX_HOURS_MULTIPLIER) {
    return { valid: false, value: 1 };
  }
  return { valid: true, value: Math.round(num * 100) / 100 };
}

function normalizeHoursMultiplier(raw) {
  const num = Number(raw);
  if (!Number.isFinite(num) || num < MIN_HOURS_MULTIPLIER || num > MAX_HOURS_MULTIPLIER) {
    return 1;
  }
  return Math.round(num * 100) / 100;
}

function formatMultiplierLabel(raw) {
  const mult = normalizeHoursMultiplier(raw);
  return Number.isInteger(mult) ? String(mult) : String(mult);
}

function formatHoursLabel(hours) {
  const num = Number(hours);
  if (!Number.isFinite(num)) return '0';
  const rounded = Math.round(num * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

/**
 * Computes effective volunteer hours for an event given its duration, multiplier,
 * schedule, and optional check-in time.
 */
function computeEventAwardedHours(event, checkInTime = null) {
  const fullDuration = parseFloat(event?.duration_hours) || 2.0;
  const multiplier = normalizeHoursMultiplier(event?.hours_multiplier);
  const effectiveFullHours = Math.round(fullDuration * multiplier * 100) / 100;

  if (!checkInTime) {
    return {
      fullDuration,
      multiplier,
      effectiveFullHours,
      awardedHours: effectiveFullHours,
      punctualityStatus: 'unknown',
      minutesLate: 0,
    };
  }

  const checkIn = checkInTime instanceof Date ? checkInTime : new Date(checkInTime);
  const eventStart = new Date(event.start_time);
  const eventEnd = new Date(event.end_time);

  if (Number.isNaN(checkIn.getTime()) || Number.isNaN(eventStart.getTime()) || Number.isNaN(eventEnd.getTime())) {
    return {
      fullDuration,
      multiplier,
      effectiveFullHours,
      awardedHours: effectiveFullHours,
      punctualityStatus: 'on_time',
      minutesLate: 0,
    };
  }

  const minutesLate = Math.round((checkIn.getTime() - eventStart.getTime()) / (1000 * 60));

  if (minutesLate <= 15) {
    return {
      fullDuration,
      multiplier,
      effectiveFullHours,
      awardedHours: effectiveFullHours,
      punctualityStatus: 'on_time',
      minutesLate,
    };
  }

  const remainingMs = Math.max(0, eventEnd.getTime() - checkIn.getTime());
  const remainingHours = remainingMs / (1000 * 60 * 60);

  if (remainingHours <= 0.5) {
    return {
      fullDuration,
      multiplier,
      effectiveFullHours,
      awardedHours: 0,
      punctualityStatus: 'late_critical',
      minutesLate,
    };
  }

  const proportionalHours = Math.round(remainingHours * multiplier * 4) / 4;
  const awardedHours = Math.min(effectiveFullHours, Math.max(0.25, proportionalHours));

  return {
    fullDuration,
    multiplier,
    effectiveFullHours,
    awardedHours,
    punctualityStatus: 'late',
    minutesLate,
  };
}

module.exports = {
  MIN_HOURS_MULTIPLIER,
  MAX_HOURS_MULTIPLIER,
  parseHoursMultiplier,
  normalizeHoursMultiplier,
  formatMultiplierLabel,
  formatHoursLabel,
  computeEventAwardedHours,
};
