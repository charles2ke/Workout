// Training maths: per-exercise statistics and records, progression suggestions,
// plate and warm-up calculators, the calendar and body measurements. Everything
// is derived from the existing log on demand, so nothing needs migrating and
// editing an old session is reflected immediately.
//
// Loaded as a plain <script> after workout-log.js; publishes `window.TrainingCore`.

// Wrapped in an IIFE: these files are loaded as plain <script> tags, which share
// one global scope, so top-level declarations would otherwise collide.
(function () {

/* istanbul ignore next -- browser global in the page, require() under Jest */
const { storage, getLocalDateKey, shiftDateKey, round, toNumber, toDisplayWeight } = (typeof window !== "undefined" && window.WorkoutCommon) || require("./common.js");

/* istanbul ignore next -- browser global in the page, require() under Jest */
const { getEntry, lastPerformance, countedSets, logFieldsFor, validateLogValue } = (typeof window !== "undefined" && window.WorkoutLog) || require("./workout-log.js");

// ===== Statistics =====
const METRICS = [
  { id: "oneRepMax", label: "Estimated 1RM", weight: true },
  { id: "topWeight", label: "Heaviest weight", weight: true },
  { id: "volume", label: "Volume", weight: true },
  { id: "reps", label: "Total reps", weight: false }
];

// The sets that count, whichever way they were logged. `count` folds the plain
// "3 sets of 8" form into a single item.
function workingSets(entry) {
  if (entry.setList) return countedSets(entry.setList).map((set) => ({ ...set, count: 1 }));
  if (entry.reps === null && entry.weight === null) return [];
  return [{ type: "working", reps: entry.reps, weight: entry.weight, rpe: null, count: entry.sets === null ? 1 : entry.sets }];
}

// Epley formula; a single is its own one-rep max.
function estimateOneRepMax(weight, reps) {
  if (!weight || !reps) return null;
  return reps === 1 ? weight : weight * (1 + reps / 30);
}

function largest(values) {
  const numbers = values.filter((value) => value !== null);
  return numbers.length > 0 ? Math.max(...numbers) : null;
}

function total(values) {
  const numbers = values.filter((value) => value !== null);
  return numbers.length > 0 ? numbers.reduce((sum, value) => sum + value, 0) : null;
}

function sessionStats(entry) {
  const sets = workingSets(entry).filter((set) => set.count > 0);
  return {
    oneRepMax: largest(sets.map((set) => estimateOneRepMax(set.weight, set.reps))),
    topWeight: largest(sets.map((set) => set.weight)),
    volume: total(sets.map((set) => (set.weight === null || set.reps === null ? null : set.weight * set.reps * set.count))),
    reps: total(sets.map((set) => (set.reps === null ? null : set.reps * set.count)))
  };
}

// Oldest first, only days where something measurable was recorded.
function exerciseHistory(log, key) {
  return Object.keys(log)
    .sort()
    .map((dateKey) => ({ dateKey, ...sessionStats(getEntry(log, dateKey, key)) }))
    .filter((point) => METRICS.some(({ id }) => point[id] !== null));
}

function metricPoints(history, metricId) {
  return history.filter((point) => point[metricId] !== null).map((point) => ({ dateKey: point.dateKey, value: point[metricId] }));
}

// The best value per metric and the first day it was reached.
function personalRecords(history) {
  return METRICS.map((metric) => {
    const best = metricPoints(history, metric.id).reduce(
      (current, point) => (current === null || point.value > current.value ? point : current),
      null
    );
    return { ...metric, best };
  }).filter(({ best }) => best !== null);
}

function loggedExerciseKeys(log) {
  return [...new Set(Object.values(log).flatMap((session) => Object.keys(session.entries)))];
}

// ===== Progression suggestions =====
const WEIGHT_STEP = { kg: 2.5, lb: 5 };
const DELOAD_FACTOR = 0.9;

function parseRepRange(target) {
  const match = String(target).match(/^\s*(\d+)(?:\s*[–-]\s*(\d+))?\s*(?:reps?\b.*)?$/i);
  if (!match) return null;
  return { min: Number(match[1]), max: Number(match[2] || match[1]) };
}

function floorTo(value, step) {
  return Math.floor(round(value / step, 6)) * step;
}

function formatLoad(value) {
  return String(round(value, 2)).replace(/\.0$/, "");
}

function snapLoadIncrement(weight, step, unit) {
  const spec = logFieldsFor(unit).find(({ field }) => field === "weight");
  const grid = spec.step;
  return round(round(weight + step, 2) / grid, 0) * grid;
}

// Drop sets are lighter by design, so they say nothing about the next weight.
function suggestionBasis(performance) {
  if (!performance) return null;
  const sets = workingSets(performance.entry).filter((set) => set.reps !== null && set.type !== "drop" && set.count > 0);
  if (sets.length === 0) return null;
  return {
    lowestReps: Math.min(...sets.map((set) => set.reps)),
    count: total(sets.map((set) => set.count)),
    weight: largest(sets.map((set) => set.weight))
  };
}

// What to aim for next, judged against the exercise's rep target:
// all sets at the top of the range → heavier; missed twice → deload.
function suggestNext(log, { key, legacyKey, beforeDateKey, target, rounds, unit }) {
  const range = parseRepRange(target);
  const last = lastPerformance(log, key, beforeDateKey, legacyKey);
  const basis = suggestionBasis(last);
  if (!range || !basis) return "";

  const step = WEIGHT_STEP[unit];
  const weight = basis.weight ? toDisplayWeight(basis.weight, unit) : null;
  const load = weight === null ? "the same load" : `${weight} ${unit}`;

  if (basis.lowestReps >= range.max && basis.count >= rounds) {
    if (weight === null) return `Next: add a little load or a few reps — every set reached ${range.max}.`;
    const nextWeight = snapLoadIncrement(weight, step, unit);
    const accepted = validateLogValue("weight", String(nextWeight), unit).valid;
    if (!accepted) return `Next: stay at ${load} — every set reached ${range.max} reps; no higher load fits this unit.`;
    const increase = round(nextWeight - weight, 2);
    return `Next: try ${formatLoad(nextWeight)} ${unit} (+${increase}) — every set reached ${range.max} reps.`;
  }

  if (basis.lowestReps < range.min) {
    const earlier = suggestionBasis(lastPerformance(log, key, last.dateKey, legacyKey));
    const deload = weight === null ? null : Math.max(step, floorTo(weight * DELOAD_FACTOR, step));
    if (earlier && earlier.lowestReps < range.min && deload !== null && deload < weight) {
      return `Next: deload to ${deload} ${unit} — reps fell short of ${range.min} twice in a row.`;
    }
    return `Next: repeat ${load} and aim for at least ${range.min} reps in every set.`;
  }

  return `Next: stay at ${load} and build up to ${rounds}×${range.max}.`;
}

// ===== Calculators =====
const PLATES = { kg: [25, 20, 15, 10, 5, 2.5, 1.25], lb: [45, 35, 25, 10, 5, 2.5] };
const DEFAULT_BAR = { kg: 20, lb: 45 };
const WARMUP_STEPS = [
  { share: 0, reps: 10 },
  { share: 0.4, reps: 5 },
  { share: 0.6, reps: 3 },
  { share: 0.8, reps: 2 }
];

// Plates for each side, heaviest first. `loaded` is what the bar then weighs,
// which is below the target when the plates cannot make it exactly.
function platesPerSide(target, bar, unit) {
  const plates = [];
  let remaining = (target - bar) / 2;
  for (const plate of PLATES[unit]) {
    while (remaining >= plate) {
      plates.push(plate);
      remaining -= plate;
    }
  }
  return { plates, loaded: bar + 2 * plates.reduce((sum, plate) => sum + plate, 0) };
}

function warmupRamp(target, bar, unit) {
  const ramp = [];
  for (const { share, reps } of WARMUP_STEPS) {
    const weight = Math.max(bar, floorTo(target * share, WEIGHT_STEP[unit]));
    const previous = ramp[ramp.length - 1];
    if (weight < target && (!previous || weight > previous.weight)) ramp.push({ weight, reps });
  }
  return ramp;
}

// ===== Calendar =====
// `month` is a "YYYY-MM" key. Weeks start on Monday, like the plan; days outside
// the month are null.
function calendarMonth(monthKey, log) {
  const [year, month] = monthKey.split("-").map(Number);
  const leading = (new Date(year, month - 1, 1).getDay() + 6) % 7;
  const cells = Array.from({ length: leading }, () => null);

  for (let day = 1; day <= new Date(year, month, 0).getDate(); day += 1) {
    const dateKey = getLocalDateKey(new Date(year, month - 1, day));
    const session = log[dateKey];
    cells.push({ dateKey, day, logged: session ? Object.keys(session.entries).length : 0 });
  }
  while (cells.length % 7 !== 0) cells.push(null);

  return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7));
}

