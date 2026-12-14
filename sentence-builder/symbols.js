/* Sentence Builder — Widgit pictures, shared by Teach on the board (teach/make.js), the Picture board
 * (board.js) and the printables page (print.html).
 *
 * Widgit's licence is inside school only, so no picture or picture list is ever in this (public) repo.
 * The word list (catalogue.js) and the pictures come from the staff-only site
 * slides.wallscourt-farm-academy.co.uk/symbols/ (Cloudflare Access). learn.* and slides.* are the same
 * site for cookies, so a teacher signed in to slides.* gets the pictures; anyone else (a child's iPad)
 * gets state 'signin' and the pages carry on with words only. On localhost the pictures come from the
 * local copy of the OneDrive library (launch config widgit-symbols-local, port 8772). The master library
 * is on the staff OneDrive (Widgit Symbols/Symbol Library, built by its _tools/build_catalogue.py).
 *
 * symLoad() starts the load once; symOnChange(fn) is called whenever SYM.state changes
 * (idle → loading → ready | signin).
 */
const SYM_LOCAL = /^(localhost|127\.0\.0\.1)$/.test(location.hostname);
const SYM_SITE = 'https://slides.wallscourt-farm-academy.co.uk/symbols/';
const SYM_BASE = SYM_LOCAL ? 'http://localhost:8772/' : SYM_SITE;
const SYM = {state:'idle', exact:new Map(), alias:new Map(), byId:new Map(), all:[], credit:'Widgit Symbols © Widgit Software 2002-2026 www.widgit.com', listeners:[]};
const symOnChange = fn => { SYM.listeners.push(fn); };
const symChanged = () => SYM.listeners.forEach(fn => { try { fn(SYM.state); } catch(e) { console.error(e); } });
const symNorm = s => (s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
  .replace(/[‘’]/g, "'").replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();
function symIndex(data){
  SYM.exact = new Map(); SYM.alias = new Map(); SYM.byId = new Map();
  // plain ids before numbered variants (bat before bat-2)
  const rows = data.symbols.map(([id, word, aliases, file]) => ({id, word, aliases: aliases || [], file}))
    .sort((a, b) => (/-\d+$/.test(a.id)) - (/-\d+$/.test(b.id)));
  rows.forEach(s => {
    SYM.byId.set(s.id, s);
    if (!SYM.exact.has(symNorm(s.word))) SYM.exact.set(symNorm(s.word), s);
    s.aliases.forEach(a => { if (!SYM.alias.has(symNorm(a))) SYM.alias.set(symNorm(a), s); });
  });
  SYM.all = rows;
  if (data.credit) SYM.credit = data.credit;
}
function symLoad(){
  if (SYM.state === 'ready' || SYM.state === 'loading') return;
  SYM.state = 'loading'; symChanged();
  delete window.WIDGIT_SYMBOLS;
  const s = document.createElement('script');
  s.src = SYM_BASE + 'catalogue.js?t=' + Date.now();
  const done = () => {
    s.remove();
    if (window.WIDGIT_SYMBOLS && Array.isArray(window.WIDGIT_SYMBOLS.symbols)) { symIndex(window.WIDGIT_SYMBOLS); SYM.state = 'ready'; }
    else SYM.state = 'signin';
    symChanged();
  };
  s.onload = done; s.onerror = done;
  document.head.appendChild(s);
}
const symUrl = s => SYM_BASE + encodeURI(s.file);

function symForms(w, lemma){
  const out = [w];
  if (lemma && lemma !== w) out.push(lemma);
  if (w.endsWith("'s")) out.push(w.slice(0, -2));
  if (w.endsWith('ies')) out.push(w.slice(0, -3) + 'y');
  if (w.endsWith('es')) out.push(w.slice(0, -2));
  if (w.endsWith('s')) out.push(w.slice(0, -1));
  if (w.endsWith('ied')) out.push(w.slice(0, -3) + 'y');
  if (w.endsWith('ed')) { out.push(w.slice(0, -2)); out.push(w.slice(0, -1)); }
  if (w.endsWith('ing')) { out.push(w.slice(0, -3)); out.push(w.slice(0, -3) + 'e'); }
  // running -> run, stopped -> stop (after the plain forms, so falling still tries fall first)
  if (/([bdgklmnprtvz])\1(ing|ed)$/.test(w)) out.push(w.replace(/(ing|ed)$/, '').slice(0, -1));
  if (w.endsWith('ying')) out.push(w.slice(0, -4) + 'ie');   // lying -> lie, dying -> die
  return [...new Set(out)];
}
function symLookup(text, lemma){
  const w = symNorm(text);
  if (!w || SYM.state !== 'ready') return null;
  for (const f of symForms(w, lemma)) {
    if (SYM.exact.has(f)) return SYM.exact.get(f);
    if (SYM.alias.has(f)) return SYM.alias.get(f);
  }
  return null;
}
function symSearch(q){
  q = symNorm(q); if (!q) return [];
  const starts = [], has = [];
  SYM.all.forEach(s => {
    const names = [s.word, ...s.aliases].map(symNorm);
    if (names.some(n => n === q || n.startsWith(q))) starts.push(s);
    else if (names.some(n => n.includes(q))) has.push(s);
  });
  return starts.concat(has).slice(0, 24);
}

/* One picture for a whole word card ("in the space station", "looks at", "the water bottle"):
 * the whole card first, then without its little words (the, in, at…), then the main word
 * (the verb for a doing card, the last word for the others). null if none, or not loaded. */
const SYM_SMALL = new Set('the a an of to in on at by into onto under over above below behind beside near next through across along around up down out off inside outside with from for his her their its some is was'.split(' '));
// Doing cards whose word has a second meaning in the library: the verb's own picture (by symbol id),
// and the pictures never to show on a doing card (sea waves for "waves", untruth for "lies").
const SYM_DOING = {wave:'waving', lie:'lying-down'};
const SYM_NOT_DOING = new Set(['waves', 'lie']);
function symForCard(kind, text){
  if (SYM.state !== 'ready') return null;
  const words = symNorm(text).split(' ').filter(Boolean);
  const content = words.filter(w => !SYM_SMALL.has(w));
  const tries = [words.join(' '), content.join(' ')];
  if (kind === 'doing'){
    if (words.includes('not')) return null;   // "is not dissolving": the verb's picture would say the opposite
    const verb = content.find(w => w !== 'not');
    for (const f of verb ? symForms(verb) : []) if (SYM_DOING[f]) return SYM.byId.get(SYM_DOING[f]) || null;
    tries.push(words[0], verb);
  }
  else tries.push(content[content.length - 1], content[0]);
  for (const t of tries) {
    if (!t) continue;
    const s = symLookup(t);
    if (s && !(kind === 'doing' && SYM_NOT_DOING.has(s.id))) return s;
  }
  return null;
}
