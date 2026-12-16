# -*- coding: utf-8 -*-
"""Copies "RT60 Reference Database.xlsx" into the app (js/data/rt60-reference.generated.js).

    npm run rt60          check the workbook and update the app
    npm run rt60:check    check only; change nothing

The workbook is checked first (every column, number, source and word the app depends on), then the app is run with the new
data (tools/check_rt60.mjs): every room the app offers must have a target from 25 to 300 m3, and the app's own targets must
still agree with the workbook. If anything is wrong, the reason is printed and the app keeps the data it had.
Needs Python with openpyxl, and Node. Nothing is sent anywhere."""
import hashlib, json, os, re, subprocess, sys, warnings

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BOOK = os.path.join(ROOT, 'RT60 Reference Database.xlsx')
OUT = os.path.join(ROOT, 'js', 'data', 'rt60-reference.generated.js')
# The workbook's industry names and the app's ids for them (js/data/demo.js).
IDS = {'Offices': 'ind.corporate', 'Education': 'ind.education', 'Studios': 'ind.studios', 'Hospitality': 'ind.hospitality', 'Healthcare': 'ind.healthcare', 'Residential': 'ind.residential'}
INDUSTRIES = list(IDS)
KINDS = ['Published', 'Guide value']
CALCS = {'Fixed number': 'fixed', 'Grows with size': 'grow', 'Speech studio curve': 'speech', 'Mixed studio curve': 'mixed'}
CHECKS = {'Average 250–4000 Hz': 'avg-250-4000', 'Average 125–4000 Hz': 'avg-125-4000', 'Average 500–2000 Hz': 'avg-500-2000', 'Each of 500–2000 Hz': 'each-500-2000',
          'Each of 250–4000 Hz': 'each-250-4000', 'Each of 125–4000 Hz': 'each-125-4000', 'Home theatre rule': 'rp22'}
TRUST = ['High', 'Medium', 'Low']
# The name shown for a source where the workbook's own short name is long, and the country or body it speaks for.
SHORT = {'R11': 'Gothenburg RA-1897', 'R13': 'PTS healthcare guideline', 'R20': 'University of Queensland', 'R21': 'LEED', 'R22': 'LEED Hospitality', 'R26': 'BBC Monograph 64', 'R07': 'BB93'}
COUNTRY = {'R01': 'Germany', 'R04': 'Germany', 'R05': 'India, 2016 code', 'R07': 'England', 'R08': 'USA', 'R10': 'Sweden', 'R11': 'Sweden', 'R12': 'Sweden', 'R13': 'Sweden', 'R14': 'Spain', 'R15': 'France', 'R16': 'France',
           'R18': 'Australia and New Zealand, old edition', 'R20': 'Australia, one university', 'R21': 'Voluntary rating, USA', 'R22': 'Voluntary rating, USA', 'R23': 'Voluntary rating, USA', 'R24': 'European broadcasters', 'R25': 'International',
           'R26': 'UK, 1966', 'R27': 'Spain, study', 'R30': 'International', 'R31': 'Canada, study', 'R32': 'Home cinema industry', 'R33': 'Denmark, study'}
errors = []


def bad(where, what): errors.append('%s: %s' % (where, what))
def isnum(x): return isinstance(x, (int, float)) and not isinstance(x, bool)
def text(v): return re.sub(r'\s+', ' ', str(v)).strip() if v is not None else ''


def table(wb, name, columns, header=4, first=5, stop=None):
    """The rows of a sheet as dictionaries, by its column titles; a missing sheet or column is an error."""
    if name not in wb.sheetnames:
        bad(name, 'this sheet is missing'); return []
    ws = wb[name]; titles = [text(c.value) for c in ws[header]]; at = {}
    for c in columns:
        if titles.count(c) != 1: bad(name, 'the column "%s" is %s' % (c, 'missing' if c not in titles else 'there more than once'))
        else: at[c] = titles.index(c)
    if len(at) < len(columns): return []
    rows = []
    for n, r in enumerate(ws.iter_rows(min_row=first, max_row=stop, values_only=True), first):
        if all(v is None or v == '' for v in (r[at[c]] for c in columns)): continue
        rows.append(dict({c: (None if r[at[c]] == '' else r[at[c]]) for c in columns}, _row=n))
    return rows


