import { describe, it, expect } from 'vitest';
import { parseNote, toLines, inferDate, joinTranscripts, matchExercise, guessGroup, exerciseKey, tokensOf, BAR_LB, EZ_BAR_LB } from '../src/logic/noteParser';

const TODAY = '2026-12-14';
const parse = (t, today = TODAY) => parseNote(t, { today });
const ex = (r, i = 0, j = 0) => r.days[i].exercises[j];
const pairs = (e) => e.sets.map((s) => `${s.weight}x${s.reps}`);

describe('dates', () => {
  it('"10/26" with no year is the most recent such date that is not in the future', () => {
    expect(inferDate(10, 26, TODAY)).toBe('2026-10-26');
    expect(inferDate(12, 14, TODAY)).toBe('2026-12-14'); // today itself
    expect(inferDate(12, 15, TODAY)).toBe('2025-12-15'); // tomorrow can only mean last year
    expect(inferDate(1, 3, TODAY)).toBe('2026-01-03');
  });
  it('rejects dates that do not exist', () => {
    expect(inferDate(2, 30, TODAY)).toBeNull();
    expect(inferDate(13, 1, TODAY)).toBeNull();
    expect(inferDate(2, 29, '2026-12-14')).toBeNull(); // 2026 is not a leap year
    expect(inferDate(2, 29, '2028-03-05')).toBe('2028-02-29');
  });
  it('finds a heading by itself, with text after it, or after "Today workout"', () => {
    const r = parse('Today workout 10/26\nBench Press\n45lb x 10\n10/27\nSquat\n95lb x 5\n12/1 Lunch Session\nCurl\n20lb x 10');
    expect(r.days.map((d) => d.date)).toEqual(['2026-10-26', '2026-10-27', '2026-12-01']);
    expect(r.days.every((d) => !d.dateGuessed)).toBe(true);
  });
  it('a note with no date at all belongs to today, and says it guessed', () => {
    const r = parse('Bench Press\n135lb x 8');
    expect(r.days).toHaveLength(1);
    expect(r.days[0].date).toBe(TODAY);
    expect(r.days[0].dateGuessed).toBe(true);
  });
  it('"Today workout" with no date means today without guessing', () => {
    const r = parse('Today workout\nBench Press\n135lb x 8');
    expect(r.days[0]).toMatchObject({ date: TODAY, dateGuessed: false });
  });
  it('days come out oldest first however they were written', () => {
    const r = parse('12/3\nA\n10lb x 5\n11/20\nB\n10lb x 5');
    expect(r.days.map((d) => d.date)).toEqual(['2026-11-20', '2026-12-03']);
  });
  it('a line like "1/2 x 8" is not a date (and not a set either, so it is reported, not guessed)', () => {
    const r = parse('Bench\n1/2 x 8');
    expect(r.days.some((d) => d.date === '2026-01-02')).toBe(false);
    expect(r.stats.sets).toBe(0);
    expect(r.unreadable.length).toBeGreaterThan(0);
  });
});

