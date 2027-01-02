"use strict";

const fs = require("fs");
const path = require("path");

// ---------------------------------------------------------------------------
// DOM bootstrap — the settings page body (scripts are not executed by JSDOM
// when inserted via innerHTML) so settings.js finds its controls on load.
// ---------------------------------------------------------------------------
const htmlContent = fs.readFileSync(path.join(__dirname, "settings.html"), "utf8");
const bodyMatch = htmlContent.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
const domBody = bodyMatch ? bodyMatch[1] : "";

const dispatchChange = (el) => el.dispatchEvent(new Event("change", { bubbles: true }));

function resetAndLoad(storageData) {
  jest.resetModules();
  localStorage.clear();
  if (storageData) {
    Object.entries(storageData).forEach(([key, value]) =>
      localStorage.setItem(key, JSON.stringify(value))
    );
  }
  document.body.innerHTML = domBody;
  return require("./settings.js");
}

const toggles = () => ({
  notes: document.getElementById("toggle-notes"),
  difficulty: document.getElementById("toggle-difficulty"),
  animation: document.getElementById("toggle-animation"),
  status: document.getElementById("settings-status")
});

describe("settings.js", () => {
  test("every toggle starts checked when nothing is saved", () => {
    resetAndLoad();
    const { notes, difficulty, animation } = toggles();
    expect(notes.checked).toBe(true);
    expect(difficulty.checked).toBe(true);
    expect(animation.checked).toBe(true);
  });

  test("saved preferences populate the toggles", () => {
    resetAndLoad({ prefs: { showNotes: false, showDifficulty: true, animate: false } });
    const { notes, difficulty, animation } = toggles();
    expect(notes.checked).toBe(false);
    expect(difficulty.checked).toBe(true);
    expect(animation.checked).toBe(false);
  });

  test("changing a toggle persists every preference and confirms the save", () => {
    resetAndLoad();
    const { notes, animation, status } = toggles();

    notes.checked = false;
    dispatchChange(notes);
    expect(JSON.parse(localStorage.getItem("prefs"))).toEqual({
      showNotes: false,
      showDifficulty: true,
      animate: true
    });
    expect(status.textContent).toContain("Saved");
    expect(status.className).toBe("timer-status done");

    animation.checked = false;
    dispatchChange(animation);
    expect(JSON.parse(localStorage.getItem("prefs")).animate).toBe(false);
  });

  test("the difficulty toggle is wired up too", () => {
    resetAndLoad();
    const { difficulty } = toggles();
    difficulty.checked = false;
    dispatchChange(difficulty);
    expect(JSON.parse(localStorage.getItem("prefs")).showDifficulty).toBe(false);
  });

  test("a storage failure is reported instead of silently dropped", () => {
    resetAndLoad();
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error("quota");
    };
    try {
      const { notes, status } = toggles();
      notes.checked = false;
      dispatchChange(notes);
      expect(status.textContent).toContain("Could not save");
      expect(status.className).toBe("timer-status error");
    } finally {
      Storage.prototype.setItem = original;
    }
  });

  describe("units, backup and CSV", () => {
    const byId = (id) => document.getElementById(id);
    const settle = () => new Promise((resolve) => setTimeout(resolve));
    const stored = (key) => JSON.parse(localStorage.getItem(key));
    const LOG = { "2026-09-01": { dayId: "tue", entries: { plank: { done: true, sets: 3, reps: 5, weight: null } } } };
    let saved;

    async function choose(id, text) {
      const file = { text: text === null ? () => Promise.reject(new Error("gone")) : () => Promise.resolve(text) };
      Object.defineProperty(byId(id), "files", { value: file ? [file] : [], configurable: true });
      dispatchChange(byId(id));
      await settle();
    }

    beforeEach(() => {
      saved = [];
      window.confirm = jest.fn(() => true);
      URL.revokeObjectURL = jest.fn();
      URL.createObjectURL = jest.fn((blob) => { saved.push(blob); return "blob:x"; });
      jest.spyOn(window.HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
    });
    afterEach(() => jest.restoreAllMocks());

    test("the unit is saved, and a failure is reported", () => {
      resetAndLoad({ units: "lb" });
      expect(byId("unit-select").value).toBe("lb");
      byId("unit-select").value = "kg";
      dispatchChange(byId("unit-select"));
      expect(stored("units")).toBe("kg");
      expect(byId("unit-status").textContent).toContain("shown in kg");
      jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
      dispatchChange(byId("unit-select"));
      expect(byId("unit-status").textContent).toContain("Could not save");
    });

    test("both exports start a download", async () => {
      resetAndLoad({ workoutLog: LOG });
      byId("export-backup").click();
      byId("export-csv").click();
      await settle();
      expect(byId("backup-status").textContent).toMatch(/workout-backup-.*\.json/);
      expect(byId("csv-status").textContent).toMatch(/workout-history-.*\.csv/);
      expect(saved.map(({ type }) => type)).toEqual(["application/json", "text/csv"]);
    });

    test("a backup is restored from a file only after confirmation", async () => {
      const text = JSON.stringify({ app: "7-day-workout", version: 1, data: { workoutLog: LOG, units: "lb", prefs: { showNotes: false } } });
      resetAndLoad();
      window.confirm.mockReturnValueOnce(false);
      await choose("import-backup", text);
      expect(byId("backup-status").textContent).toBe("Nothing was changed.");
      expect(localStorage).toHaveLength(0);
      await choose("import-backup", text);
      expect(stored("workoutLog")).toEqual(LOG);
      expect(byId("unit-select").value).toBe("lb");
      expect(toggles().notes.checked).toBe(false);
      expect(byId("backup-status").textContent).toBe("Backup restored: 1 logged day(s).");
    });

    test("pasted backups work, and bad ones explain themselves", () => {
      resetAndLoad();
      byId("restore-text").click();
      expect(byId("backup-status").textContent).toContain("not valid JSON");
      byId("backup-text").value = JSON.stringify({ app: "7-day-workout", version: 1, data: {} });
      byId("restore-text").click();
      expect(byId("backup-status").textContent).toBe("Backup restored: 0 logged day(s).");
    });

    test("no file and an unreadable file are handled", async () => {
      resetAndLoad();
      dispatchChange(byId("import-csv"));
      await settle();
      expect(byId("csv-status").textContent).toBe("");
      await choose("import-csv", null);
      expect(byId("csv-status").textContent).toBe("The file could not be read.");
    });

    test("a CSV import merges and reports everything it did", async () => {
      resetAndLoad({ workoutLog: LOG });
      await choose("import-csv", "Date,Exercise,Weight,Reps\n2026-09-01,Plank,,9\n2026-09-02,Sled Push,50,5\nbad,Plank,1,1\n");
      expect(byId("csv-status").textContent).toBe(
        "Imported 1 exercise entries. 1 already logged and kept as they were. 1 new custom exercise(s) created. 1 row(s) skipped because they were not readable as sets. The file does not state its unit, so weights were read as kg."
      );
      expect(stored("workoutLog")["2026-09-02"].entries["custom-sled-push"]).toBeDefined();
      await choose("import-csv", "Date,Exercise,Weight (kg),Reps\n2026-09-03,Plank,,9\n");
      expect(byId("csv-status").textContent).toBe("Imported 1 exercise entries.");
    });

    test("a CSV import that does not fit leaves everything as it was", async () => {
      resetAndLoad({ workoutLog: LOG });
      const setItem = Storage.prototype.setItem;
      jest.spyOn(Storage.prototype, "setItem").mockImplementation(function (key, value) {
        if (key === "workoutLog") throw new Error("quota");
        setItem.call(this, key, value);
      });
      await choose("import-csv", "Date,Exercise,Reps\n2026-09-02,Sled Push,5\n");
      expect(byId("csv-status").textContent).toContain("Nothing was imported");
      expect(stored("workoutLog")).toEqual(LOG);
      expect(stored("program").customExercises).toEqual([]);
    });
  });
});
