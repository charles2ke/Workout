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
const { SET_TYPES, LOG_FIELDS, MAX_SETS, validateLogValue, sanitizeEntry } = (typeof window !== "undefined" && window.WorkoutLog) || require("./workout-log.js");

/* istanbul ignore next -- browser global in the page, require() under Jest */
const { LIMITS, MUSCLES, EQUIPMENT, GROUPS, libraryFor, findExercise, createCustomExercise, exerciseName } = (typeof window !== "undefined" && window.WorkoutProgram) || require("./program.js");

/* istanbul ignore next -- browser global in the page, require() under Jest */
const { dayIdFor } = (typeof window !== "undefined" && window.TrainingCore) || require("./training-core.js");

/* istanbul ignore next -- browser global in the page, require() under Jest */
const { splitCsvRows } = (typeof window !== "undefined" && window.FitnessCore) || require("./fitness-core.js");

// ===== JSON backup =====
const BACKUP_APP = "7-day-workout";
const BACKUP_VERSION = 1;

const isObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value);
const isDateKey = (value) => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && shiftDateKey(value, 0) === value;

function validWorkoutLog(value) {
  if (!isObject(value)) return false;
  return Object.entries(value).every(([dateKey, session]) => {
    if (!isDateKey(dateKey) || !isObject(session) || !isObject(session.entries)) return false;
    if (session.dayId !== undefined && typeof session.dayId !== "string") return false;
    const entries = Object.entries(session.entries);
    if (entries.length === 0) return false;
    return entries.every(([key, entry]) =>
      typeof key === "string" && key !== "" && validWorkoutEntry(entry)
    );
  });
}

function validStoredWeight(value) {
  if (value === null || value === undefined || value === "") return true;
  if (typeof value !== "number" && typeof value !== "string") return false;
  const number = toNumber(value);
  const { min, max } = LOG_FIELDS.find(({ field }) => field === "weight");
  return number !== null && number >= min && number <= max;
}

function validStoredLogValue(field, value) {
  if (value !== null && value !== undefined && typeof value !== "number" && typeof value !== "string") return false;
  return validateLogValue(field, value).valid;
}

function validWorkoutEntry(entry) {
  if (!isObject(entry)) return false;
  if (entry.done !== undefined && typeof entry.done !== "boolean") return false;
  if (!validStoredLogValue("sets", entry.sets) ||
      !validStoredLogValue("reps", entry.reps) ||
      !validStoredWeight(entry.weight) ||
      !validStoredLogValue("rpe", entry.rpe)) return false;

  if (entry.setList !== undefined) {
    if (!Array.isArray(entry.setList) || entry.setList.length > MAX_SETS) return false;
    for (const set of entry.setList) {
      if (!isObject(set) ||
          !SET_TYPES.some(({ id }) => id === set.type) ||
          !validStoredLogValue("reps", set.reps) ||
          !validStoredWeight(set.weight) ||
          !validStoredLogValue("rpe", set.rpe)) return false;
    }
  }
  return sanitizeEntry(entry) !== null;
}

function validProgram(value) {
  if (!isObject(value) || !isObject(value.days) || !Array.isArray(value.customExercises)) return false;
  const validCustomId = (id) => typeof id === "string" && id.startsWith("custom-") &&
    id.trim() === id && id.length <= 100;
  if (value.retiredCustomExerciseIds !== undefined &&
      (!Array.isArray(value.retiredCustomExerciseIds) ||
       value.retiredCustomExerciseIds.some((id) =>
         !validCustomId(id)
       ))) return false;
  const customIds = new Set();
  if (!value.customExercises.every((exercise) => {
    if (!isObject(exercise) ||
        !validCustomId(exercise.id) ||
        typeof exercise.name !== "string" || exercise.name.trim() === "" ||
        customIds.has(exercise.id)) return false;
    if (exercise.name.length > LIMITS.name) return false;
    for (const field of ["muscle", "equipment", "target", "difficulty", "illustration", "notes"]) {
      if (exercise[field] !== undefined && typeof exercise[field] !== "string") return false;
    }
    if (exercise.muscle !== undefined && exercise.muscle !== "" && !MUSCLES.includes(exercise.muscle)) return false;
    if (exercise.equipment !== undefined && !EQUIPMENT.includes(exercise.equipment)) return false;
    if (exercise.target !== undefined && (!exercise.target.trim() || exercise.target.length > LIMITS.target)) return false;
    if (exercise.notes !== undefined && exercise.notes.length > LIMITS.notes) return false;
    if (exercise.rounds !== undefined &&
        (!Number.isInteger(exercise.rounds) || exercise.rounds < LIMITS.rounds.min || exercise.rounds > LIMITS.rounds.max)) return false;
    if (exercise.restSeconds !== undefined &&
        (!Number.isInteger(exercise.restSeconds) || exercise.restSeconds < LIMITS.restSeconds.min || exercise.restSeconds > LIMITS.restSeconds.max)) return false;
    if (exercise.custom !== undefined && typeof exercise.custom !== "boolean") return false;
    if (exercise.csvIdentity !== undefined &&
        (typeof exercise.csvIdentity !== "string" || !exercise.csvIdentity ||
         exercise.csvIdentity.trim() !== exercise.csvIdentity || exercise.csvIdentity.length > 256)) return false;
    customIds.add(exercise.id);
    return true;
  })) return false;
  const retired = new Set(value.retiredCustomExerciseIds || []);
  if ([...customIds].some((id) => retired.has(id))) return false;

  const dayIds = new Set(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);
  if (!Object.entries(value.days).every(([dayId, items]) => {
    if (!dayIds.has(dayId) || !Array.isArray(items)) return false;
    const seen = new Set();
    return items.every((item) => {
      if (!isObject(item) || typeof item.id !== "string" ||
          !findExercise(value, item.id) ||
          seen.has(item.id)) return false;
      seen.add(item.id);
      if (item.rounds !== undefined &&
          (!Number.isInteger(item.rounds) || item.rounds < LIMITS.rounds.min || item.rounds > LIMITS.rounds.max)) return false;
      if (item.restSeconds !== undefined &&
          (!Number.isInteger(item.restSeconds) || item.restSeconds < LIMITS.restSeconds.min || item.restSeconds > LIMITS.restSeconds.max)) return false;
      if (item.target !== undefined &&
          (typeof item.target !== "string" || !item.target.trim() || item.target.length > LIMITS.target)) return false;
      if (item.group !== undefined && item.group !== "" && !GROUPS.includes(item.group)) return false;
      return true;
    });
  })) return false;

  return true;
}

