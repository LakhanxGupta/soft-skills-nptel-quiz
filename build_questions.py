import re, subprocess, sys, json, html

BASE = sys.argv[1]
OUT = sys.argv[2]
LINE_RE = re.compile(r'<page width[^>]*>|<line xMin="([\d.]+)" yMin="([\d.]+)"[^>]*>(.*?)</line>', re.S)
WORD_RE = re.compile(r'>([^<]*)</word>')


def lines(pdf):
    xml = subprocess.run(['pdftotext', '-bbox-layout', pdf, '-'], capture_output=True, text=True).stdout
    page = 0
    for m in LINE_RE.finditer(xml):
        if m.group(1) is None:
            page += 1
            continue
        text = html.unescape(' '.join(WORD_RE.findall(m.group(3)))).strip()
        yield page, float(m.group(1)), float(m.group(2)), text


def norm(s):
    s = s.replace('✔', '')
    return re.sub(r'[^a-z0-9]', '', s.lower())


def parse_answers(pdf, week):
    L = list(lines(pdf))
    qs, cur, state = [], None, None
    for page, x, y, t in L:
        m = re.fullmatch(r'Question (\d+)', t)
        if m:
            cur = {'n': int(m.group(1)), 'q': [], 'opts': [], 'acc': [], 'last': None}
            qs.append(cur); state = 'q'; continue
        if cur is None or t == '1 point' or t.startswith('Multiple ') or re.match(r"True ?(/|or) ?False", t):
            continue
        if re.match(r'Accepted Answers?:', t):
            state = 'acc'; continue
        if state == 'acc':
            if t.startswith('•'):
                cur['acc'].append(t[1:].strip())
            elif cur['acc'] and x < 75:
                cur['acc'][-1] += ' ' + t
            continue
        if state in ('q', 'o') and x > 74:
            last = cur['last']
            if state == 'q' or last is None or last[0] != page or y - last[1] > 16:
                cur['opts'].append(t)
            else:
                cur['opts'][-1] += ' ' + t
            cur['last'] = (page, y); state = 'o'; continue
        if state == 'q':
            cur['q'].append(t)
    out = []
    for c in qs:
        opts = [{'t': o.replace('✔', '').strip(), 'c': '✔' in o} for o in c['opts']]
        acc = sorted(norm(a) for a in c['acc'])
        mine = sorted(norm(o['t']) for o in opts if o['c'])
        problems = []
        if acc != mine: problems.append('accepted!=ticked')
        if not any(o['c'] for o in opts): problems.append('no correct')
        n = c['n']
        typ = 'msq' if n <= 10 else ('tf' if len(opts) == 2 else 'mcq')
        out.append({'id': f'w{week}q{n}', 'week': week, 'n': n, 'type': typ,
                    'q': ' '.join(c['q']), 'options': [o['t'] for o in opts],
                    'answer': [i for i, o in enumerate(opts) if o['c']], 'problems': problems})
    return out


HDR = re.compile(r'^(The )?explanations? (for|of)\b.{0,50}:?$', re.I)


def parse_expl(pdf, qs):
    raw = subprocess.run(['pdftotext', pdf, '-'], capture_output=True, text=True).stdout
    lines_ = [l.strip() for l in raw.split('\n')]
    # normalized running text with a map back to line index
    flat, idx = '', []
    for i, l in enumerate(lines_):
        n = norm(l)
        flat += n; idx += [i] * len(n)
    starts = {}
    for q in qs:
        key = norm(q['q'])[:60]
        p = flat.find(key)
        if p >= 0: starts[q['n']] = idx[p]
    order = sorted(starts.items(), key=lambda kv: kv[1])
    res = {}
    for k, (n, li) in enumerate(order):
        stop = order[k + 1][1] if k + 1 < len(order) else len(lines_)
        seg = lines_[li:stop]
        # drop trailing number line of the next question if it sits on its own line
        h = next((j for j, l in enumerate(seg) if HDR.match(l)), None)
        if h is None: continue
        parts, cur = [], None
        for l in seg[h:]:
            if HDR.match(l):
                cur = {'h': l.rstrip(':'), 'b': []}; parts.append(cur); continue
            if not l or re.fullmatch(r'\d{1,2}\.?|MSQs?|MCQs?|True ?/ ?False.*', l): continue
            cur['b'].append(l)
        res[n] = [{'h': p['h'], 'b': ' '.join(p['b'])} for p in parts if p['b']]
    return res


allq = []
for w in range(9):
    qs = parse_answers(f'{BASE}/Assignments (with Answers)/Week {w} - Assignment {w} (with Answers).pdf', w)
    try:
        ex = parse_expl(f'{BASE}/Assignment Solutions/Week {w} Assignment {w} Solution.pdf', qs)
    except Exception as e:
        print("EXPL ERR", w, repr(e))
        ex = {}
    for q in qs:
        q['explanation'] = ex.get(q['n'], [])
    allq += qs
    print(f'week {w}: {len(qs)} qs, {sum(1 for q in qs if q["explanation"])} expl, types',
          {t: sum(1 for q in qs if q['type'] == t) for t in ('msq', 'mcq', 'tf')},
          'opt counts', sorted({len(q['options']) for q in qs}),
          'problems', [(q['n'], q['problems']) for q in qs if q['problems']])
json.dump(allq, open(OUT, 'w'), ensure_ascii=False, indent=1)
