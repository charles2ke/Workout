"use strict";

const Program = require("./program.js");

const load = (saved) => {
  localStorage.clear();
  if (saved !== undefined) localStorage.setItem("program", JSON.stringify(saved));
  return Program.loadProgram();
};
const ids = (program, dayId = "mon") => Program.dayItems(program, dayId).map(({ id }) => id);
const [FIRST, SECOND] = Program.WORKOUT_DATA[0].exercises.map(({ id }) => id);

describe("program.js", () => {
  test("library ids are unique and every exercise can be found by muscle and equipment", () => {
    const library = Program.libraryFor(load());
    expect(new Set(library.map(({ id }) => id)).size).toBe(library.length);
    for (const { muscle, equipment } of library) {
      expect(Program.MUSCLES).toContain(muscle);
      expect(Program.EQUIPMENT).toContain(equipment);
    }
  });

  test("an untouched program resolves to the original days", () => {
    expect(Program.resolveDays(load())).toEqual(Program.WORKOUT_DATA);
    expect(Program.resolveDays(load())[0]).toBe(Program.WORKOUT_DATA[0]);
  });

  test("edits survive a save and reload, and restoring keeps custom exercises", () => {
    const created = Program.createCustomExercise(load(), { name: " Ring Rows ", muscle: "back", equipment: "other", rounds: "4", notes: "Slow" });
    const { exercise } = created;
    let { program } = created;
    expect(exercise).toMatchObject({ id: "custom-ring-rows", name: "Ring Rows", rounds: 4, restSeconds: 90, notes: "Slow", custom: true });
    program = Program.swapExercise(program, "mon", FIRST, "dumbbell-bench-press");
    program = Program.addExercise(program, "mon", exercise.id);
    program = Program.removeExercise(program, "mon", SECOND);
    expect(Program.saveProgram(program)).toBe(true);

    const reloaded = Program.loadProgram();
    expect(reloaded).toEqual(program);
    expect(ids(reloaded)).toEqual(["dumbbell-bench-press", "custom-ring-rows"]);

    const restored = Program.restoreProgram(reloaded);
    expect(Program.resolveDays(restored)).toEqual(Program.WORKOUT_DATA);
    expect(restored.customExercises).toHaveLength(1);
  });

  test("adding or swapping ignores duplicates and unknown exercises", () => {
    const program = load();
    expect(Program.addExercise(program, "mon", FIRST)).toBe(program);
    expect(Program.addExercise(program, "mon", "nope")).toBe(program);
    expect(Program.swapExercise(program, "mon", FIRST, SECOND)).toBe(program);
    expect(Program.swapExercise(program, "mon", FIRST, "nope")).toBe(program);
  });

  test("moving stops at the ends of the day", () => {
    const program = load();
    expect(ids(Program.moveExercise(program, "mon", SECOND, -1)).slice(0, 2)).toEqual([SECOND, FIRST]);
    expect(Program.moveExercise(program, "mon", FIRST, -1)).toBe(program);
    expect(Program.moveExercise(program, "mon", ids(program).at(-1), 1)).toBe(program);
    expect(Program.moveExercise(program, "mon", "nope", 1)).toBe(program);
  });

  test("changed sets, target and rest replace the stats line and the day's time", () => {
    let program = Program.updateExercise(load(), "mon", FIRST, { rounds: "1", target: "5 Reps", restSeconds: "60" });
    let [day] = Program.resolveDays(program);
    expect(day.exercises[0].stats).toBe("1 Set • 5 Reps • 60s Rest");
    expect(day.exercises[1].stats).toBe(Program.WORKOUT_DATA[0].exercises[1].stats);

    program = Program.updateExercise(program, "mon", FIRST, { rounds: "0", target: " ", restSeconds: "1.5", group: "Z" });
    expect(Program.dayItems(program, "mon")[0]).toEqual(Program.dayItems(load(), "mon")[0]);

    program = { days: { mon: [] }, customExercises: [] };
    program = Program.addExercise(program, "mon", "brisk-walk");
    [day] = Program.resolveDays(program);
    expect(day.estimatedMinutes).toBe(30);
    expect(day.exercises[0].stats).toBe("1 Set • 30 Mins • 30s Rest");
  });

  test("removing all exercises produces a positive zero duration", () => {
    let program = load();
    for (const id of ids(program)) program = Program.removeExercise(program, "mon", id);
    const [day] = Program.resolveDays(program);
    expect(day.exercises).toEqual([]);
    expect(day.estimatedMinutes).toBe(0);
  });

  test("reorder, groups and rep-only targets preserve the modeled day baseline", () => {
    let program = Program.moveExercise(load(), "mon", SECOND, -1);
    let [day] = Program.resolveDays(program);
    expect(day.estimatedMinutes).toBe(45);

    program = load();
    program = Program.moveExercise(program, "mon", FIRST, 1);
    [day] = Program.resolveDays(program);
    expect(day.estimatedMinutes).toBe(45);

    program = Program.updateExercise(program, "mon", FIRST, { target: "10 Reps", group: "A" });
    [day] = Program.resolveDays(program);
    expect(day.estimatedMinutes).toBe(45);

    program = Program.updateExercise(program, "mon", FIRST, { restSeconds: "120" });
    [day] = Program.resolveDays(program);
    expect(day.estimatedMinutes).toBeGreaterThan(45);
  });

  test("reordering every original weekday preserves its independent baseline", () => {
    for (const day of Program.WORKOUT_DATA) {
      const original = load();
      const program = { ...original, days: { [day.id]: [...Program.dayItems(original, day.id)].reverse() } };
      const resolved = Program.resolveDays(program).find(({ id }) => id === day.id);
      expect(resolved.estimatedMinutes).toBe(day.estimatedMinutes);
    }
  });

  test("custom exercises get unique ids and need a name", () => {
    let { program } = Program.createCustomExercise(load(), { name: "Гиря" });
    expect(program.customExercises[0]).toMatchObject({ id: "custom-exercise", muscle: "", equipment: "other", target: "8–12 Reps" });
    expect(program.customExercises[0]).not.toHaveProperty("csvIdentity");
    ({ program } = Program.createCustomExercise(program, { name: "Рывок" }));
    expect(program.customExercises[1].id).toBe("custom-exercise-2");
    expect(() => Program.createCustomExercise(program, { name: "  " })).toThrow("name");
    expect(() => Program.createCustomExercise(program, {})).toThrow("name");
  });

  test("custom CSV identities are normalized, optional and survive reload", () => {
    let program = load({
      customExercises: [
        { id: "custom-imported", name: "Imported", csvIdentity: '["custom-source","imported"]' },
        { id: "custom-long-identity", name: "Long", csvIdentity: `  ${"x".repeat(300)}  ` },
        { id: "custom-empty-identity", name: "Empty", csvIdentity: "   " },
        { id: "custom-invalid-identity", name: "Invalid", csvIdentity: 12 },
        { id: "custom-missing-identity", name: "Missing" }
      ]
    });

    expect(program.customExercises[0].csvIdentity).toBe('["custom-source","imported"]');
    expect(program.customExercises[1].csvIdentity).toBe("x".repeat(256));
    for (const exercise of program.customExercises.slice(2)) {
      expect(exercise).not.toHaveProperty("csvIdentity");
    }

    expect(Program.saveProgram(program)).toBe(true);
    program = Program.loadProgram();
    expect(program.customExercises[0].csvIdentity).toBe('["custom-source","imported"]');
    expect(program.customExercises[1].csvIdentity).toBe("x".repeat(256));
    expect(Program.findExercise(program, "barbell-rows")).not.toHaveProperty("csvIdentity");

    const created = Program.createCustomExercise(program, { name: "Another Import" });
    expect(created.program.customExercises[0].csvIdentity).toBe('["custom-source","imported"]');
    const deleted = Program.deleteCustomExercise(created.program, created.exercise.id);
    expect(Program.restoreProgram(deleted).customExercises[0].csvIdentity).toBe('["custom-source","imported"]');
  });

  test("normalizes saved id reservations and excludes active custom exercises", () => {
    const program = load({
      customExercises: [{ id: "custom-active", name: "Active" }],
      retiredCustomExerciseIds: [
        "custom-retired", "custom-retired", "custom-active", "not-custom", null, 12
      ]
    });

    expect(program.retiredCustomExerciseIds).toEqual(["custom-retired"]);
    expect(Program.createCustomExercise(program, { name: "Retired" }).exercise.id).toBe("custom-retired-2");
  });

  test("log reservations ignore malformed sessions, ordinary IDs, and active exercise IDs", () => {
    load({ customExercises: [{ id: "custom-active", name: "Active" }] });
    localStorage.setItem("workoutLog", JSON.stringify({
      malformedSession: null,
      malformedEntries: { entries: null },
      ordinaryEntries: { entries: { "barbell-rows": { done: true } } },
      customEntries: { entries: {
        "custom-active": { done: true },
        "custom-deleted": { done: true }
      } }
    }));

    const program = Program.loadProgram();
    expect(program.retiredCustomExerciseIds).toEqual(["custom-deleted"]);
  });

  test("custom exercise creation and deletion support programs without reservation fields", () => {
    const legacyProgram = { days: {}, customExercises: [] };
    const created = Program.createCustomExercise(legacyProgram, { name: "Ring Rows" });
    expect(created.program.retiredCustomExerciseIds).toEqual([]);

    const activeLegacyProgram = { ...legacyProgram, customExercises: [created.exercise] };
    const deleted = Program.deleteCustomExercise(activeLegacyProgram, created.exercise.id);
    expect(deleted.retiredCustomExerciseIds).toEqual([created.exercise.id]);
    expect(Program.deleteCustomExercise(legacyProgram, "custom-missing").retiredCustomExerciseIds).toEqual([]);
    expect(Program.deleteCustomExercise(
      { ...activeLegacyProgram, retiredCustomExerciseIds: [created.exercise.id] },
      created.exercise.id
    ).retiredCustomExerciseIds).toEqual([created.exercise.id]);
  });

  test("deleting a custom exercise removes it from every day and reserves its id for history", () => {
    const created = Program.createCustomExercise(load(), { name: "Ring Rows" });
    const { exercise } = created;
    let { program } = created;
    program = Program.addExercise(program, "mon", exercise.id);
    expect(Program.exerciseName(program, exercise.id)).toBe("Ring Rows");
    program = Program.deleteCustomExercise(program, exercise.id);
    expect(ids(program)).not.toContain(exercise.id);
    expect(program.customExercises).toEqual([]);
    expect(program.retiredCustomExerciseIds).toContain(exercise.id);

    expect(Program.saveProgram(program)).toBe(true);
    program = Program.loadProgram();
    expect(Program.exerciseName(program, exercise.id)).toBe("ring rows");
    const recreated = Program.createCustomExercise(program, { name: "Ring Rows" });
    expect(recreated.exercise.id).toBe("custom-ring-rows-2");
    expect(recreated.program.retiredCustomExerciseIds).toContain(exercise.id);
    expect(Program.restoreProgram(recreated.program).retiredCustomExerciseIds).toContain(exercise.id);

    const repeatedDelete = Program.deleteCustomExercise(program, exercise.id);
    expect(repeatedDelete.retiredCustomExerciseIds).toEqual([exercise.id]);
    expect(Program.deleteCustomExercise(program, "custom-missing").retiredCustomExerciseIds).toEqual([exercise.id]);
  });

  test("legacy history reserves custom ids even when the exercise was already deleted", () => {
    load();
    localStorage.setItem("workoutLog", JSON.stringify({
      "2026-12-30": { dayId: "mon", entries: { "custom-ring-rows": { done: true } } }
    }));

    const program = Program.loadProgram();
    expect(program.retiredCustomExerciseIds).toContain("custom-ring-rows");
    expect(Program.createCustomExercise(program, { name: "Ring Rows" }).exercise.id).toBe("custom-ring-rows-2");
  });

  test("damaged saved programs load what is usable", () => {
    expect(load("nonsense")).toEqual({ days: {}, customExercises: [], retiredCustomExerciseIds: [] });
    const program = load({
      customExercises: [null, { id: "no-prefix", name: "x" }, { id: "custom-a", name: "A" }, { id: "custom-a", name: "Again" }],
      days: { mon: [null, { id: FIRST }, { id: FIRST }, { id: "gone" }, { id: "custom-a", group: "B" }], tue: "x", someday: [] }
    });
    expect(ids(program)).toEqual([FIRST, "custom-a"]);
    expect(Object.keys(program.days)).toEqual(["mon"]);
    expect(program.customExercises).toHaveLength(1);
  });

  test("substitutes share the muscle group and match the equipment", () => {
    const program = load();
    const { suggested, others } = Program.exerciseChoices(program, "mon", { muscle: "chest", equipment: "dumbbell" });
    expect(suggested.map(({ id }) => id)).toContain("dumbbell-bench-press");
    expect([...suggested, ...others].every(({ equipment }) => equipment === "dumbbell")).toBe(true);
    const all = Program.exerciseChoices(program, "mon");
    expect(all.suggested).toEqual([]);
    expect(all.others.map(({ id }) => id)).not.toContain(FIRST);
  });

  test("grouped exercises describe their superset or circuit", () => {
    let program = Program.addExercise(load(), "mon", "plank");
    const texts = () => {
      const [day] = Program.resolveDays(program);
      return day.exercises.map((exercise) => Program.groupText(day, exercise));
    };
    program = Program.updateExercise(program, "mon", FIRST, { group: "A" });
    expect(texts()).toEqual(texts().map(() => ""));
    program = Program.updateExercise(program, "mon", SECOND, { group: "A" });
    expect(texts()[0]).toMatch(/^Superset A with Lat/);
    program = Program.updateExercise(program, "mon", "plank", { group: "A" });
    expect(texts()[0]).toMatch(/^Circuit A with Lat.*, Plank/);
  });
});
