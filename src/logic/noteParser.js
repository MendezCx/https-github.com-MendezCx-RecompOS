// Reads a workout written in a notes app ("Bench Press / 135lb x 8 / ..."). Pure: no imports, no clock, no storage, so it can be
// tested anywhere. It only READS text; nothing is saved from here. Conventions were taken from a real six-week note and checked
// against the sheet that was kept from it (see tests and docs/V2.7.md):
//   - "Bar x 12" is 45 lb on a barbell or the leg press, but 15 lb on an EZ bar ("Bar + 20lb" adds to it)
//   - "25lb x 10 right hand and 7 left hand" is two sets
//   - a bare number under an exercise is a bodyweight set ("10", "10", "12")
//   - "Part 2", or the same date heading twice, is a second session that day (a two-a-day)
//   - timed holds, failed attempts and cardio are NOT sets (reported separately, never lost)

const NUM = '(\\d+(?:\\.\\d+)?|\\.\\d+)';
const DATE_RE = /(?<![\d.])(\d{1,2})\/(\d{1,2})(?![\d/])/;
const SET_RE = new RegExp('^~?\\s*' + NUM + '\\s*(?:lbs?)?\\s*(?:\\(\\s*bar\\s*\\))?\\s*x\\s*(~?)(\\d+)\\b(.*)$', 'i');
const BAR_RE = new RegExp('^bar\\s*(?:\\(\\s*~?\\s*' + NUM + '\\s*(?:lbs?)?\\s*\\))?\\s*(?:\\+\\s*' + NUM + '\\s*(?:lbs?)?)?\\s*x\\s*(~?)(\\d+)\\b(.*)$', 'i');
const WEIGHT_LED_RE = new RegExp('^~?\\s*' + NUM + '\\s*(?:lbs?)?\\s*(?:-|x)\\s*(.*)$', 'i');
const TIMED_RE = /^~?\s*(\d+(?:\.\d+)?)\s*(?:secs?|seconds?)\b/i;
const TIMED_WEIGHT_RE = new RegExp('^' + NUM + '\\s*(?:lbs?)?\\s*~\\s*(\\d+)\\s*(?:secs?|seconds?)\\b', 'i');
const CARDIO_RE = /miles?\b|minutes?|mintues|minties|\bmins?\b|jump ?rope|basketball|treadmill|\bbik(?:e|ing)\b|\brun(?:ning)?\b|\bwalk(?:ing)?\b|\bcardio\b/i;
const MAX_JOIN = 4;

export const BAR_LB = 45;
export const EZ_BAR_LB = 15;

const clean = (s) =>
  String(s ?? '')
    .replace(/\u00d7/g, 'x')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[ \t]+/g, ' ')
    .trim();

// Lines that wrap inside a (bracketed comment) are glued back together; blank lines are dropped.
export function toLines(text) {
  const raw = String(text ?? '').split(/\r?\n|\f/).map(clean).filter(Boolean);
  const out = [];
  for (let i = 0; i < raw.length; i++) {
    let line = raw[i];
    let joined = 0;
    while ((line.match(/\(/g) || []).length > (line.match(/\)/g) || []).length && i + 1 < raw.length && joined < MAX_JOIN) {
      line += ' ' + raw[++i];
      joined++;
    }
    out.push(line);
  }
  return out;
}