function shiftMonthKey(monthKey, offset) {
  const [year, month] = monthKey.split("-").map(Number);
  return getLocalDateKey(new Date(year, month - 1 + offset, 1)).slice(0, 7);
}

const DAY_IDS_BY_INDEX = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"];

function dayIdFor(dateKey) {
  const [year, month, day] = dateKey.split("-").map(Number);
  return DAY_IDS_BY_INDEX[new Date(year, month - 1, day).getDay()];
}

function escapeIcs(text) {
  return text.replace(/[\\;,]/g, "\\$&");
}

// A weekly repeating calendar event with an alert for each training day. The
// phone's own calendar does the reminding, so it works with the app closed and
// without any server.
function buildReminderCalendar(days, time, now = new Date()) {
  const todayKey = getLocalDateKey(now);
  const stamp = now.toISOString().replace(/[-:]|\.\d+/g, "");
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//7-Day Workout//Reminders//EN"];

  for (const day of days.filter(({ exercises }) => exercises.length > 0)) {
    let dateKey = todayKey;
    while (dayIdFor(dateKey) !== day.id) dateKey = shiftDateKey(dateKey, 1);
    lines.push(
      "BEGIN:VEVENT",
      `UID:workout-${day.id}@7-day-workout`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${dateKey.replace(/-/g, "")}T${time.replace(":", "")}00`,
      `DURATION:PT${day.estimatedMinutes}M`,
      `RRULE:FREQ=WEEKLY;BYDAY=${day.id.slice(0, 2).toUpperCase()}`,
      `SUMMARY:${escapeIcs(day.title)}`,
      "BEGIN:VALARM",
      "ACTION:DISPLAY",
      "DESCRIPTION:Time to train",
      "TRIGGER:PT0M",
      "END:VALARM",
      "END:VEVENT"
    );
  }

  return [...lines, "END:VCALENDAR", ""].join("\r\n");
}

// ===== Body measurements =====
const MEASUREMENTS_KEY = "bodyMeasurements";
const MEASUREMENT_LIMITS = { weight: { min: 1, max: 500 }, bodyFat: { min: 1, max: 75 } };

function sanitizeMeasurement(raw) {
  const measurement = {};
  for (const [field, { min, max }] of Object.entries(MEASUREMENT_LIMITS)) {
    const value = toNumber(Object(raw)[field]);
    measurement[field] = value !== null && value >= min && value <= max ? value : null;
  }
  return measurement.weight === null && measurement.bodyFat === null ? null : measurement;
}

function loadMeasurements() {
  const measurements = {};
  for (const [dateKey, raw] of Object.entries(Object(storage.get(MEASUREMENTS_KEY, null)))) {
    const measurement = /^\d{4}-\d{2}-\d{2}$/.test(dateKey) ? sanitizeMeasurement(raw) : null;
    if (measurement) measurements[dateKey] = measurement;
  }
  return measurements;
}

function saveMeasurements(measurements) {
  return storage.set(MEASUREMENTS_KEY, measurements);
}

function measurementPoints(measurements, field) {
  return Object.keys(measurements)
    .sort()
    .filter((dateKey) => measurements[dateKey][field] !== null)
    .map((dateKey) => ({ dateKey, value: measurements[dateKey][field] }));
}

const TrainingCore = {
  METRICS,
  estimateOneRepMax,
  sessionStats,
  exerciseHistory,
  metricPoints,
  personalRecords,
  loggedExerciseKeys,
  parseRepRange,
  suggestNext,
  DEFAULT_BAR,
  platesPerSide,
  warmupRamp,
  calendarMonth,
  shiftMonthKey,
  dayIdFor,
  buildReminderCalendar,
  MEASUREMENTS_KEY,
  sanitizeMeasurement,
  loadMeasurements,
  saveMeasurements,
  measurementPoints
};

/* istanbul ignore next */
if (typeof window !== "undefined") {
  window.TrainingCore = TrainingCore;
}

/* istanbul ignore next */
if (typeof module !== "undefined") {
  module.exports = TrainingCore;
}
})();
