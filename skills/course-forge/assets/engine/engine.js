{
'use strict';
const C = JSON.parse(document.getElementById('course').textContent);
const M = C.modules, byId = Object.fromEntries(M.map(m => [m.id, m]));
const STAGES = [['predict', 'Predict'], ['discuss', 'Discuss'], ['lab', 'Lab'], ['build', 'Build'], ['defend', 'Defend'], ['explore', 'Explore']];
const CORE = STAGES.slice(0, 5).map(s => s[0]);
const stagesOf = m => STAGES.filter(s => s[0] !== 'build' || m.drill.length); // a module may have no drill
const coreOf = m => stagesOf(m).map(s => s[0]).filter(s => CORE.includes(s));
const $ = s => document.querySelector(s);
const main = $('#main'), top_ = $('#top');

/* ---------- small helpers ---------- */
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function inline(s) {
  const keep = [];
  s = esc(s).replace(/`([^`]+)`/g, (_, c) => (keep.push(`<code>${c}</code>`), `\u0001${keep.length - 1}\u0001`));
  s = s.replace(/\[([^\]]+)\]\((https:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/(^|[^\w*])\*([^*\n]+)\*/g, '$1<em>$2</em>');
  return s.replace(/\u0001(\d+)\u0001/g, (_, i) => keep[i]);
}
function md(t) {
  return String(t || '').trim().split(/(```[\s\S]*?```)/).map(b => {
    if (b.startsWith('```')) return `<pre>${esc(b.replace(/^```\w*\n?/, '').replace(/\n?```$/, ''))}</pre>`;
    return b.trim().split(/\n\s*\n/).filter(Boolean).map(p => { // paragraphs, lists, and bullets inside a numbered item
      const out = [];
      for (const l of p.split('\n')) {
        const k = /^(\s*)(?:[-*]|(\d+)\.) (.*)/.exec(l), last = out.at(-1);
        if (k && k[1].length > 1 && last?.items) (last.items.at(-1).sub ||= []).push(inline(k[3]));
        else if (k) { const tag = k[2] ? 'ol' : 'ul', it = { t: k[3] }; last?.tag === tag ? last.items.push(it) : out.push({ tag, items: [it] }); }
        else if (last?.items) last.items.at(-1).t += ' ' + l.trim(); else if (last) last.t += ' ' + l; else out.push({ t: l });
      }
      return out.map(o => o.items ? `<${o.tag}>${o.items.map(i => `<li>${inline(i.t)}${i.sub ? `<ul>${i.sub.map(x => `<li>${x}</li>`).join('')}</ul>` : ''}</li>`).join('')}</${o.tag}>` : `<p>${inline(o.t)}</p>`).join('');
    }).join('');
  }).join('');
}
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'html') n.innerHTML = v; else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k in n && k !== 'list') n[k] = v; else n.setAttribute(k, v);
  }
  for (const k of kids.flat(9)) if (k != null && k !== false) n.append(k);
  return n;
}
const btn = (t, on, cls = '', x = {}) => el('button', { type: 'button', className: cls, textContent: t, onclick: on, ...x });
const mdn = (t, cls = 'read') => el('div', { className: cls, html: md(t) });
let toastT; function toast(t) { const b = $('#toast'); b.textContent = t; b.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => b.hidden = true, 5200); }
const DAY = 864e5;

/* ---------- learner state: this browser always, the artifact database when there is one ---------- */
const KEY = 'workbook:' + C.id;
let S = { m: {}, cards: {}, t: 0 };
try { const s = JSON.parse(localStorage.getItem(KEY)); if (s?.m) S = s; } catch { }
S.cards ||= {};
const st = id => (S.m[id] ||= { t: 0 });
let store = null, where = 'Saved in this browser', dirty = new Set(), saveT, saving = false;
function save(id) {
  if (id) st(id).t = Date.now(); else S.t = Date.now();
  dirty.add(id || 'meta');
  try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { }
  clearTimeout(saveT); saveT = setTimeout(flush, 900);
}
async function flush() {
  if (!store || saving) return;
  saving = true;
  for (const id of [...dirty]) {
    dirty.delete(id);
    const doc = id === 'meta' ? { cards: S.cards, t: S.t } : S.m[id];
    try { await store.doc(id === 'meta' ? 'meta' : 'm-' + id).set(JSON.parse(JSON.stringify(doc))); }
    catch { dirty.add(id); where = 'Saved in this browser; sync will retry'; paintTop(); break; }
  }
  saving = false;
}
async function connect() {
  if (!window.claude?.use) return;
  try {
    const [db, user] = await Promise.all([claude.use('db'), claude.use('user')]);
    const uid = await user?.id?.(); if (!db || !uid) return;
    const path = 'data/users/' + uid, snap = await db.collection(path).get();
    if (snap.metadata?.fromCache && !snap.docs.length) return;
    const seen = new Set();
    for (const d of snap.docs) {
      const v = JSON.parse(JSON.stringify(d.data()));
      if (d.id === 'meta') { seen.add('meta'); if ((v.t || 0) > (S.t || 0)) { S.cards = v.cards || {}; S.t = v.t; } else if (v.t < S.t) dirty.add('meta'); }
      else if (d.id.startsWith('m-')) { const id = d.id.slice(2); seen.add(id); if ((v.t || 0) > (S.m[id]?.t || 0)) S.m[id] = v; else if (v.t < S.m[id].t) dirty.add(id); }
    }
    for (const id in S.m) if (!seen.has(id) && S.m[id].t) dirty.add(id);
    if (!seen.has('meta') && S.t) dirty.add('meta');
    store = { doc: n => db.doc(path + '/' + n) }; where = 'Saved to your account';
    try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { }
    // Never rebuild a view that is being typed in.
    if (!/TEXTAREA|INPUT/.test(document.activeElement?.tagName)) route(); else paintTop();
    flush();
  } catch { }
}

/* ---------- the live tutor ---------- */
let sample = null;
async function wake() { try { sample = await window.claude?.use?.('sample') || null; } catch { } if (sample && !/TEXTAREA|INPUT/.test(document.activeElement?.tagName)) route(); }
async function ask(system, log, onText, tail = '\n\n(Reply as instructed, then the VERDICT line.)') {
  const msgs = log.map(x => ({ role: x.r === 'me' ? 'user' : 'assistant', content: x.t }));
  msgs[0] = { role: 'user', content: system + '\n\n---\nThe learner says:\n' + msgs[0].content };
  msgs[msgs.length - 1].content += tail;
  const r = await sample(msgs, { cache: false, onText: ({ text }) => onText?.(text.replace(/\n?\s*\**VERD[\s\S]*$/, '')) });
  return r.text;
}
const oops = e => ({ rate_limited: 'Claude is busy or you have reached a usage limit. Your answer is saved; try again in a minute.', not_granted: 'This page was not given permission to ask Claude, so it is switching to self-check.' }[e?.code] || 'The tutor did not answer. Your text is saved; try again.');

