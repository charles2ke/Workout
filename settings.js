// Settings page: edits the display preferences and weight unit that the other
// pages read back from localStorage, and exports, restores and imports data.
//
// Loaded as a plain <script> after the shared modules.

// Wrapped in an IIFE: these files are loaded as plain <script> tags, which share
// one global scope, so top-level declarations would otherwise collide.
(function () {

/* istanbul ignore next -- browser global in the page, require() under Jest */
const Common = (typeof window !== "undefined" && window.WorkoutCommon) || require("./common.js");

/* istanbul ignore next -- browser global in the page, require() under Jest */
const { loadLog, saveLog } = (typeof window !== "undefined" && window.WorkoutLog) || require("./workout-log.js");

/* istanbul ignore next -- browser global in the page, require() under Jest */
const { loadProgram, saveProgram } = (typeof window !== "undefined" && window.WorkoutProgram) || require("./program.js");

/* istanbul ignore next -- browser global in the page, require() under Jest */
const Backup = (typeof window !== "undefined" && window.WorkoutBackup) || require("./backup.js");

const { loadPrefs, savePrefs, loadUnit, saveUnit, saveTextFile, getLocalDateKey } = Common;

const notesToggle = document.getElementById("toggle-notes");
const difficultyToggle = document.getElementById("toggle-difficulty");
const animationToggle = document.getElementById("toggle-animation");
const statusDisplay = document.getElementById("settings-status");
const unitSelect = document.getElementById("unit-select");
const unitStatus = document.getElementById("unit-status");
const backupText = document.getElementById("backup-text");
const backupStatus = document.getElementById("backup-status");
const csvStatus = document.getElementById("csv-status");

function currentPrefs() {
  return {
    showNotes: notesToggle.checked,
    showDifficulty: difficultyToggle.checked,
    animate: animationToggle.checked
  };
}

function persistPrefs() {
  const saved = savePrefs(currentPrefs());
  statusDisplay.textContent = saved
    ? "Saved. The workout program page uses these settings."
    : "Could not save settings in this browser.";
  statusDisplay.className = `timer-status${saved ? " done" : " error"}`;
}

notesToggle.addEventListener("change", persistPrefs);
difficultyToggle.addEventListener("change", persistPrefs);
animationToggle.addEventListener("change", persistPrefs);

function setStatus(element, message, success) {
  element.textContent = message;
  element.className = `timer-status${success ? " done" : " error"}`;
}

unitSelect.addEventListener("change", () => {
  const saved = saveUnit(unitSelect.value);
  setStatus(unitStatus, saved ? `Saved. Weights are shown in ${unitSelect.value}.` : "Could not save settings in this browser.", saved);
});

// ===== Backup =====
document.getElementById("export-backup").addEventListener("click", async () => {
  const name = `workout-backup-${getLocalDateKey()}.json`;
  setStatus(backupStatus, await saveTextFile(name, "application/json", Backup.buildBackup()), true);
});

function restore(text) {
  const data = Backup.parseBackup(text);
  const sessions = Object.keys(data.workoutLog || {}).length;
  if (!window.confirm(`Replace the data on this device with this backup (${sessions} logged day(s))?`)) return "Nothing was changed.";
  Backup.restoreBackup(data);
  initSettings();
  return `Backup restored: ${sessions} logged day(s).`;
}

function runImport(status, action) {
  try {
    setStatus(status, action(), true);
  } catch (error) {
    setStatus(status, error.message, false);
  }
}

// Clearing the input lets the same file be chosen again after a failure.
function onFile(inputId, status, handler) {
  const input = document.getElementById(inputId);
  input.addEventListener("change", async () => {
    const [file] = input.files;
    if (!file) return;
    const text = await file.text().catch(() => null);
    input.value = "";
    runImport(status, () => {
      if (text === null) throw new Error("The file could not be read.");
      return handler(text);
    });
  });
}

onFile("import-backup", backupStatus, restore);
document.getElementById("restore-text").addEventListener("click", () => {
  runImport(backupStatus, () => restore(backupText.value));
});

// ===== CSV =====
document.getElementById("export-csv").addEventListener("click", async () => {
  const name = `workout-history-${getLocalDateKey()}.csv`;
  setStatus(csvStatus, await saveTextFile(name, "text/csv", Backup.buildCsv(loadLog(), loadProgram())), true);
});

onFile("import-csv", csvStatus, (text) => {
  const program = loadProgram();
  const result = Backup.importCsv(text, { log: loadLog(), program, unit: loadUnit() });
  if (!saveProgram(result.program) || !saveLog(result.log)) {
    saveProgram(program);
    throw new Error("The browser could not store the imported history. Nothing was imported.");
  }
  const parts = [`Imported ${result.imported} exercise entries.`];
  if (result.kept > 0) parts.push(`${result.kept} already logged and kept as they were.`);
  if (result.created > 0) parts.push(`${result.created} new custom exercise(s) created.`);
  if (result.skippedRows > 0) parts.push(`${result.skippedRows} row(s) skipped because they were not readable as sets.`);
  if (result.assumedUnit) parts.push(`The file does not state its unit, so weights were read as ${result.assumedUnit}.`);
  return parts.join(" ");
});

function initSettings() {
  unitSelect.value = loadUnit();
  const prefs = loadPrefs();
  notesToggle.checked = prefs.showNotes;
  difficultyToggle.checked = prefs.showDifficulty;
  animationToggle.checked = prefs.animate;
}

initSettings();

// ===== Test Exports =====
/* istanbul ignore next */
if (typeof module !== "undefined") {
  module.exports = { _test: { currentPrefs, persistPrefs, initSettings } };
}
})();
