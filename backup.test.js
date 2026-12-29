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
    expect(csv.startsWith("\uFEFFDate,Exercise,")).toBe(true);
    expect(csv).toContain('"\'=Row, ""wide"""');
    expect(csv).toContain("2026-09-01,Goblet Squats,goblet-squats,yes,,,3,8,20.412,45,\r\n");
    const result = importInto(csv, { program });
    expect(result.log).toEqual(log);
    expect(result).toMatchObject({ imported: 2, kept: 0, created: 0, skippedRows: 0, assumedUnit: null });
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

  test("rejects files without the needed columns", () => {
    expect(() => importInto("a,b\n1,2")).toThrow("not recognised");
    expect(() => importInto("")).toThrow("not recognised");
  });
});