/* ---------- progress ---------- */
const drillKey = i => 'd' + i;
function done(m, s) {
  const x = S.m[m.id]; if (!x) return false;
  if (s === 'predict') return x.predict?.at > 0;
  if (s === 'discuss') return m.ladder.every((_, i) => x.ladder?.[i]?.closed);
  if (s === 'lab') return labSize(m) > 0 && (x.lab?.done || []).filter(Boolean).length >= labSize(m);
  if (s === 'build') return (m.drill || []).every((_, i) => x[drillKey(i)]?.passed);
  if (s === 'defend') return x.oral?.verdict === 'solid';
  if (s === 'explore') return (m.quest || []).length > 0 && m.quest.every((_, i) => x.quest?.[i]?.done);
}
const labSize = m => m.lab.type === 'explore' ? m.lab.goal.length : m.lab.type === 'craft' ? m.lab.round.length : 1;
const count = m => coreOf(m).filter(s => done(m, s)).length;
const fitted = m => count(m) === coreOf(m).length;
const touched = m => !!S.m[m.id]?.t;
function nextUp() {
  const m = M.find(m => touched(m) && !fitted(m)) || M.find(m => !fitted(m)); if (!m) return null;
  const s = coreOf(m).find(s => !done(m, s)); return { m, s, label: STAGES.find(x => x[0] === s)[1] };
}
// Spaced cards come from the course (key "module.0") and from the learner's own misses (key "module.q0" for a
// Discuss question, "module.o" for the exam). A card's record is { box, due, n, src }; src is the attempt that was missed.
const GAP = [0, 1, 3, 7, 16, 35, 80], HELD = 3;
function mistakes() { // one per question, holding the points that were left out
  const out = [], add = (m, k, ask, all, hit, at) => { const miss = all.filter((_, j) => !hit?.includes(j + 1)), r = S.cards[k]; if (miss.length) out.push({ m, k, ask, miss, of: all.length, at, r: r?.src === at ? r : null }); };
  for (const m of M) {
    const x = S.m[m.id]; if (!x) continue;
    m.ladder.forEach((q, i) => { const l = x.ladder?.[i]; if (l?.closed && l.hit) add(m, `${m.id}.q${i}`, q.ask, q.listen_for, l.hit, l.closed); });
    if (x.oral?.at) add(m, m.id + '.o', `${m.oral.scene}\n\n**${m.oral.question}**`, m.oral.rubric, x.oral.hit, x.oral.at);
  }
  return out;
}
function allCards() { // everything unlocked, with the time it is due
  const out = mistakes().map(c => ({ ...c, due: c.r ? c.r.due : c.at + DAY }));
  for (const m of M) if (S.m[m.id]?.ladder && Object.values(S.m[m.id].ladder).some(l => l?.closed))
    (m.card || []).forEach((c, i) => { const k = m.id + '.' + i, r = S.cards[k]; out.push({ m, k, ask: c.q, a: c.a, r, due: r ? r.due : 0 }); });
  return out;
}
let lastPart = null;
const shuffle = k => { let h = 7; for (const c of k + new Date().toDateString()) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; };
function dueCards() { // returning cards before new ones, parts mixed, never the same part twice in a row if there is a choice
  const now = Date.now(), q = allCards().filter(c => c.due <= now).map(c => ({ ...c, z: (c.r || c.miss ? 0 : 1) + shuffle(c.k) / 2 ** 32 })).sort((a, b) => a.z - b.z), i = q.findIndex(c => c.m.id !== lastPart);
  if (i > 0) q.unshift(...q.splice(i, 1));
  return q;
}
const weak = () => mistakes().filter(c => !(c.r?.box >= HELD)).flatMap(c => c.miss.map(p => [c.m, p]));

// A passed drill comes back to be written again from its bare outline: { box, due, n, code, at, log: [1 rebuilt | 0 gave up] }.
const COLD = [7, 21, 60];
function rebuilds() {
  const out = [];
  for (const m of M) (m.drill || []).forEach((d, i) => { const s = S.m[m.id]?.[drillKey(i)]; if (s?.passed && !(s.cold?.box >= COLD.length)) out.push({ m, d, i, s, due: s.cold?.due ?? s.passed + COLD[0] * DAY }); });
  return out.sort((a, b) => a.due - b.due);
}
const dueRebuilds = () => rebuilds().filter(b => b.due <= Date.now());
const dayName = t => new Date(t).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
function calibration() {
  const p = M.map(m => S.m[m.id]?.predict).filter(p => p?.at); if (!p.length) return null;
  return { n: p.length, conf: p.reduce((a, x) => a + x.conf, 0) / p.length, right: p.filter(x => x.right).length / p.length * 100, brier: p.reduce((a, x) => a + (x.conf / 100 - (x.right ? 1 : 0)) ** 2, 0) / p.length };
}
function fitCheck(m, before) {
  if (!before && fitted(m)) toast(`${m.part} fitted. ${M.filter(fitted).length} of ${M.length} parts on the ${C.thing}.`);
}
function change(m, fn) { const was = fitted(m); fn(st(m.id)); save(m.id); fitCheck(m, was); paintTop(); paintTabs(m); }

/* ---------- shell ---------- */
let view = { page: 'home' };
function paintTop() {
  const due = dueCards().length + dueRebuilds().length, bar = el('nav', { className: 'bar', ariaLabel: 'Workbook' },
    el('a', { href: '#home', textContent: C.short, 'aria-current': view.page === 'home' ? 'page' : null }),
    el('a', { href: '#review', textContent: due ? `Review (${due})` : 'Review', 'aria-current': view.page === 'review' ? 'page' : null }),
    el('a', { href: '#notebook', textContent: 'Notebook', 'aria-current': view.page === 'notebook' ? 'page' : null }),
    el('span', { textContent: (sample ? 'Tutor is on. ' : 'Self-check mode. ') + where }));
  top_.querySelector('.bar') ? top_.querySelector('.bar').replaceWith(bar) : top_.prepend(el('div', { className: 'wrap' }, bar));
}
function setHead(...kids) { top_.replaceChildren(el('div', { className: 'wrap' }, el('nav', { className: 'bar' }), ...kids)); paintTop(); }
function kitArt() {
  const box = el('div', { className: 'kit' }), cap = el('div', { className: 'cap', textContent: '' });
  box.append($('#kitart').content.cloneNode(true), cap);
  const idle = () => cap.textContent = `Pick a numbered part to work on it`; idle();
  requestAnimationFrame(() => box.querySelectorAll('[data-part]').forEach(g => {
    const m = byId[g.dataset.part]; if (!m) return;
    g.classList.toggle('on', fitted(m)); g.classList.toggle('wip', !fitted(m) && count(m) > 0);
    if (g.dataset.c) g.style.setProperty('--c', g.dataset.c);
    g.setAttribute('tabindex', 0); g.setAttribute('role', 'link'); g.setAttribute('aria-label', `${m.part}: ${m.title}`);
    const r = (g.querySelector('.b')).getBBox(), [dx, dy] = (g.dataset.n || '0,0').split(',').map(Number);
    const t = document.createElementNS('http://www.w3.org/2000/svg', 'text'); t.setAttribute('x', r.x + r.width / 2 + dx); t.setAttribute('y', r.y + r.height / 2 + dy); t.textContent = M.indexOf(m) + 1; g.append(t);
    const go = () => location.hash = m.id + '-' + (coreOf(m).find(s => !done(m, s)) || 'explore'), show = () => cap.textContent = `${M.indexOf(m) + 1}. ${m.part}: ${m.title}`;
    g.addEventListener('click', go); g.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    g.addEventListener('pointerenter', show); g.addEventListener('focus', show); g.addEventListener('pointerleave', idle); g.addEventListener('blur', idle);
  }));
  return box;
}
const pips = m => el('span', { className: 'pips', role: 'img', ariaLabel: `${count(m)} of ${coreOf(m).length} stages done` }, coreOf(m).map(s => el('i', { className: done(m, s) ? 'y' : '', title: STAGES.find(x => x[0] === s)[1] })));

function home() {
  const n = nextUp(), due = dueCards().length, cold = dueRebuilds().length, fit = M.filter(fitted).length;
  setHead(el('div', { className: 'hero' }, el('div', {},
    el('h1', { textContent: C.title }), el('p', { className: 'lead', textContent: C.tagline, style: 'margin-top:14px' }),
    el('div', { className: 'n', textContent: `${fit} of ${M.length} parts fitted` }),
    el('div', { className: 'row', style: 'margin-top:14px' },
      n && btn(touched(n.m) ? `Continue: ${n.m.part}, ${n.label}` : `Start part ${M.indexOf(n.m) + 1}: ${n.m.part}`, () => location.hash = n.m.id + '-' + n.s, 'go'),
      due + cold > 0 && btn('Review ' + [due && `${due} card${due > 1 ? 's' : ''}`, cold && `${cold} rebuild${cold > 1 ? 's' : ''}`].filter(Boolean).join(' and '), () => location.hash = 'review'))), kitArt()));
  const units = C.units.map(u => el('div', {}, el('h3', { textContent: u.title }), el('ul', { className: 'mods' }, u.modules.map(id => {
    const m = byId[id]; return el('li', {}, el('a', { href: `#${id}-${coreOf(m).find(s => !done(m, s)) || 'explore'}`, className: fitted(m) ? 'on' : '' },
      el('span', { className: 'no', textContent: M.indexOf(m) + 1 }), el('span', {}, el('b', { textContent: m.title }), el('br'), el('span', { className: 'small dim', textContent: `${m.part}. ${m.from}. About ${m.minutes} min` })), pips(m)));
  }))));
  const quests = M.flatMap(m => (m.quest || []).map((q, i) => ({ m, q, i })));
  main.replaceChildren(
    el('section', {}, el('div', { className: 'wrap' }, el('h2', { textContent: C.path_title }), el('p', { className: 'read dim', style: 'margin-top:10px', textContent: C.path_note }), el('div', { className: 'units' }, units))),
    el('section', { className: 'alt' }, el('div', { className: 'wrap' }, el('h2', { textContent: 'Side quests' }), el('p', { className: 'read dim', style: 'margin-top:10px', textContent: 'Real work outside this page. Do the ones that sound like fun; each asks for one line of proof.' }),
      el('div', { className: 'quests' }, quests.map(({ m, q, i }) => el('article', {}, el('h3', { textContent: q.title }), el('p', { className: 'small dim', textContent: `${m.part}. ${q.time}${S.m[m.id]?.quest?.[i]?.done ? '. Done' : ''}` }), el('a', { href: `#${m.id}-explore`, textContent: 'Open quest' })))))),
    el('section', {}, el('div', { className: 'wrap read', style: 'margin-inline:auto;max-width:1160px' }, el('h2', { textContent: C.end_title }), el('div', { style: 'margin-top:12px' }, mdn(C.end_note)))));
}