describe('sets', () => {
  const day = (lines) => parse(`10/26\nBench Press\n${lines}`);
  it.each([
    ['20lb x 10', 20, 10], ['20 lb x 10', 20, 10], ['20lbs x 10', 20, 10], ['65lbx 10', 65, 10], ['40lb x6', 40, 6], ['85lb x7', 85, 7],
    ['12.5 x 10', 12.5, 10], ['12.5lb x 10', 12.5, 10], ['100 x 4', 100, 4], ['30lb \u00d7 6', 30, 6], ['  50lb x  10', 50, 10], ['.5 x 10', 0.5, 10], ['~45lb x 10', 45, 10]
  ])('reads "%s"', (line, w, r) => {
    const e = ex(day(line));
    expect(e.sets).toHaveLength(1);
    expect([e.sets[0].weight, e.sets[0].reps]).toEqual([w, r]);
  });
  it('"x ~9" is read as 9 and marked approximate', () => {
    const s = ex(day('70lb x ~9')).sets[0];
    expect(s.reps).toBe(9);
    expect(s.approx).toBe(true);
  });
  it('a comment in brackets or after a dash becomes the set note', () => {
    const e = ex(day('40lb x 8 (wrist start hurting a bit)\n90lb x 4 - really tired by than\n55lb x 8 (pause at 5reps)'));
    expect(e.sets.map((s) => s.note)).toEqual(['wrist start hurting a bit', 'really tired by than', 'pause at 5reps']);
    expect(pairs(e)).toEqual(['40x8', '90x4', '55x8']);
  });
  it('two sets on one line ("20lb x 1 & 15lb x 16")', () => {
    expect(pairs(ex(day('20lb x 1 & 15lb x 16')))).toEqual(['20x1', '15x16']);
  });
  it('"10 right hand and 7 left hand" is two sets, noted', () => {
    const e = ex(day('25lb x 10 right hand and 7 left hand'));
    expect(e.sets.map((s) => [s.weight, s.reps, s.note])).toEqual([[25, 10, 'right hand'], [25, 7, 'left hand']]);
  });
  it('the same line wrapped across two lines inside a bracket stays ONE set (not a timed hold, not a heading)', () => {
    const r = parse('11/23\nChest Press\n90lb x 9 (took a 15 sec pause at 6 reps and push\nmore reps)');
    const e = ex(r);
    expect(e.sets).toHaveLength(1);
    expect(e.timed).toHaveLength(0);
    expect(e.sets[0].note).toBe('took a 15 sec pause at 6 reps and push more reps');
    expect(r.unreadable).toEqual([]);
  });
  it('volume of a day is the sum of weight x reps', () => {
    const r = parse('10/26\nIncline dumbbell press 45\u00b0\n20lb x 10\n30lb x 10\n40lb x 8\n50lb x 4\nRope tricep pushdowns\n40lb x 12\n50lb x 10\n60lb x 9\n70lb x 5\nMachine Chest Fly @\n40lb x 12\n55lb x 12\n85lb x 8\n100lb x 2');
    expect(r.stats.sets).toBe(12);
    expect(r.stats.volume).toBe(4910); // the figure the user's own sheet recorded for this day
  });
});

describe('the bar', () => {
  it('"Bar" is 45 lb on a barbell lift and 15 lb on an EZ bar, and "Bar + 20lb" adds to it', () => {
    const r = parse('10/27\nBench Press\nBar x 7\nBar + 20lb x 5\nEz Bar Preacher curl\nBar \u00d7 12\nBar + 20lb x 10\nBar + 40lb x 3\nLeg press\nBar x 10\nBar + 140lb x 6');
    expect(pairs(ex(r, 0, 0))).toEqual([`${BAR_LB}x7`, `${BAR_LB + 20}x5`]);
    expect(pairs(ex(r, 0, 1))).toEqual([`${EZ_BAR_LB}x12`, `${EZ_BAR_LB + 20}x10`, `${EZ_BAR_LB + 40}x3`]);
    expect(pairs(ex(r, 0, 2))).toEqual([`${BAR_LB}x10`, `${BAR_LB + 140}x6`]);
  });
  it('an assumed bar weight is flagged; a written one is trusted', () => {
    const e = ex(parse('10/27\nSquat\nBar x 5\nBar (~45lb) x 10\n45lb (bar) x 5\nPreach Curls\nBar (~15lb) x 10'));
    expect(e.sets.map((s) => s.bar)).toEqual(['assumed', 'written', null]);
    expect(e.sets[1].weight).toBe(45);
    expect(e.sets[2].weight).toBe(45);
    expect(ex(parse('10/27\nPreach Curls\nBar (~15lb) x 10')).sets[0]).toMatchObject({ weight: 15, bar: 'written' });
  });
  it('a "Bar" line with no reps is reported as incomplete, not guessed', () => {
    const e = ex(parse('11/20\nPreach Curls\nBar (~15lb)\n35lb x 7'));
    expect(e.sets).toHaveLength(1);
    expect(e.failed).toHaveLength(1);
  });
});

