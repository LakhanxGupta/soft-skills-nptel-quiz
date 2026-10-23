(() => {
  'use strict';

  const QS = window.QUESTIONS || [];
  const BY_ID = Object.fromEntries(QS.map(q => [q.id, q]));
  const WEEKS = [...new Set(QS.map(q => q.week))].sort((a, b) => a - b);
  const KEY = 'softskills-quiz-v1';
  const app = document.getElementById('app');

  // ---------- storage ----------
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && Array.isArray(s.quizzes)) return clean(s);
    } catch (e) { /* ignore */ }
    return { quizzes: [], flags: {}, seeded: [] };
  }
  function clean(s) {
    const flags = s.flags && typeof s.flags === 'object' ? s.flags : {};
    for (const id of Object.keys(flags)) if (!BY_ID[id]) delete flags[id];
    const quizzes = s.quizzes.filter(z => z && Array.isArray(z.order) && z.perm && z.ans).map(z => {
      const order = z.order.filter(id => BY_ID[id] && z.perm[id]);
      return { ...z, order };
    }).filter(z => z.order.length);
    const seeded = Array.isArray(s.seeded) ? s.seeded.filter(id => typeof id === 'string') : [];
    return { quizzes, flags, seeded };
  }
  // Add the bundled shared flags once each, so a question you unflag stays unflagged.
  function seedShared(s) {
    const done = new Set(s.seeded);
    let added = false;
    for (const id of window.SHARED_FLAGS || []) {
      if (!BY_ID[id] || done.has(id)) continue;
      if (!s.flags[id]) s.flags[id] = Date.now();
      s.seeded.push(id); added = true;
    }
    return added;
  }
  let store = load();
  if (seedShared(store)) { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* ignore */ } }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { toast('Could not save progress in this browser'); }
    updateFlagCount();
  }

  // ---------- helpers ----------
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pct = x => Math.round(x * 100);
  const fmt1 = x => (Math.round(x * 100) / 100).toString();
  const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const typeLabel = { msq: 'Multiple answers', mcq: 'Single answer', tf: 'True / False' };
  const typeHint = { msq: 'Select all options that apply. Partial marks if you pick only correct ones; any wrong pick scores 0.', mcq: 'Choose one option.', tf: 'Choose True or False.' };
  const fmtDate = t => new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

  let toastTimer;
  function toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg; el.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 1800);
  }
  function updateFlagCount() {
    document.getElementById('flag-count').textContent = Object.keys(store.flags).length;
  }
  const isFlagged = id => !!store.flags[id];
  function toggleFlag(id) {
    if (store.flags[id]) { delete store.flags[id]; toast('Removed from flagged'); }
    else { store.flags[id] = Date.now(); toast('Flagged for revision'); }
    save();
  }

  // NPTEL marking: MSQ partial credit only if no wrong option is picked.
  function score(q, sel) {
    const correct = new Set(q.answer);
    if (q.type !== 'msq') return sel.length === 1 && correct.has(sel[0]) ? 1 : 0;
    if (sel.some(i => !correct.has(i))) return 0;
    return sel.length / correct.size;
  }

  function quizStats(z) {
    const vals = Object.values(z.ans);
    const pts = vals.reduce((s, a) => s + a.score, 0);
    return { answered: vals.length, total: z.order.length, pts, pctAnswered: vals.length ? pts / vals.length : 0 };
  }
  const quizName = z => z.kind === 'flagged' ? `Flagged practice ${z.num}` : `Quiz ${z.num}`;

  function newQuiz(kind, ids) {
    const nums = store.quizzes.filter(z => z.kind === kind).map(z => z.num);
    const z = {
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      kind, num: (nums.length ? Math.max(...nums) : 0) + 1, created: Date.now(),
      order: shuffle(ids), perm: {}, ans: {}, done: false,
    };
    for (const id of z.order) {
      const n = BY_ID[id].options.length;
      const idx = [...Array(n).keys()];
      z.perm[id] = BY_ID[id].type === 'tf' ? idx : shuffle(idx);
    }
    store.quizzes.push(z); save();
    location.hash = `#/quiz/${z.id}`;
  }

  // Latest result for a question across all quizzes (for the flagged page).
  function lastResult(id) {
    let best = null;
    for (const z of store.quizzes) { const a = z.ans[id]; if (a && (!best || a.at > best.at)) best = a; }
    return best;
  }

  // ---------- explanation rendering ----------
  function explHTML(q, openFirst) {
    if (!q.explanation || !q.explanation.length) {
      return `<div class="expl"><p class="none">No written explanation for this question (Week ${q.week} has no solutions PDF).</p></div>`;
    }
    const parts = q.explanation.map((p, i) => {
      const items = p.b.split(/\s*•\s*/).map(s => s.trim()).filter(Boolean);
      const body = items.length > 1 ? `<ul>${items.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : `<p>${esc(p.b)}</p>`;
      return `<details ${openFirst && i === 0 ? 'open' : ''}><summary>${esc(p.h)}</summary><div class="body">${body}</div></details>`;
    }).join('');
    return `<div class="expl">${parts}</div>`;
  }

  // ---------- views ----------
  function viewHome() {
    const flags = Object.keys(store.flags).length;
    const full = store.quizzes.filter(z => z.kind === 'full');
    const finished = full.filter(z => z.done);
    const best = finished.length ? Math.max(...finished.map(z => quizStats(z).pts / z.order.length)) : null;
    const list = store.quizzes.slice().sort((a, b) => b.created - a.created);

    app.innerHTML = `
      <section class="hero">
        <div>
          <h1>Developing Soft Skills &amp; Personality</h1>
          <p>All ${QS.length} assignment questions from Week 0–${WEEKS[WEEKS.length - 1]}, shuffled fresh for every quiz.</p>
        </div>
        <button class="btn primary" id="start">Start new quiz</button>
      </section>
      <section class="stats">
        <div class="card stat"><div class="num">${QS.length}</div><div class="lbl">Questions</div></div>
        <div class="card stat"><div class="num">${full.length}</div><div class="lbl">Quizzes started</div></div>
        <div class="card stat"><div class="num">${best === null ? '—' : pct(best) + '%'}</div><div class="lbl">Best full score</div></div>
        <div class="card stat"><div class="num">${flags}</div><div class="lbl">Flagged to revise</div></div>
      </section>
      <div class="section-title"><h2>Your quizzes</h2></div>
      <div class="quiz-list">
        ${list.length ? list.map(z => {
          const s = quizStats(z);
          const status = z.done ? `<span class="tag">Finished</span>` : `<span class="tag live">In progress</span>`;
          const kindTag = z.kind === 'flagged' ? `<span class="tag flagq">Flagged only</span>` : '';
          return `
          <div class="card quiz-row" data-id="${z.id}">
            <div class="meta">
              <div class="name">${quizName(z)} ${status} ${kindTag}</div>
              <div class="sub">${fmtDate(z.created)} · ${s.answered}/${s.total} answered</div>
              <div class="mini-bar"><span style="width:${pct(s.answered / s.total)}%"></span></div>
            </div>
            <div class="score">${fmt1(s.pts)}<span class="sub" style="font-family:Inter;font-size:14px;font-weight:400"> / ${s.total}</span></div>
            <div style="display:flex;gap:6px">
              <a class="btn small ${z.done ? '' : 'primary'}" href="#/quiz/${z.id}${z.done ? '/results' : ''}">${z.done ? 'Results' : 'Continue'}</a>
              <button class="btn small ghost danger" data-del="${z.id}" title="Delete">✕</button>
            </div>
          </div>`;
        }).join('') : `<div class="card empty">No quizzes yet. Start one: you'll get all ${QS.length} questions in random order.</div>`}
      </div>
      <div class="section-title"><h2>Backup</h2></div>
      <div class="card" style="display:flex;gap:10px;flex-wrap:wrap;align-items:center">
        <span style="flex:1;min-width:200px;color:var(--muted);font-size:14px">Progress and flags are saved in this browser. Export a backup to move them to another browser.</span>
        <button class="btn small" id="export">Export</button>
        <label class="btn small">Import<input type="file" id="import" accept="application/json" hidden></label>
      </div>`;

    document.getElementById('start').onclick = () => newQuiz('full', QS.map(q => q.id));
    app.querySelectorAll('[data-del]').forEach(b => b.onclick = () => {
      const row = b.closest('.quiz-row');
      if (row.nextElementSibling && row.nextElementSibling.classList.contains('confirm-bar')) return;
      const z = store.quizzes.find(x => x.id === b.dataset.del);
      const bar = document.createElement('div');
      bar.className = 'confirm-bar';
      bar.innerHTML = `Delete ${quizName(z)}? Flags are kept. <button class="btn small danger">Delete</button><button class="btn small ghost">Cancel</button>`;
      row.after(bar);
      bar.children[0].onclick = () => { store.quizzes = store.quizzes.filter(x => x.id !== z.id); save(); viewHome(); };
      bar.children[1].onclick = () => bar.remove();
    });
    document.getElementById('export').onclick = () => {
      const blob = new Blob([JSON.stringify(store, null, 1)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob); a.download = `softskills-quiz-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    document.getElementById('import').onchange = e => {
      const f = e.target.files[0]; if (!f) return;
      f.text().then(t => {
        const s = JSON.parse(t);
        if (!s || !Array.isArray(s.quizzes)) throw new Error('bad file');
        store = clean(s); seedShared(store); save(); toast('Backup imported'); viewHome();
      }).catch(() => toast('That file is not a valid backup'));
    };
  }

  // Quiz state that lives only while the page is open.
  let cur = { quizId: null, idx: 0, sel: [] };

  function firstUnanswered(z) {
    const i = z.order.findIndex(id => !z.ans[id]);
    return i === -1 ? z.order.length - 1 : i;
  }

  function viewQuiz(z) {
    if (cur.quizId !== z.id) cur = { quizId: z.id, idx: firstUnanswered(z), sel: [] };
    const id = z.order[cur.idx];
    const q = BY_ID[id];
    const perm = z.perm[id];
    const ans = z.ans[id];
    const s = quizStats(z);
    const multi = q.type === 'msq';
    const correct = new Set(q.answer);
    const sel = ans ? ans.sel : cur.sel;
    const allDone = s.answered === s.total;

    const opts = perm.map((orig, k) => {
      const picked = sel.includes(orig);
      let cls = picked ? 'sel' : '', mark = picked ? (multi ? '✓' : '•') : '', why = '';
      if (ans) {
        if (correct.has(orig) && picked) { cls = 'correct'; mark = '✓'; why = 'Correct'; }
        else if (correct.has(orig)) { cls = 'missed'; mark = ''; why = multi ? 'Correct — you missed this' : 'Correct answer'; }
        else if (picked) { cls = 'wrong'; mark = '✕'; why = 'Wrong'; }
        else cls = '';
      }
      return `<label class="opt ${cls}" data-orig="${orig}">
        <input type="${multi ? 'checkbox' : 'radio'}" name="opt" ${picked ? 'checked' : ''} ${ans ? 'disabled' : ''}>
        <span class="box ${multi ? 'check' : 'radio'}">${mark}</span>
        <span class="label">${esc(q.options[orig])}${why ? `<span class="why">${why}</span>` : ''}</span>
        <span class="key">${k + 1}</span>
      </label>`;
    }).join('');

    let verdict = '';
    if (ans) {
      const v = ans.score === 1 ? ['good', 'Correct'] : ans.score === 0 ? ['bad', 'Incorrect'] : ['partial', 'Partially correct'];
      verdict = `<div class="verdict ${v[0]}"><span class="big">${v[1]}</span><span class="pts">+${fmt1(ans.score)} point${ans.score === 1 ? '' : 's'}</span></div>`;
    }

    app.innerHTML = `
      <div class="quiz-head">
        <div><h1>${quizName(z)}</h1><div class="running">${s.answered} of ${s.total} answered · Score ${fmt1(s.pts)} (${pct(s.pctAnswered)}% so far)</div></div>
        <div style="display:flex;gap:6px">
          <a class="btn small ghost" href="#/">Save &amp; exit</a>
          ${allDone ? '' : '<button class="btn small" id="finish">Finish quiz</button>'}
        </div>
      </div>
      <div class="progress"><span style="width:${pct(s.answered / s.total)}%"></span></div>
      <div id="finish-confirm"></div>
      <article class="card ${ans ? 'locked' : ''}">
        <div class="q-meta">
          <span class="q-num">Question ${cur.idx + 1} / ${s.total}</span>
          <span class="tag">Week ${q.week} · Q${q.n}</span>
          <span class="tag">${typeLabel[q.type]}</span>
        </div>
        <p class="q-text">${esc(q.q)}</p>
        ${ans ? '' : `<p class="hint">${typeHint[q.type]}</p>`}
        <div class="options">${opts}</div>
        ${verdict}
        ${ans ? explHTML(q, true) : ''}
        <div class="actions">
          <button class="btn flag ${isFlagged(id) ? 'on' : ''}" id="flag">${isFlagged(id) ? '★ Flagged' : '☆ Flag'}</button>
          <span class="spacer"></span>
          <button class="btn ghost" id="prev" ${cur.idx === 0 ? 'disabled' : ''}>← Prev</button>
          ${ans
            ? (allDone && cur.idx === firstUnanswered(z) && z.order.every(i => z.ans[i])
                ? `<button class="btn primary" id="results">See results →</button>`
                : `<button class="btn primary" id="next" ${cur.idx >= s.total - 1 ? 'disabled' : ''}>Next →</button>`)
            : `<button class="btn primary" id="submit" ${sel.length ? '' : 'disabled'}>Submit</button>`}
        </div>
      </article>
      <p class="kbd-help"><kbd>1</kbd>–<kbd>6</kbd> pick · <kbd>Enter</kbd> submit / next · <kbd>F</kbd> flag · <kbd>←</kbd> <kbd>→</kbd> move</p>`;

    if (!ans) {
      app.querySelectorAll('.opt').forEach(el => el.addEventListener('click', e => {
        e.preventDefault();
        pick(q, +el.dataset.orig);
      }));
    }
    const on = (sel_, fn) => { const el = document.getElementById(sel_); if (el) el.onclick = fn; };
    on('flag', () => { toggleFlag(id); viewQuiz(z); });
    on('prev', () => go(z, -1));
    on('next', () => go(z, 1));
    on('submit', () => submit(z));
    on('results', () => { z.done = true; z.finishedAt = Date.now(); save(); location.hash = `#/quiz/${z.id}/results`; });
    on('finish', () => {
      const box = document.getElementById('finish-confirm');
      box.innerHTML = `<div class="confirm-bar" style="margin:0 0 16px">Finish now? ${s.total - s.answered} unanswered question(s) will count as 0.
        <button class="btn small primary" id="fin-yes">Finish</button><button class="btn small ghost" id="fin-no">Keep going</button></div>`;
      document.getElementById('fin-yes').onclick = () => { z.done = true; z.finishedAt = Date.now(); save(); location.hash = `#/quiz/${z.id}/results`; };
      document.getElementById('fin-no').onclick = () => { box.innerHTML = ''; };
    });
  }

  function pick(q, orig) {
    if (q.type === 'msq') cur.sel = cur.sel.includes(orig) ? cur.sel.filter(x => x !== orig) : [...cur.sel, orig];
    else cur.sel = [orig];
    route();
  }
  function submit(z) {
    const id = z.order[cur.idx];
    if (!cur.sel.length || z.ans[id]) return;
    z.ans[id] = { sel: cur.sel.slice().sort((a, b) => a - b), score: score(BY_ID[id], cur.sel), at: Date.now() };
    cur.sel = [];
    save(); route();
  }
  function go(z, d) {
    const n = cur.idx + d;
    if (n < 0 || n >= z.order.length) return;
    // Moving forward past an unanswered question is not allowed; you can only go as far as the first unanswered one.
    if (d > 0 && !z.ans[z.order[cur.idx]]) return;
    cur.idx = n; cur.sel = [];
    route(); window.scrollTo({ top: 0 });
  }

  function viewResults(z) {
    const s = quizStats(z);
    const byWeek = {};
    for (const id of z.order) {
      const w = BY_ID[id].week;
      byWeek[w] = byWeek[w] || { pts: 0, n: 0 };
      byWeek[w].n++; byWeek[w].pts += z.ans[id] ? z.ans[id].score : 0;
    }
    const missed = z.order.filter(id => !z.ans[id] || z.ans[id].score < 1);
    app.innerHTML = `
      <div class="quiz-head"><h1>${quizName(z)} — results</h1><a class="btn small ghost" href="#/">Back to quizzes</a></div>
      <div class="card result-hero">
        <div class="big">${pct(s.pts / s.total)}%</div>
        <div class="sub">${fmt1(s.pts)} / ${s.total} points · ${s.answered} answered · finished ${fmtDate(z.finishedAt || Date.now())}</div>
        <div class="actions" style="justify-content:center">
          <button class="btn primary" id="again">Start a new quiz</button>
          <a class="btn" href="#/flagged">Review flagged</a>
        </div>
      </div>
      <div class="section-title"><h2>By week</h2></div>
      <div class="week-grid">
        ${Object.keys(byWeek).sort((a, b) => a - b).map(w => `<div class="card week-cell"><div class="w">Week ${w}</div><div class="p">${pct(byWeek[w].pts / byWeek[w].n)}%</div><div class="w">${fmt1(byWeek[w].pts)} / ${byWeek[w].n}</div></div>`).join('')}
      </div>
      <div class="section-title"><h2>Not fully correct (${missed.length})</h2>
        ${missed.length ? '<button class="btn small" id="flag-all">Flag all of these</button>' : ''}</div>
      <div class="flag-list">${missed.length ? missed.map(id => reviewCard(id, z.ans[id])).join('') : '<div class="card empty">Perfect score. Nothing to review.</div>'}</div>`;

    document.getElementById('again').onclick = () => newQuiz('full', QS.map(q => q.id));
    const fa = document.getElementById('flag-all');
    if (fa) fa.onclick = () => { missed.forEach(id => { if (!store.flags[id]) store.flags[id] = Date.now(); }); save(); toast(`Flagged ${missed.length} questions`); viewResults(z); };
    bindReviewCards(() => viewResults(z));
  }

  function reviewCard(id, ans) {
    const q = BY_ID[id];
    const status = !ans ? '<span class="tag">Not answered</span>'
      : ans.score === 1 ? '<span class="tag" style="color:var(--good)">Last time: correct</span>'
      : ans.score === 0 ? '<span class="tag" style="color:var(--bad)">Last time: wrong</span>'
      : `<span class="tag" style="color:var(--warn)">Last time: ${fmt1(ans.score)} pts</span>`;
    const correct = new Set(q.answer);
    return `
      <article class="card flag-card">
        <div class="q-meta">
          <span class="tag">Week ${q.week} · Q${q.n}</span><span class="tag">${typeLabel[q.type]}</span>${status}
          <span style="margin-left:auto"></span>
          <button class="btn small flag ${isFlagged(id) ? 'on' : ''}" data-flag="${id}">${isFlagged(id) ? '★ Flagged' : '☆ Flag'}</button>
        </div>
        <p class="q-text">${esc(q.q)}</p>
        <details class="reveal"><summary class="btn small">Show answer &amp; explanation</summary>
          <ul class="answer-list" style="margin-top:12px">${q.options.map((o, i) => `<li class="${correct.has(i) ? 'ok' : ''}">${esc(o)}</li>`).join('')}</ul>
          ${explHTML(q, false)}
        </details>
      </article>`;
  }
  function bindReviewCards(rerender) {
    app.querySelectorAll('[data-flag]').forEach(b => b.onclick = () => { toggleFlag(b.dataset.flag); rerender(); });
  }

  let flagWeek = 'all';
  function viewFlagged() {
    const ids = Object.keys(store.flags).filter(id => BY_ID[id]).sort((a, b) => store.flags[b] - store.flags[a]);
    const counts = {};
    ids.forEach(id => { const w = BY_ID[id].week; counts[w] = (counts[w] || 0) + 1; });
    if (flagWeek !== 'all' && !counts[flagWeek]) flagWeek = 'all';
    const shown = flagWeek === 'all' ? ids : ids.filter(id => BY_ID[id].week === +flagWeek);

    app.innerHTML = `
      <section class="hero">
        <div><h1>Flagged questions</h1><p>Topics you marked to revise. Open a card to see the answer, or practice them as a shuffled quiz.</p></div>
        <button class="btn primary" id="practice" ${shown.length ? '' : 'disabled'}>Practice ${shown.length} flagged</button>
      </section>
      ${ids.length ? `<div class="filters">
        <button class="chip ${flagWeek === 'all' ? 'on' : ''}" data-w="all">All (${ids.length})</button>
        ${WEEKS.filter(w => counts[w]).map(w => `<button class="chip ${String(flagWeek) === String(w) ? 'on' : ''}" data-w="${w}">Week ${w} (${counts[w]})</button>`).join('')}
      </div>` : ''}
      <div class="flag-list">
        ${shown.length ? shown.map(id => reviewCard(id, lastResult(id))).join('') : '<div class="card empty">No flagged questions yet. Use the ☆ Flag button during a quiz to save questions here.</div>'}
      </div>`;

    app.querySelectorAll('[data-w]').forEach(b => b.onclick = () => { flagWeek = b.dataset.w; viewFlagged(); });
    document.getElementById('practice').onclick = () => newQuiz('flagged', shown);
    bindReviewCards(viewFlagged);
  }

  // ---------- router ----------
  function route() {
    const h = location.hash.replace(/^#\/?/, '');
    const parts = h.split('/');
    document.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('active',
      (parts[0] === 'flagged' && a.dataset.nav === 'flagged') || (parts[0] !== 'flagged' && a.dataset.nav === 'home')));
    if (parts[0] === 'quiz') {
      const z = store.quizzes.find(x => x.id === parts[1]);
      if (!z) { location.replace('#/'); return; }
      if (parts[2] === 'results' || z.done) {
        if (!z.done) { z.done = true; z.finishedAt = Date.now(); save(); }
        if (parts[2] !== 'results') { location.replace(`#/quiz/${z.id}/results`); return; }
        cur.quizId = null;
        return viewResults(z);
      }
      return viewQuiz(z);
    }
    if (parts[0] === 'flagged') return viewFlagged();
    cur.quizId = null;
    return viewHome();
  }

  document.addEventListener('keydown', e => {
    if (e.metaKey || e.ctrlKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    const parts = location.hash.replace(/^#\/?/, '').split('/');
    if (parts[0] !== 'quiz' || parts[2]) return;
    const z = store.quizzes.find(x => x.id === parts[1]);
    if (!z) return;
    const id = z.order[cur.idx], q = BY_ID[id], answered = !!z.ans[id];
    if (/^[1-9]$/.test(e.key) && !answered) {
      const k = +e.key - 1;
      if (k < z.perm[id].length) pick(q, z.perm[id][k]);
    } else if (e.key === 'Enter') {
      if (/BUTTON|^A$|SUMMARY/.test(e.target.tagName)) return;
      e.preventDefault();
      const btn = document.getElementById(answered ? (document.getElementById('results') ? 'results' : 'next') : 'submit');
      if (btn && !btn.disabled) btn.click();
    } else if (e.key === 'f' || e.key === 'F') {
      toggleFlag(id); viewQuiz(z);
    } else if (e.key === 'ArrowLeft') go(z, -1);
    else if (e.key === 'ArrowRight') go(z, 1);
  });

  window.addEventListener('hashchange', route);
  updateFlagCount();
  route();
})();