/* ---------- module page ---------- */
function paintTabs(m) {
  const t = $('.tabs .wrap'); if (!t) return;
  t.replaceChildren(...stagesOf(m).map(([k, n]) => el('a', { href: `#${m.id}-${k}`, textContent: n, className: done(m, k) ? 'y' : '', 'aria-current': view.stage === k ? 'page' : null })));
}
function modulePage(m, stage) {
  setHead(el('div', { className: 'crumb' }, el('p', { className: 'small', style: 'margin:0 0 6px', textContent: `Part ${M.indexOf(m) + 1}: ${m.part}. From ${m.from}` }), el('h1', { textContent: m.title }), el('p', { textContent: m.promise })));
  const body = el('div', { className: 'wrap stage' });
  main.replaceChildren(el('div', { className: 'tabs' }, el('div', { className: 'wrap' })), guide(m, stage), body);
  paintTabs(m); $('.tabs [aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  ({ predict, discuss, lab, build, defend, explore })[stage](m, body);
}
// What to do in each stage, said once at the top of it.
const GUIDE = {
  predict: () => 'Guess before you are taught. Give your best guess, say how sure you are, then see the real answer. Do not look it up: a wrong guess is fine, and it helps the answer stick.',
  discuss: () => sample ? 'Answer each question in your own words. The tutor pushes on your reasoning and will not hand you the answer. The idea unlocks after you have tried.' : 'Answer each question in your own words, then check yourself against what a strong answer contains. The idea unlocks after you have tried.',
  lab: m => ({ explore: 'Change the settings until you have met every goal. Before you move something, say what you think will happen.', craft: 'Write something that gets past the checker, one round at a time. Its replies tell you what went wrong.', sort: 'Decide where each case belongs. A wrong choice gets you a hint, not the answer.' })[m.lab.type],
  build: () => `Write real Python until the tests pass. Run them early, because a failed test tells you where to look. What you write becomes part of your ${C.thing}, and later modules can use it.`,
  defend: () => sample ? 'A short oral exam. Take a position and give your reasons. The examiner presses on whatever is vaguest, then tells you what held.' : 'A short oral exam. Write the defence you would give out loud, then grade it against the rubric.',
  explore: () => 'Optional. Try the idea on something real, or read where it came from. Nothing here is needed to fit the part.'
};
function guide(m, stage) {
  const core = coreOf(m), i = core.indexOf(stage);
  return el('p', { className: 'wrap guide' }, el('span', { className: 'read' }, i >= 0 && el('b', { textContent: `Stage ${i + 1} of ${core.length}. ` }), GUIDE[stage](m)));
}
const onward = (m, s) => { const T = stagesOf(m), n = T[T.findIndex(x => x[0] === s) + 1]; return el('p', { style: 'margin-top:26px' }, btn(`Next: ${n[1]}`, () => location.hash = `${m.id}-${n[0]}`, 'go')); };

function predict(m, box) {
  const h = m.predict, x = st(m.id).predict || {}, paint = () => { box.replaceChildren(); predict(m, box); };
  box.append(el('h2', { textContent: 'Commit before you learn' }), el('div', { style: 'margin-top:14px' }, mdn(h.setup, 'read lead')), el('h3', { textContent: h.question, style: 'margin-top:18px;max-width:62ch' }));
  if (!x.at) {
    let val = null; const conf = el('input', { type: 'range', id: 'conf', min: 0, max: 100, step: 5, value: 60 }), out = el('output', { textContent: '60%' });
    conf.oninput = () => out.textContent = conf.value + '%';
    const go = btn('Lock in my prediction', () => {
      const right = h.kind === 'number' ? Math.abs(val - h.answer) <= h.tolerance : val === h.answer;
      change(m, s => s.predict = { value: val, conf: +conf.value, right, at: Date.now() }); paint();
    }, 'go', { disabled: true });
    if (h.kind === 'number') box.append(el('p', { style: 'margin-top:14px;max-width:260px' }, el('label', { htmlFor: 'guess', textContent: `Your number${h.unit ? ` (${h.unit})` : ''}` }), el('input', { type: 'number', id: 'guess', step: 'any', oninput: e => { val = e.target.value === '' ? null : +e.target.value; go.disabled = val === null || isNaN(val); } })));
    else box.append(el('div', { className: 'opts read' }, h.options.map((o, i) => el('label', {}, el('input', { type: 'radio', name: 'opt', id: 'opt' + i, onchange: () => { val = i; go.disabled = false; } }), el('span', { html: inline(o) })))));
    box.append(el('p', { style: 'max-width:420px' }, el('label', { htmlFor: 'conf' }, 'How sure are you? ', out), conf), go);
  } else {
    const said = h.kind === 'number' ? `${x.value} ${h.unit || ''}` : h.options[x.value], truth = h.kind === 'number' ? `${h.answer} ${h.unit || ''}` : h.options[h.answer];
    box.append(el('div', { className: 'note read' }, el('h3', { textContent: x.right ? 'You called it' : 'Not what happens' }), el('p', { html: `You said <strong>${inline(said)}</strong>, ${x.conf}% sure.${x.right ? '' : ` The answer is <strong>${inline(truth)}</strong>.`}` }), !x.right && x.conf >= 80 && el('p', { textContent: 'You were confident and wrong, which makes this one of the easiest things in the module to remember.' }), mdn(h.reveal)), onward(m, 'predict'));
  }
}

function talk(m, box, o) {
  // One conversation: used by Discuss questions and by Defend.
  const s = o.state, logBox = el('div', { className: 'say' }), area = el('textarea', { id: o.id, placeholder: o.hint, value: s.draft || '', ariaLabel: 'Your answer' }), msg = el('p', { className: 'small dim', role: 'status' });
  const bubble = x => el('div', { className: x.r, ...(x.r === 'ai' ? { html: md(x.t) } : { textContent: x.t }) });
  (s.log || []).forEach(x => logBox.append(bubble(x)));
  area.oninput = () => { s.draft = area.value; save(m.id); };
  const send = btn('Send', async () => {
    const t = area.value.trim(); if (t.length < 8) { msg.textContent = 'Write a sentence or two first. A rough guess is fine.'; return; }
    s.log ||= []; s.log.push({ r: 'me', t }); s.draft = ''; area.value = ''; logBox.append(bubble(s.log.at(-1))); save(m.id);
    if (!sample) { o.after(null); return; }
    send.disabled = true; msg.textContent = 'Reading your answer…';
    const live = el('div', { className: 'ai' }); logBox.append(live);
    try {
      const raw = await ask(o.system(), s.log, x => { live.innerHTML = md(x); msg.textContent = ''; }), v = PROMPTS.parse(raw);
      s.log.push({ r: 'ai', t: v.clean }); live.innerHTML = md(v.clean); msg.textContent = '';
      if (v.verdict) { s.verdict = v.verdict; s.hit = v.hit; }
      save(m.id); o.after(v);
    } catch (e) { live.remove(); s.log.pop(); area.value = s.draft = t; logBox.lastChild?.remove(); msg.textContent = oops(e); if (e?.code === 'not_granted') { sample = null; } save(m.id); }
    send.disabled = false;
  }, 'go');
  area.onkeydown = e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) send.click(); };
  box.append(logBox, area, el('div', { className: 'row', style: 'margin-top:10px' }, send, o.extra?.()), msg);
}
const selfCheck = (points, s, finish) => { // when no tutor is available
  const picks = points.map((p, i) => el('input', { type: 'checkbox', id: 'sc' + i + Math.random().toString(36).slice(2, 6), checked: s.hit?.includes(i + 1) }));
  return el('div', { className: 'note' }, el('h3', { textContent: 'Check yourself: which of these did you actually say?' }), points.map((p, i) => el('label', { className: 'row', style: 'flex-wrap:nowrap;align-items:flex-start;margin:8px 0' }, picks[i], el('span', { html: inline(p) }))),
    btn('Score it', () => { s.hit = picks.flatMap((c, i) => c.checked ? [i + 1] : []); const r = s.hit.length / points.length; s.verdict = r >= .75 ? 'solid' : r >= .34 ? 'partial' : 'gap'; finish(); }, 'go'));
};
const VERD = { solid: 'Solid', partial: 'Partly there', gap: 'Gap found' };