describe('what is NOT a set', () => {
  it('failed attempts are kept apart, with their weights', () => {
    const e = ex(parse('10/30\nBench Press\nBar x 7\n115 x 3\n135 - failed\n135 - failed'));
    expect(pairs(e)).toEqual(['45x7', '115x3']);
    expect(e.failed.map((f) => f.weight)).toEqual([135, 135]);
  });
  it('"125lb x 0 (...)", "60lb - could only slightly lift it" and "115lb x" are all failed or incomplete', () => {
    const e = ex(parse('11/13\nIncline Bench Press\n95lb x 3\n115lb x\n125lb x 0 (i could only lift it up and bring it down\nbut couldn\'t lift it back up)\n60lb - i could only slightly lift it up'));
    expect(pairs(e)).toEqual(['95x3']);
    expect(e.failed.map((f) => f.weight)).toEqual([115, 125, 60]);
  });
  it('timed holds ("20sec", "~20secs", "35lb ~ 35secs") are kept apart', () => {
    const r = parse('10/29\nDead hangs\n20sec\n~20secs\nFarmer Carry\n35lb ~ 35secs\n55lb ~ 25sec');
    expect(ex(r, 0, 0).sets).toEqual([]);
    expect(ex(r, 0, 0).timed.map((t) => t.seconds)).toEqual([20, 20]);
    expect(ex(r, 0, 1).timed.map((t) => [t.weight, t.seconds])).toEqual([[35, 35], [55, 25]]);
  });
  it('cardio lines are kept apart and never become sets', () => {
    const r = parse('11/8\nBiking Machine\n3.70 miles = 23minutes\nCable rope abs crunchs\n40lb x 16\n.50 miles run\n5minute jump rope\n10mintues of basketball by myself\nWalking backward on treadmill powered off\nAbout 4 minutes');
    expect(r.days[0].cardio.length).toBe(7);
    expect(r.stats.sets).toBe(1);
  });
  it('a bare number after a cardio line is not a bodyweight set', () => {
    const r = parse('11/8\nBike\n1.17 miles = 6min\n10');
    expect(r.stats.sets).toBe(0);
    expect(r.unreadable.length).toBe(1);
  });
  it('bodyweight sets are a bare number under an exercise', () => {
    const e = ex(parse('10/27\nDecline Abs\n10\n10\n5\n7'));
    expect(e.sets.map((s) => [s.weight, s.reps])).toEqual([[0, 10], [0, 10], [0, 5], [0, 7]]);
  });
});

describe('days and sessions', () => {
  it('"Part 2" is a second session the same day (a two-a-day), not a new date', () => {
    const r = parse('11/2\nBench Press\n95lb x 4\nPart 2 of 11/2\nLeg Curls\n40lb x 12');
    expect(r.days).toHaveLength(1);
    expect(r.days[0].twoADay).toBe(true);
    expect(r.days[0].exercises).toHaveLength(2);
  });
  it('writing the same date heading twice is also a two-a-day', () => {
    const r = parse('10/27\nCurl\n20lb x 10\n10/27\nLeg press\n135lb x 10');
    expect(r.days).toHaveLength(1);
    expect(r.days[0].twoADay).toBe(true);
  });
  it('a normal day is not a two-a-day', () => {
    expect(parse('10/27\nCurl\n20lb x 10').days[0].twoADay).toBe(false);
  });
});

describe('headings', () => {
  const name = (t) => ex(parse(`10/26\n${t}\n10lb x 5`)).name;
  it('strips angle, @, brackets and trailing comments', () => {
    expect(name('Incline dumbbell press 45\u00b0')).toBe('Incline dumbbell press');
    expect(name('Machine Chest Fly @')).toBe('Machine Chest Fly');
    expect(name('Facepull (cable rope) - rarely do these')).toBe('Facepull');
    expect(name('Chest-Supported Rows (1st time doing them)')).toBe('Chest-Supported Rows');
  });
  it('keeps what you wrote about the exercise as its note', () => {
    const e = ex(parse('10/26\nFacepull (cable rope) - rarely do these\n40lb x 13'));
    expect(e.note).toBe('cable rope; rarely do these');
    expect(ex(parse('10/26\nChest-Supported Rows (1st time doing them)\n20lb x 12')).note).toBe('1st time doing them');
  });
  it('a wrapped bracket comment on a heading is one heading', () => {
    const r = parse('11/6\nNormal Barbell Bench Press (read this wrong\ntoo)\n45lb x 15');
    expect(ex(r).name).toBe('Normal Barbell Bench Press');
    expect(r.unreadable).toEqual([]);
  });
});

describe('what it cannot use is reported, never dropped silently', () => {
  it('a set with no exercise above it', () => {
    const r = parse('10/26\n20lb x 10');
    expect(r.unreadable.some((u) => /no exercise name/.test(u.reason))).toBe(true);
    expect(r.stats.sets).toBe(1);
  });
  it('a heading with nothing under it', () => {
    const r = parse('10/26\nBench Press\n20lb x 10\nStretching');
    expect(r.unreadable.map((u) => u.line)).toContain('Stretching');
  });
  it('empty or junk text gives no days', () => {
    expect(parse('').days).toEqual([]);
    expect(parse('   \n\n  ').days).toEqual([]);
    expect(parse('just some words').days).toEqual([]);
  });
  it('never throws on odd input', () => {
    ['\u0000\u0001', '((((', ')))', 'x x x', '10/26 10/27 10/28', '999999999999 x 99999999', '-', '~', 'bar', 'Bar +', '\n\n\n'].forEach((t) => expect(() => parse(t)).not.toThrow());
  });
  it('random garbage never throws', () => {
    let seed = 7;
    const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    const alphabet = 'abc xX/~@()-+&.0123456789\n\u00d7\u00b0lbsecm';
    for (let i = 0; i < 300; i++) {
      let t = '';
      const n = Math.floor(rnd() * 120);
      for (let j = 0; j < n; j++) t += alphabet[Math.floor(rnd() * alphabet.length)];
      expect(() => parse(t)).not.toThrow();
    }
  });
});