function validMeasurements(value) {
  if (!isObject(value)) return false;
  return Object.entries(value).every(([dateKey, measurement]) => {
    if (!isDateKey(dateKey) || !isObject(measurement)) return false;
    const validField = (field, min, max) => {
      const value = measurement[field];
      if (value === null || value === undefined) return true;
      return typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;
    };
    const weightValid = validField("weight", 1, 500);
    const bodyFatValid = validField("bodyFat", 1, 75);
    const hasWeight = typeof measurement.weight === "number";
    const hasBodyFat = typeof measurement.bodyFat === "number";
    return weightValid && bodyFatValid && (hasWeight || hasBodyFat);
  });
}

// The keys that make up "my data", each with the check a backup must pass. The
// provider sign-ins (fitnessAuthTokens, fitnessApiSettings) are left out on
// purpose: a backup file gets copied around and must not contain credentials.
const BACKUP_KEYS = {
  profile: isObject,
  workoutLog: validWorkoutLog,
  prefs: isObject,
  units: (value) => value === "kg" || value === "lb",
  program: validProgram,
  bodyMeasurements: validMeasurements,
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
  const successful = [];
  for (const key of Object.keys(BACKUP_KEYS)) {
    const ok = data[key] === undefined ? storage.remove(key) : storage.set(key, data[key]);
    if (!ok) return successful;
    successful.push(key);
  }
  return null;
}

// Replaces the data on this device. When the browser refuses part of it (full
// storage), what was there before is put back.
function restoreBackup(data) {
  const before = readBackupKeys();
  const successful = writeBackupKeys(data);
  if (successful === null) return;

  let rollbackFailed = false;
  for (const key of successful.reverse()) {
    const ok = before[key] === undefined ? storage.remove(key) : storage.set(key, before[key]);
    if (!ok) rollbackFailed = true;
  }
  if (rollbackFailed) {
    throw new Error("The browser could not store this backup, and your existing data could not be fully restored.");
  }
  throw new Error("The browser could not store this backup. Your existing data was kept.");
}

// ===== CSV export =====
const CSV_HEADER = ["Date", "Program Day", "Exercise", "Exercise ID", "Done", "Set", "Set Type", "Sets", "Reps", "Weight (kg)", "Weight (lb)", "RPE"];
const PROGRAM_DAY_IDS = new Set(["mon", "tue", "wed", "thu", "fri", "sat", "sun"]);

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
      const sessionDay = log[dateKey].dayId;
      const programDay = PROGRAM_DAY_IDS.has(sessionDay) ? sessionDay : dayIdFor(dateKey);
      const start = [dateKey, programDay, exerciseName(program, key), key, entry.done ? "yes" : "no"];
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
    programDay: columnOf("program day", "session day", "day id"),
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
  const parsed = {
    rows: [],
    skippedRows: 0,
    assumedUnit: null,
    hasProgramDay: columns.id >= 0 && columns.programDay >= 0
  };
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
      programDay: columns.programDay >= 0 ? cell(columns.programDay).trim().toLowerCase() : "",
      name,
      id: cell(columns.id),
      own,
      done: own ? cell(columns.done).toLowerCase() === "yes" : true,
      // Only this app writes rows with totals instead of single sets.
      totals: own && cell(columns.set) === "",
      set: own ? number(columns.set) : null,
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
  const setList = rows.filter((row) =>
    row.reps !== null || row.weight !== null || row.rpe !== null ||
    (row.own && row.set !== null)
  )
    .map((row) => ({
      type: row.type,
      reps: row.reps,
      weight: row.weight,
      rpe: row.rpe
    }));
  return sanitizeEntry({ done, setList });
}