function discuss(m, box) {
  const x = st(m.id); x.ladder ||= {};
  box.append(el('h2', { textContent: 'Reason it out' }));
  let open = m.ladder.findIndex((_, i) => !x.ladder[i]?.closed);
  m.ladder.forEach((q, i) => {
    const s = x.ladder[i] ||= {}, card = el('div', { className: 'q' }, el('h3', { html: inline(q.ask) }));
    box.append(card);
    if (s.closed) {
      card.append(el('span', { className: 'tag ' + s.verdict, textContent: VERD[s.verdict] }), el('div', { className: 'note' }, mdn(q.idea)));
      if (s.log?.length) card.append(el('details', { style: 'margin-top:12px' }, el('summary', { textContent: 'Your conversation' }), el('div', { className: 'say' }, s.log.map(l => el('div', { className: l.r, ...(l.r === 'ai' ? { html: md(l.t) } : { textContent: l.t }) })))));
      return;
    }
    if (i !== open) { card.append(el('p', { className: 'dim small', textContent: 'Opens after the question above.' })); return; }
    const close = () => { change(m, () => { s.verdict ||= 'gap'; s.hit ||= []; s.closed = Date.now(); }); box.replaceChildren(); discuss(m, box); };
    const slot = el('div'); let show;
    talk(m, card, {
      state: s, id: `a-${m.id}-${i}`, hint: q.nudge || 'Think out loud. Half-formed is fine.', system: () => PROMPTS.tutor(C, m, q),
      after: v => { if (!v) { slot.replaceChildren(selfCheck(q.listen_for, s, close)); return; } show.disabled = false; if (v.verdict === 'solid') show.textContent = 'Solid. Show the idea'; },
      extra: () => show = btn('Show the idea', close, '', { disabled: !(s.log?.length), hidden: !sample })
    });
    if (!sample && s.log?.length) slot.append(selfCheck(q.listen_for, s, close));
    card.append(slot);
  });
  if (done(m, 'discuss')) box.append(onward(m, 'discuss'));
}

/* ---------- labs ---------- */
function plot(d) {
  const wrap = el('div', {}), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'plot'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', `${d.y} against ${d.xlab}`);
  const read = el('p', { className: 'small dim', textContent: `${d.y} against ${d.xlab}. Point at the chart to read values.` }), cols = ['--s1', '--s2', '--s3'];
  const draw = () => {
    const W = svg.clientWidth || 560, H = 230, L = 44, B = 26, xs = d.x, x0 = xs[0], x1 = xs.at(-1), ymax = d.max ?? (Math.max(...d.series.flatMap(s => s[1])) * 1.08 || 1), X = v => L + (v - x0) / (x1 - x0 || 1) * (W - L - 10), Y = v => 8 + (1 - v / ymax) * (H - B - 8), f = d.fmt === '%' ? v => Math.round(v * 100) + '%' : v => +v.toFixed(2) + '';
    svg.innerHTML = [0, .5, 1].map(t => `<line x1="${L}" x2="${W - 10}" y1="${Y(t * ymax)}" y2="${Y(t * ymax)}" stroke="var(--line)"/><text x="${L - 6}" y="${Y(t * ymax) + 4}" text-anchor="end">${f(t * ymax)}</text>`).join('') + [x0, (x0 + x1) / 2, x1].map((v, i) => `<text x="${X(v)}" y="${H - 6}" text-anchor="${['start', 'middle', 'end'][i]}">${+v.toFixed(2)}</text>`).join('') +
      (d.mark != null ? `<line x1="${X(d.mark)}" x2="${X(d.mark)}" y1="8" y2="${H - B}" stroke="var(--ink)" stroke-dasharray="3 3"/>` : '') +
      d.series.map((s, i) => `<polyline fill="none" stroke="var(${cols[i]})" stroke-width="2" stroke-linejoin="round" points="${xs.map((v, j) => X(v).toFixed(1) + ',' + Y(s[1][j]).toFixed(1)).join(' ')}"/>`).join('') + '<line class="cur" y1="8" y2="204" stroke="var(--dim)" visibility="hidden"/>';
    svg.onpointermove = e => { const r = svg.getBoundingClientRect(), v = x0 + (e.clientX - r.left - L) / (W - L - 10) * (x1 - x0); let j = 0; xs.forEach((q, i) => { if (Math.abs(q - v) < Math.abs(xs[j] - v)) j = i; }); const c = svg.querySelector('.cur'); c.setAttribute('x1', X(xs[j])); c.setAttribute('x2', X(xs[j])); c.setAttribute('visibility', 'visible'); read.textContent = `${d.xlab} ${+xs[j].toFixed(2)}: ` + d.series.map(s => `${s[0]} ${f(s[1][j])}`).join(', '); };
  };
  const ro = new ResizeObserver(draw); ro.observe(svg);
  wrap.append(svg, d.series.length > 1 && el('div', { className: 'legend' }, d.series.map((s, i) => el('span', {}, el('i', { style: `background:var(${cols[i]})` }), s[0]))) || '', read); return wrap;
}
function lab(m, box) {
  const L = m.lab, x = st(m.id), s = x.lab ||= { done: [] }, F = LABS[m.id] || {};
  box.append(el('h2', { textContent: L.title }), el('div', { style: 'margin-top:12px' }, mdn(L.brief)));
  const next = el('div'), finish = () => { next.replaceChildren(...(done(m, 'lab') ? [el('div', { className: 'note read' }, el('h3', { textContent: 'What you just saw' }), mdn(L.debrief)), onward(m, 'lab')] : [])); };
  if (L.type === 'explore') {
    const p = Object.assign(Object.fromEntries(L.param.map(q => [q.id, q.value])), s.p || {}), out = el('div'), goals = el('ul', { className: 'goals' });
    const upd = (user = true) => {
      const r = F.compute(p); let hit = false;
      F.goals.forEach((g, i) => { if (!s.done[i] && g(p, r)) { change(m, () => { s.done[i] = true; }); hit = true; } });
      if (user) { s.p = { ...p }; save(m.id); }
      out.replaceChildren(r.stats && el('div', { className: 'stats' }, r.stats.map(([k, v]) => el('div', {}, el('b', { textContent: v }), el('span', { className: 'small dim', textContent: k })))) || '',
        r.bars && el('div', { className: 'bars' }, r.bars.map(([k, v, t, tone]) => el('div', {}, el('span', { textContent: k }), el('span', {}, el('u', { className: 't' + (tone ?? 1), style: `width:${Math.max(0, Math.min(100, v * 100))}%` })), el('span', { textContent: t })))) || '',
        r.line && plot(r.line) || '', r.rows && el('div', { className: 'scroll' }, el('table', {}, el('tbody', {}, r.rows.map((w, i) => el('tr', {}, w.map(c => el(i ? 'td' : 'th', { textContent: c }))))))) || '', r.say && el('p', { className: 'read', style: 'margin-top:12px', html: inline(r.say) }) || '');
      goals.replaceChildren(...L.goal.map((g, i) => el('li', { className: s.done[i] ? 'y' : '', textContent: g.text })));
      if (hit) { toast('Goal met'); finish(); }
    };
    const ctl = L.param.map(q => {
      const id = `p-${m.id}-${q.id}`;
      if (q.kind === 'toggle') return el('label', { className: 'row', style: 'display:flex' }, el('input', { type: 'checkbox', id, checked: p[q.id], onchange: e => { p[q.id] = e.target.checked; upd(); } }), q.label);
      if (q.kind === 'choice') return el('label', {}, q.label, el('select', { id, onchange: e => { p[q.id] = e.target.value; upd(); } }, q.options.map(o => el('option', { value: o, textContent: o, selected: p[q.id] === o }))));
      if (q.kind === 'text') return el('label', {}, q.label, el('input', { type: 'text', id, value: p[q.id], oninput: e => { p[q.id] = e.target.value; upd(); } }));
      const o = el('output', { textContent: p[q.id] + (q.unit || '') });
      return el('label', {}, el('span', {}, q.label, o), el('input', { type: 'range', id, min: q.min, max: q.max, step: q.step, value: p[q.id], oninput: e => { p[q.id] = +e.target.value; o.textContent = p[q.id] + (q.unit || ''); upd(); } }));
    });
    box.append(el('div', { className: 'lab' }, el('div', {}, el('div', { className: 'ctl' }, ctl), goals), out)); upd(false);
  } else if (L.type === 'craft') {
    s.txt ||= [];
    L.round.forEach((r, i) => {
      const area = el('textarea', { className: 'py', style: 'min-height:130px', id: `c-${m.id}-${i}`, spellcheck: false, value: s.txt[i] ?? r.starter ?? '', ariaLabel: r.title, oninput: e => { s.txt[i] = e.target.value; save(m.id); } }), res = el('div', { role: 'status' });
      const run = () => { let v; try { v = F.checks[i](area.value); } catch (e) { v = { ok: false, msg: 'That input broke the checker: ' + e.message }; } res.replaceChildren(el('ul', { className: 'tests' }, el('li', { className: v.ok ? 'y' : '' }, el('span', { html: inline(v.msg) }), v.log && el('small', { textContent: v.log })))); if (v.ok && !s.done[i]) { change(m, () => { s.done[i] = true; }); finish(); } };
      box.append(el('div', { className: 'q' }, el('h3', { textContent: r.title }), mdn(r.prompt), area, el('div', { className: 'row', style: 'margin-top:10px' }, btn('Try it', run, 'go'), s.done[i] && el('span', { className: 'tag solid', textContent: 'Done' })), res));
    });
  } else {
    s.pick ||= {}; const list = el('div', { className: 'sortit' }), res = el('p', { role: 'status', style: 'margin-top:12px' });
    const draw = shown => list.replaceChildren(...L.item.map((it, i) => el('div', { className: shown ? (s.pick[i] === it.bucket ? 'ok' : 'bad') : '' }, el('div', { html: inline(it.text) }), el('div', { className: 'row' }, L.buckets.map(b => btn(b, () => { s.pick[i] = b; save(m.id); draw(false); }, '', { 'aria-pressed': s.pick[i] === b }))), shown && s.pick[i] === it.bucket && el('p', { className: 'small dim', style: 'margin:8px 0 0', html: inline(it.why) }), shown && s.pick[i] !== it.bucket && el('p', { className: 'small', style: 'margin:8px 0 0', html: inline(it.hint || 'Not this one. Look again.') }))));
    draw(s.done[0]);
    box.append(list, el('p', { style: 'margin-top:16px' }, btn('Check my sorting', () => { const n = L.item.filter((it, i) => s.pick[i] === it.bucket).length; draw(true); res.textContent = `${n} of ${L.item.length} right.`; if (n === L.item.length) { change(m, () => { s.done[0] = true; }); finish(); } }, 'go')), res);
  }
  box.append(next); finish();
}