describe('line wrapping', () => {
  it('glues a wrapped bracket back together but never swallows the rest of the note', () => {
    expect(toLines('a (b\nc)\nd')).toEqual(['a (b c)', 'd']);
    expect(toLines('a (never closed\nb\nc\nd\ne\nf\ng')).toHaveLength(3); // gives up after a few lines
  });
  it('removes blank lines, form feeds and odd spaces', () => {
    expect(toLines('a\n\n\fb\u00a0 c\r\nd')).toEqual(['a', 'b c', 'd']);
  });
});

describe('several screenshots', () => {
  it('lines repeated at the seam are kept once', () => {
    const a = 'Bench Press\n45lb x 10\n75lb x 8\n135lb x 1';
    const b = '75lb x 8\n135lb x 1\nPec Fly\n55lb x 15';
    expect(joinTranscripts([a, b]).split('\n')).toEqual(['Bench Press', '45lb x 10', '75lb x 8', '135lb x 1', 'Pec Fly', '55lb x 15']);
  });
  it('no overlap means plain joining', () => {
    expect(joinTranscripts(['A\n1', 'B\n2']).split('\n')).toEqual(['A', '1', 'B', '2']);
  });
  it('a single repeated line is NOT treated as overlap (two sets can really be identical)', () => {
    expect(joinTranscripts(['Curl\n30lb x 10', '30lb x 10\n30lb x 8']).split('\n')).toEqual(['Curl', '30lb x 10', '30lb x 10', '30lb x 8']);
  });
  it('two bare numbers repeated are not enough either', () => {
    expect(joinTranscripts(['Leg Raises\n10\n10', '10\n10\nCurl']).split('\n')).toEqual(['Leg Raises', '10', '10', '10', '10', 'Curl']);
  });
  it('comparison ignores case and spacing', () => {
    expect(joinTranscripts(['Bench\n45lb x 10\n75lb x 8', '45LB  x 10\n75LB x 8\nSquat']).split('\n')).toEqual(['Bench', '45lb x 10', '75lb x 8', 'Squat']);
  });
  it('blank edges and an empty first part are fine', () => {
    expect(joinTranscripts(['', '\n\nA\n1\n\n'])).toBe('A\n1');
    expect(joinTranscripts([])).toBe('');
    expect(joinTranscripts(['A', '', 'B'])).toBe('A\nB');
  });
  it('three pages chain', () => {
    const out = joinTranscripts(['Bench\nCurl\nRow', 'Curl\nRow\nSquat\nPress', 'Squat\nPress\nPull']);
    expect(out.split('\n')).toEqual(['Bench', 'Curl', 'Row', 'Squat', 'Press', 'Pull']);
  });
  it('end to end: a set at the seam is counted once', () => {
    const merged = joinTranscripts(['10/26\nBench Press\n45lb x 10\n135lb x 8', 'Bench Press\n45lb x 10\n135lb x 8\n155lb x 4']);
    expect(parse(merged).stats.sets).toBe(3);
  });
});

