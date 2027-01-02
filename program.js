// Workout program: the original 7-day plan, the exercise library, and the
// user's edits to them.
//
// Only edits are stored. A day that was never changed keeps coming from
// WORKOUT_DATA, so restoring the original plan is just forgetting the edits.
//
// Loaded as a plain <script> after common.js; publishes `window.WorkoutProgram`.

// Wrapped in an IIFE: these files are loaded as plain <script> tags, which share
// one global scope, so top-level declarations would otherwise collide.
(function () {

/* istanbul ignore next -- browser global in the page, require() under Jest */
const { storage, toNumber } = (typeof window !== "undefined" && window.WorkoutCommon) || require("./common.js");

const WORKOUT_DATA = [
  {
    id: "mon",
    label: "Mon",
    title: "Monday: Upper Body Push & Pull",
    description: "Upper body strength and joint stability.",
    estimatedMinutes: 45,
    exercises: [
      {
        id: "bench-press-push-ups",
        name: "Bench Press / Push-ups",
        muscle: "chest",
        equipment: "barbell",
        target: "8–12 Reps",
        stats: "3 Sets • 8–12 Reps • 90s Rest",
        notes: "Retract shoulder blades; elbows tucked at 45°.",
        difficulty: "Moderate",
        restSeconds: 90,
        rounds: 3,
        illustration: "press",
        videos: [
          { title: "Bench press", youtubeId: "SCVCLChPQFY" },
          { title: "Push-up", youtubeId: "_l3ySVKYVJ8" }
        ]
      },
      {
        id: "lat-pulldowns-pull-ups",
        name: "Lat Pulldowns / Pull-ups",
        muscle: "back",
        equipment: "machine",
        target: "8–10 Reps",
        stats: "3 Sets • 8–10 Reps • 90s Rest",
        notes: "Drive with elbows down smoothly to upper chest.",
        difficulty: "Moderate",
        restSeconds: 90,
        rounds: 3,
        illustration: "pull",
        videos: [
          { title: "Lat pulldown", youtubeId: "CAwf7n6Luuc" },
          { title: "Strict pull-up", youtubeId: "HRV5YKKaeVw" }
        ]
      }
    ]
  },
  {
    id: "tue",
    label: "Tue",
    title: "Tuesday: Lower Body & Core",
    description: "Leg power with spine protection.",
    estimatedMinutes: 40,
    exercises: [
      {
        id: "goblet-squats",
        name: "Goblet Squats",
        muscle: "quads",
        equipment: "dumbbell",
        target: "10–12 Reps",
        stats: "3 Sets • 10–12 Reps • 90s Rest",
        notes: "Upright chest, sit between hips, knees out.",
        difficulty: "Moderate",
        restSeconds: 90,
        rounds: 3,
        illustration: "squat",
        videos: [{ title: "Goblet squat", youtubeId: "gCESNsDsbqk" }]
      }
    ]
  },
  {
    id: "wed",
    label: "Wed",
    title: "Wednesday: Active Recovery",
    description: "Aerobic base and joint mobility work.",
    estimatedMinutes: 30,
    exercises: [
      {
        id: "zone-2-cardio",
        name: "Zone 2 Cardio",
        muscle: "cardio",
        equipment: "cardio machine",
        target: "30 Mins • HR 105–120 BPM",
        stats: "30 Mins • HR 105–120 BPM",
        notes: "Brisk walk, light cycling, or light rowing.",
        difficulty: "Easy",
        restSeconds: 30,
        rounds: 1,
        illustration: "cardio",
        videos: [{ title: "Finding your Zone 2 pace", youtubeId: "1RqY5EYOM0k" }]
      }
    ]
  },
  {
    id: "thu",
    label: "Thu",
    title: "Thursday: Upper Body Hypertrophy",
    description: "Posture strengthening and back alignment.",
    estimatedMinutes: 40,
    exercises: [
      {
        id: "single-arm-db-rows",
        name: "Single-Arm DB Rows",
        muscle: "back",
        equipment: "dumbbell",
        target: "10 Reps/side",
        stats: "3 Sets • 10 Reps/side • 60s Rest",
        notes: "Pull dumbbell to hip, keeping elbow close.",
        difficulty: "Moderate",
        restSeconds: 60,
        rounds: 3,
        illustration: "row",
        videos: [{ title: "Single-arm dumbbell row", youtubeId: "pYcpY20QaE8" }]
      }
    ]
  },
  {
    id: "fri",
    label: "Fri",
    title: "Friday: Lower Body & Posterior Chain",
    description: "Glutes and hamstrings for joint support.",
    estimatedMinutes: 40,
    exercises: [
      {
        id: "bulgarian-split-squats",
        name: "Bulgarian Split Squats",
        muscle: "quads",
        equipment: "dumbbell",
        target: "8 Reps/leg",
        stats: "3 Sets • 8 Reps/leg • 90s Rest",
        notes: "Keep front foot flat; controls hip stability.",
        difficulty: "Hard",
        restSeconds: 90,
        rounds: 3,
        illustration: "split",
        videos: [{ title: "Bulgarian split squat", youtubeId: "2C-uNgKwPLE" }]
      }
    ]
  },
  {
    id: "sat",
    label: "Sat",
    title: "Saturday: Full Body Conditioning",
    description: "Endurance circuit and core strength.",
    estimatedMinutes: 35,
    exercises: [
      {
        id: "kettlebell-swings",
        name: "Kettlebell Swings",
        muscle: "glutes & hamstrings",
        equipment: "kettlebell",
        target: "12–15 Reps",
        stats: "3 Rounds • 12–15 Reps",
        notes: "Explode from the hips; power comes from glutes.",
        difficulty: "Moderate",
        restSeconds: 45,
        rounds: 3,
        illustration: "swing",
        videos: [{ title: "Kettlebell swing", youtubeId: "OPcG_thX6Dc" }]
      }
    ]
  },
  {
    id: "sun",
    label: "Sun",
    title: "Sunday: Rest & Recovery",
    description: "Full rest day for total muscle recovery.",
    estimatedMinutes: 20,
    exercises: [
      {
        id: "foam-rolling-walk",
        name: "Foam Rolling & Walk",
        muscle: "recovery",
        equipment: "bodyweight",
        target: "15–20 Mins • Light Pressure",
        stats: "15–20 Mins • Light Pressure",
        notes: "Focus on upper back, quads, and calves.",
        difficulty: "Easy",
        restSeconds: 30,
        rounds: 1,
        illustration: "recovery",
        videos: [
          { title: "Calf foam rolling", youtubeId: "w-e7YIpiok0" },
          { title: "Walking technique", youtubeId: "2SiZzfHanQY" }
        ]
      }
    ]
  }
];

// Extra movements to swap in or add; the plan's own exercises are part of the
// library too (see libraryFor).
const EXTRA_EXERCISES = [
  { id: "dumbbell-bench-press", name: "Dumbbell Bench Press", muscle: "chest", equipment: "dumbbell", target: "8–12 Reps", rounds: 3, restSeconds: 90, difficulty: "Moderate", illustration: "press", notes: "Lower until elbows are level with the bench." },
  { id: "machine-chest-press", name: "Machine Chest Press", muscle: "chest", equipment: "machine", target: "10–12 Reps", rounds: 3, restSeconds: 75, difficulty: "Easy", illustration: "press", notes: "Set the handles at mid-chest height." },
  { id: "incline-push-ups", name: "Incline Push-ups", muscle: "chest", equipment: "bodyweight", target: "10–15 Reps", rounds: 3, restSeconds: 60, difficulty: "Easy", illustration: "press", notes: "Hands on a bench or counter; keep a straight line." },
  { id: "barbell-rows", name: "Barbell Rows", muscle: "back", equipment: "barbell", target: "8–10 Reps", rounds: 3, restSeconds: 90, difficulty: "Moderate", illustration: "row", notes: "Hinge at the hips and keep the spine neutral." },
  { id: "seated-cable-rows", name: "Seated Cable Rows", muscle: "back", equipment: "machine", target: "10–12 Reps", rounds: 3, restSeconds: 75, difficulty: "Easy", illustration: "row", notes: "Pull to the navel without leaning back." },
  { id: "inverted-rows", name: "Inverted Rows", muscle: "back", equipment: "bodyweight", target: "8–12 Reps", rounds: 3, restSeconds: 60, difficulty: "Moderate", illustration: "pull", notes: "Bend the knees to make it easier." },
  { id: "back-squats", name: "Back Squats", muscle: "quads", equipment: "barbell", target: "5–8 Reps", rounds: 3, restSeconds: 120, difficulty: "Hard", illustration: "squat", notes: "Brace first, then sit down between the hips." },
  { id: "leg-press", name: "Leg Press", muscle: "quads", equipment: "machine", target: "10–12 Reps", rounds: 3, restSeconds: 90, difficulty: "Moderate", illustration: "squat", notes: "Keep the lower back on the pad." },
  { id: "bodyweight-squats", name: "Bodyweight Squats", muscle: "quads", equipment: "bodyweight", target: "15–20 Reps", rounds: 3, restSeconds: 60, difficulty: "Easy", illustration: "squat", notes: "Slow on the way down, whole foot planted." },
  { id: "romanian-deadlifts", name: "Romanian Deadlifts", muscle: "glutes & hamstrings", equipment: "barbell", target: "8–10 Reps", rounds: 3, restSeconds: 120, difficulty: "Moderate", illustration: "swing", notes: "Push the hips back; bar stays close to the legs." },
  { id: "dumbbell-romanian-deadlifts", name: "Dumbbell Romanian Deadlifts", muscle: "glutes & hamstrings", equipment: "dumbbell", target: "8–12 Reps", rounds: 3, restSeconds: 90, difficulty: "Moderate", illustration: "swing", notes: "Stop when the hamstrings are fully stretched." },
  { id: "leg-curls", name: "Leg Curls", muscle: "glutes & hamstrings", equipment: "machine", target: "10–15 Reps", rounds: 3, restSeconds: 60, difficulty: "Easy", illustration: "split", notes: "Control the return." },
  { id: "glute-bridges", name: "Glute Bridges", muscle: "glutes & hamstrings", equipment: "bodyweight", target: "12–15 Reps", rounds: 3, restSeconds: 60, difficulty: "Easy", illustration: "recovery", notes: "Pause for a second at the top." },
  { id: "overhead-press", name: "Overhead Press", muscle: "shoulders", equipment: "barbell", target: "6–10 Reps", rounds: 3, restSeconds: 90, difficulty: "Moderate", illustration: "press", notes: "Squeeze the glutes and keep the ribs down." },
  { id: "dumbbell-lateral-raises", name: "Dumbbell Lateral Raises", muscle: "shoulders", equipment: "dumbbell", target: "12–15 Reps", rounds: 3, restSeconds: 60, difficulty: "Easy", illustration: "press", notes: "Lead with the elbows, stop at shoulder height." },
  { id: "dumbbell-curls", name: "Dumbbell Curls", muscle: "arms", equipment: "dumbbell", target: "10–12 Reps", rounds: 3, restSeconds: 60, difficulty: "Easy", illustration: "pull", notes: "Elbows stay at your sides." },
  { id: "triceps-pushdowns", name: "Triceps Pushdowns", muscle: "arms", equipment: "machine", target: "10–15 Reps", rounds: 3, restSeconds: 60, difficulty: "Easy", illustration: "press", notes: "Only the forearms move." },
  { id: "plank", name: "Plank", muscle: "core", equipment: "bodyweight", target: "30–60 Secs", rounds: 3, restSeconds: 45, difficulty: "Moderate", illustration: "recovery", notes: "Squeeze glutes and brace; no sagging hips." },
  { id: "dead-bugs", name: "Dead Bugs", muscle: "core", equipment: "bodyweight", target: "8–10 Reps/side", rounds: 3, restSeconds: 45, difficulty: "Easy", illustration: "recovery", notes: "Press the lower back into the floor." },
  { id: "brisk-walk", name: "Brisk Walk", muscle: "cardio", equipment: "bodyweight", target: "30 Mins", rounds: 1, restSeconds: 30, difficulty: "Easy", illustration: "cardio", notes: "A pace where you can still hold a conversation." },
  { id: "stationary-bike", name: "Stationary Bike", muscle: "cardio", equipment: "cardio machine", target: "30 Mins", rounds: 1, restSeconds: 30, difficulty: "Easy", illustration: "cardio", notes: "Steady resistance, easy breathing." },
  { id: "mobility-flow", name: "Mobility Flow", muscle: "recovery", equipment: "bodyweight", target: "10–15 Mins", rounds: 1, restSeconds: 30, difficulty: "Easy", illustration: "recovery", notes: "Hips, upper back and ankles." }
];

const PROGRAM_KEY = "program";
const MUSCLES = ["chest", "back", "shoulders", "arms", "quads", "glutes & hamstrings", "core", "cardio", "recovery"];
const EQUIPMENT = ["bodyweight", "dumbbell", "barbell", "kettlebell", "machine", "cardio machine", "other"];
const GROUPS = ["A", "B", "C", "D"];
const LIMITS = { rounds: { min: 1, max: 20 }, restSeconds: { min: 5, max: 900 }, name: 60, target: 60, notes: 200 };
const WORK_SECONDS_PER_ROUND = 45;

const BUILT_IN_EXERCISES = WORKOUT_DATA.flatMap((day) => day.exercises).concat(EXTRA_EXERCISES);

function libraryFor(program) {
  return BUILT_IN_EXERCISES.concat(program.customExercises);
}

function findExercise(program, id) {
  return libraryFor(program).find((exercise) => exercise.id === id) || null;
}

function cleanText(value, maxLength) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

function cleanInteger(value, limits, fallback) {
  const number = toNumber(value);
  return Number.isInteger(number) && number >= limits.min && number <= limits.max ? number : fallback;
}

// Everything adjustable about an exercise on a day; invalid values fall back to
// what the library recommends.
function sanitizeItem(raw, exercise) {
  return {
    id: exercise.id,
    rounds: cleanInteger(raw.rounds, LIMITS.rounds, exercise.rounds),
    target: cleanText(raw.target, LIMITS.target) || exercise.target,
    restSeconds: cleanInteger(raw.restSeconds, LIMITS.restSeconds, exercise.restSeconds),
    group: GROUPS.includes(raw.group) ? raw.group : ""
  };
}

function sanitizeCustomExercise(raw) {
  if (!raw || typeof raw !== "object") return null;
  const id = cleanText(raw.id, 100);
  const name = cleanText(raw.name, LIMITS.name);
  if (!id.startsWith("custom-") || !name) return null;
  const csvIdentity = cleanText(raw.csvIdentity, 256);
  return {
    id,
    name,
    muscle: MUSCLES.includes(raw.muscle) ? raw.muscle : "",
    equipment: EQUIPMENT.includes(raw.equipment) ? raw.equipment : "other",
    target: cleanText(raw.target, LIMITS.target) || "8–12 Reps",
    rounds: cleanInteger(raw.rounds, LIMITS.rounds, 3),
    restSeconds: cleanInteger(raw.restSeconds, LIMITS.restSeconds, 90),
    difficulty: "Custom",
    illustration: "custom",
    notes: cleanText(raw.notes, LIMITS.notes),
    ...(csvIdentity ? { csvIdentity } : {}),
    custom: true
  };
}

function loggedCustomExerciseIds() {
  const log = Object(storage.get("workoutLog", null));
  const ids = new Set();
  for (const session of Object.values(log)) {
    for (const id of Object.keys(Object(Object(session).entries))) {
      if (id.startsWith("custom-")) ids.add(id);
    }
  }
  return ids;
}

function loadProgram() {
  const saved = Object(storage.get(PROGRAM_KEY, null));
  const program = { days: {}, customExercises: [], retiredCustomExerciseIds: [] };

  for (const raw of Array.isArray(saved.customExercises) ? saved.customExercises : []) {
    const exercise = sanitizeCustomExercise(raw);
    if (exercise && !findExercise(program, exercise.id)) program.customExercises.push(exercise);
  }

  const activeIds = new Set(program.customExercises.map(({ id }) => id));
  const loggedIds = loggedCustomExerciseIds();
  program.retiredCustomExerciseIds = [...new Set(
    (Array.isArray(saved.retiredCustomExerciseIds) ? saved.retiredCustomExerciseIds : [])
      .map((id) => cleanText(id, 100))
      .filter((id) => id.startsWith("custom-"))
      .concat([...loggedIds])
      .filter((id) => !activeIds.has(id))
  )];

  const savedDays = Object(saved.days);
  for (const { id: dayId } of WORKOUT_DATA) {
    if (!Array.isArray(savedDays[dayId])) continue;
    const items = [];
    for (const raw of savedDays[dayId]) {
      const exercise = findExercise(program, Object(raw).id);
      // The log is keyed by day and exercise, so an exercise appears once a day.
      if (exercise && !items.some((item) => item.id === exercise.id)) items.push(sanitizeItem(raw, exercise));
    }
    program.days[dayId] = items;
  }

  return program;
}

function saveProgram(program) {
  return storage.set(PROGRAM_KEY, program);
}

function dayItems(program, dayId) {
  if (program.days[dayId]) return program.days[dayId];
  return WORKOUT_DATA.find((day) => day.id === dayId).exercises.map((exercise) => sanitizeItem({}, exercise));
}

function statsText({ rounds, target, restSeconds }) {
  return `${rounds} ${rounds === 1 ? "Set" : "Sets"} • ${target} • ${restSeconds}s Rest`;
}

function resolveItem(program, item) {
  const exercise = findExercise(program, item.id);
  const unchanged = ["rounds", "target", "restSeconds"].every((field) => item[field] === exercise[field]);
  return { ...exercise, ...item, stats: unchanged && exercise.stats ? exercise.stats : statsText(item) };
}

function exerciseDuration(exercise) {
  const timed = exercise.target.match(/(\d+)\s*min/i);
  return exercise.rounds * (timed ? Number(timed[1]) : (WORK_SECONDS_PER_ROUND + exercise.restSeconds) / 60);
}

function calibratedEstimateMinutes(day, originalItems, exercises) {
  const originalRaw = originalItems.reduce((total, exercise) => total + exerciseDuration(exercise), 0);
  const originalIds = new Set(originalItems.map(({ id }) => id));
  const scaled = exercises
    .filter(({ id }) => originalIds.has(id))
    .reduce((total, exercise) => total + exerciseDuration(exercise), 0)
    * (day.estimatedMinutes / originalRaw);
  const addedRaw = exercises
    .filter(({ id }) => !originalIds.has(id))
    .reduce((total, exercise) => total + exerciseDuration(exercise), 0);
  const minutes = scaled + addedRaw;
  return Math.max(0, Math.ceil((minutes - 1e-9) / 5) * 5);
}

// The plan as the pages render it. Untouched days are the original objects.
function resolveDays(program) {
  return WORKOUT_DATA.map((day) => {
    if (!program.days[day.id]) return day;
    const exercises = program.days[day.id].map((item) => resolveItem(program, item));
    const originalItems = day.exercises.map((exercise) => resolveItem(program, sanitizeItem({}, exercise)));
    return {
      ...day,
      exercises,
      estimatedMinutes: calibratedEstimateMinutes(day, originalItems, exercises)
    };
  });
}

function withDay(program, dayId, items) {
  return { ...program, days: { ...program.days, [dayId]: items } };
}

function addExercise(program, dayId, exerciseId) {
  const items = dayItems(program, dayId);
  const exercise = findExercise(program, exerciseId);
  if (!exercise || items.some((item) => item.id === exerciseId)) return program;
  return withDay(program, dayId, [...items, sanitizeItem({}, exercise)]);
}

function removeExercise(program, dayId, exerciseId) {
  return withDay(program, dayId, dayItems(program, dayId).filter((item) => item.id !== exerciseId));
}

function swapExercise(program, dayId, exerciseId, replacementId) {
  const items = dayItems(program, dayId);
  const replacement = findExercise(program, replacementId);
  if (!replacement || items.some((item) => item.id === replacementId)) return program;
  return withDay(program, dayId, items.map((item) =>
    item.id === exerciseId ? sanitizeItem({ group: item.group }, replacement) : item
  ));
}

function moveExercise(program, dayId, exerciseId, offset) {
  const items = [...dayItems(program, dayId)];
  const from = items.findIndex((item) => item.id === exerciseId);
  const to = from + offset;
  if (from < 0 || to < 0 || to >= items.length) return program;
  items.splice(to, 0, ...items.splice(from, 1));
  return withDay(program, dayId, items);
}

function updateExercise(program, dayId, exerciseId, patch) {
  const exercise = findExercise(program, exerciseId);
  return withDay(program, dayId, dayItems(program, dayId).map((item) =>
    item.id === exerciseId ? sanitizeItem({ ...item, ...patch }, exercise) : item
  ));
}

// Returns the new program plus the exercise it created. The id never changes
// afterwards, so the exercise's history stays attached to it.
function createCustomExercise(program, fields) {
  const slug = cleanText(fields.name, LIMITS.name).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  const base = `custom-${slug || "exercise"}`;
  const retiredIds = Array.isArray(program.retiredCustomExerciseIds) ? program.retiredCustomExerciseIds : [];
  let id = base;
  for (let suffix = 2; findExercise(program, id) || retiredIds.includes(id); suffix += 1) id = `${base}-${suffix}`;

  const exercise = sanitizeCustomExercise({ ...fields, id });
  if (!exercise) throw new Error("Give the exercise a name first.");
  return {
    program: {
      ...program,
      customExercises: [...program.customExercises, exercise],
      retiredCustomExerciseIds: retiredIds
    },
    exercise
  };
}

function deleteCustomExercise(program, exerciseId) {
  const days = {};
  for (const [dayId, items] of Object.entries(program.days)) {
    days[dayId] = items.filter((item) => item.id !== exerciseId);
  }
  const customExercises = program.customExercises.filter((exercise) => exercise.id !== exerciseId);
  const retiredCustomExerciseIds = Array.isArray(program.retiredCustomExerciseIds) ? program.retiredCustomExerciseIds : [];
  const wasCustomExerciseDeleted = customExercises.length !== program.customExercises.length;
  return {
    ...program,
    days,
    customExercises,
    retiredCustomExerciseIds: wasCustomExerciseDeleted && !retiredCustomExerciseIds.includes(exerciseId)
      ? [...retiredCustomExerciseIds, exerciseId]
      : retiredCustomExerciseIds
  };
}

// Custom exercises stay in the library so logged history keeps its names.
function restoreProgram(program) {
  return { ...program, days: {}, customExercises: program.customExercises };
}

// Splits the library into likely substitutes (same muscle group) and the rest,
// leaving out what the day already contains.
function exerciseChoices(program, dayId, { muscle = "", equipment = "" } = {}) {
  const used = dayItems(program, dayId).map((item) => item.id);
  const available = libraryFor(program).filter((exercise) =>
    !used.includes(exercise.id) && (!equipment || exercise.equipment === equipment)
  );
  return {
    suggested: available.filter((exercise) => muscle && exercise.muscle === muscle),
    others: available.filter((exercise) => !muscle || exercise.muscle !== muscle)
  };
}

function exerciseName(program, id) {
  const exercise = findExercise(program, id);
  if (exercise) return exercise.name;
  return id.replace(/^custom-/, "").replace(/-/g, " ");
}

function groupText(day, exercise) {
  if (!exercise.group) return "";
  const others = day.exercises.filter((item) => item.group === exercise.group && item.id !== exercise.id);
  if (others.length === 0) return "";
  const kind = others.length === 1 ? "Superset" : "Circuit";
  return `${kind} ${exercise.group} with ${others.map((item) => item.name).join(", ")} — go straight to the next one, rest after the last.`;
}

const WorkoutProgram = {
  WORKOUT_DATA,
  PROGRAM_KEY,
  MUSCLES,
  EQUIPMENT,
  GROUPS,
  LIMITS,
  libraryFor,
  findExercise,
  loadProgram,
  saveProgram,
  dayItems,
  resolveDays,
  addExercise,
  removeExercise,
  swapExercise,
  moveExercise,
  updateExercise,
  createCustomExercise,
  deleteCustomExercise,
  restoreProgram,
  exerciseChoices,
  exerciseName,
  groupText
};

/* istanbul ignore next */
if (typeof window !== "undefined") {
  window.WorkoutProgram = WorkoutProgram;
}

/* istanbul ignore next */
if (typeof module !== "undefined") {
  module.exports = WorkoutProgram;
}
})();
