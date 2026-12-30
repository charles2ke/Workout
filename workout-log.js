// Workout log: per-exercise completion plus the sets/reps/weight actually
// performed, keyed by local calendar day.
//
// Loaded as a plain <script> after common.js; publishes `window.WorkoutLog`.

// Wrapped in an IIFE: these files are loaded as plain <script> tags, which share
// one global scope, so top-level declarations would otherwise collide.
(function () {

/* istanbul ignore next -- browser global in the page, require() under Jest */
const { storage, getLocalDateKey, shiftDateKey, toNumber, toDisplayWeight, toKilograms } = (typeof window !== "undefined" && window.WorkoutCommon) || require("./common.js");

const WORKOUT_LOG_KEY = "workoutLog";
const MAX_HISTORY_DAYS = 14;
const LOG_FIELDS = [
  { field: "sets", label: "Sets", min: 0, max: 99, step: 1, counter: true },
  { field: "reps", label: "Reps", min: 0, max: 999, step: 1, counter: true },
  { field: "weight", label: "kg", min: 0, max: 999, step: 0.5 }
];
const RPE_FIELD = { field: "rpe", label: "RPE", min: 1, max: 10, step: 0.5 };
const MAX_WEIGHT_LB = 2200; // Just under the 999 kg limit.
// Optional per-set detail. Warm-ups never count towards totals or records.
const SET_TYPES = [
  { id: "working", label: "Working" },
  { id: "warmup", label: "Warm-up" },
  { id: "drop", label: "Drop set" },
  { id: "failure", label: "To failure" }
];
const MAX_SETS = LOG_FIELDS[0].max;
const STEP_TOLERANCE_ULPS = 8; // Allows parsing, subtraction and division rounding, but not real off-step gaps.

// Fallback identity for exercises that predate the `id` field: a slug of the
// display name. Kept only as a migration alias — see exerciseIdentity below.
function exerciseKey(name) {
  return String(name)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

// The stable identity for an exercise. Plan authors give each exercise a
// permanent `id` so renaming it (or normalizing punctuation) never orphans
// its history; only exercises without one fall back to a name slug.
function exerciseIdentity(exercise) {
  return exercise && exercise.id ? String(exercise.id) : exerciseKey(exercise && exercise.name);
}

// Express tolerance in step units from a relative epsilon scaled to the larger
// input magnitude; Math.max's 1 floor still allows sub-unit values to drift by
// a few representable doubles from parsing, subtraction and division.
function stepTolerance(value, spec) {
  return (Number.EPSILON * Math.max(1, Math.abs(value), Math.abs(spec.min)) / spec.step) * STEP_TOLERANCE_ULPS;
}

// The numeric fields as they are typed in the chosen unit.
function logFieldsFor(unit) {
  if (unit !== "lb") return LOG_FIELDS;
  return LOG_FIELDS.map((spec) => (spec.field === "weight" ? { ...spec, label: "lb", max: MAX_WEIGHT_LB } : spec));
}

// Validates what the user typed; a valid weight comes back in kilograms.
function validateLogValue(field, rawValue, unit = "kg") {
  const spec = [...logFieldsFor(unit), RPE_FIELD].find((candidate) => candidate.field === field);
  /* istanbul ignore if -- callers only use fields from LOG_FIELDS and RPE_FIELD */
  if (!spec) return { valid: false, value: null };

  const raw = String(rawValue ?? "").trim();
  if (raw === "") return { valid: true, value: "" };

  const value = toNumber(raw);
  if (value === null || value < spec.min || value > spec.max) return { valid: false, value: null };

  const steps = (value - spec.min) / spec.step;
  if (Math.abs(steps - Math.round(steps)) > stepTolerance(value, spec)) return { valid: false, value: null };

  return { valid: true, value: field === "weight" ? toKilograms(value, unit) : value };
}

function sanitizeLogValue(field, rawValue) {
  const result = validateLogValue(field, rawValue);
  return result.valid && result.value !== "" ? result.value : null;
}

// Stored weights are only range-checked: a weight typed in pounds or imported
// from another app rarely lands on the half-kilogram step of the input.
function sanitizeWeight(rawValue) {
  const value = toNumber(rawValue);
  const { min, max } = LOG_FIELDS.find(({ field }) => field === "weight");
  return value !== null && value >= min && value <= max ? value : null;
}

function sanitizeSetList(raw) {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((set) => set && typeof set === "object")
    .slice(0, MAX_SETS)
    .map((set) => ({
      type: SET_TYPES.some(({ id }) => id === set.type) ? set.type : SET_TYPES[0].id,
      reps: sanitizeLogValue("reps", set.reps),
      weight: sanitizeWeight(set.weight),
      rpe: sanitizeLogValue("rpe", set.rpe)
    }));
}

function countedSets(setList) {
  return setList.filter((set) => set.type !== "warmup" && (set.reps !== null || set.weight !== null));
}

// The sets/reps/weight totals for an entry logged set by set: how many sets
// counted, and the reps and weight of the heaviest one.
function summarizeSets(setList) {
  const counted = countedSets(setList);
  const [top] = [...counted].sort((a, b) => b.weight - a.weight || b.reps - a.reps);
  return top ? { sets: counted.length, reps: top.reps, weight: top.weight } : { sets: null, reps: null, weight: null };
}

function sanitizeEntry(raw) {
  if (!raw || typeof raw !== "object") return null;
  const setList = sanitizeSetList(raw.setList);
  if (setList.length > 0) return { done: Boolean(raw.done), ...summarizeSets(setList), setList };

  const entry = {
    done: Boolean(raw.done),
    sets: sanitizeLogValue("sets", raw.sets),
    reps: sanitizeLogValue("reps", raw.reps),
    weight: sanitizeWeight(raw.weight)
  };
  const hasValues = entry.sets !== null || entry.reps !== null || entry.weight !== null;
  return entry.done || hasValues ? entry : null;
}

function sanitizeSession(raw) {
  if (!raw || typeof raw !== "object") return null;
  const entries = {};
  for (const [key, value] of Object.entries(raw.entries || {})) {
    const entry = sanitizeEntry(value);
    if (entry) entries[key] = entry;
  }
  if (Object.keys(entries).length === 0) return null;
  return { dayId: typeof raw.dayId === "string" ? raw.dayId : "", entries };
}

function loadLog() {
  const saved = storage.get(WORKOUT_LOG_KEY, null);
  const log = {};
  if (!saved || typeof saved !== "object" || Array.isArray(saved)) return log;

  for (const [dateKey, value] of Object.entries(saved)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue;
    const session = sanitizeSession(value);
    if (session) log[dateKey] = session;
  }

  return log;
}

function saveLog(log) {
  return storage.set(WORKOUT_LOG_KEY, log);
}

function emptyEntry() {
  return { done: false, sets: null, reps: null, weight: null };
}

// `legacyKey` is an optional alias — the name-slug an exercise used before it
// had a stable `id` — so history recorded under the old key is still found
// after the plan gains (or changes) an id, without ever writing to it again.
function getEntry(log, dateKey, key, legacyKey) {
  const session = log[dateKey];
  if (!session) return emptyEntry();
  const entry = session.entries[key] || (legacyKey && legacyKey !== key ? session.entries[legacyKey] : undefined);
  return entry ? { ...entry } : emptyEntry();
}

// Applies a partial update and persists. An entry with nothing recorded is
// dropped so empty days never show up in the history or streak.
function updateEntry(log, dateKey, dayId, key, patch, legacyKey) {
  const session = log[dateKey] || { dayId, entries: {} };
  const updatedSession = { dayId, entries: { ...session.entries } };

  const merged = sanitizeEntry({ ...getEntry(log, dateKey, key, legacyKey), ...patch });
  if (legacyKey && legacyKey !== key) delete updatedSession.entries[legacyKey];
  if (merged) {
    updatedSession.entries[key] = merged;
  } else {
    delete updatedSession.entries[key];
  }

  const next = { ...log };
  if (Object.keys(updatedSession.entries).length === 0) {
    delete next[dateKey];
  } else {
    next[dateKey] = updatedSession;
  }

  if (!saveLog(next)) throw new Error("Could not save workout log.");
  if (next[dateKey]) {
    log[dateKey] = updatedSession;
  } else {
    delete log[dateKey];
  }
  return log;
}

function clearSession(log, dateKey) {
  const next = { ...log };
  delete next[dateKey];
  if (!saveLog(next)) throw new Error("Could not save workout log.");
  delete log[dateKey];
  return log;
}

function completedCount(session) {
  return Object.values(session.entries).filter((entry) => entry.done).length;
}

function sessionProgress(log, dateKey, identities) {
  const session = log[dateKey];
  const total = identities.length;
  if (!session) return { done: 0, total };
  const done = identities.filter(({ key, legacyKey }) => getEntry(log, dateKey, key, legacyKey).done).length;
  return { done, total };
}

function formatTotals({ sets, reps, weight }, unit) {
  const parts = [];
  if (sets !== null && reps !== null) {
    parts.push(`${sets}×${reps}`);
  } else if (sets !== null) {
    parts.push(`${sets} sets`);
  } else if (reps !== null) {
    parts.push(`${reps} reps`);
  }
  if (weight !== null) parts.push(`@ ${toDisplayWeight(weight, unit)} ${unit}`);
  return parts.join(" ");
}

// Lists the counted sets of an entry logged set by set, folding identical
// neighbours together: "2×8 @ 20 kg, 6 reps @ 20 kg (to failure, RPE 9)".
function formatSetList(setList, unit) {
  const runs = [];
  for (const set of countedSets(setList)) {
    const previous = runs[runs.length - 1];
    if (previous && JSON.stringify(previous.set) === JSON.stringify(set)) {
      previous.count += 1;
    } else {
      runs.push({ set, count: 1 });
    }
  }

  return runs
    .map(({ set, count }) => {
      const tags = [];
      if (set.type !== "working") tags.push(SET_TYPES.find(({ id }) => id === set.type).label.toLowerCase());
      if (set.rpe !== null) tags.push(`RPE ${set.rpe}`);
      const totals = formatTotals({ sets: count > 1 ? count : null, reps: set.reps, weight: set.weight }, unit);
      return tags.length > 0 ? `${totals} (${tags.join(", ")})` : totals;
    })
    .join(", ");
}

function formatPerformance(entry, unit = "kg") {
  if (!entry) return "";
  return entry.setList ? formatSetList(entry.setList, unit) : formatTotals(entry, unit);
}

// Most recent day strictly before `beforeDateKey` where this exercise was
// recorded with something worth beating. `legacyKey` is checked as a fallback
// so history under a pre-id name slug still counts.
function lastPerformance(log, key, beforeDateKey, legacyKey) {
  const dateKeys = Object.keys(log)
    .filter((dateKey) => dateKey < beforeDateKey)
    .sort()
    .reverse();

  for (const dateKey of dateKeys) {
    const entries = log[dateKey].entries;
    const entry = entries[key] || (legacyKey && legacyKey !== key ? entries[legacyKey] : undefined);
    if (entry && formatPerformance(entry)) return { dateKey, entry };
  }

  return null;
}

// Consecutive days with at least one completed exercise, ending today. A day
// that has not been trained yet does not break the streak, so the count is
// allowed to start at yesterday.
function computeStreak(log, todayKey = getLocalDateKey()) {
  const trained = (dateKey) => Boolean(log[dateKey]) && completedCount(log[dateKey]) > 0;

  let cursor = trained(todayKey) ? todayKey : shiftDateKey(todayKey, -1);
  let streak = 0;

  while (trained(cursor)) {
    streak += 1;
    cursor = shiftDateKey(cursor, -1);
  }

  return streak;
}

function recentSessions(log, limit = MAX_HISTORY_DAYS) {
  return Object.keys(log)
    .sort()
    .reverse()
    .slice(0, limit)
    .map((dateKey) => ({
      dateKey,
      dayId: log[dateKey].dayId,
      completed: completedCount(log[dateKey]),
      logged: Object.keys(log[dateKey].entries).length
    }));
}

// Shape used by the My Fitness dashboard so training load can sit alongside
// the steps/sleep/VO2 rows pulled from the providers.
function logRecords(log) {
  return Object.keys(log)
    .sort()
    .reverse()
    .map((dateKey) => ({
      date: dateKey,
      steps: null,
      restingHeartRate: null,
      sleepHours: null,
      activeCalories: null,
      vo2Max: null,
      exercisesCompleted: completedCount(log[dateKey])
    }))
    .filter((record) => record.exercisesCompleted > 0);
}

const WorkoutLog = {
  WORKOUT_LOG_KEY,
  MAX_HISTORY_DAYS,
  LOG_FIELDS,
  RPE_FIELD,
  SET_TYPES,
  MAX_SETS,
  logFieldsFor,
  countedSets,
  exerciseKey,
  exerciseIdentity,
  validateLogValue,
  sanitizeEntry,
  loadLog,
  saveLog,
  emptyEntry,
  getEntry,
  updateEntry,
  clearSession,
  sessionProgress,
  formatPerformance,
  lastPerformance,
  computeStreak,
  recentSessions,
  logRecords
};

/* istanbul ignore next */
if (typeof window !== "undefined") {
  window.WorkoutLog = WorkoutLog;
}

/* istanbul ignore next */
if (typeof module !== "undefined") {
  module.exports = WorkoutLog;
}
})();