describe('naming', () => {
  const LIB = [
    { name: 'Bench Press', group: 'Chest' }, { name: 'Pec Fly Machine', group: 'Chest' }, { name: 'Cable Lateral Raises', group: 'Shoulders' },
    { name: 'EZ Preacher Curl', group: 'Arms / Grip' }, { name: 'Hip Adductor', group: 'Legs' }, { name: 'Short-Bar Curl', group: 'Arms / Grip' },
    { name: 'Overhead Triceps Rope Extension', group: 'Arms / Grip' }, { name: 'Leg Extension', group: 'Legs' }
  ];
  it('the same words are an exact match, whatever the case or plural', () => {
    expect(matchExercise('bench press', LIB)).toMatchObject({ name: 'Bench Press', status: 'exact' });
    expect(matchExercise('Leg extensions', LIB)).toMatchObject({ name: 'Leg Extension', status: 'exact' });
  });
  it('spellings from real notes are recognised', () => {
    expect(matchExercise('Cabel Lateral Raises', LIB)).toMatchObject({ name: 'Cable Lateral Raises', status: 'exact' }); // once the typo is fixed it IS the same words
    expect(matchExercise('Pec Fly', LIB)).toMatchObject({ name: 'Pec Fly Machine', status: 'alias' });
    expect(matchExercise('Preach Curls', LIB)).toMatchObject({ name: 'EZ Preacher Curl', status: 'alias' });
    expect(matchExercise('Leg adduction', LIB)).toMatchObject({ name: 'Hip Adductor', status: 'alias' });
    expect(matchExercise('Overheard Triceps', LIB)).toMatchObject({ name: 'Overhead Triceps Rope Extension', status: 'alias' });
  });
  it('a spelling you chose before wins, and a stale choice is ignored', () => {
    const key = exerciseKey('Wrist Curls ez bar');
    expect(matchExercise('Wrist Curls ez bar', LIB, { [key]: 'Short-Bar Curl' })).toMatchObject({ name: 'Short-Bar Curl', status: 'alias' });
    expect(matchExercise('Wrist Curls ez bar', LIB, { [key]: 'Deleted Exercise' }).status).not.toBe('alias');
  });
  it('a likely but not certain match asks you to confirm', () => {
    const lib = [...LIB, { name: 'Lat Pulldown', group: 'Back' }];
    expect(matchExercise('Lat Pulldown wide grip', lib)).toMatchObject({ name: 'Lat Pulldown', status: 'close' });
  });
  it('one shared generic word is NOT a match (a wrong suggestion is worse than asking)', () => {
    expect(matchExercise('Wrist Curls', LIB).status).toBe('new');
    expect(matchExercise('Reverse grip ez bar curls', LIB).status).toBe('new');
    expect(matchExercise('Face Pull', LIB).status).toBe('new');
    expect(matchExercise('Chest Press Incline', [{ name: 'Leg Press', group: 'Legs' }]).status).toBe('new');
  });
  it('a one-word heading is close to the one exercise with that word, but not to a word many exercises share', () => {
    const lib = [{ name: 'Barbell Squat', group: 'Legs' }, { name: 'Hammer Curl', group: 'Arms / Grip' }, { name: 'Leg Curl', group: 'Legs' }];
    expect(matchExercise('Squat', lib)).toMatchObject({ name: 'Barbell Squat', status: 'close' });
    expect(matchExercise('Curls', lib).status).toBe('new');
  });
  it('something unknown is new, with a tidy name and a guessed group', () => {
    expect(matchExercise('decline sit ups', LIB)).toMatchObject({ name: 'Decline Sit Ups', status: 'new', group: 'Core / Abs' });
    expect(matchExercise('Skull Crushers ez bar', LIB)).toMatchObject({ status: 'new', group: 'Arms / Grip' });
  });
  it('the key ignores order, case, plurals and punctuation', () => {
    expect(exerciseKey('Leg Curls')).toBe(exerciseKey('leg curl'));
    expect(exerciseKey('Triceps-Pushdown')).toBe(exerciseKey('pushdown triceps'));
    expect(tokensOf('Cabel Lateral Raises')).toEqual(['cable', 'lateral', 'raise']);
  });
  it.each([
    ['Decline Sit ups', 'Core / Abs'], ['Cable Crunches', 'Core / Abs'], ['Leg Raises', 'Core / Abs'], ['Face Pull', 'Shoulders'], ['Rear Delt Fly', 'Shoulders'],
    ['Barbell Squat', 'Legs'], ['Calf Raises', 'Legs'], ['Hip Abductor', 'Legs'], ['Cable Row', 'Back'], ['Lat Pulldown', 'Back'], ['Deadlift', 'Back'],
    ['Bench Press', 'Chest'], ['Pec Fly', 'Chest'], ['Assisted Dips', 'Chest'], ['Hammer Curls', 'Arms / Grip'], ['Skull Crushers', 'Arms / Grip'], ['Wrist Curls', 'Arms / Grip']
  ])('group for %s is %s', (n, g) => expect(guessGroup(n)).toBe(g));
  it('says nothing rather than guessing wrong', () => {
    expect(guessGroup('Mystery Move')).toBeNull();
    expect(guessGroup('')).toBeNull();
  });
});