def number(name, row, col, lo, hi, optional=False):
    v = row[col]; where = '%s, row %d, "%s"' % (name, row['_row'], col)
    if v is None:
        if not optional: bad(where, 'is empty: a number is needed')
        return None
    if not isnum(v): bad(where, 'is "%s": a number is needed' % v); return None
    if not lo <= v <= hi: bad(where, 'is %g: it must be from %g to %g' % (v, lo, hi)); return None
    return round(v, 6)


def word(name, row, col, allowed=None, longest=600):
    v = text(row[col]); where = '%s, row %d, "%s"' % (name, row['_row'], col)
    if not v: bad(where, 'is empty'); return ''
    if allowed is not None and v not in allowed: bad(where, 'is "%s": choose one of %s' % (v, ', '.join(allowed)))
    if len(v) > longest: bad(where, 'is too long (%d characters, at most %d)' % (len(v), longest))
    return v


def read(path):
    from openpyxl import load_workbook
    warnings.filterwarnings('ignore')
    wb = load_workbook(path, data_only=True)

    # The sources.
    S = 'Standards and References'; refs = {}
    for r in table(wb, S, ['Reference ID', 'Title', 'Organisation / Author', 'Standard or Document Number', 'Edition / Year', 'Category', 'URL', 'Accessibility']):
        i = word(S, r, 'Reference ID'); url = word(S, r, 'URL')
        if not re.match(r'^R\d\d$', i): bad('%s, row %d' % (S, r['_row']), 'the Reference ID "%s" should look like R01' % i)
        if i in refs: bad(S, 'the Reference ID %s is there twice' % i)
        if not re.match(r'^https?://\S+$', url): bad('%s, %s' % (S, i), 'the URL is not a web address')
        refs[i] = {'id': i, 'title': word(S, r, 'Title'), 'org': word(S, r, 'Organisation / Author'), 'number': text(r['Standard or Document Number']).replace('—', ''), 'edition': word(S, r, 'Edition / Year'),
                   'cls': word(S, r, 'Category', ['A', 'B', 'C']), 'url': url, 'access': word(S, r, 'Accessibility')}
    def ref(name, r, col='Reference ID'):
        v = word(name, r, col)
        if v and v not in refs: bad('%s, row %d' % (name, r['_row']), 'the source %s is not in “%s”' % (v, S))
        return v

    # The rooms: usual sizes, notes, and what to think about besides the number.
    M = 'Master RT60 Database'; rooms = {}
    for r in table(wb, M, ['Record ID', 'Industry', 'Room Type', 'Typical Minimum Volume (m³)', 'Typical Maximum Volume (m³)', 'Data Confidence']):
        a, b = number(M, r, 'Typical Minimum Volume (m³)', 1, 20000), number(M, r, 'Typical Maximum Volume (m³)', 1, 20000)
        if a and b and a >= b: bad('%s, row %d' % (M, r['_row']), 'the smallest usual volume must be below the largest')
        key = '%s|%s' % (word(M, r, 'Industry', INDUSTRIES), word(M, r, 'Room Type'))
        if key in rooms: bad(M, 'the room %s is there twice' % key)
        rooms[key] = {'id': word(M, r, 'Record ID'), 'vMin': a, 'vMax': b, 'others': []}
    if len(rooms) != 21: bad(M, 'has %d rooms; the app needs the 21 it was made with' % len(rooms))
    if 'Methodology and Definitions' in wb.sheetnames:
        tips = {}
        for r in wb['Methodology and Definitions'].iter_rows(values_only=True):
            m = re.match(r'^(.*) \((%s)\)$' % '|'.join(INDUSTRIES), text(r[0]))
            if m: tips['%s|%s' % (m.group(2), m.group(1))] = {'why': text(r[1]), 'privacy': text(r[4]), 'people': text(r[5]), 'special': text(r[6])}
        for k in rooms:
            if k in tips and all(tips[k].values()): rooms[k]['tips'] = tips[k]
            else: bad('Methodology and Definitions, room notes', 'nothing complete for %s' % k.replace('|', ', '))
    else: bad('Methodology and Definitions', 'this sheet is missing')

    # What other sources say, for the rooms they name or use the same way.
    E = 'Source Values by Room'
    for r in table(wb, E, ['Industry', 'Room Type', 'Reference ID', 'Source', 'Where in the Source', 'Minimum (s)', 'Maximum (s)', 'Preferred (s)', 'Size It Applies To', 'Fit to This Room']):
        i = ref(E, r); key = '%s|%s' % (text(r['Industry']), text(r['Room Type'])); fit = word(E, r, 'Fit to This Room', ['Names the room', 'Same use', 'Related only'])
        lo, hi, best = (number(E, r, c, 0.05, 5, True) for c in ('Minimum (s)', 'Maximum (s)', 'Preferred (s)'))
        if key not in rooms: bad('%s, row %d' % (E, r['_row']), 'the room %s is not in “%s”' % (key, M)); continue
        if i in refs and 'short' not in refs[i]: refs[i]['short'] = SHORT.get(i) or text(r['Source'])
        if fit == 'Related only' or (lo is None and hi is None and best is None): continue
        where = text(r['Where in the Source']); what = where.split(': ', 1)[1] if ': ' in where else ''; size = text(r['Size It Applies To'])
        rooms[key]['others'].append({k: v for k, v in {'ref': i, 'min': lo, 'max': hi, 'best': best, 'what': what, 'size': '' if size.startswith('No limit') else size}.items() if v not in (None, '')})
    for i, r in refs.items():
        r.setdefault('short', SHORT.get(i) or r['number'] or r['title'])
        r['from'] = COUNTRY.get(i, r['org'])

    # The studio curves and the main rules of “Calculator Rules” (the rules are only used to compare the app with the workbook).
    C = 'Calculator Rules'; curves = {'speech': [], 'mixed': []}; lead = []
    if C in wb.sheetnames:
        ws = wb[C]
        for r in ws.iter_rows(min_row=6, max_row=11, values_only=True):
            for k, c in (('speech', 3), ('mixed', 6)):
                if isnum(r[c]) and isnum(r[c + 1]): curves[k].append([r[c], r[c + 1]])
        for k, pts in curves.items():
            if len(pts) < 2 or any(q[0] <= p[0] for p, q in zip(pts, pts[1:])) or any(not 0.05 <= p[1] <= 2 for p in pts): bad(C, 'the %s studio curve needs at least two points with rising volumes and values from 0.05 to 2 s' % k)
        cols = ['No.', 'Room key', 'Volume from (m³)', 'Volume to (m³)', 'Floor from (m²)', 'Floor to (m²)', 'Constant', 'a (log V)', 'b (cube root)', 'c (V)', 'd (V²)', 'Height term (1 = on)', 'Max: factor', 'Max: shift', 'Preferred: factor', 'Preferred: shift', 'Reference ID']
        for r in table(wb, C, cols, header=40, first=41):
            if not isnum(r['No.']): continue
            ref(C, r); ind, _, rest = text(r['Room key']).partition(' | ')
            if ind not in IDS: bad('%s, row %d' % (C, r['_row']), 'the Room key must start with an industry and “ | ”')
            lead.append(['%s|%s' % (IDS.get(ind, ind), rest)] + [r[c] for c in cols[2:]])
        if len(lead) < 21: bad(C, 'Table 2 has only %d rules' % len(lead))
    else: bad(C, 'this sheet is missing')

    # The gap targets.
    G = 'App Gap Targets'; gaps = []; same = {}; seen = set()
    for r in table(wb, G, ['Industry', 'Room Type', 'Main Activity in the App', 'Volume From (m³)', 'Volume Below (m³)', 'Floor From (m²)', 'Floor Below (m²)', 'Kind', 'How It Is Worked Out', 'Lower Limit (s)', 'Upper Limit (s)', 'Best Value (s)',
                           'Formula Number (s)', 'Range Around Best (± s)', 'Range Around Best (± %)', 'Checked On', 'Extra for One Pitch (s)', 'Extra at 125 Hz (s)', 'Reference ID', 'Where in the Source', 'Trust', 'Source Names This Room?', 'Room Condition',
                           'In Easy Words (shown in the app)', 'App Rule ID (do not change)']):
        at = '%s, row %d' % (G, r['_row']); sec = lambda c: number(G, r, c, 0.05, 3, True); ext = lambda c: number(G, r, c, 0, 0.5, True)
        g = {'industry': word(G, r, 'Industry', INDUSTRIES), 'type': word(G, r, 'Room Type'), 'use': word(G, r, 'Main Activity in the App'),
             'v': [number(G, r, 'Volume From (m³)', 1, 20000), number(G, r, 'Volume Below (m³)', 1, 20000)], 'f': [number(G, r, 'Floor From (m²)', 0, 10000, True), number(G, r, 'Floor Below (m²)', 0, 10000, True)],
             'rule': word(G, r, 'App Rule ID (do not change)'), 'guide': word(G, r, 'Kind', KINDS) == 'Guide value', 'calc': CALCS.get(word(G, r, 'How It Is Worked Out', list(CALCS))), 'min': sec('Lower Limit (s)'), 'max': sec('Upper Limit (s)'), 'best': sec('Best Value (s)'),
             'k': sec('Formula Number (s)'), 'plus': number(G, r, 'Range Around Best (± s)', 0.01, 0.5, True), 'pct': number(G, r, 'Range Around Best (± %)', 0.01, 0.5, True), 'on': CHECKS.get(word(G, r, 'Checked On', list(CHECKS))),
             'one': ext('Extra for One Pitch (s)'), 'low': ext('Extra at 125 Hz (s)'), 'ref': ref(G, r), 'where': word(G, r, 'Where in the Source'), 'trust': word(G, r, 'Trust', TRUST), 'named': word(G, r, 'Source Names This Room?', ['Yes', 'No']) == 'Yes',
             'condition': word(G, r, 'Room Condition'), 'easy': word(G, r, 'In Easy Words (shown in the app)', longest=420)}
        if '%s|%s' % (g['industry'], g['type']) not in rooms: bad(at, 'the room %s, %s is not in “%s”' % (g['industry'], g['type'], M))
        for k, n in (('v', 'volume'), ('f', 'floor')):
            a, b = g[k]
            if a is not None and b is not None and a >= b: bad(at, 'the %s “from” must be smaller than “below”' % n)
        if not re.match(r'^[a-z0-9]+(-[a-z0-9]+)+$', g['rule']): bad(at, 'the App Rule ID must not be changed')
        if g['calc'] == 'fixed':
            if g['max'] is None: bad(at, 'a fixed number needs an upper limit')
            elif (g['min'] is None) != (g['best'] is None): bad(at, 'give both a lower limit and a best value, or neither')
            elif g['min'] is not None and not g['min'] <= g['best'] <= g['max']: bad(at, 'the numbers must rise: lower limit, best value, upper limit')
            said = [float(x) for x in re.findall(r'(\d\.\d+)(?: to \d\.\d+)? s\b', g['easy'])] + [float(x) for x in re.findall(r' to (\d\.\d+) s\b', g['easy'])]
            if g['max'] is not None and said and g['max'] not in said: bad(at, 'the upper limit is %g s, but “In Easy Words” still says another number: change the words too' % g['max'])
        else:
            if any(g[k] is not None for k in ('min', 'max', 'best')): bad(at, 'the limits are worked out, so the three limit cells must stay empty')
            if g['calc'] == 'grow' and g['k'] is None: bad(at, '“Grows with size” needs the formula number')
            if (g['plus'] is None) == (g['pct'] is None): bad(at, 'give the range around the best value either in seconds or in %, not both')
        key = tuple(str(g[k]) for k in ('industry', 'type', 'use', 'v', 'f'))
        if key in seen: bad(at, 'the same room, activity and size is there twice')
        seen.add(key)
        core = {k: g[k] for k in g if k not in ('industry', 'type', 'use', 'v', 'f', 'trust', 'named')}
        if same.setdefault(g['rule'], core) != core: bad(at, 'rows with the App Rule ID %s must have the same numbers, source and words' % g['rule'])
        gaps.append({k: v for k, v in g.items() if v is not None and v != [None, None]})

    # How far the app's own targets can be trusted.
    T = 'App Trust Levels'; trust = []; seen = set()
    for r in table(wb, T, ['Industry', 'Room Type', 'Main Activity in the App', 'App Rule ID (do not change)', 'Reference ID', 'Trust', 'Same Main Number as This Workbook?', 'Why This Trust (shown in the app)']):
        t = {'industry': word(T, r, 'Industry', INDUSTRIES), 'type': word(T, r, 'Room Type'), 'use': word(T, r, 'Main Activity in the App'), 'rule': word(T, r, 'App Rule ID (do not change)'), 'ref': ref(T, r), 'trust': word(T, r, 'Trust', TRUST),
             'same': word(T, r, 'Same Main Number as This Workbook?', ['Yes', 'No, on purpose']) == 'Yes', 'why': word(T, r, 'Why This Trust (shown in the app)', longest=420)}
        key = (t['industry'], t['type'], t['use'])
        if key in seen: bad('%s, row %d' % (T, r['_row']), 'the same room and activity is there twice')
        seen.add(key); trust.append(t)

    used = {g['ref'] for g in gaps} | {t['ref'] for t in trust} | {o['ref'] for r in rooms.values() for o in r['others']}
    for x in gaps + trust: x['industry'] = IDS.get(x['industry'], x['industry'])
    rooms = {'%s|%s' % (IDS.get(k.split('|')[0], ''), k.split('|')[1]): v for k, v in rooms.items()}
    return {'refs': {i: refs[i] for i in sorted(used) if i in refs}, 'rooms': rooms, 'gaps': gaps, 'trust': trust, 'curves': curves, 'lead': lead}


