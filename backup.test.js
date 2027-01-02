"use strict";

const { buildBackup, parseBackup, restoreBackup, buildCsv, importCsv } = require("./backup.js");

const NO_PROGRAM = { days: {}, customExercises: [] };
const importInto = (text, options = {}) => importCsv(text, { log: {}, program: NO_PROGRAM, unit: "kg", ...options });
const set = (type, reps, weight, rpe = null) => ({ type, reps, weight, rpe });

const DATA = {
  profile: { name: "Asha", weight: "62" },
  workoutLog: { "2026-09-01": { dayId: "tue", entries: { "goblet-squats": { done: true, sets: 3, reps: 8, weight: 20.412 } } } },
  prefs: { showNotes: false },
  units: "lb",
  program: { days: {}, customExercises: [] },
  bodyMeasurements: { "2026-09-01": { weight: 62, bodyFat: null } },
  timerSeconds: 60,
  fitnessSources: { google: { connected: true, records: [{ date: "2026-09-01" }] }, garmin: {} }
};

function store(data) {
  localStorage.clear();
  for (const [key, value] of Object.entries(data)) localStorage.setItem(key, JSON.stringify(value));
}
const stored = () => Object.fromEntries(Object.keys(localStorage).map((key) => [key, JSON.parse(localStorage.getItem(key))]));

