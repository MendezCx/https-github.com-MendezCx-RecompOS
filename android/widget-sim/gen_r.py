"""Generates a fake R.java and LayoutIds.java with UNIQUE ids from the REAL resource files, so the simulation fails if native
code references a layout, id or color that does not exist, or sets a view id that is not in the layout it inflated.
Usage: gen_r.py <res dir> <output R.java>   (LayoutIds.java is written next to it)"""
import glob, os, re, sys

res, out = sys.argv[1], sys.argv[2]
layouts, colors, drawables = [], [], []
ids_by_layout = {}
for f in sorted(glob.glob(res + '/layout/*.xml')):
    name = os.path.basename(f)[:-4]
    layouts.append(name)
    ids_by_layout[name] = sorted(set(re.findall(r'@\+id/(\w+)', open(f).read())))
for f in sorted(glob.glob(res + '/drawable/*.xml')):
    drawables.append(os.path.basename(f)[:-4])
for f in glob.glob(res + '/values/*colors*.xml'):
    colors += re.findall(r'<color name="(\w+)"', open(f).read())
all_ids = sorted({i for v in ids_by_layout.values() for i in v})
n = [100]
num = {}


def block(name, items):
    body = []
    for x in sorted(set(items)):
        n[0] += 1
        num[(name, x)] = n[0]
        body.append('public static final int %s=%d;' % (x, n[0]))
    return ' public static final class %s { %s }\n' % (name, ' '.join(body))


os.makedirs(os.path.dirname(out), exist_ok=True)
r = 'package com.recompos.tracker; public final class R {\n' + block('layout', layouts) + block('id', all_ids) + block('color', colors) + block('drawable', drawables) + '}\n'
open(out, 'w').write(r)

lines = ['package com.recompos.tracker;', 'import java.util.*;', 'public final class LayoutIds {',
         ' public static final Map<Integer, Set<Integer>> IDS = new HashMap<>();',
         ' public static final Map<Integer, String> NAMES = new HashMap<>();',
         ' public static final Map<Integer, String> ID_NAMES = new HashMap<>();', ' static {']
for lay in layouts:
    lid = num[('layout', lay)]
    lines.append('  NAMES.put(%d, "%s");' % (lid, lay))
    lines.append('  IDS.put(%d, new HashSet<Integer>(Arrays.asList(%s)));' % (lid, ', '.join('%d' % num[('id', i)] for i in ids_by_layout[lay]) or ''))
for i in all_ids:
    lines.append('  ID_NAMES.put(%d, "%s");' % (num[('id', i)], i))
lines += [' }', '}']
open(os.path.join(os.path.dirname(out), 'LayoutIds.java'), 'w').write('\n'.join(lines) + '\n')