// "10/26" with no year: the most recent such date that is not in the future.
export function inferDate(month, day, today) {
  const [ty, tm, td] = String(today).split('-').map(Number);
  const valid = (y) => {
    const d = new Date(Date.UTC(y, month - 1, day));
    return d.getUTCMonth() === month - 1 && d.getUTCDate() === day;
  };
  let y = ty;
  if (month > tm || (month === tm && day > td)) y -= 1;
  if (!valid(y)) return null;
  return `${y}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

const isCardioLine = (l) => CARDIO_RE.test(l) && !/lunge/i.test(l);

function headerParts(line) {
  const notes = [];
  let name = line.replace(/\(([^)]*)\)/g, (_m, c) => {
    if (c.trim()) notes.push(c.trim());
    return ' ';
  });
  const dash = name.match(/\s-\s+(.*)$/);
  if (dash) {
    notes.push(dash[1].trim());
    name = name.slice(0, dash.index);
  }
  name = name.replace(/@/g, ' ').replace(/\b\d+\s*\u00b0/g, ' ').replace(/\u00b0/g, ' ').replace(/\s+/g, ' ').replace(/[:\s-]+$/, '').trim();
  return { name, note: notes.join('; ') };
}

const barDefault = (exName) => (/\bez\b|preach/i.test(exName || '') ? EZ_BAR_LB : BAR_LB);

/**
 * @param {string} text
 * @param {{today:string}} opts   today = 'YYYY-MM-DD' (used to work out missing years and to date a note with no date at all)
 * @returns {{days:Array, unreadable:Array<{line:string,reason:string}>, stats:object}}
 */
export function parseNote(text, { today }) {
  const days = new Map();
  const unreadable = [];
  let cur = null;
  let ex = null;
  let part = 1;
  const seenHeadings = {};

  const dayFor = (date, guessed) => {
    if (!days.has(date)) days.set(date, { date, dateGuessed: guessed, twoADay: false, exercises: [], cardio: [] });
    return days.get(date);
  };
  const ensureDay = () => {
    if (!cur) {
      cur = today;
      dayFor(cur, true);
    }
    return days.get(cur);
  };

  for (const line of toLines(text)) {
    const low = line.toLowerCase();

    const pm = low.match(/^part\s*(\d+)/);
    if (pm) {
      part = Number(pm[1]);
      if (part >= 2 && cur) days.get(cur).twoADay = true;
      ex = null;
      continue;
    }

    const setLike = /^~?\s*(\d|bar\b)/i.test(line) && /\bx\b/i.test(line);
    const dm = line.match(DATE_RE);
    if (dm && !setLike && line.length < 40 && !isCardioLine(line)) {
      const date = inferDate(Number(dm[1]), Number(dm[2]), today);
      if (date) {
        seenHeadings[date] = (seenHeadings[date] || 0) + 1;
        cur = date;
        const d = dayFor(date, false);
        if (seenHeadings[date] > 1) d.twoADay = true; // the same date written twice = a second session
        part = seenHeadings[date] > 1 ? 2 : 1;
        ex = null;
        continue;
      }
    }
    if (/^today\b/i.test(line) && line.length < 40 && !setLike) {
      cur = today;
      dayFor(today, false);
      ex = null;
      continue;
    }

    // ---- weight x reps (also "20lb x 1 & 15lb x 16", and "10 right hand and 7 left hand")
    if (/^~?\s*(\d|\.\d|bar\b)/i.test(line) && !TIMED_WEIGHT_RE.test(line)) {
      const lr = line.match(/^(.*?x\s*)(\d+)\s*right\s*hand\s*(?:and|&)\s*(\d+)\s*left\s*hand/i);
      const pieces = lr ? [`${lr[1]}${lr[2]} (right hand)`, `${lr[1]}${lr[3]} (left hand)`] : line.split(/\s*&\s*/);
      let any = false;
      for (const p of pieces) {
        const bm = p.match(BAR_RE);
        const wm = bm ? null : p.match(SET_RE);
        if (!bm && !wm) continue;
        const D = ensureDay();
        if (!ex) {
          ex = { rawName: '', name: '', note: '', part, sets: [], failed: [], timed: [] };
          D.exercises.push(ex);
          unreadable.push({ line: p, reason: 'a set with no exercise name above it' });
        }
        if (bm) {
          const written = bm[1] !== undefined;
          const weight = (written ? Number(bm[1]) : barDefault(ex.name)) + (bm[2] !== undefined ? Number(bm[2]) : 0);
          const reps = Number(bm[4]);
          ex.sets.push({ weight, reps, note: bm[5].replace(/^[\s(-]+|[\s)-]+$/g, ''), bar: written ? 'written' : 'assumed', approx: bm[3] === '~', raw: p });
        } else {
          const reps = Number(wm[3]);
          const weight = Number(wm[1]);
          const note = wm[4].replace(/^[\s(-]+|[\s)-]+$/g, '');
          if (reps === 0) ex.failed.push({ weight, line: p });
          else ex.sets.push({ weight, reps, note, bar: null, approx: wm[2] === '~' || /^~/.test(p.trim()), raw: p });
        }
        any = true;
      }
      if (any) continue;
    }

    // ---- timed holds ("20sec", "~20secs", "35lb ~ 35secs")
    const tw = line.match(TIMED_WEIGHT_RE);
    const tm = tw ? null : line.match(TIMED_RE);
    if (tw || tm) {
      ensureDay();
      if (ex) ex.timed.push({ seconds: Number(tw ? tw[2] : tm[1]), weight: tw ? Number(tw[1]) : 0, line });
      else unreadable.push({ line, reason: 'a timed hold with no exercise name above it' });
      continue;
    }

    // ---- bodyweight reps ("10")
    const bw = line.match(/^(\d{1,3})$/);
    if (bw) {
      if (ex && !ex.cardio) {
        ex.sets.push({ weight: 0, reps: Number(bw[1]), note: '', bar: null, approx: false, raw: line });
        ensureDay();
      } else unreadable.push({ line, reason: 'a number with no exercise above it' });
      continue;
    }

    // ---- cardio (kept out of sets)
    if (isCardioLine(line)) {
      ensureDay();
      days.get(cur).cardio.push(line);
      ex = { rawName: line, name: line, note: '', part, sets: [], failed: [], timed: [], cardio: true };
      continue;
    }

    // ---- a weight with no reps: a failed or incomplete attempt ("135 - failed", "115lb x")
    if (WEIGHT_LED_RE.test(line) || /^~?\s*\d+(?:\.\d+)?\s*(?:lbs?)?\s*x\s*$/i.test(line) || /^bar\b/i.test(line)) {
      const m = line.match(WEIGHT_LED_RE);
      ensureDay();
      if (ex && !ex.cardio) ex.failed.push({ weight: m ? Number(m[1]) : 0, line });
      else unreadable.push({ line, reason: 'a weight with no reps' });
      continue;
    }

    // ---- otherwise an exercise heading
    const { name, note } = headerParts(line);
    if (!name || name.length < 2) {
      unreadable.push({ line, reason: 'could not understand this line' });
      continue;
    }
    const D = ensureDay();
    ex = { rawName: line, name, note, part, sets: [], failed: [], timed: [] };
    D.exercises.push(ex);
  }

  // headings that ended up with nothing under them are reported, not silently dropped
  for (const d of days.values()) {
    d.exercises = d.exercises.filter((e) => {
      if (e.sets.length || e.failed.length || e.timed.length) return true;
      if (e.rawName) unreadable.push({ line: e.rawName, reason: 'no sets were found under this line' });
      return false;
    });
  }
  const list = [...days.values()].filter((d) => d.exercises.length || d.cardio.length).sort((a, b) => (a.date < b.date ? -1 : 1));
  const sets = list.reduce((a, d) => a + d.exercises.reduce((b, e) => b + e.sets.length, 0), 0);
  return {
    days: list,
    unreadable,
    stats: {
      days: list.length,
      sets,
      volume: list.reduce((a, d) => a + d.exercises.reduce((b, e) => b + e.sets.reduce((c, s) => c + s.weight * s.reps, 0), 0), 0),
      failed: list.reduce((a, d) => a + d.exercises.reduce((b, e) => b + e.failed.length, 0), 0),
      timed: list.reduce((a, d) => a + d.exercises.reduce((b, e) => b + e.timed.length, 0), 0),
      cardio: list.reduce((a, d) => a + d.cardio.length, 0)
    }
  };
}

// ---------------------------------------------------------------- joining several screenshots
// Consecutive screenshots usually overlap by a few lines. Lines repeated at the seam are dropped so no set is counted twice.
export function joinTranscripts(texts) {
  const norm = (l) => l.trim().toLowerCase().replace(/\s+/g, ' ');
  let out = [];
  for (const t of texts) {
    const lines = String(t ?? '').split(/\r?\n/).map((l) => l.trimEnd());
    while (lines.length && !lines[0].trim()) lines.shift();
    while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
    if (!out.length) {
      out = lines;
      continue;
    }
    let k = Math.min(15, out.length, lines.length);
    for (; k >= 2; k--) {
      const same = out.slice(-k).every((l, i) => norm(l) === norm(lines[i]));
      const meaningful = k >= 3 || out.slice(-k).some((l) => /[a-z]/i.test(l));
      if (same && meaningful) break;
    }
    out = out.concat(k >= 2 ? lines.slice(k) : lines);
  }
  return out.join('\n');
}

// ---------------------------------------------------------------- naming
const TYPO = {
  cabel: 'cable', barl: 'bar', dealt: 'delt', chess: 'chest', overheard: 'overhead', should: 'shoulder', tricpes: 'triceps', tricep: 'triceps',
  trices: 'triceps', harmer: 'hammer', preach: 'preacher', crunchs: 'crunch', crunches: 'crunch', curls: 'curl', raises: 'raise', flys: 'fly',
  rows: 'row', situps: 'situp', ups: 'up', pushdowns: 'pushdown', adduction: 'adductor', abduction: 'abductor', seat: 'seated', dips: 'dip',
  bicep: 'biceps', pulldowns: 'pulldown', facepull: 'facepull', lifts: 'lift', raise: 'raise'
};
const STOP = new Set(['machine', 'the', 'on', 'my', 'side', 'part', 'of', 'normal', 'regular', 'single', 'hand', 'arm', 'cable', 'rope', 'bar', 'ez', 'short', 'grip', 'behind', 'leg', 'hip']);

export function tokensOf(name) {
  return String(name ?? '')
    .toLowerCase()
    .replace(/[^a-z ]+/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => TYPO[w] || w)
    .map((w) => (w.length > 4 && w.endsWith('s') && !['press', 'triceps', 'biceps', 'abs'].includes(w) ? w.slice(0, -1) : w));
}
export const exerciseKey = (name) => [...new Set(tokensOf(name))].sort().join(' ');

// Spellings seen in real notes that clearly mean one of the app's exercises (a head start; your own choices are remembered too).
const BUILTIN = [
  ['Pec Fly', 'Pec Fly Machine'], ['Pec Flys', 'Pec Fly Machine'], ['Machine Chest Fly', 'Pec Fly Machine'], ['Chest Fly', 'Pec Fly Machine'],
  ['Chest Press', 'Machine Chest Press'], ['Chest Press Machine', 'Machine Chest Press'],
  ['Ez Bar Preacher curl', 'EZ Preacher Curl'], ['Preacher Curls', 'EZ Preacher Curl'], ['Preacher curl ez bar', 'EZ Preacher Curl'], ['Preacher Ez bar bell curl', 'EZ Preacher Curl'], ['Preach Curls', 'EZ Preacher Curl'], ['Preacher Curls ez bar', 'EZ Preacher Curl'],
  ['Cable Row', 'Seated Cable Row'], ['Seat Cable Row', 'Seated Cable Row'], ['Seated Row', 'Seated Cable Row'], ['Seat cable rows', 'Seated Cable Row'],
  ['Cable Lat Pull Down', 'Lat Pulldown'], ['Lat Pull Down', 'Lat Pulldown'],
  ['Cable Lateral', 'Cable Lateral Raises'], ['Lateral Raises cable', 'Cable Lateral Raises'], ['Cabel Lateral Raises', 'Cable Lateral Raises'], ['Lateral Raises Cabel', 'Cable Lateral Raises'],
  ['Adductor', 'Hip Adductor'], ['Hip Adduction', 'Hip Adductor'], ['Leg Adduction', 'Hip Adductor'], ['Adduction legs', 'Hip Adductor'],
  ['Abductor', 'Hip Abductor'], ['Leg Abductor', 'Hip Abductor'], ['Abductor legs', 'Hip Abductor'],
  ['Cable Crunches', 'Cable Abs Crunches'], ['Cable rope crunchs', 'Cable Abs Crunches'], ['Cable rope abs crunchs', 'Cable Abs Crunches'], ['Cable Abs crunches', 'Cable Abs Crunches'],
  ['Overhead Triceps', 'Overhead Triceps Rope Extension'], ['Overhead Triceps extension', 'Overhead Triceps Rope Extension'], ['Overhead Triceps Cable', 'Overhead Triceps Rope Extension'], ['Cable Overhead Triceps', 'Overhead Triceps Rope Extension'], ['overhead triceps cable rope', 'Overhead Triceps Rope Extension'], ['Overheard Triceps', 'Overhead Triceps Rope Extension'],
  ['Triceps Pushdown', 'Triceps Pushdown Shortbar'], ['Tricpes pushdown short bar', 'Triceps Pushdown Shortbar'], ['Cable Pushdown Triceps (short bar)', 'Triceps Pushdown Shortbar'], ['Pushdown Cable triceps', 'Triceps Pushdown Shortbar'],
  ['Incline Dumbbell Curls', 'Incline Bench Dumbbell Curls'], ['Incline seating biceps', 'Incline Bench Dumbbell Curls'], ['Bench Incline dumbbell biceps curls', 'Incline Bench Dumbbell Curls'],
  ['Normal Barbell Bench Press', 'Bench Press'], ['Incline dumbbell bench press', 'Incline Dumbbell Press'],
  ['Should Press Machine', 'Shoulder Press'], ['Rear Delt', 'Rear Delt Fly Machine'], ['Rear Dealt machine', 'Rear Delt Fly Machine'], ['Rear Delt fly', 'Rear Delt Fly Machine'],
  ['Hammer Curls', 'Hammer Curl'], ['Harmer Curls', 'Hammer Curl'], ['Barbell Curls', 'Barbell Curl'],
  ['Cable Short Bar Biceps Curls', 'Short-Bar Curl'], ['Cable Short bar bicep curls', 'Short-Bar Curl'],
  ['Calf Raises Barbell', 'Calf Raise'], ['Assist Dips', 'Assisted Dips'], ['Chest-Supported Rows', 'Chest-Supported Row'],
  ['Leg Raises', 'Hanging Leg Raises']
];
const BUILTIN_KEYS = Object.fromEntries(BUILTIN.map(([spelling, target]) => [exerciseKey(spelling), target]));

// Best-effort muscle group for a lift the app has never seen. Returns null when it cannot tell (the review screen asks).
export function guessGroup(name) {
  const n = String(name || '').toLowerCase();
  if (/sit[- ]?up|crunch|leg raise|plank|\babs?\b|ab wheel|\bcore\b|woodchop/.test(n)) return 'Core / Abs';
  if (/face ?pull|lateral|rear ?del|shoulder|arnold|overhead press|military|front raise|upright|shrug/.test(n)) return 'Shoulders';
  if (/squat|\bleg\b|calf|lunge|\bhip\b|adduct|abduct|glute|hamstring|quad|step[- ]?up/.test(n)) return 'Legs';
  if (/\brow\b|pull ?down|pull[- ]?up|chin[- ]?up|deadlift|\blat\b|back ext/.test(n)) return 'Back';
  if (/bench|chest|\bfly\b|flye|\bpec\b|\bdip|push[- ]?up|incline press/.test(n)) return 'Chest';
  if (/curl|tricep|pushdown|skull|extension|hammer|wrist|forearm|preacher|farmer|\bgrip\b|carry/.test(n)) return 'Arms / Grip';
  return null;
}

const titleCase = (s) => s.replace(/\s+/g, ' ').trim().replace(/\b([a-z])([a-z]*)/gi, (_m, a, b) => a.toUpperCase() + b.toLowerCase());

/**
 * Which of your exercises is this heading?
 * status: 'exact' (same words), 'alias' (a known spelling or one you chose before), 'close' (probably; confirm it), 'new' (not in your list yet)
 */
export function matchExercise(raw, library, aliases = {}) {
  const key = exerciseKey(raw);
  const byKey = new Map(library.map((e) => [exerciseKey(e.name), e]));
  const byName = new Map(library.map((e) => [e.name, e]));
  const exact = byKey.get(key);
  if (exact) return { name: exact.name, group: exact.group, status: 'exact', score: 1 };
  const remembered = aliases[key] && byName.get(aliases[key]);
  if (remembered) return { name: remembered.name, group: remembered.group, status: 'alias', score: 1 };
  const builtin = BUILTIN_KEYS[key] && byName.get(BUILTIN_KEYS[key]);
  if (builtin) return { name: builtin.name, group: builtin.group, status: 'alias', score: 1 };
  const core = new Set(tokensOf(raw).filter((t) => !STOP.has(t)));
  let best = null;
  let bestScore = 0;
  if (core.size) {
    const cores = library.map((e) => new Set(tokensOf(e.name).filter((t) => !STOP.has(t))));
    for (let i = 0; i < library.length; i++) {
      const e = library[i];
      const lc = cores[i];
      if (!lc.size) continue;
      // A heading of one meaningful word is only ever matched through the "only exercise with that word" rule below.
      if (core.size === 1 && cores.filter((c) => c.has([...core][0])).length !== 1) continue;
      const inter = [...core].filter((t) => lc.has(t)).length;
      let score = inter / (core.size + lc.size - inter);
      // A heading that is just ONE word ("Squat") is close to the one exercise that has that word, if no other exercise has it.
      if (inter === 1 && core.size === 1 && cores.filter((c) => c.has([...core][0])).length === 1) score = Math.max(score, 0.6);
      // One of the two is wholly contained in the other counts as close, but only if they share two real words:
      // a single shared word like "curl" or "press" is far too generic ("Wrist Curls" is not "Leg Curl").
      if (inter >= 2 && (inter === core.size || inter === lc.size)) score = Math.max(score, 0.6);
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }
  }
  if (best && bestScore >= 0.6) return { name: best.name, group: best.group, status: 'close', score: bestScore };
  return { name: titleCase(String(raw).replace(/\([^)]*\)|[@\u00b0]/g, ' ').replace(/\s-\s.*$/, '')), group: guessGroup(raw), status: 'new', score: 0 };
}