// Merges a CSV into the log without touching what is already there: an exercise
// logged on a day keeps its entry. Unknown exercises become custom ones.
function importCsv(text, { log, program, unit }) {
  const { rows, skippedRows, assumedUnit, hasProgramDay } = parseWorkoutCsv(text, unit);
  const result = { log: { ...log }, program, imported: 0, kept: 0, created: 0, skippedRows, assumedUnit };

  const groups = new Map();
  const resolved = new Map();
  const programDaysByDate = new Map();
  for (const row of rows) {
    if (!row.own) continue;
    if (!programDaysByDate.has(row.dateKey)) programDaysByDate.set(row.dateKey, { ids: new Set(), invalid: false, rows: 0 });
    const programDay = programDaysByDate.get(row.dateKey);
    programDay.rows += 1;
    if (PROGRAM_DAY_IDS.has(row.programDay)) programDay.ids.add(row.programDay);
    else programDay.invalid = true;
  }
  const invalidNewSessionDates = new Set();
  if (hasProgramDay) {
    for (const [dateKey, programDay] of programDaysByDate) {
      if (!result.log[dateKey] && (programDay.invalid || programDay.ids.size !== 1)) {
        invalidNewSessionDates.add(dateKey);
        result.skippedRows += programDay.rows;
      }
    }
  }
  const importedCustomIds = new Set(rows
    .map(({ id }) => id)
    .filter((id) => id.startsWith("custom-") && id.trim() === id && id.length <= 100));
  for (const row of rows) {
    if (invalidNewSessionDates.has(row.dateKey)) continue;
    const name = row.name.slice(0, LIMITS.name).trim();
    if (row.own && (row.id.trim() !== row.id || row.id.length > 100)) {
      result.skippedRows += 1;
      continue;
    }
    const library = libraryFor(result.program);
    const resolutionKey = `${row.id}\u0000${name.toLowerCase()}`;
    let exercise = resolved.get(resolutionKey);
    if (exercise) {
      const groupKey = `${row.dateKey} ${exercise.id}`;
      if (!groups.has(groupKey)) groups.set(groupKey, { dateKey: row.dateKey, key: exercise.id, rows: [] });
      groups.get(groupKey).rows.push(row);
      continue;
    }
    if (row.id) {
      const exact = library.find(({ id }) => id === row.id);
      if (exact && (!exact.id.startsWith("custom-") || exact.name.toLowerCase() === name.toLowerCase())) {
        exercise = exact;
      } else {
        exercise = library.find((candidate) => candidate.csvIdentity === resolutionKey);
      }
    } else {
      exercise = library.find((candidate) =>
        (row.own ? !candidate.id.startsWith("custom-") : true) &&
        candidate.name.toLowerCase() === name.toLowerCase()
      );
    }
    if (!exercise) {
      const ownCustomId = row.id && row.id.startsWith("custom-");
      const reserved = Array.isArray(result.program.retiredCustomExerciseIds)
        ? result.program.retiredCustomExerciseIds
        : [];
      const canReuseId = ownCustomId &&
        !library.some(({ id }) => id === row.id) &&
        !reserved.includes(row.id);
      const generationReservations = [...new Set([...reserved, ...importedCustomIds])];
      const generated = createCustomExercise({
        ...result.program,
        retiredCustomExerciseIds: generationReservations
      }, { name });
      result.program = {
        ...generated.program,
        retiredCustomExerciseIds: reserved
      };
      exercise = generated.exercise;
      if (canReuseId) {
        const generatedId = exercise.id;
        result.program = {
          ...result.program,
          customExercises: result.program.customExercises.map((custom) =>
            custom.id === generatedId ? { ...custom, id: row.id } : custom
          )
        };
        exercise = { ...exercise, id: row.id };
      } else if (row.id) {
        exercise = { ...exercise, csvIdentity: resolutionKey };
        result.program = {
          ...result.program,
          customExercises: result.program.customExercises.map((custom) => custom.id === exercise.id ? exercise : custom)
        };
      }
      result.created += 1;
    }
    resolved.set(resolutionKey, exercise);
    const groupKey = `${row.dateKey} ${exercise.id}`;
    if (!groups.has(groupKey)) groups.set(groupKey, { dateKey: row.dateKey, key: exercise.id, rows: [] });
    groups.get(groupKey).rows.push(row);
  }

  for (const { dateKey, key, rows: entryRows } of groups.values()) {
    const existing = result.log[dateKey];
    let session = existing;
    if (!session) {
      const programDays = programDaysByDate.get(dateKey);
      if (hasProgramDay) {
        session = { dayId: [...programDays.ids][0], entries: {} };
      } else {
        session = { dayId: dayIdFor(dateKey), entries: {} };
      }
    }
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