/* ---------- python ---------- */
const PY = 'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/';
let W = null, warm = false, pyFiles;
// claude.ai lets a page load scripts from a CDN but not fetch data from one, so the workbook carries
// Python's three data files in py/. Opened from disk, it falls back to the CDN.
const pythonFiles = () => pyFiles ||= Promise.all(['pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json'].map(async f => {
  const r = await fetch('py/' + f).then(r => r.ok ? r : Promise.reject()).catch(() => fetch(PY + f)); return [f, await r.arrayBuffer()];
})).then(Object.fromEntries).catch(() => { pyFiles = null; throw new Error('Python could not be downloaded. Check your connection and run again.'); });
function worker() {
  if (W) return W;
  const src = `importScripts(${JSON.stringify(PY + 'pyodide.js')});let py,n=0;const wait={};
onmessage=async e=>{const d=e.data;if(d.t==='llm'){const p=wait[d.id];delete wait[d.id];d.err?p.j(new Error(d.err)):p.r(d.text);return}
try{if(!py){const own=self.fetch;self.fetch=async(u,o)=>{const f=String(u.url||u).split('/').pop(),b=d.files[f];return b?new Response(b,{headers:{'Content-Type':f.endsWith('.wasm')?'application/wasm':'application/octet-stream'}}):own(u,o)};
py=await loadPyodide({indexURL:${JSON.stringify(PY)}});py.runPython(d.runner);
py.globals.set('_ask',s=>new Promise((r,j)=>{const id=++n;wait[id]={r,j};postMessage({t:'llm',id,messages:s})}));py.globals.set('_emit',(k,x)=>postMessage({t:'emit',k,x}))}
postMessage({t:'ready'});py.globals.set('_p',d.payload);
const out=await py.runPythonAsync(d.live?'await run_live(_p,_ask,_emit)':'await run_tests(_p)');postMessage({t:'done',out})}catch(x){postMessage({t:'fail',err:String(x.message||x).slice(-600)})}}`;
  W = new Worker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' }))); return W;
}
function python(payload, { live = false, onEmit, onLLM, status, limit = 10 } = {}) {
  return new Promise(async (res, rej) => {
    let w, timer, files; const stop = msg => { clearTimeout(timer); W?.terminate(); W = null; warm = false; rej(new Error(msg)); };
    if (!warm) { status?.('Starting Python in your browser. The first time takes a few seconds.'); timer = setTimeout(() => stop('Python did not load. Check your connection and run again.'), 90000); }
    try { if (!warm) files = await pythonFiles(); w = worker(); } catch (e) { clearTimeout(timer); return rej(e); }
    w.onerror = e => stop('Python could not start here: ' + (e.message || 'blocked by the browser'));
    w.onmessage = async e => {
      const d = e.data;
      if (d.t === 'ready') { warm = true; clearTimeout(timer); status?.('Running…'); timer = setTimeout(() => stop(live ? 'Stopped after three minutes.' : `Stopped after ${limit} seconds. Is there a loop that never ends?`), live ? 180000 : limit * 1000); }
      else if (d.t === 'emit') onEmit?.(d.k, d.x);
      else if (d.t === 'llm') { try { w.postMessage({ t: 'llm', id: d.id, text: await onLLM(JSON.parse(d.messages)) }); } catch (x) { w.postMessage({ t: 'llm', id: d.id, err: x.message || String(x) }); } }
      else if (d.t === 'done') { clearTimeout(timer); res(JSON.parse(d.out)); } else stop(d.err);
    };
    w.postMessage({ t: 'run', files, live, payload: JSON.stringify(payload), runner: document.getElementById('runner').textContent });
  });
}
function kitParts(upTo) { // the learner's own passed code, or the reference where they have none yet
  const out = [];
  for (const m of M) { for (const [i, d] of (m.drill || []).entries()) { if (upTo && m === upTo.m && i >= upTo.i) return out; const s = S.m[m.id]?.[drillKey(i)]; out.push({ provides: d.provides, code: s?.passed ? s.good : '', fallback: d.solution }); } if (upTo && m === upTo.m) return out; }
  return out;
}
let cmLoad; const codeMirror = () => cmLoad ||= new Promise(r => {
  const b = 'https://cdnjs.cloudflare.com/ajax/libs/codemirror/5.65.16/', js = u => new Promise((k, j) => document.head.append(el('script', { src: b + u, onload: k, onerror: j })));
  document.head.append(el('link', { rel: 'stylesheet', href: b + 'codemirror.min.css' })); js('codemirror.min.js').then(() => js('mode/python/python.min.js')).then(() => r(window.CodeMirror)).catch(() => r(null));
});
function editor(id, value, onChange, onRun) {
  const area = el('textarea', { className: 'py', id, spellcheck: false, value, ariaLabel: 'Python code' }), node = el('div', {}, area); let cm = null;
  const code = () => cm ? cm.getValue() : area.value, tell = () => onChange(code()); area.oninput = tell;
  area.onkeydown = e => { if (e.key === 'Tab') { e.preventDefault(); area.setRangeText('    ', area.selectionStart, area.selectionEnd, 'end'); tell(); } };
  codeMirror().then(CM => { if (!CM || !area.isConnected) return; cm = CM.fromTextArea(area, { mode: 'python', lineNumbers: true, indentUnit: 4, viewportMargin: Infinity, extraKeys: { Tab: c => c.somethingSelected() ? c.indentSelection('add') : c.replaceSelection('    '), 'Cmd-Enter': onRun, 'Ctrl-Enter': onRun } }); cm.on('change', tell); });
  return { node, code, set: v => { cm ? cm.setValue(v) : (area.value = v); tell(); } };
}
const passes = r => !r.error && r.tests.length > 0 && r.tests.every(t => t.ok);
const testList = r => [r.error ? el('ul', { className: 'tests' }, el('li', { textContent: r.error })) : el('ul', { className: 'tests' }, r.tests.map(t => el('li', { className: t.ok ? 'y' : '' }, t.name, t.msg && el('small', { textContent: t.msg })))), r.stdout ? el('pre', { textContent: r.stdout }) : ''];
const tally = r => r.error ? '' : `${r.tests.filter(t => t.ok).length} of ${r.tests.length} tests pass.`;
function build(m, box) {
  box.append(el('h2', { textContent: (m.drill || []).length > 1 ? 'Build the parts' : 'Build the part' }));
  (m.drill || []).forEach((d, i) => {
    const s = st(m.id)[drillKey(i)] ||= { code: d.starter, tries: 0, hints: 0 }, status = el('p', { className: 'small dim', role: 'status' }), res = el('div'), help = el('div');
    let last = 'They have not run the tests yet.'; const keep = c => { s.code = c; save(m.id); }, { node, code, set } = editor(`code-${m.id}-${i}`, s.code, keep, () => run.click());
    const hintBox = el('ol', {}), refBtn = btn('Compare with the reference', () => { ref.hidden = !ref.hidden; if (!s.passed) { s.peeked = true; save(m.id); } }), ref = el('div', { hidden: true, style: 'margin-top:12px' }, el('p', { className: 'small dim', textContent: s.passed ? 'One way to write it. Yours may be better.' : 'Read it, close it, then write yours from memory.' }), el('pre', { textContent: d.solution.trim() }));
    const hintBtn = btn('', () => { s.hints++; save(m.id); paint(); }, ''), tutorBtn = btn('Ask about my code', async () => {
      tutorBtn.disabled = true; const b = el('div', { className: 'ai' }); help.replaceChildren(el('div', { className: 'say' }, b)); b.textContent = 'Reading your code…';
      try { const t = await ask(PROMPTS.debug(C, m, d, code(), last), [{ r: 'me', t: 'Help me find the next step without giving it away.' }], x => b.innerHTML = md(x), ''); b.innerHTML = md(t); } catch (e) { b.textContent = oops(e); } tutorBtn.disabled = false;
    }, '', { hidden: !sample });
    const paint = () => { hintBox.replaceChildren(...d.hints.slice(0, s.hints).map(h => el('li', { html: inline(h) }))); hintBox.hidden = !s.hints; hintBtn.textContent = s.hints ? `Another hint (${d.hints.length - s.hints} left)` : `Hint (${d.hints.length})`; hintBtn.disabled = s.hints >= d.hints.length; refBtn.hidden = !(s.passed || (s.tries >= 3 && s.hints >= d.hints.length)); };
    const run = btn('Run tests', async () => {
      keep(code()); run.disabled = true; res.replaceChildren();
      try {
        const r = await python({ kit: kitParts({ m, i }), code: s.code, tests: d.tests }, { status: t => status.textContent = t }), ok = passes(r);
        status.textContent = tally(r); last = r.error || r.tests.map(t => `${t.ok ? 'PASS' : 'FAIL'} ${t.name}${t.msg ? ': ' + t.msg : ''}`).join('\n');
        res.append(...testList(r));
        const first = ok && !s.passed; change(m, () => { s.tries++; if (ok) { s.passed ||= Date.now(); s.good = s.code; } }); paint();
        if (first) { res.append(el('div', { className: 'note read' }, el('h3', { textContent: 'It works' }), mdn(d.after), el('p', { className: 'small', textContent: 'In a week it comes back in Review, for you to write again from the bare outline.' }))); if (done(m, 'build') && !m.live) res.append(onward(m, 'build')); }
      } catch (e) { status.textContent = e.message; } run.disabled = false;
    }, 'go');
    paint();
    box.append(el('div', { className: 'q' }, el('h3', { textContent: d.title }), mdn(d.brief), node, el('div', { className: 'row', style: 'margin-top:12px' }, run, hintBtn, tutorBtn, refBtn, btn('Start over', () => { if (reset.armed) { set(d.starter); reset.armed = false; reset.textContent = 'Start over'; } else { reset.armed = true; reset.textContent = 'Discard my code?'; } }, 'plain')), status, hintBox, help, res, ref));
    const reset = box.lastChild.querySelector('button.plain');
  });
  if (m.live) box.append(liveBox(m));
  if (done(m, 'build')) box.append(onward(m, 'build'));
}
function liveBox(m) {
  const v = m.live, input = el('input', { type: 'text', id: 'task-' + m.id, value: v.task, ariaLabel: 'Task for your agent' }), log = el('div', { className: 'log' }), status = el('p', { className: 'small dim', role: 'status' }), ready = done(m, 'build');
  const say = (k, t) => log.append(el('div', {}, el('b', { textContent: k }), el('span', { textContent: t })));
  const go = btn(v.button, async () => {
    go.disabled = true; log.replaceChildren(); let calls = 0;
    try {
      const r = await python({ kit: kitParts(), script: v.script, task: input.value }, { live: true, status: t => status.textContent = t, onEmit: say, onLLM: async msgs => {
        if (++calls > (v.max_calls || 10)) throw new Error(`the workbook stops a run after ${v.max_calls || 10} model calls`);
        status.textContent = `Model call ${calls}…`; const sys = msgs.filter(x => x.role === 'system').map(x => x.content).join('\n'), rest = msgs.filter(x => x.role !== 'system'), out = [];
        for (const x of rest) { const role = x.role === 'assistant' ? 'assistant' : 'user'; out.at(-1)?.role === role ? out.at(-1).content += '\n\n' + x.content : out.push({ role, content: x.content }); }
        if (out[0]?.role !== 'user') out.unshift({ role: 'user', content: 'Begin.' }); out[0].content = sys + '\n\n' + out[0].content; if (out.at(-1).role !== 'user') out.push({ role: 'user', content: 'Continue.' });
        try { return (await sample(out, { cache: false })).text; } catch (e) { throw new Error(oops(e)); }
      } });
      status.textContent = r.error ? 'Your agent stopped: ' + r.error : `Finished in ${calls} model call${calls === 1 ? '' : 's'}.`; if (!r.error) { st(m.id).lit = Date.now(); save(m.id); }
    } catch (e) { status.textContent = e.message; } go.disabled = !sample;
  }, 'go', { disabled: !sample || !ready });
  return el('div', { className: 'note', style: 'margin-top:30px' }, el('h2', { textContent: v.title }), el('div', { style: 'margin:10px 0 14px' }, mdn(v.brief)), input, el('div', { className: 'row', style: 'margin-top:12px' }, go, !sample ? el('span', { className: 'small dim', textContent: 'Needs the published page on claude.ai, where the workbook can reach Claude.' }) : !ready && el('span', { className: 'small dim', textContent: 'Pass the tests above first. This runs your code.' })), status, log);
}