describe("JSON backup", () => {
  afterEach(() => jest.restoreAllMocks());

  test("round-trips all own data and leaves credentials out", () => {
    store({ ...DATA, fitnessAuthTokens: { google: "token" }, fitnessApiSettings: { garmin: { clientSecret: "s" } } });
    const text = buildBackup(new Date("2026-09-02T00:00:00Z"));
    expect(text).not.toMatch(/token|clientSecret/i);
    expect(JSON.parse(text).exportedAt).toBe("2026-09-02T00:00:00.000Z");
    store({});
    restoreBackup(parseBackup(text));
    expect(stored()).toEqual(DATA);
  });

  test("restoring removes data the backup does not have but keeps sign-ins", () => {
    store({ ...DATA, fitnessAuthTokens: { google: "token" } });
    const { data } = JSON.parse(buildBackup());
    expect(data).toEqual(DATA);
    restoreBackup({ units: "kg" });
    expect(stored()).toEqual({ units: "kg", fitnessAuthTokens: { google: "token" } });
  });

  test.each([
    ["not json", "not valid JSON"],
    ["[]", "not a backup made by this app"],
    [JSON.stringify({ app: "other", data: {} }), "not a backup made by this app"],
    [JSON.stringify({ app: "7-day-workout", version: 1 }), "not a backup made by this app"],
    [JSON.stringify({ app: "7-day-workout", version: 2, data: {} }), "different version"],
    [JSON.stringify({ app: "7-day-workout", version: 1, data: { workoutLog: [] } }), '"workoutLog" is not readable'],
    [JSON.stringify({ app: "7-day-workout", version: 1, data: { units: "stone" } }), '"units"'],
    [JSON.stringify({ app: "7-day-workout", version: 1, data: { fitnessSources: { google: { records: [null] } } } }), '"fitnessSources"']
  ])("rejects %s", (text, message) => {
    expect(() => parseBackup(text)).toThrow(message);
  });

  test("puts the existing data back when storing fails half-way", () => {
    store(DATA);
    const setItem = Storage.prototype.setItem;
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(function (key, value) {
      if (value.includes("too big")) throw new Error("quota");
      setItem.call(this, key, value);
    });
    expect(() => restoreBackup({ units: "kg", program: { note: "too big" } })).toThrow("existing data was kept");
    expect(stored()).toEqual(DATA);
  });

  test("rolls back in reverse order when quota depends on the total stored size", () => {
    const before = {
      profile: { name: "x".repeat(100) },
      workoutLog: { note: "old" },
      prefs: { showNotes: true }
    };
    store(before);
    const setItem = Storage.prototype.setItem;
    const size = () => Object.keys(localStorage).reduce((total, key) =>
      total + key.length + localStorage.getItem(key).length, 0);
    const quota = size();
    const writes = [];
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(function (key, value) {
      writes.push(key);
      if (key === "prefs") throw new Error("quota");
      const current = this.getItem(key);
      const nextSize = size() - (current === null ? 0 : key.length + current.length) + key.length + value.length;
      if (nextSize > quota) throw new Error("quota");
      setItem.call(this, key, value);
    });

    expect(() => restoreBackup({
      profile: { name: "x" },
      workoutLog: { note: "y".repeat(60) },
      prefs: { showNotes: false }
    })).toThrow("existing data was kept");
    expect(stored()).toEqual(before);
    expect(writes).toEqual(["profile", "workoutLog", "prefs", "workoutLog", "profile"]);
  });

  test("rejects damaged nested workout and measurement data", () => {
    const damagedLog = JSON.stringify({
      app: "7-day-workout", version: 1,
      data: { workoutLog: { "2026-09-01": { entries: { plank: { done: true, setList: [{ type: "working", reps: 1000 }] } } } } }
    });
    expect(() => parseBackup(damagedLog)).toThrow('"workoutLog"');

    const damagedMeasurement = JSON.stringify({
      app: "7-day-workout", version: 1,
      data: { bodyMeasurements: { "2026-09-01": { weight: 501, bodyFat: null } } }
    });
    expect(() => parseBackup(damagedMeasurement)).toThrow('"bodyMeasurements"');
  });

  test("validates nested workout entries and program fields", () => {
    const invalidLogs = [
      { "2026-09-01": null },
      { "2026-09-01": { entries: { plank: null } } },
      { "2026-09-01": { entries: null } },
      { "2026-09-01": { entries: {} } },
      { "2026-09-01": { dayId: 3, entries: { plank: { done: true, reps: 5 } } } },
      { "2026-09-01": { entries: { plank: { done: "yes", reps: 5 } } } },
      { "2026-09-01": { entries: { plank: { reps: 5, rpe: 8.3 } } } },
      { "2026-09-01": { entries: { plank: { done: true, weight: true } } } },
      { "2026-09-01": { entries: { plank: { done: true, reps: [] } } } },
      { "2026-09-01": { entries: { plank: { done: true, setList: [{ type: "working", rpe: 8.5000000001 }] } } } },
      { "2026-09-01": { entries: { plank: { done: true, setList: "bad" } } } },
      { "2026-09-01": { entries: { plank: { done: true, setList: [{ type: "unknown", reps: 5 }] } } } }
    ];
    for (const workoutLog of invalidLogs) {
      const text = JSON.stringify({ app: "7-day-workout", version: 1, data: { workoutLog } });
      expect(() => parseBackup(text)).toThrow('"workoutLog"');
    }

    const invalidPrograms = [
      null,
      { days: null, customExercises: [] },
      { days: {}, customExercises: null },
      { days: {}, customExercises: [], retiredCustomExerciseIds: ["foreign"] },
      { days: {}, customExercises: [null] },
      { days: {}, customExercises: [{ id: "x", name: "X" }] },
      { days: {}, customExercises: [{ id: "custom-x ", name: "X" }] },
      { days: {}, customExercises: [{ id: `custom-${"x".repeat(94)}`, name: "X" }] },
      { days: {}, customExercises: [{ id: "custom-x", name: "" }] },
      { days: {}, customExercises: [{ id: "custom-x", name: "X".repeat(61) }] },
      { days: {}, customExercises: [{ id: "custom-x", name: "X" }, { id: "custom-x", name: "Y" }] },
      { days: {}, customExercises: [{ id: "custom-x", name: "X", muscle: 1 }] },
      { days: {}, customExercises: [{ id: "custom-x", name: "X", muscle: "invalid" }] },
      { days: {}, customExercises: [{ id: "custom-x", name: "X", equipment: "invalid" }] },
      { days: {}, customExercises: [{ id: "custom-x", name: "X", target: " " }] },
      { days: {}, customExercises: [{ id: "custom-x", name: "X", target: "x".repeat(61) }] },
      { days: {}, customExercises: [{ id: "custom-x", name: "X", notes: "n".repeat(201) }] },
      { days: {}, customExercises: [{ id: "custom-x", name: "X", rounds: 21 }] },
      { days: {}, customExercises: [{ id: "custom-x", name: "X", restSeconds: 4 }] },
      { days: {}, customExercises: [{ id: "custom-x", name: "X", custom: "yes" }] },
      { days: {}, customExercises: [{ id: "custom-x", name: "X" }], retiredCustomExerciseIds: ["custom-x"] },
      { days: { nope: [] }, customExercises: [] },
      { days: { mon: [{ id: "missing" }] }, customExercises: [] },
      { days: { mon: [{ id: "bench-press-push-ups" }, { id: "bench-press-push-ups" }] }, customExercises: [] },
      { days: { mon: [{ id: "bench-press-push-ups", rounds: 0 }] }, customExercises: [] },
      { days: { mon: [{ id: "bench-press-push-ups", restSeconds: 901 }] }, customExercises: [] },
      { days: { mon: [{ id: "bench-press-push-ups", target: 12 }] }, customExercises: [] },
      { days: { mon: [{ id: "bench-press-push-ups", target: "" }] }, customExercises: [] },
      { days: { mon: [{ id: "bench-press-push-ups", group: 1 }] }, customExercises: [] }
    ];
    for (const program of invalidPrograms) {
      const text = JSON.stringify({ app: "7-day-workout", version: 1, data: { program } });
      expect(() => parseBackup(text)).toThrow('"program"');
    }

    const validProgram = {
      days: { mon: [{ id: "bench-press-push-ups", rounds: 3, restSeconds: 90, target: "8–12 Reps", group: "A" }] },
      customExercises: [{
        id: "custom-x", name: "X", muscle: "chest", equipment: "other",
        target: "8–12 Reps", rounds: 3, restSeconds: 90,
        difficulty: "Custom", illustration: "custom", notes: "", custom: true
      }],
      retiredCustomExerciseIds: ["custom-deleted"]
    };
    const validText = JSON.stringify({
      app: "7-day-workout", version: 1,
      data: {
        program: validProgram,
        workoutLog: { "2026-09-01": { dayId: "tue", entries: {
          "custom-x": { done: true, setList: [{ type: "working", reps: 8, weight: 60, rpe: 8.5 }] }
        } } }
      }
    });
    expect(parseBackup(validText).program).toEqual(validProgram);
  });

  test("restoring preserves a retired custom exercise reservation", () => {
    const program = {
      days: {},
      customExercises: [{ id: "custom-a", name: "A" }],
      retiredCustomExerciseIds: ["custom-deleted"]
    };
    store({ program });
    restoreBackup({ program });
    expect(stored().program).toEqual(program);
  });

  test("reports when rollback of a successful write fails", () => {
    store(DATA);
    const setItem = Storage.prototype.setItem;
    let failProgram = false;
    let failRollback = false;
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(function (key, value) {
      if (key === "program" && value.includes("too big")) {
        failProgram = true;
        throw new Error("quota");
      }
      if (failProgram && key === "profile") {
        failRollback = true;
        throw new Error("rollback quota");
      }
      setItem.call(this, key, value);
    });
    expect(() => restoreBackup({ profile: { name: "New" }, units: "kg", program: { note: "too big" } }))
      .toThrow("could not be fully restored");
    expect(failRollback).toBe(true);
  });

  test("rolls back added keys without touching keys after the failed write", () => {
    store({ units: "lb", bodyMeasurements: DATA.bodyMeasurements });
    const setItem = Storage.prototype.setItem;
    const removeItem = Storage.prototype.removeItem;
    const removed = [];
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(function (key, value) {
      if (key === "program") throw new Error("quota");
      setItem.call(this, key, value);
    });
    jest.spyOn(Storage.prototype, "removeItem").mockImplementation(function (key) {
      removed.push(key);
      removeItem.call(this, key);
    });
    expect(() => restoreBackup({ profile: { name: "New" }, program: {} })).toThrow("existing data was kept");
    expect(stored()).toEqual({ units: "lb", bodyMeasurements: DATA.bodyMeasurements });
    expect(removed).not.toContain("bodyMeasurements");
    expect(removed).toContain("profile");
  });

  test("keeps the existing log when writes fail but removals succeed", () => {
    store(DATA);
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("quota"); });
    expect(() => restoreBackup({ workoutLog: {} })).toThrow("could not be fully restored");
    expect(stored().workoutLog).toEqual(DATA.workoutLog);
  });

  test("rejects measurements that the loader cannot retain", () => {
    for (const bodyMeasurements of [
      null,
      { invalid: { weight: 80 } },
      { "2026-09-01": null },
      { "2026-09-01": { weight: null, bodyFat: null } },
      { "2026-09-01": { weight: "80", bodyFat: null } },
      { "2026-09-01": { weight: 0, bodyFat: null } },
      { "2026-09-01": { weight: null, bodyFat: 76 } }
    ]) {
      const text = JSON.stringify({ app: "7-day-workout", version: 1, data: { bodyMeasurements } });
      expect(() => parseBackup(text)).toThrow('"bodyMeasurements"');
    }
    const overflow = '{"app":"7-day-workout","version":1,"data":{"bodyMeasurements":{"2026-09-01":{"weight":1e400}}}}';
    expect(() => parseBackup(overflow)).toThrow('"bodyMeasurements"');
  });
});

