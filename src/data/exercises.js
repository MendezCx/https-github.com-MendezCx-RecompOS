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
  { name: 'Hanging Leg Raises', group: 'Core / Abs', pr: 0 }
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
