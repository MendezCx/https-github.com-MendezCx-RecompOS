// "pr" is a legacy single-set volume baseline (weight x reps) used only until
// you have logged that lift in the app; after that PRs compare against your own history.
export const EXERCISE_LIBRARY = [
  { name: 'Bench Press', group: 'Chest', pr: 135 },
  { name: 'Incline Dumbbell Press', group: 'Chest', pr: 60 },
  { name: 'Pec Fly Machine', group: 'Chest', pr: 935 },
  { name: 'Cable Lateral Raises', group: 'Shoulders', pr: 200 },
  { name: 'Overhead Triceps Rope Extension', group: 'Arms / Grip', pr: 720 },
  { name: 'Triceps Pushdown Shortbar', group: 'Arms / Grip', pr: 900 },
  { name: 'Incline Bench Dumbbell Curls', group: 'Arms / Grip', pr: 200 },
  { name: 'Lat Pulldown', group: 'Back', pr: 1200 },
  { name: 'Seated Cable Row', group: 'Back', pr: 1200 },
  { name: 'Leg Extension', group: 'Legs', pr: 975 },
  { name: 'Leg Curl', group: 'Legs', pr: 975 },
  { name: 'Hip Adductor', group: 'Legs', pr: 975 },
  { name: 'Hip Abductor', group: 'Legs', pr: 975 },
  { name: 'Cable Abs Crunches', group: 'Core / Abs', pr: 1120 },
  { name: 'Hanging Leg Raises', group: 'Core / Abs', pr: 0 },
  // The rest of the lifts in your sheet's benchmarks table, named the way your daily notes and set log name them.
  { name: 'Machine Chest Press', group: 'Chest', pr: 0 },
  { name: 'Incline Bench Press', group: 'Chest', pr: 0 },
  { name: 'Assisted Dips', group: 'Chest', pr: 0 },
  { name: 'Deadlift', group: 'Back', pr: 0 },
  { name: 'Chest-Supported Row', group: 'Back', pr: 0 },
  { name: 'Shoulder Press', group: 'Shoulders', pr: 0 },
  { name: 'Arnold Press', group: 'Shoulders', pr: 0 },
  { name: 'Rear Delt Fly Machine', group: 'Shoulders', pr: 0 },
  { name: 'Barbell Curl', group: 'Arms / Grip', pr: 0 },
  { name: 'Short-Bar Curl', group: 'Arms / Grip', pr: 0 },
  { name: 'EZ Preacher Curl', group: 'Arms / Grip', pr: 0 },
  { name: 'Hammer Curl', group: 'Arms / Grip', pr: 0 },
  { name: 'Farmer Carry', group: 'Arms / Grip', pr: 0 },
  { name: 'Barbell Squat', group: 'Legs', pr: 0 },
  { name: 'Leg Press', group: 'Legs', pr: 0 },
  { name: 'Calf Raise', group: 'Legs', pr: 0 }
];

export const MUSCLE_GROUPS = ['Chest', 'Shoulders', 'Arms / Grip', 'Back', 'Legs', 'Core / Abs'];

export const allExercises = (settings) => [
  ...EXERCISE_LIBRARY,
  ...((settings && settings.customExercises) || []).map((e) => ({ pr: 0, ...e }))
];

const t = (name, exercises) => ({
  id: `tpl-${name.toLowerCase().replace(/[^a-z]+/g, '-')}`,
  name,
  exercises: exercises.map(([exercise, group, sets, repMin, repMax]) => ({ exercise, group, sets, repMin, repMax }))
});

export const DEFAULT_TEMPLATES = [
  t('Push A', [
    ['Bench Press', 'Chest', 3, 6, 10],
    ['Incline Dumbbell Press', 'Chest', 3, 8, 12],
    ['Pec Fly Machine', 'Chest', 3, 10, 15],
    ['Cable Lateral Raises', 'Shoulders', 3, 10, 15],
    ['Triceps Pushdown Shortbar', 'Arms / Grip', 3, 10, 15],
    ['Overhead Triceps Rope Extension', 'Arms / Grip', 3, 10, 15]
  ]),
  t('Pull A', [
    ['Lat Pulldown', 'Back', 3, 8, 12],
    ['Seated Cable Row', 'Back', 3, 8, 12],
    ['Incline Bench Dumbbell Curls', 'Arms / Grip', 3, 10, 15],
    ['Cable Abs Crunches', 'Core / Abs', 3, 10, 15]
  ]),
  t('Legs A', [
    ['Leg Extension', 'Legs', 3, 10, 15],
    ['Leg Curl', 'Legs', 3, 10, 15],
    ['Hip Adductor', 'Legs', 3, 10, 15],
    ['Hip Abductor', 'Legs', 3, 10, 15],
    ['Hanging Leg Raises', 'Core / Abs', 3, 8, 15]
  ])
];

export const SEED_FOODS = [
  { name: 'ON Whey (1 Scoop)', protein: 24, calories: 120 },
  { name: 'ON Whey (2 Scoops)', protein: 48, calories: 240 },
  { name: 'Chobani Nonfat Plain Greek Yogurt', protein: 14, calories: 90 },
  { name: 'Homemade Steak Sopes (2x)', protein: 26, calories: 460 },
  { name: 'Bistec con Papas & White Rice', protein: 31, calories: 535 },
  { name: 'Pressed Wellness Smoothie (296ml)', protein: 1, calories: 140 },
  { name: 'Chicken Burrito Con Todo', protein: 58, calories: 900 },
  { name: 'Monster Ultra Zero Sugar', protein: 0, calories: 10 }
];

// ---- Direct vs indirect work -------------------------------------------------------------------
// A set trains its own group DIRECTLY. Many lifts also work other groups INDIRECTLY (a bench press also loads the
// shoulders and triceps). Indirect sets are counted at half weight and always shown as an ESTIMATE: how much a
// muscle really gets from a compound lift varies by person and technique. Groups are the six used above.
export const INDIRECT_WEIGHT = 0.5;

const SECONDARY_BY_NAME = {
  'Bench Press': ['Shoulders', 'Arms / Grip'],
  'Incline Dumbbell Press': ['Shoulders', 'Arms / Grip'],
  'Pec Fly Machine': ['Shoulders'],
  'Lat Pulldown': ['Arms / Grip'],
  'Seated Cable Row': ['Arms / Grip'],
  'Hanging Leg Raises': ['Arms / Grip'],
  Deadlift: ['Legs', 'Arms / Grip']
};

// Explicit `secondary` on an exercise wins, then the table above, then a name-based guess for custom exercises.
export function secondaryFor(ex) {
  if (!ex) return [];
  const valid = (arr) => [...new Set((arr || []).filter((g) => MUSCLE_GROUPS.includes(g) && g !== ex.group))];
  if (Array.isArray(ex.secondary)) return valid(ex.secondary);
  if (SECONDARY_BY_NAME[ex.name]) return valid(SECONDARY_BY_NAME[ex.name]);
  const n = String(ex.name || '').toLowerCase();
  if (ex.group === 'Chest' && /press|dip|push[- ]?up/.test(n)) return valid(['Shoulders', 'Arms / Grip']);
  if (ex.group === 'Shoulders' && /press/.test(n)) return valid(['Arms / Grip']);
  if (ex.group === 'Back' && /row|pulldown|pull[- ]?up|chin/.test(n)) return valid(['Arms / Grip']);
  if (ex.group === 'Legs' && /deadlift|rdl|romanian|good ?morning/.test(n)) return valid(['Back']);
  return [];
}