function defend(m, box) {
  const x = st(m.id), s = x.oral ||= {}, o = m.oral, TURNS = 3, mine = (s.log || []).filter(l => l.r === 'me').length, over = s.at > 0;
  const again = () => { box.replaceChildren(); defend(m, box); };
  box.append(el('h2', { textContent: 'Defend your design' }), el('div', { style: 'margin-top:12px' }, mdn(o.scene, 'read lead')), el('h3', { textContent: o.question, style: 'margin-top:14px;max-width:62ch' }));
  const slot = el('div'), end = () => { change(m, () => { s.at = Date.now(); s.verdict ||= 'gap'; s.hit ||= []; s.runs = (s.runs || 0) + 1; }); again(); };
  if (!over) {
    if (sample) box.append(el('p', { className: 'small dim', style: 'margin-top:10px', textContent: `You get ${TURNS} turns.` }));
    talk(m, box, { state: s, id: 'oral-' + m.id, hint: 'Take a position and give your reasons, with numbers where you can.', system: () => PROMPTS.examiner(C, m, o, (s.log || []).filter(l => l.r === 'me').length >= TURNS), after: v => { if (!v) slot.replaceChildren(selfCheck(o.rubric, s, end)); else if ((s.log || []).filter(l => l.r === 'me').length >= TURNS) end(); } });
    if (!sample && mine) slot.append(selfCheck(o.rubric, s, end)); box.append(slot); return;
  }
  box.append(el('div', { className: 'say' }, s.log.map(l => el('div', { className: l.r, ...(l.r === 'ai' ? { html: md(l.t) } : { textContent: l.t }) }))), el('div', { className: 'note' }, el('span', { className: 'tag ' + s.verdict, textContent: s.verdict === 'solid' ? 'Passed' : 'Not yet' }), el('ul', { className: 'goals' }, o.rubric.map((r, i) => el('li', { className: s.hit.includes(i + 1) ? 'y' : '', html: inline(r) })))));
  if (s.verdict !== 'solid') box.append(el('p', { style: 'margin-top:16px' }, btn('Defend it again', () => { change(m, z => { z.oral = { runs: s.runs }; }); again(); }, 'go'))); else box.append(onward(m, 'defend'));
}