def main():
    sys.stdout.reconfigure(encoding='utf-8')
    only_check = '--check' in sys.argv
    path = next((a for a in sys.argv[1:] if not a.startswith('--')), BOOK)
    try: data = read(path)
    except FileNotFoundError: print('STOPPED: the workbook was not found:', path); return 1
    except PermissionError: print('STOPPED: the workbook cannot be opened. Close it in Excel and try again.'); return 1
    if errors:
        print('STOPPED: the workbook has %d problem%s. The app was not changed.' % (len(errors), '' if len(errors) == 1 else 's'))
        for e in errors[:40]: print('  -', e)
        return 1
    with open(path, 'rb') as f: sha = hashlib.sha256(f.read()).hexdigest()
    data = {'source': {'file': os.path.basename(BOOK), 'sha256': sha}, **data}
    rows = lambda xs: '[\n%s\n  ]' % ',\n'.join('    ' + json.dumps(x, ensure_ascii=False) for x in xs)
    keyed = lambda d: '{\n%s\n  }' % ',\n'.join('    %s: %s' % (json.dumps(k, ensure_ascii=False), json.dumps(v, ensure_ascii=False)) for k, v in d.items())
    js = ('/* GENERATED FILE. Do not edit by hand: change "RT60 Reference Database.xlsx" and run `npm run rt60` (tools/update_rt60.py).\n'
          '   refs: the sources. rooms: usual sizes, notes, and what other sources say. gaps: targets used where the app\'s own rules stop\n'
          '   (sheet "App Gap Targets"). trust: how far the app\'s own targets can be trusted (sheet "App Trust Levels"). curves: the BBC\n'
          '   studio curves. lead: the workbook\'s main rules, only used to compare the app with the workbook (tools/check_rt60.mjs). */\n'
          'window.AM = window.AM || { services: {} };\nwindow.AM.rt60Reference = {\n  "source": %s,\n  "refs": %s,\n  "rooms": %s,\n  "gaps": %s,\n  "trust": %s,\n  "curves": %s,\n  "lead": %s\n};\n'
          % (json.dumps(data['source'], ensure_ascii=False), keyed(data['refs']), keyed(data['rooms']), rows(data['gaps']), rows(data['trust']), json.dumps(data['curves']), rows(data['lead'])))
    temp = OUT + '.new'
    with open(temp, 'w', encoding='utf-8', newline='\n') as f: f.write(js)
    try:
        try: run = subprocess.run(['node', os.path.join(ROOT, 'tools', 'check_rt60.mjs'), temp], cwd=ROOT)
        except FileNotFoundError: print('STOPPED: Node is needed to check the app. The app was not changed.'); return 1
        if run.returncode: print('STOPPED: the app does not work with this workbook (see above). The app was not changed.'); return 1
        if only_check: print('The workbook is fine. Nothing was changed (check only).'); return 0
        old = open(OUT, encoding='utf-8').read() if os.path.exists(OUT) else ''
        os.replace(temp, OUT)
        print('The app already had these numbers.' if old == js else 'The app was updated from the workbook: %s' % os.path.relpath(OUT, ROOT))
        return 0
    finally:
        if os.path.exists(temp): os.remove(temp)


if __name__ == '__main__': sys.exit(main())