describe("CSV", () => {
  test("own export re-imports to the same log, per set and per total", () => {
    const program = { days: {}, customExercises: [{ id: "custom-x", name: '=Row, "wide"', equipment: "other" }] };
    const log = {
      "2026-09-01": { dayId: "tue", entries: {
        "goblet-squats": { done: true, sets: 3, reps: 8, weight: 20.412 },
        "custom-x": { done: false, sets: 2, reps: 8, weight: 60, setList: [set("warmup", 10, null), set("working", 8, 60, 8.5), set("failure", 6, 60)] }
      } }
    };
    const csv = buildCsv(log, program);
    expect(csv.startsWith("\uFEFFDate,Program Day,Exercise,")).toBe(true);
    expect(csv).toContain('"\'=Row, ""wide"""');
    expect(csv).toContain("2026-09-01,tue,Goblet Squats,goblet-squats,yes,,,3,8,20.412,45,\r\n");
    const result = importInto(csv, { program });
    expect(result.log).toEqual(log);
    expect(result).toMatchObject({ imported: 2, kept: 0, created: 0, skippedRows: 0, assumedUnit: null });
  });

  test("own-format CSV preserves a program day and legacy CSVs use the weekday", () => {
    const own = "Date,Program Day,Exercise,Exercise ID,Done,Set,Set Type,Sets,Reps,Weight (kg),Weight (lb),RPE\n2026-09-01,mon,Plank,plank,yes,1,Working,,5,,,\n";
    expect(importInto(own).log["2026-09-01"].dayId).toBe("mon");

    const legacy = "Date,Exercise,Exercise ID,Done,Set,Set Type,Sets,Reps,Weight (kg),Weight (lb),RPE\n2026-09-01,Plank,plank,yes,1,Working,,5,,,\n";
    expect(importInto(legacy).log["2026-09-01"].dayId).toBe("tue");
  });

  test("own export round-trips a selected Monday session logged on Tuesday", () => {
    const program = { days: {}, customExercises: [] };
    const log = {
      "2026-09-01": {
        dayId: "mon",
        entries: {
          plank: { done: true, sets: 3, reps: 8, weight: null }
        }
      }
    };
    const result = importInto(buildCsv(log, program), { log: {}, program });
    expect(result.log).toEqual(log);
  });

  test("own export falls back to the calendar weekday for missing or invalid session days", () => {
    const program = { days: {}, customExercises: [] };
    for (const dayId of [undefined, "not-a-program-day"]) {
      const log = {
        "2026-09-01": {
          ...(dayId === undefined ? {} : { dayId }),
          entries: {
            plank: { done: true, sets: 3, reps: 8, weight: null }
          }
        }
      };
      const csv = buildCsv(log, program);
      expect(csv).toContain("2026-09-01,tue,Plank,plank,yes");
    }
  });

  test("malformed or conflicting own-format program days are skipped; existing sessions win", () => {
    const malformed = "Date,Program Day,Exercise,Exercise ID,Done,Set,Set Type,Sets,Reps,Weight (kg),Weight (lb),RPE\n2026-09-01,bogus,New Exercise,custom-new-exercise,yes,1,Working,,5,,,";
    expect(importInto(malformed)).toMatchObject({ imported: 0, created: 0, skippedRows: 1 });

    const conflicting = [
      "Date,Program Day,Exercise,Exercise ID,Done,Set,Set Type,Sets,Reps,Weight (kg),Weight (lb),RPE",
      "2026-09-01,mon,New Exercise,custom-new-exercise,yes,1,Working,,5,,,",
      "2026-09-01,tue,New Exercise,custom-new-exercise,yes,2,Working,,6,,,"
    ].join("\n");
    const conflictResult = importInto(conflicting);
    expect(conflictResult).toMatchObject({ imported: 0, created: 0, skippedRows: 2 });
    expect(conflictResult.program.customExercises).toEqual([]);

    const existing = {
      "2026-09-01": { dayId: "mon", entries: { plank: { done: true, sets: 1, reps: 99, weight: null } } }
    };
    const result = importInto(
      "Date,Program Day,Exercise,Exercise ID,Done,Set,Set Type,Sets,Reps,Weight (kg),Weight (lb),RPE\n2026-09-01,mon,Plank,plank,yes,1,Working,,5,,,\n2026-09-01,tue,Plank,plank,yes,2,Working,,6,,,",
      { log: existing }
    );
    expect(result.log["2026-09-01"].dayId).toBe("mon");
    expect(result.log["2026-09-01"].entries.plank.reps).toBe(99);
  });

  test("existing entries win and the original log is untouched", () => {
    const log = { "2026-09-01": { dayId: "tue", entries: { "goblet-squats": { done: true, sets: 1, reps: 1, weight: 1 } } } };
    const before = JSON.stringify(log);
    const result = importInto("Date,Exercise,Reps\n2026-09-01,goblet squats,5\n2026-09-01,Plank,5\n", { log });
    expect(result).toMatchObject({ imported: 1, kept: 1 });
    expect(result.log["2026-09-01"].entries["goblet-squats"].reps).toBe(1);
    expect(JSON.stringify(log)).toBe(before);
  });

  test("reads the Strong layout", () => {
    const result = importInto([
      "Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE",
      '2025-03-28 17:29:00,"Push",1h,"Bench Press (Barbell)",W,20,10,0,0,"","",',
      '2025-03-28 17:29:00,"Push",1h,"Bench Press (Barbell)",1,"62,5",8,0,0,"","",8.5',
      '2025-03-28 17:29:00,"Push",1h,"Bench Press (Barbell)",Rest Timer,0,0,0,90,"","",',
      '2025-03-28 17:29:00,"Push",1h,"Pull Up",1,0,12,0,0,"","",',
      '2025-03-28 17:29:00,"Push",1h,"Running",1,0,,5,1800,"","",'
    ].join("\n"));
    expect(result).toMatchObject({ imported: 3, created: 3, skippedRows: 1, assumedUnit: "kg" });
    expect(result.log["2025-03-28"]).toEqual({ dayId: "fri", entries: {
      "custom-bench-press-barbell": { done: true, sets: 1, reps: 8, weight: 62.5, setList: [set("warmup", 10, 20), set("working", 8, 62.5, 8.5)] },
      "custom-pull-up": { done: true, sets: 1, reps: 12, weight: null, setList: [set("working", 12, null)] },
      "custom-running": { done: true, sets: null, reps: null, weight: null }
    } });
  });

  test("reads semicolon files with decimal commas and a unit column", () => {
    const text = "Date;Exercise Name;Set Order;Weight;Weight Unit;Reps\n2025-03-28;Leg Press;1;22,5;kg;8\n2025-03-29;Leg Press;D;100;lbs;8\n";
    const { log, assumedUnit } = importInto(text);
    expect(log["2025-03-28"].entries["leg-press"].weight).toBe(22.5);
    expect(log["2025-03-29"].entries["leg-press"].setList).toEqual([set("drop", 8, 45.359)]);
    expect(assumedUnit).toBeNull();
  });

  test("reads the Hevy layout in pounds", () => {
    const header = "title,start_time,end_time,exercise_title,superset_id,set_index,set_type,weight_lbs,reps,rpe";
    const { log, skippedRows } = importInto([
      header,
      'Legs,"28 Mar 2025, 17:29","28 Mar 2025, 18:00",Leg Press,,0,normal,100,8,',
      'Legs,"28 Mar 2025, 17:29","28 Mar 2025, 18:00",Leg Press,,1,dropset,50,12,',
      'Legs,"28 Foo 2025, 17:29",,Leg Press,,1,normal,50,12,',
      'Legs,"30 Feb 2025, 17:29",,Leg Press,,1,normal,50,12,',
      'Legs,3/28/2025,,Leg Press,,1,normal,50,12,',
      'Legs,"28 Mar 2025, 17:29",,,,1,normal,50,12,'
    ].join("\r\n"));
    expect(log["2025-03-28"].entries["leg-press"].setList).toEqual([set("working", 8, 45.359), set("drop", 12, 22.68)]);
    expect(skippedRows).toBe(4);
  });

  test("an own row with nothing in it is not an entry", () => {
    const result = importInto("Date,Exercise,Exercise ID,Done,Set,Reps\n2026-09-01,Plank,plank,no,,\n");
    expect(result).toMatchObject({ log: {}, imported: 0, kept: 0 });
  });

  test("preserves RPE-only sets and foreign custom ID collisions across rows", () => {
    const rpeCsv = "Date,Exercise,Exercise ID,Done,Set,Set Type,Sets,Reps,Weight (kg),Weight (lb),RPE\n2026-09-01,Side Lunge,custom-side-lunge,yes,1,Working,,,,,8.5\n";
    const rpeResult = importInto(rpeCsv);
    expect(rpeResult.log["2026-09-01"].entries["custom-side-lunge"].setList)
      .toEqual([set("working", null, null, 8.5)]);

    const program = { days: {}, customExercises: [{ id: "custom-foreign", name: "Existing Name", equipment: "other" }] };
    const collisionCsv = [
      "Date,Exercise,Exercise ID,Done,Set,Set Type,Sets,Reps,Weight (kg),Weight (lb),RPE",
      "2026-09-01,New Name,custom-foreign,yes,1,Working,,,5,,,",
      "2026-09-01,New Name,custom-foreign,yes,2,Working,,,6,,,",
      "2026-09-02,New Name,custom-foreign,yes,1,Working,,,7,,,"
    ].join("\n");
    const collision = importInto(collisionCsv, { program });
    expect(collision.created).toBe(1);
    expect(collision.program.customExercises).toHaveLength(2);
  });

  test.each([
    ["the colliding ID appears first", false],
    ["the later ID appears first", true]
  ])("keeps generated IDs distinct when %s", (_description, reverse) => {
    const program = {
      days: {},
      customExercises: [{ id: "custom-foreign", name: "Existing Name" }],
      retiredCustomExerciseIds: ["custom-retired"]
    };
    const collisionRow = "2026-09-01,Imported Name,custom-foreign,yes,1,Working,,5,,,";
    const laterIdRow = "2026-09-01,Imported Name,custom-imported-name,yes,1,Working,,6,,,";
    const rows = reverse ? [laterIdRow, collisionRow] : [collisionRow, laterIdRow];
    const csv = [
      "Date,Exercise,Exercise ID,Done,Set,Set Type,Sets,Reps,Weight (kg),Weight (lb),RPE",
      ...rows
    ].join("\n");

    const first = importInto(csv, { program });
    const remapped = first.program.customExercises.find(({ csvIdentity }) =>
      csvIdentity === "custom-foreign\u0000imported name");
    const laterId = first.program.customExercises.find(({ id }) => id === "custom-imported-name");
    expect(first).toMatchObject({ created: 2, imported: 2, kept: 0 });
    expect(remapped).toBeDefined();
    expect(laterId).toBeDefined();
    expect(remapped.id).not.toBe(laterId.id);
    expect(first.log["2026-09-01"].entries[remapped.id].setList[0].reps).toBe(5);
    expect(first.log["2026-09-01"].entries[laterId.id].setList[0].reps).toBe(6);
    expect(first.program.retiredCustomExerciseIds).toEqual(["custom-retired"]);

    store({ program: first.program, workoutLog: first.log });
    const Program = require("./program.js");
    const reloadedProgram = Program.loadProgram();
    const reloadedLog = stored().workoutLog;
    expect(reloadedProgram.retiredCustomExerciseIds).toEqual(["custom-retired"]);
    expect(reloadedProgram.customExercises.some(({ csvIdentity }) =>
      csvIdentity === "custom-foreign\u0000imported name")).toBe(true);

    const repeated = importInto(csv, { program: reloadedProgram, log: reloadedLog });
    expect(repeated).toMatchObject({ created: 0, imported: 0, kept: 2 });
  });

  test("preserves existing log entries while importing collision and built-in rows", () => {
    const program = { days: {}, customExercises: [{ id: "custom-foreign", name: "Existing Name" }] };
    const existing = {
      "2026-09-01": { dayId: "tue", entries: {
        "custom-foreign": { done: true, sets: 1, reps: 99, weight: null },
        plank: { done: true, sets: 1, reps: 50, weight: null }
      } }
    };
    const before = JSON.stringify(existing);
    const csv = [
      "Date,Exercise,Exercise ID,Done,Set,Set Type,Sets,Reps,Weight (kg),Weight (lb),RPE",
      "2026-09-01,Imported Name,custom-foreign,yes,1,Working,,5,,,",
      "2026-09-01,Imported Name,custom-imported-name,yes,1,Working,,6,,,",
      "2026-09-01,Plank,plank,yes,1,Working,,8,,,"
    ].join("\n");

    const result = importInto(csv, { program, log: existing });
    expect(result).toMatchObject({ created: 2, imported: 2, kept: 1 });
    expect(result.log["2026-09-01"].entries["custom-foreign"].reps).toBe(99);
    expect(result.log["2026-09-01"].entries.plank.reps).toBe(50);
    expect(JSON.stringify(existing)).toBe(before);
  });

  test("reuses a non-slug own custom ID when it is free", () => {
    const csv = "Date,Exercise,Exercise ID,Done,Set,Set Type,Sets,Reps,Weight (kg),Weight (lb),RPE\n2026-09-01,Exported Name,custom-My.Exact-ID,yes,1,Working,,,8,,,";
    const result = importInto(csv);
    expect(result.program.customExercises[0].id).toBe("custom-My.Exact-ID");
    expect(result.log["2026-09-01"].entries["custom-My.Exact-ID"]).toBeDefined();
  });

  test("keeps own type-only sets and matches third-party names to custom exercises", () => {
    const typeOnly = "Date,Exercise,Exercise ID,Done,Set,Set Type,Sets,Reps,Weight (kg),Weight (lb),RPE\n2026-09-01,Side Lunge,custom-side-lunge,yes,1,Working,,,,,";
    expect(importInto(typeOnly).log["2026-09-01"].entries["custom-side-lunge"].setList)
      .toEqual([set("working", null, null, null)]);

    const program = { days: {}, customExercises: [{ id: "custom-existing", name: "My Lunge", equipment: "other" }] };
    const thirdParty = "Date,Exercise Name,Set Order,Reps\n2026-09-01,My Lunge,1,8";
    const result = importInto(thirdParty, { program });
    expect(result.created).toBe(0);
    expect(result.log["2026-09-01"].entries["custom-existing"].setList)
      .toEqual([set("working", 8, null, null)]);
  });

  test("keeps separate own IDs and avoids retired IDs", () => {
    const program = {
      days: {},
      customExercises: [{ id: "custom-existing", name: "Same Name", equipment: "other" }],
      retiredCustomExerciseIds: ["custom-retired"]
    };
    const csv = [
      "Date,Exercise,Exercise ID,Done,Set,Set Type,Sets,Reps,Weight (kg),Weight (lb),RPE",
      "2026-09-01,Same Name,custom-new,yes,1,Working,,8,,,",
      "2026-09-01,Other Name,custom-retired,yes,1,Working,,6,,,",
      "2026-09-01,Blank ID,,yes,1,Working,,5,,,"
    ].join("\n");
    const result = importInto(csv, { program });
    expect(result.created).toBe(3);
    expect(result.program.customExercises.map(({ id }) => id))
      .toEqual(["custom-existing", "custom-new", "custom-other-name", "custom-blank-id"]);
    expect(result.log["2026-09-01"].entries["custom-new"]).toBeDefined();
    expect(result.log["2026-09-01"].entries["custom-other-name"]).toBeDefined();
  });

  test("does not equate a retired ID with an active exercise of the same name", () => {
    const program = {
      days: {},
      customExercises: [{ id: "custom-existing", name: "Same Name", equipment: "other" }],
      retiredCustomExerciseIds: ["custom-retired"]
    };
    const csv = "Date,Exercise,Exercise ID,Done,Set,Set Type,Sets,Reps,Weight (kg),Weight (lb),RPE\n2026-09-01,Same Name,custom-retired,yes,1,Working,,6,,,";
    const result = importInto(csv, { program });
    const imported = Object.keys(result.log["2026-09-01"].entries);
    expect(imported).toEqual(["custom-same-name"]);
    expect(imported).not.toContain("custom-existing");
  });


  test("re-importing keeps remapped foreign identities and distinct same-name exercises", () => {
    const program = { days: {}, customExercises: [{ id: "custom-a", name: "Other" }] };
    const csv = "Date,Exercise,Exercise ID,Done,Set,Reps\n2026-09-01,Row,custom-a,yes,1,8\n2026-09-01,Row,custom-b,yes,1,6";
    const first = importInto(csv, { program });
    const Program = require("./program.js");
    store({ program: first.program, workoutLog: first.log });
    const reloaded = Program.loadProgram();
    const again = importInto(csv, { program: reloaded, log: first.log });
    expect(first.created).toBe(2);
    expect(Object.keys(first.log["2026-09-01"].entries)).toHaveLength(2);
    expect(again).toMatchObject({ created: 0, imported: 0, kept: 2 });
    const backup = parseBackup(buildBackup());
    expect(backup.program.customExercises.some(({ csvIdentity }) => csvIdentity)).toBe(true);
  });

  test.each([`custom-${"x".repeat(94)}`, "custom-row "])("skips own IDs the loader would rewrite: %s", (id) => {
    const csv = `Date,Exercise,Exercise ID,Done,Set,Reps\n2026-09-01,Row,"${id}",yes,1,8`;
    expect(importInto(csv)).toMatchObject({ imported: 0, created: 0, skippedRows: 1 });
  });

  test.each([false, "", " x ", "x".repeat(257)])("rejects malformed imported CSV identity metadata: %s", (csvIdentity) => {
    const program = { days: {}, customExercises: [{ id: "custom-x", name: "X", csvIdentity }] };
    expect(() => parseBackup(JSON.stringify({ app: "7-day-workout", version: 1, data: { program } }))).toThrow('"program"');
  });

  test("groups explicit and name-only rows for the same built-in exercise", () => {
    const csv = "Date,Exercise,Exercise ID,Done,Set,Reps\n2026-09-01,Plank,plank,yes,1,8\n2026-09-01,Plank,,yes,2,6";
    expect(importInto(csv).log["2026-09-01"].entries.plank.setList)
      .toEqual([set("working", 8, null), set("working", 6, null)]);
  });

  test("rejects files without the needed columns", () => {
    expect(() => importInto("a,b\n1,2")).toThrow("not recognised");
    expect(() => importInto("")).toThrow("not recognised");
  });
});