function explore(m, box) {
  const x = st(m.id); x.quest ||= {};
  box.append(el('h2', { textContent: 'Side quests' }), el('div', { className: 'quests' }, (m.quest || []).map((q, i) => {
    const s = x.quest[i] ||= {}, t = el('input', { type: 'text', id: `quest-${m.id}-${i}`, value: s.proof || '', placeholder: q.proof, ariaLabel: 'Proof', oninput: e => { s.proof = e.target.value; save(m.id); b.disabled = s.proof.trim().length < 6; } }), b = btn(s.done ? 'Logged' : 'Log it as done', () => { change(m, () => { s.done = Date.now(); }); b.textContent = 'Logged'; }, '', { disabled: !(s.proof?.trim().length >= 6) });
    return el('article', {}, el('h3', { textContent: q.title }), el('p', { className: 'small dim', textContent: q.time }), mdn(q.brief), t, el('p', { style: 'margin-top:10px' }, b));
  })), el('h2', { textContent: 'Go to the source', style: 'margin-top:40px' }), el('ul', { style: 'margin-top:12px' }, m.source.map(r => el('li', {}, el('a', { href: r.url, target: '_blank', rel: 'noopener', textContent: r.label }), r.why ? ` ${r.why}` : ''))));
  const i = M.indexOf(m) + 1; if (M[i]) box.append(el('p', { style: 'margin-top:26px' }, btn(`Next part: ${M[i].part}`, () => location.hash = M[i].id + '-predict', 'go')));
}

/* ---------- review and notebook ---------- */
function review() {
  setHead(el('div', { className: 'crumb' }, el('h1', { textContent: 'Review' }), el('p', { textContent: 'Answer first, then look. Things come back just before you would forget them, and what you got wrong comes back as a card of its own.' })));
  const box = el('div', { className: 'wrap stage' }); main.replaceChildren(box);
  const q = dueCards(), cold = dueRebuilds();
  if (cold.length) box.append(el('div', { className: 'note read', style: 'margin:0 0 30px' }, el('h3', { textContent: 'Cold rebuilds' }), el('p', { textContent: `You passed ${cold.length > 1 ? 'these' : 'this'} a while ago. Can you still write ${cold.length > 1 ? 'them' : 'it'}? One in a sitting is plenty.` }),
    el('ul', {}, cold.slice(0, 3).map(b => el('li', {}, el('a', { href: `#rebuild-${b.m.id}-${b.i}`, textContent: b.d.title }), ` (${b.m.part})`))), cold.length > 3 && el('p', { className: 'small dim', textContent: `${cold.length - 3} more after these.` })));
  if (!q.length) {
    const next = [...allCards(), ...rebuilds()].map(c => c.due).filter(t => t > Date.now()).sort((a, b) => a - b)[0];
    box.append(el('p', { className: 'lead', textContent: cold.length ? 'No cards due.' : next ? `Nothing due. The next one is ready ${dayName(next)}.` : 'No cards yet. They unlock as you finish questions in Discuss.' }), btn('Back to the kit', () => location.hash = 'home', 'go')); return;
  }
  const c = q[0], points = c.miss || [c.a], area = el('textarea', { id: 'recall', className: 'read', placeholder: 'From memory, in your own words. A few words can be enough.', ariaLabel: 'Your answer' }), msg = el('p', { className: 'small dim', role: 'status' }), after = el('div');
  const grade = d => { const b = d === 0 ? 0 : Math.min(GAP.length - 1, (c.r?.box || 0) + d); S.cards[c.k] = { box: b, due: Date.now() + (d === 0 ? 6e5 : GAP[Math.max(1, b)] * DAY), n: (c.r?.n || 0) + 1, ...(c.miss && { src: c.at }) }; lastPart = c.m.id; save(); paintTop(); review(); $('#recall')?.focus(); };
  const self = () => el('div', { className: 'row', style: 'margin-top:16px' }, btn('Missed it', () => grade(0)), btn('Hard, but got it', () => grade(1)), btn('Knew it', () => grade(2)));
  const answer = () => el('div', { className: 'note read' }, el('h3', { textContent: c.miss ? 'What you left out last time' : 'The answer' }), c.miss ? el('ul', {}, c.miss.map(p => el('li', { html: inline(p) }))) : mdn(c.a));
  const lock = () => { area.readOnly = true; acts.hidden = true; msg.textContent = ''; };
  const check = async () => {
    const t = area.value.trim(); if (t.length < 3) { msg.textContent = 'Write something first, even a guess. Or say that you do not remember.'; area.focus(); return; }
    if (!sample) { lock(); after.replaceChildren(answer(), self()); return; }
    go.disabled = skip.disabled = area.readOnly = true; msg.textContent = 'Reading your answer…';
    try {
      const v = PROMPTS.parse(await ask(PROMPTS.recall(C, c.m, c.ask, points), [{ r: 'me', t }])); if (!area.isConnected) return;
      const d = { gap: 0, partial: 1, solid: 2 }[v.verdict]; lock();
      if (d == null) { after.replaceChildren(mdn(v.clean), answer(), self()); return; }
      const alt = btn('Grade it myself', () => alt.replaceWith(self()), 'plain'), next = btn('Next', () => grade(d), 'go');
      after.replaceChildren(el('p', {}, el('span', { className: 'tag ' + v.verdict, textContent: { solid: 'You had it', partial: 'Partly', gap: 'Missed' }[v.verdict] })), mdn(v.clean), answer(), el('div', { className: 'row', style: 'margin-top:16px' }, next, alt)); next.focus();
    } catch (e) { if (e?.code === 'not_granted') { sample = null; paintTop(); } go.disabled = skip.disabled = area.readOnly = false; msg.textContent = oops(e); }
  };
  const go = btn('Check my answer', check, 'go'), skip = btn('I do not remember', () => { lock(); after.replaceChildren(answer(), el('p', { style: 'margin-top:16px' }, btn('Next', () => grade(0), 'go'))); }), acts = el('div', { className: 'row', style: 'margin-top:12px' }, go, skip);
  area.onkeydown = e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && !acts.hidden) check(); };
  box.append(el('p', { className: 'small dim', textContent: `${q.length} due. ${c.m.part}${c.miss ? '. From your own mistakes' : ''}` }), c.miss ? el('div', { style: 'margin-block:8px 18px' }, mdn(c.ask, 'read lead'), el('p', { className: 'read', textContent: `Last time you left out ${c.miss.length} of ${c.of} points. Answer it again, in full.` })) : el('h2', { html: inline(c.ask), style: 'max-width:30em;margin-block:8px 18px' }), area, acts, msg, after);
}

