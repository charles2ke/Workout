"use strict";

const Training = require("./training-core.js");
const WorkoutLog = require("./workout-log.js");

const entry = (fields) => ({ done: true, sets: null, reps: null, weight: null, ...fields });
const set = (type, reps, weight, rpe = null) => ({ type, reps, weight, rpe });
const day = (value) => ({ dayId: "mon", entries: { squat: value } });

describe("training-core.js", () => {
  describe("statistics", () => {
    test("one-rep max uses Epley and needs both numbers", () => {
      expect(Training.estimateOneRepMax(100, 1)).toBe(100);
      expect(Training.estimateOneRepMax(60, 10)).toBe(80);
      expect(Training.estimateOneRepMax(null, 10)).toBeNull();
      expect(Training.estimateOneRepMax(60, 0)).toBeNull();
    });

    test("totals and individually logged sets are both measured, without warm-ups", () => {
      expect(Training.sessionStats(entry({ sets: 3, reps: 10, weight: 60 }))).toEqual({ oneRepMax: 80, topWeight: 60, volume: 1800, reps: 30 });
      expect(Training.sessionStats(entry({ reps: 10 }))).toEqual({ oneRepMax: null, topWeight: null, volume: null, reps: 10 });
      expect(Training.sessionStats(entry({ weight: 20 }))).toEqual({ oneRepMax: null, topWeight: 20, volume: null, reps: null });
      expect(Training.sessionStats(entry({ sets: 0, reps: 10, weight: 60 })).volume).toBeNull();
      expect(Training.sessionStats(entry({ setList: [set("warmup", 10, 200), set("working", 10, 60), set("drop", 12, 40)] })))
        .toEqual({ oneRepMax: 80, topWeight: 60, volume: 1080, reps: 22 });
    });

    test("history skips days without numbers and records keep the first best day", () => {
      const log = {
        "2026-09-03": day(entry({ sets: 1, reps: 10, weight: 60 })),
        "2026-09-01": day(entry({ sets: 1, reps: 10, weight: 60 })),
        "2026-09-02": day(entry({})),
        "2026-09-04": { dayId: "tue", entries: { row: entry({ reps: 5 }) } }
      };
      const history = Training.exerciseHistory(log, "squat");
      expect(history.map(({ dateKey }) => dateKey)).toEqual(["2026-09-01", "2026-09-03"]);
      expect(Training.personalRecords(history).map(({ id, best }) => [id, best.dateKey])).toEqual([
        ["oneRepMax", "2026-09-01"], ["topWeight", "2026-09-01"], ["volume", "2026-09-01"], ["reps", "2026-09-01"]
      ]);
      log["2026-09-03"].entries.squat.weight = 90;
      expect(Training.personalRecords(Training.exerciseHistory(log, "squat"))[0].best).toEqual({ dateKey: "2026-09-03", value: 120 });
      expect(Training.personalRecords(Training.exerciseHistory(log, "row")).map(({ id }) => id)).toEqual(["reps"]);
      expect(Training.loggedExerciseKeys(log).sort()).toEqual(["row", "squat"]);
    });
  });

  describe("suggestions", () => {
    const suggest = (entries, options = {}) => {
      const log = Object.fromEntries(entries.map((value, index) => [`2026-09-0${index + 1}`, day(value)]));
      return Training.suggestNext(log, { key: "squat", legacyKey: null, beforeDateKey: "2026-09-10", target: "8–12 Reps", rounds: 3, unit: "kg", ...options });
    };

    test("rep targets are read, other targets are not", () => {
      expect(Training.parseRepRange("8–12 Reps")).toEqual({ min: 8, max: 12 });
      expect(Training.parseRepRange("5 reps/side")).toEqual({ min: 5, max: 5 });
      expect(Training.parseRepRange("30 Mins")).toBeNull();
    });

    test("reaching the top of the range in every set adds weight", () => {
      expect(suggest([entry({ sets: 3, reps: 12, weight: 20 })])).toContain("try 22.5 kg (+2.5)");
      expect(suggest([entry({ sets: 3, reps: 12, weight: 20.412 })], { unit: "lb" })).toContain("try 50 lb (+5)");
      expect(suggest([entry({ sets: 3, reps: 12 })])).toContain("add a little load");
    });

    test("load increments snap to accepted 0.5-unit grids and respect max limits", () => {
      expect(suggest([entry({ sets: 3, reps: 12, weight: 20.412 })], { unit: "kg" })).toContain("try 23 kg");
      expect(suggest([entry({ sets: 3, reps: 12, weight: 20 })], { unit: "lb" })).toContain("try 49 lb (+4.9)");
      expect(WorkoutLog.validateLogValue("weight", "23", "kg").valid).toBe(true);
      expect(WorkoutLog.validateLogValue("weight", "49", "lb").valid).toBe(true);
      expect(WorkoutLog.validateLogValue("weight", "50", "lb").valid).toBe(true);

      expect(suggest([entry({ sets: 3, reps: 12, weight: 998 })], { unit: "kg" }))
        .toContain("no higher load fits this unit");
      expect(suggest([entry({ sets: 3, reps: 12, weight: 999 })], { unit: "kg" }))
        .toContain("no higher load fits this unit");
      expect(suggest([entry({ sets: 3, reps: 12, weight: 997.903 })], { unit: "lb" }))
        .toContain("no higher load fits this unit");
      expect(suggest([entry({ sets: 3, reps: 12, weight: 997.903 })], { unit: "lb" }))
        .toContain("stay at 2200 lb");
    });

    test("anything in between keeps the weight", () => {
      expect(suggest([entry({ sets: 2, reps: 12, weight: 20 })])).toBe("Next: stay at 20 kg and build up to 3×12.");
      expect(suggest([entry({ sets: 3, reps: 9 })])).toContain("stay at the same load");
    });

    test("falling short once repeats, twice deloads", () => {
      const short = entry({ sets: 3, reps: 5, weight: 60 });
      expect(suggest([short])).toContain("repeat 60 kg");
      expect(suggest([entry({ sets: 3, reps: 9, weight: 60 }), short])).toContain("repeat 60 kg");
      expect(suggest([short, short])).toContain("deload to 52.5 kg");
      expect(suggest([entry({ reps: 5 }), entry({ reps: 5 })])).toContain("repeat the same load");
      // Nothing lighter to go to.
      expect(suggest([entry({ reps: 5, weight: 2.5 }), entry({ reps: 5, weight: 2.5 })])).toContain("repeat 2.5 kg");
    });

    test("drop sets are ignored and nothing usable gives no suggestion", () => {
      expect(suggest([entry({ setList: [set("working", 12, 20), set("working", 12, 20), set("failure", 12, 20), set("drop", 4, 10)] })])).toContain("22.5 kg");
      expect(suggest([])).toBe("");
      expect(suggest([entry({ weight: 20 })])).toBe("");
      expect(suggest([entry({ sets: 1, reps: 1 })], { target: "30 Mins" })).toBe("");
    });
  });

  test("plates are loaded heaviest first and report what they really make", () => {
    expect(Training.platesPerSide(100, 20, "kg")).toEqual({ plates: [25, 15], loaded: 100 });
    expect(Training.platesPerSide(101, 20, "kg")).toEqual({ plates: [25, 15], loaded: 100 });
    expect(Training.platesPerSide(225, 45, "lb")).toEqual({ plates: [45, 45], loaded: 225 });
  });

  test("the warm-up ramp rises to below the target", () => {
    expect(Training.warmupRamp(100, 20, "kg").map(({ weight }) => weight)).toEqual([20, 40, 60, 80]);
    expect(Training.warmupRamp(25, 20, "kg").map(({ weight }) => weight)).toEqual([20]);
    expect(Training.warmupRamp(20, 20, "kg")).toEqual([]);
  });

  describe("calendar", () => {
    test("weeks start on Monday and carry what was logged", () => {
      const weeks = Training.calendarMonth("2026-09", { "2026-09-01": day(entry({})) });
      expect(weeks.every((week) => week.length === 7)).toBe(true);
      expect(weeks[0][0]).toBeNull();
      expect(weeks[0][1]).toEqual({ dateKey: "2026-09-01", day: 1, logged: 1 });
      expect(weeks.flat().filter(Boolean)).toHaveLength(30);
      expect(Training.calendarMonth("2026-02", {})[0][6].dateKey).toBe("2026-02-01");
      expect(Training.shiftMonthKey("2026-12", 1)).toBe("2027-01");
      expect(Training.dayIdFor("2026-09-06")).toBe("sun");
    });

    test("reminders repeat weekly from the next matching day", () => {
      const days = [
        { id: "mon", title: "Push, Pull; Row", estimatedMinutes: 45, exercises: [{}] },
        { id: "tue", title: "Empty", estimatedMinutes: 0, exercises: [] }
      ];
      const ics = Training.buildReminderCalendar(days, "18:30", new Date(2026, 8, 2, 12));
      expect(ics).toContain("DTSTART:20260907T183000\r\n");
      expect(ics).toContain("RRULE:FREQ=WEEKLY;BYDAY=MO\r\n");
      expect(ics).toContain("SUMMARY:Push\\, Pull\\; Row\r\n");
      expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(1);
      expect(ics).toMatch(/DTSTAMP:\d{8}T\d{6}Z\r\n/);
    });
  });

  test("measurements are validated on load and listed per field", () => {
    localStorage.setItem("bodyMeasurements", JSON.stringify({
      "2026-09-02": { weight: "80", bodyFat: 200 },
      "2026-09-01": { weight: 81, bodyFat: 20 },
      "2026-09-03": null,
      junk: { weight: 80 }
    }));
    const measurements = Training.loadMeasurements();
    expect(measurements).toEqual({ "2026-09-02": { weight: 80, bodyFat: null }, "2026-09-01": { weight: 81, bodyFat: 20 } });
    expect(Training.measurementPoints(measurements, "weight").map(({ value }) => value)).toEqual([81, 80]);
    expect(Training.measurementPoints(measurements, "bodyFat")).toEqual([{ dateKey: "2026-09-01", value: 20 }]);
    expect(Training.saveMeasurements({})).toBe(true);
    expect(Training.loadMeasurements()).toEqual({});
  });
});
