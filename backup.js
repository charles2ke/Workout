// Export, import and backup of the user's own data. Everything here is pure
// apart from reading and writing localStorage; settings.js provides the UI.
//
// Loaded as a plain <script> after the shared modules; publishes `window.WorkoutBackup`.

// Wrapped in an IIFE: these files are loaded as plain <script> tags, which share
// one global scope, so top-level declarations would otherwise collide.
(function () {

/* istanbul ignore next -- browser global in the page, require() under Jest */
const { storage, shiftDateKey, toNumber, toDisplayWeight, toKilograms } = (typeof window !== "undefined" && window.WorkoutCommon) || require("./common.js");

/* istanbul ignore next -- browser global in the page, require() under Jest */
const { SET_TYPES, sanitizeEntry } = (typeof window !== "undefined" && window.WorkoutLog) || require("./workout-log.js");

/* istanbul ignore next -- browser global in the page, require() under Jest */
const { LIMITS, libraryFor, createCustomExercise, exerciseName } = (typeof window !== "undefined" && window.WorkoutProgram) || require("./program.js");

/* istanbul ignore next -- browser global in the page, require() under Jest */
const { dayIdFor } = (typeof window !== "undefined" && window.TrainingCore) || require("./training-core.js");

/* istanbul ignore next -- browser global in the page, require() under Jest */
const { splitCsvRows } = (typeof window !== "undefined" && window.FitnessCore) || require("./fitness-core.js");

// ===== JSON backup =====
const BACKUP_APP = "7-day-workout";
const BACKUP_VERSION = 1;

const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);

// The keys that make up "my data", each with the check a backup must pass. The
// provider sign-ins (fitnessAuthTokens, fitnessApiSettings) are left out on
// purpose: a backup file gets copied around and must not contain credentials.
const BACKUP_KEYS = {
  profile: isObject,
  workoutLog: isObject,
  prefs: isObject,
  units: (value) => value === "kg" || value === "lb",
  program: isObject,
  bodyMeasurements: isObject,
  timerSeconds: Number.isFinite,
  fitnessSources: (value) => isObject(value) && Object.values(value).every((source) =>
    isObject(source) && (source.records === undefined || (Array.isArray(source.records) && source.records.every(isObject)))
  )
};

function readBackupKeys() {
  const data = {};
  for (const key of Object.keys(BACKUP_KEYS)) {
    const value = storage.get(key, null);
    if (value !== null) data[key] = value;
  }
  return data;
}

function buildBackup(now = new Date()) {
  return JSON.stringify({ app: BACKUP_APP, version: BACKUP_VERSION, exportedAt: now.toISOString(), data: readBackupKeys() }, null, 2);
}

function parseBackup(text) {
  let backup;
  try {
    backup = JSON.parse(text);
  } catch {
    throw new Error("This is not a backup file: it is not valid JSON.");
  }
  if (!isObject(backup) || backup.app !== BACKUP_APP || !isObject(backup.data)) {
    throw new Error("This is not a backup made by this app.");
  }
  if (backup.version !== BACKUP_VERSION) {
    throw new Error("This backup was made by a different version of the app.");
  }

  const data = {};
  for (const [key, isValid] of Object.entries(BACKUP_KEYS)) {
    if (backup.data[key] === undefined) continue;
    if (!isValid(backup.data[key])) throw new Error(`The backup is damaged: "${key}" is not readable.`);
    data[key] = backup.data[key];
  }
  return data;
}

function writeBackupKeys(data) {
  return Object.keys(BACKUP_KEYS)
    .map((key) => (data[key] === undefined ? storage.remove(key) : storage.set(key, data[key])))
    .every(Boolean);
}

// Replaces the data on this device. When the browser refuses part of it (full
// storage), what was there before is put back.
function restoreBackup(data) {
  const before = readBackupKeys();
  if (writeBackupKeys(data)) return;
  writeBackupKeys({});
  writeBackupKeys(before);
  throw new Error("The browser could not store this backup. Your existing data was kept.");
}

// ===== CSV export =====
const CSV_HEADER = ["Date", "Exercise", "Exercise ID", "Done", "Set", "Set Type", "Sets", "Reps", "Weight (kg)", "Weight (lb)", "RPE"];

// Spreadsheets run cells starting with these characters as formulas; a leading
// apostrophe keeps an exercise name plain text.
const FORMULA_START = /^[=+\-@\t]/;

function csvCell(value) {
  const text = value === null || value === undefined ? "" : String(value);
  const safe = FORMULA_START.test(text) ? `'${text}` : text;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

function weightCells(weight) {
  return weight === null ? [null, null] : [weight, toDisplayWeight(weight, "lb")];
}

// One row per set where sets were logged individually, one row with totals
// otherwise, so importing the file recreates the entry as it was.
function buildCsv(log, program) {
  const rows = [CSV_HEADER];
  for (const dateKey of Object.keys(log).sort()) {
    for (const [key, entry] of Object.entries(log[dateKey].entries)) {
      const start = [dateKey, exerciseName(program, key), key, entry.done ? "yes" : "no"];
      if (entry.setList) {
        entry.setList.forEach((set, index) => {
          const { label } = SET_TYPES.find(({ id }) => id === set.type);
          rows.push([...start, index + 1, label, null, set.reps, ...weightCells(set.weight), set.rpe]);
        });
      } else {
        rows.push([...start, null, null, entry.sets, entry.reps, ...weightCells(entry.weight), null]);
      }
    }
  }
  // The byte-order mark makes Excel read the file as UTF-8.
  return `\uFEFF${rows.map((row) => row.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

// ===== CSV import =====
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

// "2025-03-28 17:29:00" (Strong, this app) or "28 Mar 2025, 17:29" (Hevy).
function parseCsvDate(raw) {
  const text = raw.trim();
  let dateKey = text.slice(0, 10);
  const named = text.match(/^(\d{1,2}) ([a-z]{3})[a-z]* (\d{4})/i);
  if (named) {
    const month = MONTHS.indexOf(named[2].toLowerCase()) + 1;
    dateKey = `${named[3]}-${String(month).padStart(2, "0")}-${named[1].padStart(2, "0")}`;
  }
  return /^\d{4}-\d{2}-\d{2}$/.test(dateKey) && shiftDateKey(dateKey, 0) === dateKey ? dateKey : null;
}

// Files from regions with decimal commas separate their columns by semicolons.
function parseCsvNumber(raw, delimiter) {
  return toNumber(delimiter === ";" ? raw.replace(",", ".") : raw.replace(/^(\d+),(\d{1,2})$/, "$1.$2"));
}

const SET_TYPE_ALIASES = {
  w: "warmup", warmup: "warmup",
  d: "drop", drop: "drop", dropset: "drop",
  f: "failure", failure: "failure", tofailure: "failure"
};

// Null means the row is not a set at all (Strong also exports rest timers and
// notes as rows).
function parseSetType(raw) {
  const text = raw.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (/^\d*$/.test(text) || text === "normal" || text === "working") return "working";
  return SET_TYPE_ALIASES[text] || null;
}

function findWeightColumn(headers, defaultUnit) {
  const index = headers.findIndex((header) => /^weight(?! unit)/.test(header));
  const name = index < 0 ? "" : headers[index];
  const headerUnit = /lb/.test(name) ? "lb" : /kg/.test(name) ? "kg" : null;
  return { index, unit: headerUnit || defaultUnit, stated: Boolean(headerUnit) };
}

// Reads this app's CSV as well as Strong and Hevy exports. Throws when the
// columns are not recognised.
function parseWorkoutCsv(text, defaultUnit) {
  const source = String(text).replace(/^\uFEFF/, "");
  const firstLine = source.split(/\r?\n/, 1)[0];
  const delimiter = firstLine.includes(";") && !firstLine.includes(",") ? ";" : ",";
  const [headerRow = [], ...rows] = splitCsvRows(source, delimiter);
  const headers = headerRow.map((header) => header.trim().toLowerCase());
  const columnOf = (...names) => headers.findIndex((header) => names.includes(header));

  const columns = {
    date: columnOf("date", "start_time"),
    name: columnOf("exercise", "exercise name", "exercise_title"),
    id: columnOf("exercise id"),
    done: columnOf("done"),
    set: columnOf("set"),
    type: columnOf("set type", "set_type", "set order"),
    sets: columnOf("sets"),
    reps: columnOf("reps"),
    rpe: columnOf("rpe"),
    weightUnit: columnOf("weight unit")
  };
  if (columns.date < 0 || columns.name < 0 || columns.reps < 0) {
    throw new Error("These columns are not recognised. Use a CSV exported by this app, Strong or Hevy.");
  }

  const weight = findWeightColumn(headers, defaultUnit);
  const parsed = { rows: [], skippedRows: 0, assumedUnit: null };
  for (const cells of rows) {
    const cell = (index) => cells[index] ?? "";
    const number = (index) => parseCsvNumber(cell(index), delimiter);
    const dateKey = parseCsvDate(cell(columns.date));
    const name = cell(columns.name).trim().replace(/^'(?=[=+\-@\t])/, "");
    const type = parseSetType(cell(columns.type));
    if (!dateKey || !name || !type) {
      parsed.skippedRows += 1;
      continue;
    }

    const statedUnit = cell(columns.weightUnit).toLowerCase();
    const rowUnit = statedUnit ? (statedUnit.startsWith("lb") ? "lb" : "kg") : weight.unit;
    const typedWeight = number(weight.index);
    if (typedWeight && !statedUnit && !weight.stated) parsed.assumedUnit = defaultUnit;

    const own = columns.id >= 0;
    parsed.rows.push({
      dateKey,
      name,
      id: cell(columns.id),
      done: own ? cell(columns.done).toLowerCase() === "yes" : true,
      // Only this app writes rows with totals instead of single sets.
      totals: own && cell(columns.set) === "",
      type,
      sets: number(columns.sets),
      reps: number(columns.reps),
      // Other apps write 0 for bodyweight exercises.
      weight: typedWeight === null || (!own && typedWeight === 0) ? null : toKilograms(typedWeight, rowUnit),
      rpe: number(columns.rpe)
    });
  }
  return parsed;
}

function buildEntry(rows) {
  const [{ done, totals, sets, reps, weight }] = rows;
  if (totals) return sanitizeEntry({ done, sets, reps, weight });
  const setList = rows.filter((row) => row.reps !== null || row.weight !== null);
  return sanitizeEntry({ done, setList });
}

// Merges a CSV into the log without touching what is already there: an exercise
// logged on a day keeps its entry. Unknown exercises become custom ones.
function importCsv(text, { log, program, unit }) {
  const { rows, skippedRows, assumedUnit } = parseWorkoutCsv(text, unit);
  const result = { log: { ...log }, program, imported: 0, kept: 0, created: 0, skippedRows, assumedUnit };

  const groups = new Map();
  for (const row of rows) {
    const name = row.name.slice(0, LIMITS.name).trim();
    const library = libraryFor(result.program);
    let exercise = library.find(({ id }) => id === row.id && !id.startsWith("custom-"))
      || library.find((candidate) => candidate.name.toLowerCase() === name.toLowerCase());
    if (!exercise) {
      ({ program: result.program, exercise } = createCustomExercise(result.program, { name }));
      result.created += 1;
    }
    const groupKey = `${row.dateKey} ${exercise.id}`;
    if (!groups.has(groupKey)) groups.set(groupKey, { dateKey: row.dateKey, key: exercise.id, rows: [] });
    groups.get(groupKey).rows.push(row);
  }

  for (const { dateKey, key, rows: entryRows } of groups.values()) {
    const session = result.log[dateKey] || { dayId: dayIdFor(dateKey), entries: {} };
    const entry = buildEntry(entryRows);
    if (session.entries[key]) {
      result.kept += 1;
    } else if (entry) {
      result.log[dateKey] = { ...session, entries: { ...session.entries, [key]: entry } };
      result.imported += 1;
    }
  }
  return result;
}

const WorkoutBackup = { buildBackup, parseBackup, restoreBackup, buildCsv, importCsv };

/* istanbul ignore next */
if (typeof window !== "undefined") {
  window.WorkoutBackup = WorkoutBackup;
}

/* istanbul ignore next */
if (typeof module !== "undefined") {
  module.exports = WorkoutBackup;
}
})();