function rebuild(m, i) {
  const d = m.drill[i], s = S.m[m.id][drillKey(i)], due = rebuilds().find(b => b.s === s)?.due, open = due <= Date.now();
  setHead(el('div', { className: 'crumb' }, el('p', { className: 'small', style: 'margin:0 0 6px', textContent: `Cold rebuild. Part ${M.indexOf(m) + 1}: ${m.part}` }), el('h1', { textContent: d.title }), el('p', { textContent: `You passed this on ${dayName(s.passed)}. Write it again, with no hints and no tutor.` })));
  const box = el('div', { className: 'wrap stage' }), back = () => btn('Back to Review', () => location.hash = 'review', 'go'); main.replaceChildren(box);
  if (!open) { box.append(el('p', { className: 'lead', textContent: due ? `Not yet. This one is ready ${dayName(due)}. The wait is what makes it work.` : 'You have rebuilt this one three times. It is yours.' }), back()); return; }
  const k = s.cold ||= { box: 0, due, n: 0, log: [] }, status = el('p', { className: 'small dim', role: 'status' }), res = el('div'), end = el('div');
  const { node, code } = editor(`rebuild-${m.id}-${i}`, k.code ?? d.starter, c => { k.code = c; save(m.id); }, () => run.click());
  const finish = won => {
    const mine = k.code; k.n++; (k.log ||= []).push(won ? 1 : 0); k.box = won ? k.box + 1 : 0; k.due = Date.now() + (won ? COLD[k.box] || 0 : 2) * DAY; k.at = Date.now(); delete k.code; save(m.id); paintTop(); row.hidden = true;
    end.append(el('div', { className: 'note read' }, el('h3', { textContent: won ? 'Still yours' : 'Now you know' }), el('p', { textContent: won ? (k.box >= COLD.length ? 'Three rebuilds from memory. This one is retired.' : `It comes back ${dayName(k.due)}, after a longer gap.`) : `Read it, close it, and think about which step went missing. It comes back ${dayName(k.due)}.` })),
      el('h3', { textContent: 'What you wrote the first time', style: 'margin-top:22px' }), el('pre', { textContent: (s.good || d.solution).trim() }), won && s.good && mine.trim() !== s.good.trim() && el('p', { className: 'read', textContent: 'Compare the two. What did you do differently, and which would you rather maintain?' }), el('details', { style: 'margin:14px 0' }, el('summary', { textContent: 'The reference' }), el('pre', { textContent: d.solution.trim() })), back());
  };
  const run = btn('Run tests', async () => {
    k.code = code(); save(m.id); run.disabled = true; res.replaceChildren();
    try { const r = await python({ kit: kitParts({ m, i }), code: k.code, tests: d.tests }, { status: t => status.textContent = t }); if (!run.isConnected || row.hidden) return; status.textContent = tally(r); res.append(...testList(r)); if (passes(r)) finish(true); }
    catch (e) { status.textContent = e.message; } run.disabled = false;
  }, 'go');
  const quit = btn('I am stuck. Show my old code', () => { if (quit.armed) finish(false); else { quit.armed = true; quit.textContent = 'Give up this rebuild?'; } }, 'plain'), row = el('div', { className: 'row', style: 'margin-top:12px' }, run, quit);
  box.append(mdn(d.brief), node, row, status, res, end);
}
const tried = () => M.flatMap(m => (m.drill || []).map((d, i) => [m, d, S.m[m.id]?.[drillKey(i)]?.cold])).filter(x => x[2]?.log?.length);
function asMarkdown() {
  const c = calibration(), w = weak(), cold = tried();
  return [`# ${C.title}: learner notebook`, `Course id: ${C.id}. ${M.filter(fitted).length} of ${M.length} parts fitted.`, c ? `Calibration: ${c.n} predictions, average confidence ${c.conf.toFixed(0)}%, right ${c.right.toFixed(0)}%, Brier ${c.brier.toFixed(2)}.` : '', '## Modules', ...M.map((m, i) => `${i + 1}. ${m.title}: ${CORE.filter(s => done(m, s)).join(', ') || 'not started'}`), ...(cold.length ? ['## Cold rebuilds (written again from memory; the latest try counts)', ...cold.map(([m, d, k]) => `- (${m.title}) ${d.title}: ${k.log.at(-1) ? 'rebuilt' : 'gave up'}, ${k.log.filter(Boolean).length} of ${k.log.length} tries`)] : []), '## Points missed and not yet recalled', ...(w.length ? w.map(([m, p]) => `- (${m.title}) ${p}`) : ['- none recorded'])].filter(Boolean).join('\n');
}
function notebook() {
  setHead(el('div', { className: 'crumb' }, el('h1', { textContent: 'Notebook' }), el('p', { textContent: 'What the workbook knows about you: what you have finished, how well you judge your own certainty, and what you keep missing.' })));
  const c = calibration(), w = weak(), cold = tried(), box = el('div', { className: 'wrap stage' }), copy = btn('Copy notebook as Markdown', async () => { try { await navigator.clipboard.writeText(asMarkdown()); copy.textContent = 'Copied'; } catch { copy.textContent = 'Copying is blocked here'; } });
  box.append(el('h2', { textContent: 'Certainty' }), c ? el('div', { className: 'bars', style: 'margin-top:14px;max-width:640px' }, [['How sure you were', c.conf, 1], ['How often you were right', c.right, 3]].map(([k, v, t]) => el('div', {}, el('span', { textContent: k }), el('span', {}, el('u', { className: 't' + t, style: `width:${v}%` })), el('span', { textContent: Math.round(v) + '%' })))) : el('p', { className: 'dim', style: 'margin-top:10px', textContent: 'Make a prediction and this fills in.' }),
    c ? el('p', { className: 'read', textContent: c.conf - c.right > 12 ? 'You are surer than you should be. When a prediction feels obvious, look for the case that breaks it.' : c.right - c.conf > 12 ? 'You know more than you give yourself credit for.' : 'Your certainty matches your results.' }) : '',
    el('h2', { textContent: 'Points to return to', style: 'margin-top:36px' }), w.length ? el('ul', { className: 'read', style: 'margin-top:12px' }, w.slice(0, 40).map(([m, p]) => el('li', {}, el('a', { href: `#${m.id}-discuss`, textContent: m.part }), ': ', el('span', { html: inline(p) })))) : el('p', { className: 'dim', style: 'margin-top:10px', textContent: 'Nothing here yet. Points you miss in Discuss and Defend collect here, and leave once you have recalled them twice, days apart.' }),
    ...(cold.length ? [el('h2', { textContent: 'Still in your hands', style: 'margin-top:36px' }), el('ul', { className: 'goals read' }, cold.map(([m, d, k]) => el('li', { className: k.log.at(-1) ? 'y' : '', textContent: `${d.title}: ${k.log.at(-1) ? 'rebuilt from memory' : 'not from memory yet'}` })))] : []),
    el('h2', { textContent: 'Parts', style: 'margin-top:36px' }), el('div', { className: 'scroll' }, el('table', { style: 'margin-top:8px' }, el('tbody', {}, M.map((m, i) => el('tr', {}, el('td', { textContent: i + 1 }), el('td', {}, el('a', { href: `#${m.id}-predict`, textContent: m.title })), el('td', {}, pips(m))))))),
    el('p', { style: 'margin-top:24px' }, copy), el('p', { className: 'small dim read', textContent: 'Paste it to Claude to get coached on exactly these gaps.' }));
  main.replaceChildren(box);
}

/* ---------- routing ---------- */
function route() {
  const h = location.hash.slice(1), [id, stage, n] = h.split('-');
  if (id === 'rebuild' && S.m[stage]?.[drillKey(n)]?.passed && byId[stage]?.drill[n]) { view = { page: 'review' }; rebuild(byId[stage], +n); }
  else if (byId[id]) { view = { page: 'module', id, stage: STAGES.some(s => s[0] === stage) ? stage : 'predict' }; modulePage(byId[id], view.stage); }
  else if (h === 'review') { view = { page: 'review' }; review(); } else if (h === 'notebook') { view = { page: 'notebook' }; notebook(); }
  else { view = { page: 'home' }; home(); }
}
addEventListener('hashchange', () => { route(); scrollTo(0, 0); });
addEventListener('pagehide', flush);
document.title = C.title;
route(); wake(); connect();
window.workbook = { S, done, kitParts, python, C, dueCards, dueRebuilds, asMarkdown, route }; // for scripts and tests
}
