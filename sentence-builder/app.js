/* Sentence Builder — core first, then add.
 * Build mode: children build a core sentence (who + doing, then what/where), hear it read
 * back, judge whether it makes sense, and only then add more:
 *   Step 3 extras (capped by the teacher) · Steps 4-5 a second idea with a joining word ·
 *   Step 6 a fronted adverbial + comma · Step 7 a relative clause in commas or brackets.
 * Fix it mode: generated run-on, comma-splice, missing-comma, "and… and…" and overloaded
 * sentences for children to repair.
 * Complete it mode (complete.js): fill the missing colour, and Sentence or not?
 * Picture board (board.js): Colourful Semantics cards into coloured boxes, then trace the sentence.
 * Nothing about the child is stored; only teacher settings, on this device. Picture word
 * banks live in content.js; the sentence engine (parts, text, sense check) in engine.js.
 */
const VERSION = '14.12.26b';

const CAT = {
  who:      {label:'who',      icon:'who',      q:() => 'Who or what is in the picture?'},
  doing:    {label:'doing',    icon:'doing',    q:s => `What is ${whoPhrase(s)} doing?`},
  what:     {label:'what',     icon:'what',     q:() => 'What?'},
  where:    {label:'where',    icon:'where',    q:() => 'Where?'},
  describe: {label:'describe', icon:'describe', q:s => `What is ${whoPhrase(s)} like?`},
  how:      {label:'how',      icon:'how',      q:s => `How does ${whoPhrase(s)} do it?`},
  when:     {label:'when',     icon:'when',     q:() => 'When?'},
  aux:      {label:'being / having', icon:'aux',  q:() => 'Being / having (optional)'}
};
const EXTRAS = ['describe','how','when'];

const STEPS = {
  1:{title:'Step 1', sub:'Who + doing',
     mini:[['who','The astronaut'],['doing','floats']]},
  2:{title:'Step 2', sub:'Who + doing + what or where',
     mini:[['who','The astronaut'],['doing','floats'],['where','in the space station']]},
  3:{title:'Step 3', sub:'Add extras (but not too many!)', extras:true,
     mini:[['lit','The'],['describe','happy'],['who','astronaut'],['doing','floats'],['how','slowly']]},
  4:{title:'Step 4', sub:'Join two ideas: and, but, so, or', joins:['stop', ...COORD_JOINS],
     mini:[['who','The rocket'],['doing','blasts off'],['coord','so'],['who','the crowd'],['doing','cheers']]},
  5:{title:'Step 5', sub:'Join two ideas: because, when, while, if…', joins:SUBORD_JOINS,
     mini:[['who','The crowd'],['doing','cheers'],['subord','because'],['who','the rocket'],['doing','blasts off']]},
  6:{title:'Step 6', sub:'Fronted adverbial + comma', front:true,
     mini:[['when','After lunch'],['lit',','],['who','the astronaut'],['doing','eats'],['what','an apple']]},
  7:{title:'Step 7', sub:'Add more about the who (relative clause)', rel:true,
     mini:[['who','The astronaut'],['lit',','],['subord','who'],['doing','smiles'],['lit',','],['doing','floats']]},
  F:{title:'✨ Free build', sub:'Start with a simple sentence, then add anything, in any order', free:true,
     mini:[['who','The Mars rover'],['doing','picks up'],['what','a rock'],['lit','+ …']]}
};
const MAX_STEP = 7;
const GOAL = 5;   // sentences at one step before suggesting the next

const FIXES = {
  runon:  {title:'Run-on sentence', icon:'🏃', sub:'Two ideas squashed together with no full stop'},
  comma:  {title:'Comma splice',    icon:'✂️', sub:'A comma trying to join two ideas'},
  and:    {title:'And… and… and…',  icon:'🔗', sub:'Too many ideas joined with and'},
  extras: {title:'Too many extras', icon:'🎒', sub:'So many extras the sentence is muddled'},
  nocomma:{title:'Missing comma',   icon:'👆', sub:'A fronted adverbial with no comma after it'}
};

/* ---------- settings (teacher, this device only) ---------- */
const DEFAULTS = {extras:2, features:3, voice:true, rate:0.85, readCards:true, step:1};
let settings = {...DEFAULTS};
try { Object.assign(settings, JSON.parse(localStorage.getItem('wfa_sb_settings') || '{}')); } catch(e) {}
if (!STEPS[settings.step]) settings.step = 1;
if (!settings.features) settings.features = 3;
function saveSettings(){ try { localStorage.setItem('wfa_sb_settings', JSON.stringify(settings)); } catch(e) {} }

/* ---------- state ---------- */
let mode = 'build';      // build | fix
let step = settings.step;
let topic = TOPICS[0];
let pic = null;
let s = null;            // the clause being built (+ front / rel at Steps 6-7)
let first = null;        // Steps 4-5: the locked first idea
let join = null;         // Steps 4-5: the joining word id
let phase = 'core';      // core | extras | join | core2 | front | comma | rel | ready | done
let heard = false;       // read back since the last change?
let stripped = false;    // extras hidden
let covered = false;
let problemSlot = null;
let editing = null;      // a filled block the child has tapped to change
let coachMsg = null;
let fx = null;           // fix-it state
let moveOpen = false;    // 'Move it' panel showing
let moveSel = null;      // which position the child last tried
const made = {1:0, 2:0, 3:0, 4:0, 5:0, 6:0, 7:0, F:0, fix:0, write:0};   // this session only

const $ = q => document.querySelector(q);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const plural = n => n === 1 ? '' : 's';
// frontComma stays undefined (comma added automatically) except at Step 6, where the child adds it
const newClause = () => ({...blank(), front:null, rel:null, relPunct:null, pos:{}});

/* ---------- tokens for the sentence being built ---------- */
function buildTokens(opts = {}){
  if ((step === 3 || step === 6) && !first && mode === 'build'){
    const tk = freeTokens(s, {core: opts.core, noStop: true});
    if (s.stop) tk.push({kind:'stop', t:'.'});
    return tk;
  }
  if (s.moved && !opts.core) return [...s.moved, ...(s.stop ? [{kind:'stop', t:'.'}] : [])];
  const tk = [];
  if (first){
    parts(first).forEach(p => tk.push({...p, clause:0}));
    if (join) tk.push({kind:'join', t:JOINS[join].t, clause:-1});
  }
  if (phase !== 'join'){
    const core = parts(s, opts).map(p => ({...p, clause:1}));
    if (s.front && !opts.core){
      tk.push({kind:'front', cat:s.front.cat, card:s.front.card, t:s.front.card.t, extra:true});
      if (s.frontComma) tk.push({kind:'punct', t:',', extra:true});
    }
    if (s.rel && !opts.core){
      const at = core.findIndex(p => p.kind === 'who') + 1;
      const r = s.rel, ins = [];
      const [open, close] = s.relPunct === 'brackets' ? ['(', ')'] : s.relPunct === 'commas' ? [',', ','] : [null, null];
      if (open) ins.push({kind:'punct', t:open, extra:true});
      if (r.pron) ins.push({kind:'relw', t:r.pron, extra:true});
      if (r.doing && r.aux) ins.push({kind:'aux', t:r.aux, rel:true, extra:true});
      if (r.doing) ins.push({kind:'doing', card:r.doing, t:doingWith(r.doing.t, r.aux), rel:true, extra:true});
      if (r.what) ins.push({kind:'what', card:r.what, t:r.what.t, rel:true, extra:true});
      if (r.where) ins.push({kind:'where', card:r.where, t:r.where.t, rel:true, extra:true});
      if (close) ins.push({kind:'punct', t:close, extra:true});
      core.splice(at, 0, ...ins);
    }
    tk.push(...core);
  }
  if (s.stop) tk.push({kind:'stop', t:'.'});
  return tk;
}

/* ---------- read aloud ---------- */
let voice = null;
function pickVoice(){
  if (!('speechSynthesis' in window)) return;
  const vs = speechSynthesis.getVoices();
  voice = vs.find(v => /en-GB/i.test(v.lang) && /female|serena|kate|libby|sonia|martha|google uk english female/i.test(v.name))
       || vs.find(v => /en-GB/i.test(v.lang)) || vs.find(v => /^en/i.test(v.lang)) || null;
}
if ('speechSynthesis' in window){ pickVoice(); speechSynthesis.onvoiceschanged = pickVoice; }
const canSpeak = () => settings.voice && 'speechSynthesis' in window;

function say(text, onWord, onEnd){
  if (!canSpeak()){ onEnd && onEnd(); return; }
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  if (voice) u.voice = voice;
  u.lang = 'en-GB'; u.rate = settings.rate;
  if (onWord) u.onboundary = e => { if (e.name === 'word' || e.name === undefined) onWord(e.charIndex); };
  let done = false;
  const fin = () => { if (!done){ done = true; onEnd && onEnd(); } };
  u.onend = fin; u.onerror = fin;
  speechSynthesis.speak(u);
}

// Reads tokens aloud, lifting each block in #line (matched by data-i) as it is spoken.
function speakTokens(tokens, after){
  const {text, ranges} = textOf(tokens);
  const chips = [...document.querySelectorAll('#line [data-i]')];
  const light = i => chips.forEach(c => c.classList.toggle('speaking', +c.dataset.i === i));
  say(text, ci => { const r = ranges.find(r => ci >= r[0] && ci < r[1]); if (r) light(r[2]); },
      () => { light(-1); after && after(); });
}
function readSentence(opts = {}){ speakTokens(buildTokens(opts), () => { heard = true; render(); }); }

/* ---------- home ---------- */
// The home page shows one thing at a time: the menu, or one activity's choices.
// view: menu | build | free | complete | fix | sounds | teacher
let homeView = 'menu';
const SECTIONS = {menu:['.intro'], build:['#stepsSec','#picsSec'], free:['#picsSec'], complete:['#completeSec'],
                  fix:['#fixSec'], sounds:['#soundsSec'], teacher:['#teacherSec'], board:['#boardSec']};
function showHome(view){
  if (window.speechSynthesis) speechSynthesis.cancel();
  if (view) homeView = view;
  if (homeView === 'free') step = 'F';
  if (homeView === 'build' && isFree()) step = settings.lastStep || 1;
  mode = 'build'; pic = null;
  $('#home').hidden = false; $('#build').hidden = true; $('#board').hidden = true;
  document.querySelectorAll('#home > section').forEach(sec => sec.hidden = true);
  SECTIONS[homeView].forEach(q => { const n = document.querySelector('#home ' + q); if (n) n.hidden = false; });
  // a child sent here by the teacher only chooses a picture: the step and picture set are fixed
  if (locked){ $('#stepsSec').hidden = true; }
  $('#topicTabs').hidden = locked;
  setNav(homeView === 'menu' ? 'home' : homeView);
  // a "Home ›" bar on every page except the menu itself
  if (homeView === 'menu') $('#crumbs').hidden = true;
  else {
    const names = {build:'🧱 Build a sentence', free:'✨ Free build', complete:'🧩 Complete it', fix:'🔧 Fix it', sounds:'🔤 Sound it out', teacher:'🎓 Teacher', board:'🖼️ Picture board'};
    $('#crumbs').hidden = false;
    $('#crumbPath').innerHTML = (locked ? '<span>🔒</span>' : '<a href="#" data-crumb="home">Home</a><span>›</span>') + `<b>${names[homeView]}</b>`;
    const h = $('#crumbPath').querySelector('[data-crumb]'); if (h) h.onclick = e => { e.preventDefault(); navTo('home'); };
    $('#crumbActions').innerHTML = '';
  }
  requestAnimationFrame(fitHeader);
  const sc = $('#stepCards'); sc.innerHTML = '';
  $('#picsSec h2').textContent = isFree() ? '✨ Free build · Choose a picture' : locked ? `${STEPS[step].title}: ${STEPS[step].sub} · Choose a picture` : '2. Choose a picture';
  document.querySelectorAll('#home .topic-row').forEach(r => {
    r.hidden = locked;
    r.innerHTML = '<span class="topic-lab">Pictures:</span>';
    TOPICS.forEach(t => { const b = el('button', t === topic ? 'on' : '', `${esc(t.label)} <small>(${esc(t.years)})</small>`); b.onclick = () => { topic = t; showHome(); }; r.appendChild(b); });
  });
  if (homeView === 'sounds' && typeof soundCards === 'function') soundCards();
  if (homeView === 'teacher' && typeof teacherPanel === 'function') teacherPanel();
  if (homeView === 'board' && typeof boardHome === 'function') boardHome();
  Object.entries(STEPS).forEach(([n, st]) => {
    if (n === 'F') return;
    const b = el('button', 'step-card' + (String(n) === String(step) ? ' on' : ''));
    const mini = st.mini.map(([c, t]) => `<span class="c-${c}${c === 'doing' ? ' dark' : ''}">${esc(t)}</span>`).join('')
      + '<span class="dot">.</span>';
    b.innerHTML = `<h3>${st.title}</h3><p>${st.sub}</p><div class="mini">${mini}</div>`;
    b.onclick = () => { step = isNaN(+n) ? n : +n; settings.step = step; saveSettings(); showHome(); };
    sc.appendChild(b);
  });
  const tt = $('#topicTabs'); tt.innerHTML = '';
  TOPICS.forEach(t => {
    const b = el('button', t === topic ? 'on' : '', `${esc(t.label)} <small>(${esc(t.years)})</small>`);
    b.onclick = () => { topic = t; showHome(); };
    tt.appendChild(b);
  });
  const g = $('#picGrid'); g.innerHTML = '';
  topic.pictures.forEach(p => {
    const b = el('button', 'pic-card', `<img src="${p.img}" alt="" loading="lazy"><div>${esc(p.title)}</div>`);
    b.onclick = () => start(p);
    g.appendChild(b);
  });
  const fg = $('#fixCards'); fg.innerHTML = '';
  Object.entries(FIXES).forEach(([id, f]) => {
    const b = el('button', 'step-card fix-card', `<h3>${f.icon} ${esc(f.title)}</h3><p>${esc(f.sub)}</p>`);
    b.onclick = () => startFix(id);
    fg.appendChild(b);
  });
  const wc = $('#writeCard'); if (wc) wc.onclick = () => startWrite(null);
  $('#fixNote').textContent = `Fix it sentences use the ${topic.label} pictures. Choose a different set above.`;
  completeCards();
  const ht = $('#homeTarget');
  if (ht){ const h = isFree() && typeof targetBannerHtml === 'function' ? targetBannerHtml([]) : ''; ht.innerHTML = h; ht.hidden = !h; }
}

function showBuildScreen(p, tag){
  pic = p;
  document.querySelector('.pic-panel').hidden = false;
  document.getElementById('build').classList.remove('nopic');
  $('#home').hidden = true; $('#build').hidden = false;
  $('#pic').src = p.img; $('#picTitle').textContent = p.title;
  setCrumbs(tag, p.title);
  window.scrollTo(0, 0);
}

/* ---------- navigation ---------- */
const fitHeader = () => {
  document.documentElement.style.setProperty('--hdr', $('#top').offsetHeight + 'px');
  document.documentElement.style.setProperty('--crumbs', ($('#crumbs').hidden ? 0 : $('#crumbs').offsetHeight) + 'px');
};
window.addEventListener('resize', fitHeader);
let routing = false;          // true while restoring a screen from the address (Back button)
// ?lock=1: the teacher has sent the child to one activity. The menu is hidden and the
// address keeps the lock as the child moves between pictures.
let locked = new URLSearchParams(location.search).get('lock') === '1';
function go(url){
  if (locked && !/[?&]lock=1/.test(url)) url += (url.includes('?') ? '&' : '?') + 'lock=1';
  try { if (routing) history.replaceState(null, '', url); else history.pushState(null, '', url); } catch(e) {}
}
function setNav(key){
  document.querySelectorAll('[data-nav]').forEach(b => b.classList.toggle('on', b.closest('#mainNav') && b.dataset.nav === key));
}
function scrollToId(id){ const n = document.getElementById(id); if (n) n.scrollIntoView({behavior:'smooth', block:'start'}); }
function navTo(key){
  if (locked && key === 'home'){ location.href = lockHome; return; }
  if (key === 'write') return startWrite(null);
  showHome(key === 'home' ? 'menu' : key);
  go(location.pathname + (key === 'home' ? '' : '?go=' + key));
  window.scrollTo(0, 0);
}
// The bar under the header on every activity screen: where you are, and what you can change.
function setCrumbs(tag, title){
  $('#crumbs').hidden = false;
  if (mode !== 'board') $('#board').hidden = true;
  requestAnimationFrame(fitHeader);
  $('#crumbPath').innerHTML = (locked ? '<span>🔒</span>' : `<a href="#" data-crumb="home">Home</a><span>›</span>`) + `${tag}${title ? `<span>›</span><b>${esc(title)}</b>` : ''}`;
  const hc = $('#crumbPath').querySelector('[data-crumb]'); if (hc) hc.onclick = e => { e.preventDefault(); navTo('home'); };
  const acts = $('#crumbActions'); acts.innerHTML = '';
  const add = (html, fn) => { const b = el('button', 'crumb-btn', html); b.onclick = fn; acts.appendChild(b); };
  if (mode === 'build' || mode === 'free'){
    setNav(isFree() ? 'free' : 'build');
    if (!isFree() && !locked) add('🪜 Change step', chooseStepModal);
    add('🖼️ Change picture', () => choosePictureModal(p => start(p)));
    add('Next picture ➜', () => { const ps = topic.pictures; start(ps[(ps.indexOf(pic) + 1) % ps.length]); });
  } else if (mode === 'fix'){
    setNav('fix');
    if (!locked) add('🔧 Change type', chooseFixModal);
    add('🖼️ Change picture', () => choosePictureModal(p => startFix(fx.type, p)));
  } else if (mode === 'complete'){
    setNav('complete');
    if (!locked) add('🧩 Change activity', chooseCompleteModal);
    add('🖼️ Change picture', () => choosePictureModal(p => startComplete(cx.type, p)));
  } else if (mode === 'sounds'){
    setNav('sounds');
    if (!locked) add('🔤 Change words', () => navTo('sounds'));
  } else if (mode === 'board'){
    setNav('board');
    add('🖼️ Change picture', () => choosePictureModal(p => startBoard(p)));
    if (!locked){ add('⚙️ Boxes and letters', bdOptions); add('🖨️ Make a worksheet', bdSheet); }
  } else if (mode === 'write'){
    setNav('write');
    add(wr.pic ? '🖼️ Change picture' : '🖼️ Add a picture', () => choosePictureModal(p => startWrite(p)));
    if (wr.pic) add('✖ No picture', () => startWrite(null));
  }
}
function openModal(html){ $('#modalBox').innerHTML = html + '<div style="text-align:right;margin-top:14px"><button class="btn" id="closeModal">Close</button></div>'; $('#closeModal').onclick = () => { $('#modal').hidden = true; }; $('#modal').hidden = false; }
function chooseStepModal(){
  openModal('<h2>🪜 Choose a step</h2><div class="step-cards" id="mSteps"></div>');
  Object.entries(STEPS).forEach(([n, st]) => {
    if (n === 'F') return;
    const b = el('button', 'step-card' + (String(n) === String(step) ? ' on' : ''), `<h3>${st.title}</h3><p>${st.sub}</p>`);
    b.onclick = () => { $('#modal').hidden = true; step = +n; settings.step = step; settings.lastStep = step; saveSettings(); start(pic); };
    $('#mSteps').appendChild(b);
  });
}
function chooseFixModal(){
  openModal('<h2>🔧 Choose what to fix</h2><div class="step-cards" id="mFix"></div>');
  Object.entries(FIXES).forEach(([id, f]) => {
    const b = el('button', 'step-card fix-card', `<h3>${f.icon} ${esc(f.title)}</h3><p>${esc(f.sub)}</p>`);
    b.onclick = () => { $('#modal').hidden = true; startFix(id, pic); };
    $('#mFix').appendChild(b);
  });
}
function choosePictureModal(onPick){
  let tp = topic;
  const draw = () => {
    openModal('<h2>🖼️ Choose a picture</h2><div class="topic-tabs" id="mTabs"></div><div class="pic-grid mini-grid" id="mPics"></div>');
    if (locked) $('#mTabs').hidden = true;   // the teacher chose the picture set
    TOPICS.forEach(t => { const b = el('button', t === tp ? 'on' : '', `${esc(t.label)} <small>(${esc(t.years)})</small>`); b.onclick = () => { tp = t; draw(); }; $('#mTabs').appendChild(b); });
    tp.pictures.forEach(p => {
      const b = el('button', 'pic-card', `<img src="${p.img}" alt="" loading="lazy"><div>${esc(p.title)}</div>`);
      b.onclick = () => { $('#modal').hidden = true; topic = tp; onPick(p); };
      $('#mPics').appendChild(b);
    });
  };
  draw();
}

/* ---------- build ---------- */
function start(p){
  mode = 'build';
  s = newClause(); first = null; join = null;
  phase = 'core'; heard = false; stripped = false; covered = false; problemSlot = null; coachMsg = null; editing = null;
  moveOpen = false; moveSel = null; stepMovePart = null; stepMoveSel = null;
  showBuildScreen(p, `<b>${STEPS[step].title}</b><span class="sub">: ${esc(STEPS[step].sub)}</span>`);
  go(`?step=${step}&pic=${topic.id}.${p.id}` + (isFree() && typeof sbTarget !== 'undefined' && sbTarget ? `&target=${sbTarget}` : ''));
  if (!isFree()){ settings.lastStep = step; saveSettings(); }
  render();
}

const joinStep = () => !!STEPS[step].joins;
// Steps 2-3 practise what/where, so one is required; at Step 1 and Steps 4+ it is optional.
const isFree = () => step === 'F';
const coreDone = () => s.who && s.doing && (step === 1 || step >= 4 || isFree() || s.what || s.where);
const extrasCount = () => EXTRAS.filter(k => s[k]).length;
const building = () => phase === 'core' || phase === 'core2';
// Does this phase end with the child adding the full stop? (Not the first idea at Steps 4-5.)
const needsStop = () => phase === 'core2' || (phase === 'core' && !joinStep());

function nextSlots(){
  if (editing) return [editing];
  if (!s.who) return ['who'];
  if (!s.doing) return ['doing'];
  if (step === 1) return [];
  return ['what', 'where'];
}

function changed(){ if (s) s.moved = null; moveOpen = false; moveSel = null; editing = null; heard = false; problemSlot = null; coachMsg = null; covered = false; }

function choose(cat, card){
  if (settings.readCards && canSpeak()) say(cat === 'who' ? np(card) : card.t);
  if (phase === 'extras' && EXTRAS.includes(cat)){
    if (s[cat] && s[cat].id === card.id) s[cat] = null;
    else if (!s[cat] && extrasCount() >= settings.extras){ coachMsg = {cls:'think', ic:'✋', html:`That's ${settings.extras} extra${plural(settings.extras)} already. Too many extras can muddle a sentence! Tap an extra in your sentence to take it away first.`}; render(); return; }
    else s[cat] = card;
    stripped = false; changed(); render(); return;
  }
  if (editing === cat) s[cat] = card;            // replacing a tapped block
  else if (s[cat] && s[cat].id === card.id) s[cat] = null; else s[cat] = card;
  if (cat === 'doing' || cat === 'who'){
    // a what / where chosen earlier may not fit any more
    if (s.what && !(fits(s.what, 'doing', s.doing) && fits(s.what, 'who', s.who))) s.what = null;
    if (s.where && !(fits(s.where, 'doing', s.doing) && fits(s.where, 'who', s.who))) s.where = null;
  }
  if (!coreDone()) s.stop = false;
  changed();
  misfitDoing();
  render();
}
// Straight away (not at the end), if the doing word isn't happening for this who in the picture.
function misfitDoing(){
  if (!s.who || !s.doing || fits(s.doing, 'who', s.who)) return;
  editing = 'doing'; problemSlot = 'doing';
  coachMsg = {cls:'think', ic:'👀', html:`Look at the picture: <q>${esc(cap(np(s.who)))} ${esc(s.doing.t)}…</q> Is that happening in the picture? Choose a different <b>doing</b> word.`};
}

function chooseJoin(id){
  if (settings.readCards && canSpeak() && id !== 'stop') say(JOINS[id].t);
  join = id;
  if (phase === 'join'){ phase = 'core2'; s = newClause(); }
  changed(); render();
}

/* Step 6: fronted adverbial */
// Step 6 uses the same position-aware sentence as Step 3 (s.pos): the chosen part goes to the front,
// and the child adds the comma themselves (s.frontComma) before it can be moved anywhere else.
function chooseFront(cat, card){
  if (settings.readCards && canSpeak()) say(card.t);
  const added = !(s[cat] && s[cat].id === card.id);      // an existing where can be moved to the front
  s[cat] = card;
  if (cat === 'where' && added) s.whereAdded = true;
  Object.keys(s.pos).forEach(k => { if (s.pos[k] === 'front') delete s.pos[k]; });
  s.pos[cat] = 'front';
  s.front = {cat, card, added};
  s.frontComma = false;
  phase = 'comma'; changed(); render();
}
function clearFront(){
  if (s.front){ delete s.pos[s.front.cat]; if (s.front.added){ s[s.front.cat] = null; if (s.front.cat === 'where') s.whereAdded = false; } }
  s.front = null; s.frontComma = undefined; phase = 'front'; changed(); render();
}

/* Step 7: relative clause */
function chooseRel(key, val){
  if (settings.readCards && canSpeak()) say(typeof val === 'string' ? val : val.t);
  s.rel = s.rel || {};
  if (key === 'pron'){
    const right = s.who.person ? 'who' : 'which';
    if (val !== right){
      coachMsg = {cls:'think', ic:'🤔', html: s.who.person
        ? `<b>${esc(cap(np(s.who)))}</b> is a person, so we use <b>who</b>.`
        : `<b>${esc(cap(np(s.who)))}</b> is not a person, so we use <b>which</b>.`};
      render(); return;
    }
  }
  if (key === 'aux'){ s.rel.aux = s.rel.aux === val ? null : val; changed(); render(); return; }
  if (key === 'punct'){ s.relPunct = val; if (isFree()){ changed(); fr.phase = 'menu'; fr.needJudge = true; render(); return; } phase = 'ready'; changed(); render(); return; }
  if (s.rel[key] && s.rel[key].id && val.id === s.rel[key].id) s.rel[key] = null; else s.rel[key] = val;
  if (key === 'doing'){ s.rel.what = null; s.rel.where = null; }
  changed(); render();
}
function clearRel(){ s.rel = null; s.relPunct = null; phase = 'rel'; changed(); render(); }

function tapChip(kind, clause){
  if (phase === 'done' && !STEPS[step].extras) return;
  if (clause === 0){
    coachMsg = {cls:'', ic:'🔒', html:'Your first idea is locked because it makes sense. To change it, press <b>Start again</b>.'};
    render(); return;
  }
  if (kind === 'join'){
    editing = editing === 'join' ? null : 'join';
    coachMsg = editing ? {cls:'', ic:'🔄', html:'Choose a different joining word.'} : null;
    render(); return;
  }
  if (kind === 'front') return clearFront();
  if (kind === 'aux' && building()){ s.aux = null; changed(); render(); return; }
  if (kind === 'rel') return clearRel();
  if (!building() && !EXTRAS.includes(kind)){
    coachMsg = {cls:'', ic:'🔒', html:'Your core sentence is locked because it makes sense. To change it, press <b>Start again</b>.'};
    render(); return;
  }
  if (building()){
    // Tapping a block opens it for changing; the full stop stays put.
    editing = editing === kind ? null : kind;
    problemSlot = editing ? problemSlot : null;
    coachMsg = editing ? {cls:'', ic:'🔄', html:`Choose a new <b>${CAT[kind].label}</b> block.`} : null;
    render(); return;
  }
  if (phase === 'done'){ phase = 'extras'; }
  s[kind] = null; if (s.pos) delete s.pos[kind];
  changed(); render();
}

function finish(extraMsg){
  phase = 'done'; made[step]++;
  coachMsg = {cls:'good', ic:'🌟', html:`Yes! That makes sense.${extraMsg || ''} ✏️ Now write it in your book, with capital letters and full stops.`};
}

function judge(yes){
  let prob = check(s, phase === 'extras' ? 'all' : 'core', step);
  if (!prob && phase === 'ready' && s.front && !frontFits(s, s.front))
    prob = {slot:'front', msg:`Listen again: <q>${esc(textOf(buildTokens()).text)}</q> Does the fronted adverbial go with the rest? Tap it to choose a different one.`};
  if (!prob && phase === 'ready' && s.rel){
    const r = check({who:s.who, doing:s.rel.doing, what:s.rel.what, where:s.rel.where}, 'core', 2);
    if (r) prob = {slot:'rel', msg:r.msg.replace(/Try a different <b>\w+<\/b> block\.|Add a what block\.|Take the <b>what<\/b> away, or try a different doing block\./, 'Tap the extra information to build it again.')};
  }
  if (yes && !prob){
    problemSlot = null;
    if (phase === 'core' && isFree()){
      enterFree();
      coachMsg = {cls:'good', ic:'🌟', html:'Your core sentence makes sense, so it is now locked. Now choose a tool below to add to it, one thing at a time.'};
      render(); return;
    }
    if (phase === 'core' && STEPS[step].extras){
      phase = 'extras';
      coachMsg = {cls:'good', ic:'🌟', html:`Brilliant, your core sentence makes sense! It is now locked. Add up to <b>${settings.extras}</b> extra${plural(settings.extras)} to make it more interesting, and keep it making sense.`};
    } else if (phase === 'core' && joinStep()){
      first = s; s = newClause(); phase = 'join'; heard = false;
      coachMsg = {cls:'good', ic:'🌟', html:'Great first idea! It is now locked. Next, choose a <b>joining word</b> to add a second idea.'};
    } else if (phase === 'core' && STEPS[step].front){
      phase = 'front'; heard = false;
      coachMsg = {cls:'good', ic:'🌟', html:'Your sentence makes sense, so it is now locked. Now put a <b>when</b>, <b>where</b> or <b>how</b> at the front of it.'};
    } else if (phase === 'core' && STEPS[step].rel){
      phase = 'rel'; heard = false;
      coachMsg = {cls:'good', ic:'🌟', html:`Your sentence makes sense, so it is now locked. Now add some extra information about <b>${esc(np(s.who))}</b>.`};
    } else {
      const how = first ? (join === 'stop' ? ' Two ideas, two sentences.' : ` Two ideas, joined with <b>${JOINS[join].t}</b>.`)
        : s.front && s.pos[s.front.cat] === 'front' ? ' The comma shows where the fronted adverbial ends.'
        : s.front ? ` <q>${esc(cap(s.front.card.t))}</q> has moved from the front, so it doesn't need a comma now.`
        : s.rel ? ` The ${s.relPunct === 'brackets' ? 'brackets hold' : 'commas hold'} the extra information.` : '';
      finish(how);
    }
  } else if (yes && prob){
    problemSlot = prob.slot; heard = false;
    coachMsg = {cls:'think', ic:'👂', html:prob.msg};
  } else {
    heard = false;
    if (prob){ problemSlot = prob.slot; coachMsg = {cls:'think', ic:'👍', html:'Good listening! ' + prob.msg}; }
    else if (first) coachMsg = {cls:'think', ic:'👍', html:'Good thinking. Tap a block in your second idea to change it, or tap the <b>joining word</b> to choose a different one.'};
    else if (s.front) coachMsg = {cls:'think', ic:'👍', html:'Good thinking. Tap the <b>fronted adverbial</b> to choose a different one.'};
    else if (s.rel) coachMsg = {cls:'think', ic:'👍', html:'Good thinking. Tap the <b>extra information</b> to build it again.'};
    else coachMsg = {cls:'think', ic:'👍', html:'Good thinking. Tap the block you want to change, then choose a new one.'};
  }
  render();
}

function render(){
  if (mode === 'fix') return renderFix();
  if (mode === 'free') return renderFree();
  if (mode === 'write') return renderWrite();
  if (mode === 'complete') return renderComplete();
  if (mode === 'sounds') return renderSounds();
  if (mode === 'board') return renderBoard();
  renderLine(); renderTools(); renderCoach(); renderBank();
  if (typeof renderTarget === 'function') renderTarget(buildTokens());
}

function chipEl(kind, text, i, opts = {}){
  const c = CAT[kind];
  const b = el('button', `chip c-${kind}`);
  b.style.setProperty('--slot', `var(--${kind})`);
  if (i != null) b.dataset.i = i;
  b.innerHTML = `<img src="icons/${c.icon}.png" alt=""><span class="w">${esc(text)}</span><span class="lab">${opts.label || c.label}</span>`;
  if (opts.empty){ b.classList.add('empty'); b.disabled = true; }
  if (opts.optional) b.classList.add('optional');
  if (opts.active) b.classList.add('active');
  const isExtra = opts.extra != null ? opts.extra : EXTRAS.includes(kind);
  if (isExtra) b.classList.add('extra');
  if (stripped && isExtra) b.classList.add('hiddenx');
  const locked = opts.locked != null ? opts.locked : (!building() && !isExtra);
  if (!opts.empty && locked) b.classList.add('locked');
  if (problemSlot && (problemSlot === kind || problemSlot === opts.slot) && !opts.locked) b.classList.add('problem');
  if (!opts.empty && opts.onTap !== false) b.onclick = opts.onTap || (() => tapChip(kind));
  return b;
}

function joinEl(id, i, opts = {}){
  const j = id ? JOINS[id] : null;
  const kind = j ? j.kind : (opts.kind || (STEPS[step].joins && STEPS[step].joins[0] === 'because' ? 'subord' : 'coord'));
  const b = el('button', `chip join-chip j-${kind}` + (j ? '' : ' empty') + (opts.active ? ' active' : ''));
  if (i != null) b.dataset.i = i;
  const label = !j ? 'joining word' : j.kind === 'stop' ? 'new sentence' : 'joining word';
  b.innerHTML = `<img src="icons/${kind === 'stop' ? 'fullstop' : kind}.png" alt=""><span class="w">${j ? esc(j.t) : '?'}</span><span class="lab">${label}</span>`;
  if (j && opts.onTap !== false) b.onclick = opts.onTap || (() => tapChip('join'));
  else if (!j) b.disabled = true;
  return b;
}

function markEl(t, i, cls){
  const m = el('span', 'stop mark ' + (cls || ''), esc(t));
  if (i != null) m.dataset.i = i;
  return m;
}

// Appends the slots for the idea being built: filled chips plus empty dashed slots.
function appendBuildSlots(line, startIdx, capFirst){
  const order = step === 1 ? ['who','doing'] : ['who','doing','what','where'];
  const next = phase === 'join' ? [] : nextSlots();
  let i = startIdx;
  order.forEach(k => {
    if (k === 'doing' && phase !== 'join' && s.aux && s.doing){
      line.appendChild(chipEl('aux', s.aux, i)); i++;
    }
    if (phase !== 'join' && s[k]){
      const t = k === 'who' ? np(s.who) : k === 'doing' ? doingWith(s.doing.t, s.aux) : s[k].t;
      const c = chipEl(k, i === startIdx && capFirst ? cap(t) : t, i); if (editing === k) c.classList.add('active');
      line.appendChild(c); i++;
    } else {
      const opt = k === 'what' || k === 'where';
      line.appendChild(chipEl(k, k + '?', null, {empty:true, optional:opt, active:next.includes(k)}));
    }
  });
}

function renderLine(){
  const line = $('#line'); line.innerHTML = '';
  line.classList.toggle('covered', covered);
  if (building() || phase === 'join'){
    let i = 0;
    if (first){
      parts(first).forEach(p => {
        line.appendChild(chipEl(p.kind, i === 0 ? cap(p.t) : p.t, i, {locked:true, onTap:() => tapChip(p.kind, 0)}));
        i++;
      });
      line.appendChild(joinEl(join, join ? i : null, {active: phase === 'join' || editing === 'join'}));
      if (join) i++;
      appendBuildSlots(line, i, join === 'stop');
    } else {
      appendBuildSlots(line, 0, true);
      if (joinStep()){
        line.appendChild(joinEl(null));
        line.appendChild(el('span', 'lit faint', '…'));
      }
    }
    line.appendChild(el('span', 'stop' + (s.stop ? '' : ' empty'), '.'));
    return;
  }
  // after the core: render from tokens so everything sits in the right place
  const tk = buildTokens().filter(t => t.kind !== 'stop');
  if (phase === 'front'){
    line.appendChild(chipEl('when', 'when, where or how?', null, {empty:true, active:true, label:'fronted adverbial'}));
    line.appendChild(markEl(',', null, 'empty'));
  }
  let capNext = phase !== 'front';
  const tappable = phase !== 'done';
  tk.forEach((p, i) => {
    const isWord = !['punct','stop'].includes(p.kind);
    const t = isWord && capNext ? cap(p.t) : p.t;
    if (isWord) capNext = false;
    if (p.t === '.') capNext = true;
    if (p.kind === 'lit'){ const l = el('span', 'lit', esc(t)); l.dataset.i = i; line.appendChild(l); }
    else if (p.kind === 'join') line.appendChild(joinEl(join, i, {onTap:false}));
    else if (p.kind === 'punct') line.appendChild(markEl(p.t, i, 'extra' + (stripped ? ' hiddenx' : '')));
    else if (p.kind === 'front' || p.front){
      const cat = p.cat || p.kind;
      line.appendChild(chipEl(cat, t, i, {label:`${cat} · fronted`, extra:true, slot:'front', onTap: tappable ? () => tapChip('front') : false}));
      if (phase === 'comma' && !(tk[i + 1] && tk[i + 1].front)) line.appendChild(markEl(',', null, 'empty active'));
    }
    else if (p.kind === 'relw'){
      const b = el('button', 'chip join-chip j-subord extra' + (stripped ? ' hiddenx' : '') + (problemSlot === 'rel' ? ' problem' : ''),
        `<img src="icons/subord.png" alt=""><span class="w">${esc(t)}</span><span class="lab">extra info</span>`);
      b.dataset.i = i; if (tappable) b.onclick = () => tapChip('rel');
      line.appendChild(b);
    }
    else if (p.rel) line.appendChild(chipEl(p.kind, t, i, {extra:true, slot:'rel', label:`${p.kind} · extra info`, onTap: tappable ? () => tapChip('rel') : false}));
    else line.appendChild(chipEl(p.kind, t, i, p.clause === 0 ? {locked:true, onTap:() => tapChip(p.kind, 0)} : {}));
    // empty placeholders while the relative clause is being started
    if (phase === 'rel' && p.kind === 'who' && !s.rel){
      line.appendChild(markEl(',', null, 'empty'));
      line.appendChild(chipEl('doing', 'who / which…?', null, {empty:true, active:true, label:'extra info'}));
      line.appendChild(markEl(',', null, 'empty'));
    }
  });
  line.appendChild(el('span', 'stop' + (s.stop ? '' : ' empty'), '.'));
}

function renderTools(){
  const t = $('#lineTools'); t.innerHTML = '';
  const add = (html, cls, fn, dis) => { const b = el('button', 'btn ' + (cls || ''), html); b.onclick = fn; b.disabled = !!dis; t.appendChild(b); return b; };
  const ready = coreDone() && (needsStop() ? s.stop : true);
  if ((building() && ready) || (phase === 'extras' && extrasCount() > 0) || phase === 'ready'){
    if (canSpeak()) add('🔊 Read it to me', heard ? '' : 'primary pulse', () => readSentence());
    add('✅ It makes sense', 'good', () => judge(true), canSpeak() && !heard);
    add('🤔 Not yet', 'think', () => judge(false), canSpeak() && !heard);
  }
  const hasExtras = phase === 'extras' || phase === 'ready' || (phase === 'done' && (STEPS[step].extras || s.front || s.rel));
  if (hasExtras){
    add(stripped ? '👀 Show it all' : '🔍 Check the core', '', () => {
      stripped = !stripped; render();
      if (stripped){
        coachMsg = {cls:'', ic:'🔍', html:`Without the extras, your core sentence says: <q>${esc(textOf(buildTokens({core:true})).text)}</q> It still makes sense on its own. The extras just add detail.`};
        renderCoach(); readSentence({core:true});
      } else { coachMsg = null; renderCoach(); }
    });
  }
  if (phase === 'done'){
    if (canSpeak()) add('🔊 Read it to me', '', () => readSentence());
    if (moveGroups().length) add(moveOpen ? '✖ Close Move it' : '🔀 Move it', moveOpen ? '' : 'primary', () => { moveOpen = !moveOpen; moveSel = null; render(); });
    add(covered ? '👀 Show me again' : '🙈 Cover it and write', '', () => { covered = !covered; render(); });
    add('➕ Make another', 'primary', () => start(pic));
    add('📺 Show on the board', '', () => showOnBoard(buildTokens(), pic.title));
    add('🖼️ Next picture', '', () => { const ps = topic.pictures; start(ps[(ps.indexOf(pic) + 1) % ps.length]); });
  } else if (s.who || first){
    add('↺ Start again', '', () => start(pic));
  }
}

function renderCoach(){
  const c = $('#coach');
  let m = coachMsg;
  if (!m){
    if (building()){
      const second = phase === 'core2' ? ' in your second idea' : '';
      if (!s.who) m = {ic:'👀', html: phase === 'core2' ? 'Now build your second idea. Start with <b>who</b>.' : 'Look at the picture. Start with <b>who</b>: tap a who block below.'};
      else if (!s.doing) m = {ic:'👉', html:`Now choose a <b>doing</b> block${second}.`};
      else if (step > 1 && step < 4 && !s.what && !s.where) m = {ic:'👉', html:'Now add a <b>what</b> or a <b>where</b> (or both).'};
      else if (needsStop() && !s.stop) m = {ic:'⏺️', html:'Finish your sentence with a <b>full stop</b>.'};
      else if (canSpeak() && !heard) m = {ic:'🔊', html:'Press <b>Read it to me</b> and listen carefully.'};
      else m = {ic:'🤔', html:canSpeak() ? 'Does it make sense?' : 'Read it aloud quietly to yourself. Does it make sense?'};
    } else if (phase === 'join'){
      m = {ic:'🔗', html:'Choose a <b>joining word</b> for your second idea.'};
    } else if (phase === 'front'){
      m = {ic:'⬅️', html:'Choose a <b>fronted adverbial</b>: when, where or how it happens. It goes at the front of the sentence.'};
    } else if (phase === 'comma'){
      m = {ic:'👆', html:'A fronted adverbial needs a <b>comma</b> after it. Add the comma.'};
    } else if (phase === 'rel'){
      const r = s.rel || {};
      if (!r.pron) m = {ic:'➕', html:`Add extra information about <b>${esc(np(s.who))}</b>. Start with <b>who</b> or <b>which</b>.`};
      else if (!r.doing) m = {ic:'👉', html:`What else is ${esc(np(s.who))} doing? Choose a <b>doing</b> block.`};
      else m = {ic:'✌️', html:'Extra information sits inside <b>two commas</b> or <b>brackets</b>. Choose one. You can add a what or a where first.'};
    } else if (phase === 'ready'){
      m = {ic:'🔊', html: canSpeak() ? 'Press <b>Read it to me</b>. Does it still make sense?' : 'Read it aloud quietly. Does it still make sense?'};
    } else if (phase === 'extras'){
      if (!heard && extrasCount() > 0) m = {ic:'🔊', html:'Read it again with your extras. Does it still make sense?'};
      else m = {ic:'➕', html:`Add up to <b>${settings.extras}</b> extra${plural(settings.extras)}. You have used <b>${extrasCount()}</b>.`};
    }
  }
  if (phase === 'done' && !coachMsg) m = {cls:'good', ic:'✏️', html:'Now write it in your book.'};
  c.className = 'coach ' + (m && m.cls ? m.cls : '');
  let extra = '';
  if (phase === 'done'){
    const n = made[step];
    extra = `<div class="stars">${'⭐'.repeat(Math.min(n, GOAL))}${'☆'.repeat(Math.max(0, GOAL - n))}</div>`;
    if (n >= GOAL && step < MAX_STEP) extra += `<div>You've made ${n} sentences that make sense at ${STEPS[step].title}! Ask your teacher if you're ready for <b>${STEPS[step + 1].title}</b>.</div>`;
  }
  c.innerHTML = m ? `<span class="ic">${m.ic}</span><div>${m.html}${extra}</div>` : '';
  c.hidden = !m;
}

function cardGroup(b, iconHtml, q, cards){
  const g = el('div', 'bank-group');
  g.appendChild(el('div', 'bank-q', `${iconHtml}<span>${q}</span>`));
  const row = el('div', 'cards');
  cards.forEach(x => row.appendChild(x));
  g.appendChild(row); b.appendChild(g);
  return g;
}
const icon = n => `<img src="icons/${n}.png" alt="">`;
function wordCard(cat, card, chosen, fn){
  const btn = el('button', `card c-${cat}` + (chosen ? ' chosen' : ''), esc(cat === 'who' ? np(card) : card.t));
  btn.onclick = fn; return btn;
}
function plainCard(cls, html, fn){ const b = el('button', 'card ' + cls, html); b.onclick = fn; return b; }

// Optional being/having diamonds for a doing word: is / was / has / had / will.
function auxGroup(b, doing, cur, pick){
  cardGroup(b, icon('aux'), 'Being / having word? (you can skip this)', AUX_WORDS.map(a =>
    plainCard('aux-card' + (cur === a ? ' chosen' : cur ? ' dim' : ''), `<span class="dia">${a}</span><small>${cur === a ? '✓ ' : ''}${esc(doingWith(doing.t, a))}</small>`, () => {
      if (settings.readCards && canSpeak()) say(a + ' ' + doingWith(doing.t, a));
      pick(a);
    })));
}
// Joining-word cards, in two groups: and/but/so/or, then because/when/while…
function joinCards(b, ids, chosen, pick, q){
  const card = id => { const j = JOINS[id]; return plainCard(`join-card j-${j.kind}` + (chosen === id ? ' chosen' : ''),
    `<span class="jw">${id === 'stop' ? '⏺ Full stop' : esc(j.t)}</span><small>${esc(j.help)}</small>`, () => pick(id)); };
  const co = ids.filter(id => id === 'stop' || JOINS[id].kind === 'coord'), sub = ids.filter(id => JOINS[id].kind === 'subord');
  if (co.length) cardGroup(b, icon('coord'), q, co.map(card));
  if (sub.length) cardGroup(b, icon('subord'), co.length ? 'Or join it with…' : q, sub.map(card));
}

function joinBank(b){
  joinCards(b, STEPS[step].joins, join, chooseJoin, 'How does the second idea join on?');
}

function frontBank(b){
  const groups = [
    ['when', 'When does it happen?', pic.when],
    ['where', s.where ? 'Where? (move it to the front)' : 'Where does it happen?', s.where ? [s.where] : pic.where.filter(w => fits(w, 'who', s.who) && fits(w, 'doing', s.doing))],
    ['how', 'How does it happen?', pic.how]
  ];
  groups.forEach(([cat, q, list]) => {
    if (!list.length) return;
    cardGroup(b, icon(cat), q, list.map(card => wordCard(cat, {...card, t:cap(card.t)}, false, () => chooseFront(cat, card))));
  });
}

function relBank(b){
  const r = s.rel || {};
  if (!r.pron){
    cardGroup(b, icon('subord'), `Which word starts the extra information about ${esc(np(s.who))}?`, [
      plainCard('join-card j-subord', '<span class="jw">who</span><small>for a person</small>', () => chooseRel('pron', 'who')),
      plainCard('join-card j-subord', '<span class="jw">which</span><small>for a thing or an animal</small>', () => chooseRel('pron', 'which'))
    ]);
    return;
  }
  if (!r.doing){
    const list = pic.doing.filter(d => fits(d, 'who', s.who) && d.id !== s.doing.id);
    cardGroup(b, icon('doing'), `What else is ${esc(np(s.who))} doing?`, list.map(card => wordCard('doing', card, false, () => chooseRel('doing', card))));
    return;
  }
  auxGroup(b, r.doing, r.aux, a => chooseRel('aux', a));
  if (r.doing.needs !== 'none'){
    const whats = pic.what.filter(w => fits(w, 'doing', r.doing) && fits(w, 'who', s.who));
    if (whats.length) cardGroup(b, icon('what'), r.doing.needs === 'what' ? `${esc(r.doing.t)}… what?` : 'What? (you can skip this)',
      whats.map(card => wordCard('what', card, r.what && r.what.id === card.id, () => chooseRel('what', card))));
  }
  if (!(r.doing.needs === 'what' && !r.what)){
    const wheres = pic.where.filter(w => fits(w, 'who', s.who) && fits(w, 'doing', r.doing) && (!s.where || w.id !== s.where.id));
    if (wheres.length && !r.what) cardGroup(b, icon('where'), 'Where? (you can skip this)',
      wheres.map(card => wordCard('where', card, r.where && r.where.id === card.id, () => chooseRel('where', card))));
    cardGroup(b, icon('comma'), 'Put the extra information inside…', [
      plainCard('stop-card', 'two commas&nbsp; , &nbsp;,', () => chooseRel('punct', 'commas')),
      plainCard('stop-card', 'brackets&nbsp; ( &nbsp;)', () => chooseRel('punct', 'brackets'))
    ]);
  }
}

function renderBank(){
  const b = $('#bank'); b.innerHTML = '';
  if (phase === 'done' && moveOpen) return moveBank(b);
  if (phase === 'ready' && STEPS[step].front && s.frontComma){ stepMoveGroup(b); return; }
  if (phase === 'done' || phase === 'ready') return;
  if (phase === 'join' || editing === 'join') return joinBank(b);
  if (phase === 'front') return frontBank(b);
  if (phase === 'comma'){
    cardGroup(b, icon('comma'), 'Add the comma after the fronted adverbial.', [
      plainCard('stop-card', '<b>,</b>&nbsp; Comma', () => { s.frontComma = true; phase = 'ready'; changed(); render(); })
    ]);
    return;
  }
  if (phase === 'rel') return relBank(b);
  const cats = building() ? nextSlots() : EXTRAS;
  cats.forEach(cat => {
    const q = phase === 'extras' && cat === 'describe' ? `Describe ${esc(np(s.who))}:` : esc(CAT[cat].q(s));
    let list = pic[cat] || [];
    if (building() && (cat === 'what' || cat === 'where') && s.doing && fits(s.doing, 'who', s.who)){
      list = list.filter(c => fits(c, 'doing', s.doing) && fits(c, 'who', s.who));
      if (cat === 'what' && s.doing.needs === 'none') list = [];      // "floats" doesn't take a what
    }
    if (phase === 'extras' && cat === 'describe' && !s.who.det) list = [];   // no "the" to put it after
    if (!list.length) return;
    const g = cardGroup(b, icon(CAT[cat].icon), q, list.map(card => {
      const btn = wordCard(cat, card, s[cat] && s[cat].id === card.id, () => choose(cat, card));
      if (phase === 'extras' && !s[cat] && extrasCount() >= settings.extras) btn.disabled = true;
      return btn;
    }));
    if (editing === cat && (cat === 'what' || cat === 'where')){
      const x = el('button', 'btn', '✖ Take it away');
      x.style.marginLeft = '4px';
      x.onclick = () => { s[cat] = null; if (!coreDone()) s.stop = false; changed(); render(); };
      g.querySelector('.cards').appendChild(x);
    }
  });
  if (phase === 'extras'){
    const q = b.querySelector('.bank-q');
    if (q) q.appendChild(el('span', 'count', `Extras: ${extrasCount()} of ${settings.extras}`));
    if (step === 3) stepMoveGroup(b);
  }
  if (building() && s.doing && !editing && (step !== 1)){
    auxGroup(b, s.doing, s.aux, a => { s.aux = s.aux === a ? null : a; changed();
      coachMsg = {cls:'good', ic:'◆', html: s.aux ? `Now it says <q>${esc(cap(np(s.who)))} <b>${s.aux} ${esc(doingWith(s.doing.t, s.aux))}</b>…</q> Tap it again to take it away.` : `Back to <q>${esc(cap(np(s.who)))} <b>${esc(s.doing.t)}</b>…</q>`};
      render(); });
  }
  if (building() && needsStop() && coreDone() && !s.stop){
    cardGroup(b, icon('fullstop'), 'Finished? Add a full stop.', [
      plainCard('stop-card', '⏺ Full stop', () => { s.stop = true; changed(); render(); })
    ]);
  }
}

/* ================= MOVE IT ================= */
// Shows where a movable part (a when / where / how, a fronted adverbial, or a because/when/if
// clause) can go in the sentence, with the comma it needs at the front, plus one place it
// cannot go, for contrast. Each position is read aloud when tapped.

const strip = list => list.map(({mv, ...rest}) => rest);
const COMMA = () => ({kind:'punct', t:',', mv:true});

// One movable part inside one clause's tokens.
function moveGroupFor(cat, list, unit){
  const rest = list.filter(p => !unit.includes(p));
  const u = unit.map(p => ({...p, kind:cat, mv:true}));
  const di = rest.findIndex(p => p.kind === 'doing');
  const wi = rest.findIndex(p => p.kind === 'what');
  const opts = [];
  opts.push({tokens:[...u, COMMA(), ...rest], good:true, note:'When it moves to the <b>front</b>, it needs a <b>comma</b> after it.'});
  if (cat === 'how' && /ly$/.test(unit[0].t) && di >= 0)
    opts.push({tokens:[...rest.slice(0, di), ...u, ...rest.slice(di)], good:true, note:'A how word can sit just <b>before the doing</b> word.'});
  if (cat === 'how' && di >= 0){
    const after = wi >= 0 ? wi + 1 : di + 1;
    opts.push({tokens:[...rest.slice(0, after), ...u, ...rest.slice(after)], good:true, note:`It can come straight after the ${wi >= 0 ? '<b>what</b>' : '<b>doing</b> word'}.`});
    if (wi >= 0) opts.push({tokens:[...rest.slice(0, di + 1), ...u, ...rest.slice(di + 1)], good:false, note:'It gets between the <b>doing</b> word and the <b>what</b>. It does not work there.'});
  }
  // a how word after a when sounds clumsy ("…after lunch carefully"), so don't offer it
  if (!(cat === 'how' && rest.length && rest[rest.length - 1].kind === 'when'))
    opts.push({tokens:[...rest, ...u], good:true, note:'It can go at the <b>end</b>.'});
  return {cat, label: textOf(unit).text.toLowerCase(), opts};
}

function moveGroups(){
  if (phase !== 'done') return [];
  const groups = [];
  if (step === 3){
    const list = parts(s);
    ['when','how','where'].forEach(cat => {
      const unit = list.filter(p => p.kind === cat);
      if (unit.length) groups.push(moveGroupFor(cat, list, unit));
    });
  }
  if (step === 6 && s.front){
    const f = {kind:s.front.cat, card:s.front.card, t:s.front.card.t};
    const list = [f, ...parts(s)];
    groups.push(moveGroupFor(s.front.cat, list, [f]));
  }
  if (step === 5 && first && join){
    const A = parts(first);
    const unit = [{kind:'join', t:JOINS[join].t, mv:true}, ...parts(s).map(p => ({...p, mv:true}))];
    const wi = A.findIndex(p => p.kind === 'who');
    groups.push({cat:'subord', label:`${JOINS[join].t}…`, opts:[
      {tokens:[...unit, COMMA(), ...A], good:true, note:`The <b>${JOINS[join].t}</b> part can go at the <b>front</b>. Then it needs a <b>comma</b> after it.`},
      {tokens:[...A.slice(0, wi + 1), ...unit, ...A.slice(wi + 1)], good:false, note:'It splits the <b>who</b> from the <b>doing</b> word. It does not work there.'},
      {tokens:[...A, ...unit], good:true, note:'It can go at the <b>end</b>.'}
    ]});
  }
  // drop duplicates and mark the child's current order
  const now = textOf(strip(buildTokens()).filter(p => p.kind !== 'stop')).text;
  groups.forEach(g => {
    const seen = new Set();
    g.opts = g.opts.filter(o => { const k = textOf(o.tokens).text; if (seen.has(k)) return false; seen.add(k); o.key = k; o.current = k === now; return true; });
  });
  return groups;
}

// A sentence strip: each token in its colour, the moving part outlined.
function stripHtml(tokens){
  const {text, ranges} = textOf([...tokens, {t:'.'}]);
  return ranges.map(([a, b, i]) => {
    const tk = tokens[i] || {kind:'stop'};
    const w = esc(text.slice(a, b));
    const sp = i > 0 && !['.', ',', ')'].includes(text.slice(a, b)) && tokens[i - 1] && tokens[i - 1].t !== '(' ? ' ' : '';
    if (['punct','stop','lit'].includes(tk.kind)) return `${sp}<span class="sp-mark${tk.mv ? ' mv' : ''}">${w}</span>`;
    if (tk.kind === 'join') return `${sp}<span class="sp-join${tk.mv ? ' mv' : ''}">${w}</span>`;
    return `${sp}<span class="c-${tk.kind}${tk.kind === 'doing' ? ' dark' : ''}${tk.mv ? ' mv' : ''}">${w}</span>`;
  }).join('');
}

// Step 3: choose where a how / when / where part goes, any time while adding extras.
let stepMovePart = null, stepMoveSel = null;
function stepMoveGroup(b){
  const partsList = ['how','when','where'].filter(k => s[k]);
  if (!partsList.length) return;
  cardGroup(b, '<span style="font-size:1.3rem">🔀</span>', 'Move it: which part do you want to move?', partsList.map(k =>
    plainCard(`card c-${k}` + (stepMovePart === k ? ' chosen' : ''), esc(s[k].t), () => { stepMovePart = stepMovePart === k ? null : k; stepMoveSel = null; render(); })));
  if (!stepMovePart || !s[stepMovePart]) return;
  const k = stepMovePart;
  const box = el('div', 'bank-group');
  box.appendChild(el('div', 'bank-q', `<span>Where can <q>${esc(s[k].t)}</q> go? Tap each one to hear it.</span>`));
  const curPos = s.pos[k] || (k === 'how' ? 'mid' : 'end');
  freeMoveOptions(k).forEach((o, oi) => {
    const sel = stepMoveSel === oi;
    const row = el('button', 'move-opt' + (sel ? ' sel ' + (o.good ? 'good' : 'bad') : ''));
    row.innerHTML = `<div class="mini move-mini">${stripHtml(o.tokens)}</div>` + (o.v === curPos ? '<span class="tag-now">your sentence</span>' : '')
      + (sel ? `<div class="verdict">${o.good ? '✅ It still makes sense. ' : '🤔 Listen: does that make sense? '}${o.note}</div>` : '');
    row.onclick = () => { stepMoveSel = oi; render(); say(textOf([...o.tokens, {t:'.'}]).text); };
    box.appendChild(row);
    if (sel && o.good && o.v !== curPos){
      const use = el('button', 'btn good', '👍 Use this order');
      use.style.margin = '0 0 10px';
      use.onclick = () => {
        Object.keys(s.pos).forEach(x => { if (s.pos[x] === 'front' && x !== k) delete s.pos[x]; });
        s.pos[k] = o.v; stepMovePart = null; stepMoveSel = null;
        if (phase === 'done') phase = step === 6 ? 'ready' : 'extras';
        changed();
        coachMsg = {cls:'', ic:'🔀', html:'Moved. Press <b>Read it to me</b>: does it still make sense?'};
        render();
      };
      box.appendChild(use);
    }
  });
  b.appendChild(box);
}

function moveBank(b){
  if (step === 3 || step === 6){ stepMoveGroup(b); return; }
  const groups = moveGroups();
  groups.forEach((g, gi) => {
    const box = el('div', 'bank-group');
    box.appendChild(el('div', 'bank-q', `<span>🔀 Where else can <q>${esc(g.label)}</q> go? Tap each one to hear it.</span>`));
    g.opts.forEach((o, oi) => {
      const id = gi + ':' + oi;
      const row = el('button', 'move-opt' + (moveSel === id ? ' sel' : '') + (moveSel === id ? (o.good ? ' good' : ' bad') : ''));
      row.innerHTML = `<div class="mini move-mini">${stripHtml(o.tokens)}</div>` + (o.current ? '<span class="tag-now">your sentence</span>' : '')
        + (moveSel === id ? `<div class="verdict">${o.good ? '✅ It still makes sense. ' : '🤔 Listen: does that make sense? '}${o.note}</div>` : '');
      row.onclick = () => { moveSel = id; render(); say(textOf([...o.tokens, {t:'.'}]).text); };
      box.appendChild(row);
      if (moveSel === id && o.good && !o.current){
        const use = el('button', 'btn good', '👍 Use this order');
        use.style.margin = '0 0 10px';
        use.onclick = () => { s.moved = strip(o.tokens); moveSel = null; heard = false;
          coachMsg = {cls:'good', ic:'🔀', html:'Same sentence, new order, and it still makes sense. ✏️ Write this version in your book.'}; render(); };
        box.appendChild(use);
      }
    });
    b.appendChild(box);
  });
}

/* ================= FIX-IT MODE ================= */

function startFix(type, p){
  mode = 'fix';
  p = p || rnd(topic.pictures);
  heard = false; covered = false; coachMsg = null; problemSlot = null; stripped = false;
  fx = {type, stage:'find', tries:0};
  if (type === 'runon' || type === 'comma'){
    const a = genClause(p), b = genClause(p, [a.who.id]);
    fx.clauses = [a, b];
    fx.words = [...wordTiles(a, 0), ...(type === 'comma' ? [{t:',', clause:-1}] : []), ...wordTiles(b, 1)];
    fx.split = fx.words.findIndex(w => w.clause === 1);
    fx.fix = null;
  } else if (type === 'nocomma'){
    const g = genFronted(p);
    fx.clause = g.clause; fx.front = g.front;
    const fw = g.front.card.t.split(' ').map(t => ({t, clause:0}));
    fx.words = [...fw, ...wordTiles(g.clause, 1)];
    fx.split = fw.length - 1;   // the comma goes after this word
  } else if (type === 'and'){
    const n = p.who.length >= 3 ? 4 : 3;
    const cs = [], used = [], seen = new Set();
    for (let i = 0, tries = 0; i < n && tries < 300; tries++){
      const c = genClause(p, used.length < p.who.length ? used : null);
      const key = c.who.id + '|' + c.doing.id;          // never the same idea twice
      if (seen.has(key)) continue;
      seen.add(key); cs.push(c); used.push(c.who.id); i++;
    }
    fx.clauses = cs;
    fx.joins = cs.slice(1).map(() => 'and');   // each is 'and' or 'stop'
    fx.stage = 'fix';
  } else if (type === 'extras'){
    fx.stage = 'fix';
    fx.clause = overloaded(p, settings.extras);
  }
  showBuildScreen(p, `<b>${FIXES[type].icon} Fix it</b><span class="sub">: ${esc(FIXES[type].title)}</span>`);
  go(`?fix=${type}&pic=${topic.id}.${p.id}`);
  render();
}

function fixTokens(opts = {}){
  const t = fx.type;
  if ((t === 'runon' || t === 'comma' || t === 'nocomma') && fx.stage === 'find') return [...fx.words.map(w => ({t:w.t})), {t:'.'}];
  if (t === 'runon' || t === 'comma'){
    const tk = [...parts(fx.clauses[0])];
    if (fx.fix) tk.push({kind:'join', t:JOINS[fx.fix].t});
    else if (t === 'comma') tk.push({kind:'comma', t:','});
    tk.push(...parts(fx.clauses[1]), {t:'.'});
    return tk;
  }
  if (t === 'nocomma') return [{kind:'front', cat:fx.front.cat, t:fx.front.card.t}, {kind:'punct', t:','}, ...parts(fx.clause), {t:'.'}];
  if (t === 'and'){
    const tk = [];
    fx.clauses.forEach((c, i) => {
      if (i) tk.push({kind:'join', t:JOINS[fx.joins[i - 1]].t, j:i - 1});
      tk.push(...parts(c));
    });
    tk.push({t:'.'});
    return tk;
  }
  return [...parts(fx.clause, opts), {t:'.'}];
}

function renderFix(){
  const line = $('#line'); line.innerHTML = '';
  line.classList.toggle('covered', covered);
  const tk = fixTokens();
  const body = tk.slice(0, -1);
  let capNext = true;
  body.forEach((p, i) => {
    const isWord = p.t !== ',' && p.t !== '.';
    const t = isWord && capNext ? cap(p.t) : p.t;
    if (isWord) capNext = false;
    if (p.t === '.') capNext = true;
    if (fx.type !== 'extras' && fx.type !== 'and' && fx.stage === 'find'){
      // plain word tiles
      if (p.t === ','){ line.appendChild(markEl(',', i, 'comma-mark')); return; }
      const w = el('button', 'word' + (fx.hint && i === fx.split ? ' hint' : ''), esc(t));
      w.dataset.i = i; w.onclick = () => tapWord(i);
      line.appendChild(w); return;
    }
    if (p.kind === 'join'){
      const id = fx.type === 'and' ? fx.joins[p.j] : fx.fix;
      const b = joinEl(id, i, {onTap: fx.type === 'and' && fx.stage !== 'done' ? () => toggleAnd(p.j) : false});
      if (fx.type === 'and' && fx.stage !== 'done') b.classList.add('tappable');
      line.appendChild(b); return;
    }
    if (p.kind === 'comma'){
      const c = el('button', 'chip join-chip j-comma active', `<img src="icons/comma.png" alt=""><span class="w">,</span><span class="lab">comma</span>`);
      c.dataset.i = i; c.disabled = true; line.appendChild(c); return;
    }
    if (p.kind === 'punct'){ line.appendChild(markEl(p.t, i, 'added')); return; }
    if (p.kind === 'front'){ line.appendChild(chipEl(p.cat, t, i, {label:`${p.cat} · fronted`, locked:false, extra:false, onTap:false})); return; }
    if (p.kind === 'lit'){ const l = el('span', 'lit', esc(t)); l.dataset.i = i; line.appendChild(l); return; }
    const isX = EXTRAS.includes(p.kind);
    const c = chipEl(p.kind, t, i, {locked: fx.type === 'extras' && !isX,
      onTap: fx.type === 'extras' && isX && fx.stage !== 'done' ? () => removeExtra(p.kind, p.card) : false});
    if (fx.type === 'extras' && isX && fx.stage !== 'done') c.classList.add('removable');
    line.appendChild(c);
  });
  line.appendChild(el('span', 'stop', '.'));
  if (fx.type === 'runon' && fx.stage === 'fix' && !fx.fix){
    // show the gap where the fix goes
    const gap = joinEl(null, null, {active:true, kind:'coord'});
    const chips = [...line.children];
    const at = chips.findIndex((c, idx) => idx > 0 && c.dataset.i != null && +c.dataset.i === parts(fx.clauses[0]).length);
    if (at > 0) line.insertBefore(gap, chips[at]);
  }
  renderFixTools(); renderFixCoach(); renderFixBank();
}

function tapWord(i){
  if (i === fx.split){
    fx.hint = false; heard = false; fx.stage = 'fix';
    coachMsg = {cls:'good', ic:'🌟', html:
        fx.type === 'nocomma' ? 'Yes! The fronted adverbial ends there, so the <b>comma</b> goes after it. Listen to the fixed sentence.'
      : fx.type === 'comma' ? 'Yes! That is where the second idea starts. A <b>comma</b> is not strong enough to join two ideas. Choose a fix below.'
      : 'Yes! That is where the second idea starts. Two ideas need a <b>full stop</b> or a <b>joining word</b> between them. Choose a fix below.'};
  } else {
    fx.tries++;
    if (fx.tries >= 2) fx.hint = true;
    coachMsg = {cls:'think', ic:'👂', html:(fx.type === 'nocomma'
      ? 'Not quite. Listen again: which words tell you <b>when</b>, <b>where</b> or <b>how</b>? Tap the <b>last word</b> of them.'
      : 'Not quite. Listen again and find the <b>second who</b>: who else is doing something?') + (fx.hint ? ' Look at the glowing word.' : '')};
  }
  render();
}

function chooseFix(id){
  if (settings.readCards && canSpeak() && id !== 'stop') say(JOINS[id].t);
  fx.fix = id; heard = false; coachMsg = null; render();
}
function toggleAnd(j){
  fx.joins[j] = fx.joins[j] === 'and' ? 'stop' : 'and';
  heard = false; coachMsg = null; render();
}
function removeExtra(kind, card){
  const st = fx.clause;
  if (kind === 'describe') st.describes = st.describes.filter(d => d !== card);
  if (kind === 'how') st.hows = st.hows.filter(h => h !== card);
  if (kind === 'when') st.when = null;
  heard = false; coachMsg = null; stripped = false; render();
}

// Is the fix done? Returns null if fine, or a message.
function fixProblem(){
  if (fx.type === 'runon' || fx.type === 'comma') return fx.fix ? null : 'Choose a fix first.';
  if (fx.type === 'nocomma') return null;
  if (fx.type === 'and'){
    let run = 1, most = 1;
    fx.joins.forEach(j => { run = j === 'and' ? run + 1 : 1; most = Math.max(most, run); });
    if (most > 2) return `Listen: one of your sentences still has <b>${most}</b> ideas joined with <b>and</b>. Change another <b>and</b> to a full stop.`;
    return null;
  }
  const st = fx.clause;
  if ((st.hows || []).length > 1) return `<q>${esc(st.hows.map(h => h.t).join(' '))}</q> Two <b>how</b> words side by side muddle the sentence. Take one away.`;
  if ((st.describes || []).length > 1 && xCount(st) > settings.extras) return `Two <b>describe</b> words is a lot. Take one away.`;
  if (xCount(st) > settings.extras) return `There are still <b>${xCount(st)}</b> extras. Take some away until there are no more than <b>${settings.extras}</b>.`;
  return null;
}

function fixJudge(yes){
  const prob = fixProblem();
  if (yes && !prob){
    fx.stage = 'done'; made.fix++;
    coachMsg = {cls:'good', ic:'🌟', html:'You fixed it! ✏️ Now write the fixed sentence in your book.'};
  } else if (yes){
    heard = false; coachMsg = {cls:'think', ic:'👂', html:prob};
  } else {
    heard = false;
    coachMsg = {cls:'think', ic:'👍', html: prob || (fx.type === 'and' ? 'Good thinking. Tap an <b>and</b> to change it.' : fx.type === 'extras' ? 'Good thinking. Tap an extra to take it away.' : fx.type === 'nocomma' ? 'Listen again. The comma shows where the fronted adverbial ends.' : 'Good thinking. Choose a different fix.')};
  }
  render();
}

function renderFixTools(){
  const t = $('#lineTools'); t.innerHTML = '';
  const add = (html, cls, fn, dis) => { const b = el('button', 'btn ' + (cls || ''), html); b.onclick = fn; b.disabled = !!dis; t.appendChild(b); return b; };
  const read = () => speakTokens(fixTokens(), () => { heard = true; render(); });
  if (fx.stage === 'find'){
    if (canSpeak()) add('🔊 Read it to me', 'primary', read);
  } else if (fx.stage === 'fix'){
    const ready = fx.type === 'runon' || fx.type === 'comma' ? !!fx.fix : true;
    if (ready){
      if (canSpeak()) add('🔊 Read it to me', heard ? '' : 'primary pulse', read);
      add('✅ It makes sense now', 'good', () => fixJudge(true), canSpeak() && !heard);
      add('🤔 Not yet', 'think', () => fixJudge(false), canSpeak() && !heard);
    }
    if (fx.type === 'extras') add(stripped ? '👀 Show the extras' : '🔍 Check the core', '', () => {
      stripped = !stripped; render();
      const core = [...parts(fx.clause, {core:true}), {t:'.'}];
      if (stripped){ coachMsg = {cls:'', ic:'🔍', html:`The core sentence is <q>${esc(textOf(core).text)}</q> Keep the extras that help, and take away the rest.`}; renderFixCoach(); speakTokens(core); }
      else { coachMsg = null; renderFixCoach(); }
    });
  } else {
    if (canSpeak()) add('🔊 Read it to me', '', read);
    add(covered ? '👀 Show me again' : '🙈 Cover it and write', '', () => { covered = !covered; render(); });
    add('➕ Fix another', 'primary', () => startFix(fx.type));
    add('📺 Show on the board', '', () => showOnBoard(fixTokens(), 'Fixed sentence'));
  }
  if (fx.stage !== 'done') add('↺ A different one', '', () => startFix(fx.type));
}

function renderFixCoach(){
  const c = $('#coach');
  let m = coachMsg;
  if (!m){
    if (fx.stage === 'find') m = {ic:'🔎', html:
        fx.type === 'comma' ? 'This sentence has <b>two ideas</b> joined with just a comma. Listen, then tap the word where the <b>second idea</b> starts.'
      : fx.type === 'nocomma' ? 'This sentence starts with a <b>fronted adverbial</b> but the comma is missing. Listen, then tap the word that the <b>comma</b> should go after.'
      : 'This sentence has <b>two ideas</b> squashed together. Listen, then tap the word where the <b>second idea</b> starts.'};
    else if (fx.type === 'and') m = {ic:'🔗', html:'Too many <b>and</b>s! A sentence should have no more than <b>two</b> ideas. Tap an <b>and</b> to change it to a full stop.'};
    else if (fx.type === 'extras') m = {ic:'🎒', html:`This sentence has so many extras it is muddled. Tap extras to take them away until there are no more than <b>${settings.extras}</b>.`};
    else if (!fx.fix && fx.type !== 'nocomma') m = {ic:'🔧', html:'Choose a fix.'};
    else m = {ic:'🔊', html: canSpeak() ? 'Listen to your fixed sentence. Does it make sense now?' : 'Read it aloud quietly. Does it make sense now?'};
  }
  if (fx.stage === 'done'){
    const n = made.fix;
    m = {...m, html: m.html + `<div class="stars">${'⭐'.repeat(Math.min(n, GOAL))}${'☆'.repeat(Math.max(0, GOAL - n))}</div>`};
  }
  c.className = 'coach ' + (m.cls || '');
  c.innerHTML = `<span class="ic">${m.ic}</span><div>${m.html}</div>`;
  c.hidden = false;
}

function renderFixBank(){
  const b = $('#bank'); b.innerHTML = '';
  if (fx.stage === 'done') return;
  if ((fx.type === 'runon' || fx.type === 'comma') && fx.stage === 'fix'){
    joinCards(b, ['stop', ...COORD_JOINS, ...SUBORD_JOINS], fx.fix, chooseFix, 'How will you fix it?');
  } else if (fx.type === 'extras'){
    const g = el('div', 'bank-group');
    g.appendChild(el('div', 'bank-q', `<span>Tap an extra in the sentence to take it away.</span><span class="count">Extras: ${xCount(fx.clause)} (keep ${settings.extras} or fewer)</span>`));
    b.appendChild(g);
  }
}

/* ================= FREE BUILD =================
 * Start with a core sentence (built exactly as at Step 2), then add any tool in any order:
 * describe, how, when, where, extra information about the who, a second idea, or move a
 * part. Every change is read back and judged before the next tool unlocks, and the number
 * of features is capped by the teacher (too many features muddle a sentence).
 */
let fr = null;   // {phase:'menu'|'pick'|'rel'|'join'|'second'|'move'|'done', pick, needJudge, movePart, moveSel}

function enterFree(){
  mode = 'free';
  s.pos = {}; s.second = null; s.whereAdded = false;
  fr = {phase:'menu', needJudge:false};
  heard = false; problemSlot = null; stripped = false;
}

const FREE_TOOLS = {
  describe:{icon:'describe', label:() => `Describe ${np(s.who)}`, ok:() => !s.describe && s.who.det},
  how:     {icon:'how',      label:() => 'How?', ok:() => !s.how},
  when:    {icon:'when',     label:() => 'When?', ok:() => !s.when},
  where:   {icon:'where',    label:() => 'Where?', ok:() => !s.where},
  rel:     {icon:'subord',   label:() => `More about ${np(s.who)} (who / which)`, ok:() => !s.rel},
  second:  {icon:'coord',    label:() => 'A second idea (and, but, because…)', ok:() => !s.second},
};
function freeFeatures(){
  const f = [];
  if (s.describe) f.push('describe');
  if (s.how) f.push('how');
  if (s.when) f.push('when');
  if (s.where && s.whereAdded) f.push('where');
  if (s.rel && s.relPunct) f.push('rel');
  if (s.second && !s.second.draft) f.push('second');
  // moving a part to the front rearranges the sentence; it doesn't add a feature
  return f;
}
const subJoin = j => j && JOINS[j].kind === 'subord';

// Tokens for the free sentence, honouring positions in st.pos:
//   how: 'mid' (after the what, default) | 'before' (before the doing word) | 'front' | 'split' (bad: between doing and what)
//   when/where: 'end' (default) | 'front'      second: 'end' (default) | 'front' | 'split' (bad: between who and doing)
function freeTokens(st, opts = {}){
  const P = st.pos || {}, core = opts.core;
  const who = [];
  if (st.who){
    if (st.describe && st.who.det && !core) who.push({kind:'lit', t:st.who.det, feat:'describe'}, {kind:'describe', card:st.describe, t:st.describe.t, feat:'describe'}, {kind:'who', card:st.who, t:st.who.t});
    else who.push({kind:'who', card:st.who, t:np(st.who)});
  }
  const rel = [];
  if (st.rel && !core && (st.rel.pron || st.rel.doing)){
    const [o, c] = st.relPunct === 'brackets' ? ['(', ')'] : st.relPunct === 'commas' ? [',', ','] : [null, null];
    if (o) rel.push({kind:'punct', t:o, feat:'rel'});
    if (st.rel.pron) rel.push({kind:'relw', t:st.rel.pron, feat:'rel'});
    if (st.rel.doing && st.rel.aux) rel.push({kind:'aux', t:st.rel.aux, feat:'rel', rel:true});
    ['doing','what','where'].forEach(k => { if (st.rel[k]) rel.push({kind:k, card:st.rel[k], t: k === 'doing' ? doingWith(st.rel.doing.t, st.rel.aux) : st.rel[k].t, feat:'rel', rel:true}); });
    if (c) rel.push({kind:'punct', t:c, feat:'rel'});
  }
  const unit = k => st[k] ? [{kind:k, card:st[k], t:st[k].t, feat: (k === 'where' && !st.whereAdded) ? null : k}] : [];
  const how = core ? [] : unit('how'), when = core ? [] : unit('when');
  const where = core && st.whereAdded ? [] : unit('where');
  let sec = [];
  if (st.second && !core){
    const j = st.second.join;
    sec = j === 'stop' ? [{kind:'punct', t:'.', feat:'second'}] : [{kind:'join', t:JOINS[j].t, jid:j, feat:'second'}];
    sec.push(...parts(st.second.c).map(p => ({...p, feat:'second', sec:true})));
  }
  const isFront = k => !core && P[k] === 'front';
  const out = [];
  let front = null;
  ['how','when','where','second'].forEach(k => { if (isFront(k)) front = k; });
  if (front){
    const u = front === 'how' ? how : front === 'when' ? when : front === 'where' ? where : sec;
    out.push(...u.map(x => ({...x, front:true})));
    if (st.frontComma !== false) out.push({kind:'punct', t:',', feat:'front'});
  }
  out.push(...who);
  if (!core && P.second === 'split') out.push(...sec);
  out.push(...rel);
  if (!core && P.how === 'before') out.push(...how);
  if (st.aux) out.push({kind:'aux', t:st.aux});
  if (st.doing) out.push({kind:'doing', card:st.doing, t:doingWith(st.doing.t, st.aux)});
  if (!core && P.how === 'split') out.push(...how);
  out.push(...unit('what'));
  if (!core && (!P.how || P.how === 'mid')) out.push(...how);
  if (front !== 'where') out.push(...where);
  if (front !== 'when') out.push(...when);
  if (!core && P.how === 'end') out.push(...how);
  if (!core && (!P.second || P.second === 'end')) out.push(...sec);
  if (!opts.noStop && st.stop) out.push({kind:'stop', t:'.'});
  return out;
}

function freeProblem(){
  let prob = check(s, 'all', 2);
  if (prob) return prob;
  if (s.rel && s.rel.doing){
    const r = check({who:s.who, doing:s.rel.doing, what:s.rel.what, where:s.rel.where}, 'core', 2);
    if (r) return {slot:'rel', msg:r.msg.replace(/Try a different <b>\w+<\/b> block\.|Add a what block\.|Take the <b>what<\/b> away, or try a different doing block\./, 'Tap the extra information to take it away.')};
  }
  if (s.second && s.second.c.who){
    const r = check(s.second.c, 'core', 4);
    if (r) return {slot:'second', msg:r.msg.replace(/Try a different <b>\w+<\/b> block\.|Add a what block\./, 'Tap the second idea to change it.')};
  }
  return null;
}

function freeJudge(yes){
  const prob = freeProblem();
  if (yes && !prob){
    fr.needJudge = false; problemSlot = null;
    if (s.second && s.second.draft){ s.second.draft = false; fr.lastAdded = 'second'; }
    const n = freeFeatures().length;
    coachMsg = {cls:'good', ic:'🌟', html:`It still makes sense! You have used <b>${n}</b> of <b>${settings.features}</b> features. ${n >= settings.features ? 'That is plenty: too many features can muddle a sentence. Press <b>I\'ve finished</b>.' : 'Add another, or press <b>I\'ve finished</b>.'}`};
  } else if (yes){
    problemSlot = prob.slot; heard = false;
    coachMsg = {cls:'think', ic:'👂', html:prob.msg + ' Or tap the part you added to take it away.'};
  } else {
    heard = false;
    if (prob){ problemSlot = prob.slot; coachMsg = {cls:'think', ic:'👍', html:'Good listening! ' + prob.msg}; }
    else coachMsg = {cls:'think', ic:'👍', html:'Good thinking. Tap the part you added to take it away, then try something else.'};
  }
  render();
}

function removeFeat(f){
  if (f === 'describe') s.describe = null;
  if (f === 'how'){ s.how = null; delete s.pos.how; }
  if (f === 'when'){ s.when = null; delete s.pos.when; }
  if (f === 'where'){ s.where = null; s.whereAdded = false; delete s.pos.where; }
  if (f === 'rel'){ s.rel = null; s.relPunct = null; }
  if (f === 'second'){ s.second = null; delete s.pos.second; }
  if (f === 'front') Object.keys(s.pos).forEach(k => { if (s.pos[k] === 'front') delete s.pos[k]; });
  fr.phase = 'menu'; problemSlot = null; heard = false; stripped = false;
  // after taking something away, the child reads it again before carrying on
  fr.needJudge = true;
  coachMsg = {cls:'', ic:'↩️', html:'Taken away. Read it again: does it make sense now?'};
  render();
}

function renderFree(){
  const line = $('#line'); line.innerHTML = '';
  line.classList.toggle('covered', covered);
  const tk = freeTokens(s, {core: stripped}).filter(x => x.kind !== 'stop');
  let capNext = true;
  const canEdit = fr.phase === 'menu';
  tk.forEach((p, i) => {
    const isWord = !['punct','stop'].includes(p.kind);
    const t = isWord && capNext ? cap(p.t) : p.t;
    if (isWord) capNext = false;
    if (p.t === '.') capNext = true;
    // tapping the joining word (or the full stop between two sentences) changes it; the second idea stays
    const isJoin = p.feat === 'second' && (p.kind === 'join' || p.t === '.');
    const tap = canEdit && isJoin ? () => { fr.phase = 'rejoin'; coachMsg = null; render(); } : canEdit && p.feat ? () => removeFeat(p.feat) : canEdit ? () => { coachMsg = {cls:'', ic:'🔒', html:'That is part of your core sentence, so it is locked. Tap a part you added to take it away.'}; render(); } : false;
    if (p.kind === 'lit'){ const l = el('span', 'lit', esc(t)); l.dataset.i = i; line.appendChild(l); return; }
    if (p.kind === 'punct'){ const m = markEl(p.t, i, p.feat === 'front' ? 'added' : ''); if (tap) m.onclick = tap; line.appendChild(m); return; }
    if (p.kind === 'join'){ line.appendChild(joinEl(p.jid, i, {onTap: tap || false})); return; }
    if (p.kind === 'relw'){
      const b = el('button', 'chip join-chip j-subord' + (problemSlot === 'rel' ? ' problem' : ''), `<img src="icons/subord.png" alt=""><span class="w">${esc(t)}</span><span class="lab">extra info</span>`);
      b.dataset.i = i; if (tap) b.onclick = tap; line.appendChild(b); return;
    }
    const label = p.front ? `${p.kind} · fronted` : p.rel ? `${p.kind} · extra info` : p.sec ? `${p.kind} · 2nd idea` : null;
    const c = chipEl(p.kind, t, i, {label, locked: !p.feat, extra:false, slot: p.rel ? 'rel' : p.sec ? 'second' : null, onTap: tap});
    if (p.feat && canEdit) c.classList.add('removable');
    line.appendChild(c);
  });
  // the second idea while it is being built
  if (fr.phase === 'second'){
    const c = s.second.c;
    ['who','doing'].forEach(k => { if (!c[k]) line.appendChild(chipEl(k, k + '?', null, {empty:true, active:true, label: k + ' · 2nd idea'})); });
  }
  line.appendChild(el('span', 'stop', '.'));
  renderFreeTools(); renderFreeCoach(); renderFreeBank();
  if (typeof renderTarget === 'function') renderTarget(freeTokens(s));
}

function readFree(opts = {}){ speakTokens(freeTokens(s, opts), () => { heard = true; render(); }); }

function renderFreeTools(){
  const t = $('#lineTools'); t.innerHTML = '';
  const add = (html, cls, fn, dis) => { const b = el('button', 'btn ' + (cls || ''), html); b.onclick = fn; b.disabled = !!dis; t.appendChild(b); return b; };
  if (fr.phase === 'done'){
    if (canSpeak()) add('🔊 Read it to me', '', () => readFree());
    add(stripped ? '👀 Show it all' : '🔍 Check the core', '', () => { stripped = !stripped; render(); if (stripped) readFree({core:true}); });
    add(covered ? '👀 Show me again' : '🙈 Cover it and write', '', () => { covered = !covered; render(); });
    add('➕ Make another', 'primary', () => start(pic));
    add('📺 Show on the board', '', () => showOnBoard(freeTokens(s), pic.title));
    add('🖼️ Next picture', '', () => { const ps = topic.pictures; start(ps[(ps.indexOf(pic) + 1) % ps.length]); });
    return;
  }
  const secondReady = fr.phase === 'second' && s.second.c.who && s.second.c.doing;
  if (fr.needJudge || secondReady){
    if (canSpeak()) add('🔊 Read it to me', heard ? '' : 'primary pulse', () => readFree());
    add('✅ It makes sense', 'good', () => { if (secondReady){ fr.phase = 'menu'; fr.needJudge = true; } freeJudge(true); }, canSpeak() && !heard);
    add('🤔 Not yet', 'think', () => freeJudge(false), canSpeak() && !heard);
  }
  if (fr.phase === 'menu' && !fr.needJudge){
    add(stripped ? '👀 Show it all' : '🔍 Check the core', '', () => {
      stripped = !stripped; render();
      if (stripped){ coachMsg = {cls:'', ic:'🔍', html:`Without everything you added, the core sentence says: <q>${esc(textOf(freeTokens(s, {core:true})).text)}</q> It still makes sense on its own.`}; renderFreeCoach(); readFree({core:true}); }
      else { coachMsg = null; renderFreeCoach(); }
    });
    add('✅ I\'ve finished', 'primary', () => { fr.phase = 'done'; made.F++; stripped = false;
      coachMsg = {cls:'good', ic:'🌟', html:`Great sentence, with ${freeFeatures().length} feature${plural(freeFeatures().length)} added to a core that makes sense. ✏️ Now write it in your book.`}; render(); });
  }
  if (fr.phase !== 'menu' && !secondReady) add('✖ Cancel', '', () => {
    if (fr.phase === 'rel') s.rel = null;
    if (fr.phase === 'second' || fr.phase === 'join') s.second = null;
    fr.phase = 'menu'; coachMsg = null; render();
  });
  add('↺ Start again', '', () => start(pic));
}

function renderFreeCoach(){
  const c = $('#coach');
  let m = coachMsg;
  if (!m){
    if (fr.needJudge) m = {ic:'🔊', html: (canSpeak() ? 'Press <b>Read it to me</b>. Does it still make sense?' : 'Read it aloud quietly. Does it still make sense?') + (fr.lastAdded && movableParts().includes(fr.lastAdded) ? ' You can also <b>move</b> it: try the places below.' : '')};
    else if (fr.phase === 'menu') m = {ic:'🧰', html:`Choose a tool to add to your sentence. You have used <b>${freeFeatures().length}</b> of <b>${settings.features}</b> features. Tap anything you added to take it away.`};
    else if (fr.phase === 'pick') m = {ic:'👉', html:`Choose a <b>${CAT[fr.pick].label}</b> block.`};
    else if (fr.phase === 'join') m = {ic:'🔗', html:'How will the second idea join on?'};
    else if (fr.phase === 'second') m = {ic:'👉', html:'Build your second idea: <b>who</b>, then <b>doing</b>, then a what or a where if you want one.'};
    else if (fr.phase === 'rejoin') m = {ic:'🔗', html:'Choose a different joining word. Your second idea stays the same.'};
    else if (fr.phase === 'move') m = {ic:'🔀', html:'Choose a part to move. Tap each place to hear it.'};
  }
  if (fr.phase === 'done' && !coachMsg) m = {cls:'good', ic:'✏️', html:'Now write it in your book.'};
  c.className = 'coach ' + (m && m.cls ? m.cls : '');
  let extra = '';
  if (fr.phase === 'done'){ const n = made.F; extra = `<div class="stars">${'⭐'.repeat(Math.min(n, GOAL))}${'☆'.repeat(Math.max(0, GOAL - n))}</div>`; }
  c.innerHTML = m ? `<span class="ic">${m.ic}</span><div>${m.html}${extra}</div>` : '';
  c.hidden = !m;
}

function movableParts(){
  const out = [];
  if (s.how) out.push('how');
  if (s.when) out.push('when');
  if (s.where) out.push('where');
  if (s.second && !s.second.draft && subJoin(s.second.join)) out.push('second');
  return out;
}

function freeMoveOptions(k){
  const P = {...s.pos};
  Object.keys(P).forEach(x => { if (P[x] === 'front' && x !== k) delete P[x]; });   // only one thing at the front
  const opt = (v, good, note) => ({v, good, note, tokens: freeTokens({...s, pos:{...P, [k]:v}}, {noStop:true})});
  if (k === 'how'){
    const o = [opt('front', true, 'When it moves to the <b>front</b>, it needs a <b>comma</b> after it.')];
    if (/ly$/.test(s.how.t)) o.push(opt('before', true, 'A how word can sit just <b>before the doing</b> word.'));
    if (s.what) o.push(opt('split', false, 'It gets between the <b>doing</b> word and the <b>what</b>. It does not work there.'));
    o.push(opt('mid', true, s.what ? 'It can come after the <b>what</b>.' : 'It can come after the <b>doing</b> word.'));
    if (s.where || s.when) o.push(opt('end', true, 'It can go at the very <b>end</b>.'));
    return o;
  }
  if (k === 'second') return [
    opt('front', true, `The <b>${JOINS[s.second.join].t}</b> part can go at the <b>front</b>. Then it needs a <b>comma</b> after it.`),
    opt('split', false, 'It splits the <b>who</b> from the <b>doing</b> word. It does not work there.'),
    opt('end', true, 'It can go at the <b>end</b>.')];
  return [opt('front', true, 'When it moves to the <b>front</b>, it needs a <b>comma</b> after it.'), opt('end', true, 'It can go at the <b>end</b>.')];
}

function renderFreeBank(){
  const b = $('#bank'); b.innerHTML = '';
  if (fr.phase === 'done') return;
  if (fr.needJudge){
    if (fr.lastAdded && movableParts().includes(fr.lastAdded)) freeMoveBox(b, fr.lastAdded);
    return;
  }
  if (fr.phase === 'menu'){
    const used = freeFeatures().length, full = used >= settings.features;
    const g = cardGroup(b, '', `🧰 Tools <span class="count">Features: ${used} of ${settings.features}</span>`, []);
    const row = g.querySelector('.cards');
    Object.entries(FREE_TOOLS).forEach(([k, tl]) => {
      if (!tl.ok()) return;
      const btn = plainCard('tool-card', `${icon(tl.icon)}<span>${esc(tl.label())}</span>`, () => {
        if (k === 'rel'){ fr.phase = 'rel'; s.rel = {}; s.relPunct = null; }
        else if (k === 'second'){ fr.phase = 'join'; }
        else { fr.phase = 'pick'; fr.pick = k; }
        coachMsg = null; render();
      });
      if (full) btn.disabled = true;
      row.appendChild(btn);
    });
    if (s.second && !s.second.draft)
      row.appendChild(plainCard('tool-card', `${icon('coord')}<span>Change the joining word</span>`, () => { fr.phase = 'rejoin'; coachMsg = null; render(); }));
    if (movableParts().length){
      row.appendChild(plainCard('tool-card', `<span style="font-size:1.4rem">🔀</span><span>Move a part</span>`, () => { fr.phase = 'move'; fr.movePart = null; fr.moveSel = null; coachMsg = null; render(); }));
    }
    if (full) g.appendChild(el('p', 'note', `That is ${settings.features} features. Too many features can muddle a sentence. You can take one away, move a part, or finish.`));
    return;
  }
  if (fr.phase === 'pick'){
    const cat = fr.pick;
    let list = pic[cat] || [];
    cardGroup(b, icon(CAT[cat].icon), cat === 'describe' ? `Describe ${esc(np(s.who))}:` : esc(CAT[cat].q(s)), list.map(card => wordCard(cat, card, false, () => {
      if (settings.readCards && canSpeak()) say(card.t);
      s[cat] = card; if (cat === 'where') s.whereAdded = true; fr.lastAdded = cat; fr.moveSel = null;
      fr.phase = 'menu'; fr.needJudge = true; heard = false; coachMsg = null; render();
    })));
    return;
  }
  if (fr.phase === 'rel') return relBank(b);
  if (fr.phase === 'join'){
    joinCards(b, ['stop', ...COORD_JOINS, ...SUBORD_JOINS], null, id => {
      if (settings.readCards && canSpeak() && id !== 'stop') say(JOINS[id].t);
      s.second = {join:id, c:blank(), draft:true}; fr.phase = 'second'; coachMsg = null; heard = false; render();
    }, 'How does the second idea join on?');
    return;
  }
  if (fr.phase === 'second'){
    const c = s.second.c;
    const next = !c.who ? ['who'] : !c.doing ? ['doing'] : ['what','where'];
    next.forEach(cat => {
      let list = pic[cat] || [];
      if ((cat === 'what' || cat === 'where') && c.doing){
        list = list.filter(x => fits(x, 'doing', c.doing) && fits(x, 'who', c.who));
        if (cat === 'what' && c.doing.needs === 'none') list = [];
      }
      if (!list.length) return;
      cardGroup(b, icon(CAT[cat].icon), cat === 'who' ? 'Who or what is in the second idea?' : esc(CAT[cat].q(c)) + (cat === 'what' || cat === 'where' ? ' (you can skip this)' : ''),
        list.map(card => wordCard(cat, card, c[cat] && c[cat].id === card.id, () => {
          if (settings.readCards && canSpeak()) say(cat === 'who' ? np(card) : card.t);
          c[cat] = c[cat] && c[cat].id === card.id ? null : card; if (cat === 'doing') c.aux = null; heard = false; coachMsg = null;
          if (c.who && c.doing && !fits(c.doing, 'who', c.who)){ coachMsg = {cls:'think', ic:'👀', html:`Look at the picture: <q>${esc(np(c.who))} ${esc(c.doing.t)}…</q> Is that happening in the picture? Choose a different <b>doing</b> word.`}; c.doing = null; }
          render();
        })));
    });
    if (c.doing) auxGroup(b, c.doing, c.aux, a => { c.aux = c.aux === a ? null : a; heard = false; coachMsg = null; render(); });
    return;
  }
  if (fr.phase === 'rejoin'){
    joinCards(b, ['stop', ...COORD_JOINS, ...SUBORD_JOINS], s.second.join, id => {
      if (settings.readCards && canSpeak() && id !== 'stop') say(JOINS[id].t);
      const was = JOINS[s.second.join].kind, now = JOINS[id].kind;
      s.second.join = id;
      if (!subJoin(id) && s.pos.second) delete s.pos.second;          // only a because/when/as… part can go at the front
      fr.phase = 'menu'; fr.needJudge = true; heard = false;
      const sec = textOf(parts(s.second.c)).text.replace(/^./, c => c.toLowerCase());
      coachMsg = {cls:'', ic:'🔗', html:
          now === 'subord' && was !== 'subord' ? `Now <q>${esc(JOINS[id].t)} ${esc(s.second.c.who.det ? sec : textOf(parts(s.second.c)).text)}</q> depends on the first idea: a <b>complex</b> sentence. You can move it to the front too. Read it again: does it make sense?`
        : now === 'coord' && was !== 'coord' ? `Now the two ideas are equal, joined with <b>${esc(JOINS[id].t)}</b>: a <b>compound</b> sentence. Read it again: does it make sense?`
        : now === 'stop' ? 'Now they are two separate sentences. Read it again: does it make sense?'
        : `Joined with <b>${esc(JOINS[id].t)}</b> now. Read it again: does it make sense?`};
      render();
    }, 'Change the joining word');
    return;
  }
  if (fr.phase === 'move'){
    const partsList = movableParts();
    const label = k => k === 'second' ? `${JOINS[s.second.join].t}…` : s[k].t;
    cardGroup(b, '', 'Which part do you want to move?', partsList.map(k => plainCard(`card c-${k === 'second' ? 'join-card j-subord' : k}` + (fr.movePart === k ? ' chosen' : ''), esc(label(k)), () => { fr.movePart = k; fr.moveSel = null; render(); })));
    if (fr.movePart) freeMoveBox(b, fr.movePart);
  }
}

// "Where can … go?" — every position for one part, each read aloud; "Use this order" moves it.
function freeMoveBox(b, k){
  const label = x => x === 'second' ? `${JOINS[s.second.join].t}…` : s[x].t;
  {
    {
      fr.movePart = k;
      const box = el('div', 'bank-group');
      box.appendChild(el('div', 'bank-q', `<span>🔀 Where can <q>${esc(label(fr.movePart))}</q> go? Tap each one to hear it.</span>`));
      const curPos = s.pos[fr.movePart] || (fr.movePart === 'how' ? 'mid' : 'end');
      freeMoveOptions(fr.movePart).forEach((o, oi) => {
        const sel = fr.moveSel === oi;
        const row = el('button', 'move-opt' + (sel ? ' sel ' + (o.good ? 'good' : 'bad') : ''));
        row.innerHTML = `<div class="mini move-mini">${stripHtml(o.tokens)}</div>` + (o.v === curPos ? '<span class="tag-now">your sentence</span>' : '')
          + (sel ? `<div class="verdict">${o.good ? '✅ It still makes sense. ' : '🤔 Listen: does that make sense? '}${o.note}</div>` : '');
        row.onclick = () => { fr.moveSel = oi; render(); say(textOf([...o.tokens, {t:'.'}]).text); };
        box.appendChild(row);
        if (sel && o.good && o.v !== curPos){
          const use = el('button', 'btn good', '👍 Use this order');
          use.style.margin = '0 0 10px';
          use.onclick = () => {
            Object.keys(s.pos).forEach(x => { if (s.pos[x] === 'front' && x !== fr.movePart) delete s.pos[x]; });
            s.pos[fr.movePart] = o.v; fr.phase = 'menu'; fr.needJudge = true; heard = false; fr.moveSel = null;
            coachMsg = {cls:'', ic:'🔀', html:'Moved. Read it again: does it still make sense?'}; render();
          };
          box.appendChild(use);
        }
      });
      b.appendChild(box);
    }
  }
}

/* ================= CHECK MY WRITING =================
 * The child types their own sentence(s). The tool reads it back exactly as written (a run-on
 * is read in one breath, so they can hear it), then shows each idea in colour and asks
 * questions about run-ons, comma splices, a who with no doing word, half sentences, long
 * "and" chains, capital letters and full stops. One-tap fixes edit the child's own text.
 * Nothing typed is stored.
 */
let wr = {text:'', result:null, loaded:false, loading:false, pic:null};

function loadScript(src){
  return new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = src; sc.onload = res; sc.onerror = rej; document.head.appendChild(sc); });
}
async function loadChecker(){
  if (wr.loaded || wr.loading) return;
  wr.loading = true;
  try {
    await loadScript('lib/verbs.js?v=' + VERSION);
    await loadScript('writing.js?v=' + VERSION);
    wr.loaded = true;
    loadScript('lib/wink-pos-tagger.bundle.js?v=' + VERSION)
      .then(() => loadScript('tagger.js?v=' + VERSION))
      .then(() => { if (wr.result) runCheck(); else render(); }).catch(() => {});   // optional, improves accuracy
  } catch(e) { wr.failed = true; }
  wr.loading = false;
  render();
}

function startWrite(p){
  mode = 'write'; pic = null;
  wr.pic = p || null; wr.result = null; coachMsg = null; covered = false;
  $('#home').hidden = true; $('#build').hidden = false;
  setCrumbs('<span>📝 Check my writing</span>', wr.pic ? wr.pic.title : '');
  if (wr.pic){ $('#pic').src = wr.pic.img; $('#picTitle').textContent = wr.pic.title; }
  document.querySelector('.pic-panel').hidden = !wr.pic;
  document.getElementById('build').classList.toggle('nopic', !wr.pic);
  go('?mode=write' + (wr.pic ? `&pic=${topic.id}.${wr.pic.id}` : ''));
  loadChecker();
  render();
  window.scrollTo(0, 0);
}

function runCheck(){
  wr.result = WR.analyse(wr.text);
  wr.checkedText = wr.text;
  made.write++;
  render();
}

// Edit the child's text at a token boundary inside sentence `si`.
function applyFix(fn){
  wr.text = fn(wr.text); const ta = $('#wrText'); if (ta) ta.value = wr.text;
  runCheck();
}
const capAt = (txt, at) => txt.slice(0, at) + txt.charAt(at).toUpperCase() + txt.slice(at + 1);
function fixStopBefore(sen, tokIdx){             // full stop before token, capital on it
  const at = sen.offs[tokIdx][0];
  applyFix(txt => { let before = txt.slice(0, at).replace(/[\s,;]+$/, ''); return capAt(before + '. ' + txt.slice(at), before.length + 2); });
}
function fixCommaToStop(sen, commaTok, nextTok){
  const [a, b] = sen.offs[commaTok], n = sen.offs[nextTok][0];
  applyFix(txt => capAt(txt.slice(0, a) + '. ' + txt.slice(n), a + 2));
}
function fixCommaBefore(sen, tokIdx){
  const at = sen.offs[tokIdx][0];
  applyFix(txt => { const before = txt.slice(0, at).replace(/\s+$/, ''); return before + ', ' + txt.slice(at); });
}
function fixRelToMain(sen, relIdea){             // "the mars rover, which is a robot." -> "the mars rover is a robot."
  const relTok = relIdea.start; const a = sen.offs[relTok][0], b = sen.offs[relTok][1];
  applyFix(txt => { let before = txt.slice(0, a).replace(/[\s,(]+$/, ''); let after = txt.slice(b).replace(/^\s+/, ''); return before + ' ' + after; });
}
function fixInsertBefore(sen, tokIdx, mark){       // e.g. a comma before the main doing word
  const at = sen.offs[tokIdx][0];
  applyFix(txt => { const before = txt.slice(0, at).replace(/\s+$/, ''); return before + mark + ' ' + txt.slice(at); });
}
function fixRelCommas(sen, relTok, closeTok){      // ", which is a satellite," — close first so offsets stay right
  const a = sen.offs[relTok][0], c = sen.offs[closeTok][0];
  applyFix(txt => { const t1 = txt.slice(0, c).replace(/\s+$/, '') + ', ' + txt.slice(c); const b = t1.slice(0, a).replace(/\s+$/, ''); return b + ', ' + t1.slice(a); });
}
function fixReplaceTok(sen, tokIdx, word){ const [a, b] = sen.offs[tokIdx]; applyFix(txt => txt.slice(0, a) + word + txt.slice(b)); }
function fixCapital(sen){ applyFix(txt => capAt(txt, sen.offs[0][0])); }
function fixStopEnd(sen){ const e = sen.offs[sen.offs.length - 1][1]; applyFix(txt => txt.slice(0, e) + '.' + txt.slice(e)); }
function fixAndToStop(sen, andTok){
  const [a, b] = sen.offs[andTok];
  applyFix(txt => { const before = txt.slice(0, a).replace(/[\s,]+$/, ''); const after = txt.slice(b).replace(/^\s+/, ''); return capAt(before + '. ' + after, before.length + 2); });
}

// The whole idea, up to where the next one starts (shortened if it is long).
const ideaText = (sen, x) => {
  const next = sen.ideas.filter(y => y.kind !== 'rel' && y.start > x.start).map(y => y.joinAt != null ? y.joinAt : y.start)[0];
  const end = next != null ? next : sen.tokens.length;
  const words = sen.tokens.slice(x.start, end).filter(t => !/^[.,!?;]$/.test(t));
  return words.length > 9 ? words.slice(0, 8).join(' ') + '…' : words.join(' ');
};
const whoText = (sen, x) => {
  const out = [];
  for (let k = x.start; k < sen.tokens.length; k++){ const t = sen.tokens[k]; if (/^[.,!?;(]$/.test(t) || /^(who|which|that|whose)$/i.test(t)) break; out.push(t); }
  return out.join(' ');
};

// Message for one problem, plus optional fix button.
function problemCard(sen, pr, si){
  const box = el('div', 'wr-problem');
  let msg = '', fix = null;
  const q = t => `<q>${esc(t)}</q>`;
  if (pr.type === 'runon'){
    const prev = sen.ideas.filter(x => x.kind !== 'rel' && x.start < pr.idea.start).pop();
    const then = /^then$/i.test(sen.tokens[pr.idea.start - 1] || '');
    msg = `I can hear <b>two ideas</b> here: ${prev ? q(ideaText(sen, prev)) + ' and ' : ''}${q(ideaText(sen, pr.idea))}. They need a <b>full stop</b> between them, or a <b>joining word</b> (and, but, so, because…).` + (then ? ' <i>"Then" is not a joining word on its own.</i>' : '');
    fix = ['Put a full stop before ' + q(sen.tokens[pr.idea.start]), () => fixStopBefore(sen, pr.idea.start)];
  } else if (pr.type === 'splice'){
    msg = `A <b>comma</b> can't join two ideas. ${q(ideaText(sen, pr.idea))} is a new idea. Use a <b>full stop</b> or a <b>joining word</b>.`;
    fix = ['Change the comma to a full stop', () => fixCommaToStop(sen, pr.at, pr.idea.start)];
  } else if (pr.type === 'fragment-rel'){
    const rel = sen.ideas.find(x => x.kind === 'rel');
    const who = whoText(sen, pr.idea);
    msg = `We know <b>who</b>: ${q(who)}, and some extra information about it: ${q(sen.tokens.slice(rel.start, rel.verb != null ? rel.verb + 1 : rel.start + 1).join(' ') + '…')}. But what does ${q(who)} <b>do</b>? Add a doing part after the extra information, or take away ${q(sen.tokens[rel.start])} to make it a sentence.`;
    fix = [`Take away "${sen.tokens[rel.start]}"`, () => fixRelToMain(sen, rel)];
  } else if (pr.type === 'fragment'){
    const ing = /ing$/i.test(sen.tokens[pr.idea.start]);
    msg = ing ? `Who is ${q(sen.tokens[pr.idea.start].toLowerCase())}? A sentence needs a <b>who</b> and a <b>doing</b> word, e.g. <q>The fox was ${esc(sen.tokens[pr.idea.start].toLowerCase())}…</q>`
              : `I can't find a <b>doing</b> word. ${q(whoText(sen, pr.idea) || sen.tokens.join(' '))}… what happens? A sentence needs a <b>who</b> and a <b>doing</b> word.`;
  } else if (pr.type === 'half'){
    msg = `This is only <b>half</b> a sentence: ${q(ideaText(sen, pr.idea) + '…')} What happened? Add the other half, e.g. <q>${esc(cap(sen.tokens.filter(t => !/^[.!?]$/.test(t)).join(' ')))}, …</q>`;
  } else if (pr.type === 'subcomma'){
    const sub = sen.ideas.find(x => x.kind === 'sub');
    msg = `This sentence starts with ${q(sub ? ideaText(sen, sub) + '…' : '')}. When a sentence starts like that, put a <b>comma</b> after that part.`;
    fix = ['Add the comma before ' + q(sen.tokens[pr.idea.start]), () => fixCommaBefore(sen, pr.idea.start)];
  } else if (pr.type === 'ands'){
    msg = `That's <b>${pr.count} ideas</b> joined with <b>and</b>. That's a lot to hear in one go. Could some of them be new sentences? Tap an <b>and</b> below to change it to a full stop.`;
  } else if (pr.type === 'relcomma'){
    const extra = sen.tokens.slice(pr.at, pr.close).join(' ');
    msg = `${q(extra)} is <b>extra information</b> about the who. Put it inside <b>two commas</b>: one before ${q(sen.tokens[pr.at])} and one after it, before the doing word ${q(sen.tokens[pr.close])}.`;
    fix = ['Add the two commas', () => fixRelCommas(sen, pr.at, pr.close)];
  } else if (pr.type === 'relclose'){
    msg = pr.bracket ? `You opened a <b>bracket</b> for the extra information. Close it with <b>)</b> before ${q(sen.tokens[pr.at])}.`
                     : `You started the extra information with a comma. It needs a <b>second comma</b> at the end, before ${q(sen.tokens[pr.at])}.`;
    fix = [pr.bracket ? 'Close the bracket' : 'Add the second comma', () => fixInsertBefore(sen, pr.at, pr.bracket ? ')' : ',')];
  } else if (pr.type === 'frontcomma'){
    msg = `${q(cap(pr.front))} is a <b>fronted adverbial</b>: it tells you when, where or how. Put a <b>comma</b> after it.`;
    fix = ['Add the comma after ' + q(pr.front), () => fixInsertBefore(sen, pr.at, ',')];
  } else if (pr.type === 'question'){
    msg = 'This sentence <b>asks</b> something, so it ends with a <b>question mark</b>.';
    fix = ['Change the full stop to ?', () => fixReplaceTok(sen, pr.at, '?')];
  } else if (pr.type === 'capI'){
    msg = 'When you write about yourself, <b>I</b> is always a capital letter.';
    fix = ['Make it I', () => fixReplaceTok(sen, pr.at, 'I')];
  } else if (pr.type === 'propercap'){
    msg = `Days and months start with a <b>capital letter</b>: ${q(cap(pr.word))}.`;
    fix = ['Make it ' + cap(pr.word), () => fixReplaceTok(sen, pr.at, cap(pr.word))];
  } else if (pr.type === 'apos'){
    msg = `${q(pr.word)} is a shortened word. It needs an <b>apostrophe</b> where letters are missing: ${q(pr.fix)}.`;
    fix = ['Make it ' + pr.fix, () => fixReplaceTok(sen, pr.at, pr.fix)];
  } else if (pr.type === 'capital'){
    msg = 'A sentence starts with a <b>capital letter</b>.';
    fix = ['Add the capital letter', () => fixCapital(sen)];
  } else if (pr.type === 'stop'){
    msg = 'A sentence ends with a <b>full stop</b> (or ? or !).';
    fix = ['Add a full stop', () => fixStopEnd(sen)];
  }
  const punct = ['capital','stop','relcomma','relclose','frontcomma','question','capI','propercap','apos'].includes(pr.type);
  box.innerHTML = `<span class="ic">${punct ? '✏️' : '🤔'}</span><div>${msg}</div>`;
  if (punct) box.classList.add('punct');
  if (fix){ const b = el('button', 'btn', '🔧 ' + fix[0]); b.onclick = fix[1]; box.querySelector('div').appendChild(b); }
  return box;
}

// One sentence as a strip: each idea gets its own soft colour; its who is orange, its doing word yellow.
const WR_CAT_LABEL = {who:'who', doing:'doing', what:'what', where:'where', when:'when', how:'how', describe:'describe', aux:'being / having', coord:'joining', subord:'joining', relative:'extra info'};
// two-word doing words that take a what ("picks up a rock"); others keep a where ("flowed down the mountain")
const WR_PHRASAL = new Set(['pick up','picked up','picks up','put down','puts down','take off','takes off','took off','put on','puts on','throw away','throws away','threw away','put away','puts away','take out','takes out','took out','bring back','brings back','brought back','scoop up','scoops up','scooped up','dig up','digs up','dug up','fill up','fills up','pull out','pulls out','pulled out','turn off','turns off','turned off','turn on','turns on','turned on','give back','gives back','gave back','pick out','picks out','picked out','look after','looks after','looked after']);
// One colour category per word of a checked sentence, or null.
function colourCats(sen){
  if (typeof autoTagSentence !== 'function') return null;
  const start = sen.offs[0][0], end = sen.offs[sen.offs.length - 1][1];
  let items;
  try { items = autoTagSentence(wr.checkedText.slice(start, end)); } catch(e) { return null; }
  const cats = new Array(sen.tokens.length).fill(null);
  let k = 0;
  for (const it of items){
    for (const piece of (it.text || '').match(/[A-Za-z][A-Za-z'’-]*|[0-9]+|[,.!?;:()]/g) || []){
      while (k < sen.tokens.length && /^[,.!?;:()]$/.test(sen.tokens[k]) && sen.tokens[k] !== piece) k++;
      if (k >= sen.tokens.length) return null;
      if (sen.tokens[k].toLowerCase() !== piece.toLowerCase()) return null;     // couldn't line up: no colours
      if (!/^[,.!?;:()]$/.test(piece)) cats[k] = it.cat;
      k++;
    }
  }
  // Corrections from the idea finder: it knows which word is really the doing word ("The Mars rover picks…").
  const AUXW = /^(is|are|was|were|am|has|have|had|do|does|did|can|could|will|would|shall|should|may|might|must)$/i;
  const DETW = /^(the|a|an|my|his|her|their|our|your|its|this|that|some)$/i;
  sen.ideas.filter(x => x.kind !== 'rel' && x.verb != null).forEach(x => {
    const v = x.verb, n = sen.tokens.length;
    for (let j = v - 1; j >= x.start; j--){
      const tk = sen.tokens[j];
      if (/^[,.!?;:()]$/.test(tk) || ['relative','subord','coord','when','where','how','aux'].includes(cats[j])) break;
      if (['doing','what','lit',null].includes(cats[j]) || (cats[j] === 'describe' && j === v - 1)) cats[j] = 'who';
    }
    if (cats[v] !== 'doing' && cats[v] !== 'aux') cats[v] = AUXW.test(sen.tokens[v]) ? 'aux' : 'doing';
    // "could go": the word after a being/having word is the doing word
    if (cats[v] === 'aux'){
      let j = v + 1; if (/^not$/i.test(sen.tokens[j] || '')) j++;
      const w = (sen.tokens[j] || '').toLowerCase();
      if (j < n && ['what','who','lit','describe',null].includes(cats[j]) && /^[a-z]+$/.test(w) && ((typeof VERB_BASES !== 'undefined' && VERB_BASES.has(w)) || /(ing|ed)$/.test(w))) cats[j] = 'doing';
    }
    // extra-information colour that ran on past the main doing word ("…walked through the forest")
    let j2 = v + 1;
    if (cats[j2] === 'relative'){
      const kind = /^(in|on|at|through|over|under|into|onto|across|along|by|near|behind|beside|from|to|towards|around|past|up|down|inside|outside)$/i.test(sen.tokens[j2]) ? 'where' : 'what';
      for (; j2 < n && cats[j2] === 'relative' && !/^[,.!?;:()]$/.test(sen.tokens[j2]); j2++) cats[j2] = kind;
    }
    const nx = sen.tokens[v + 1], nx2 = sen.tokens[v + 2];
    if (nx && WR_PHRASAL.has((sen.tokens[v] + ' ' + nx).toLowerCase()) && nx2 && DETW.test(nx2)){
      cats[v + 1] = 'doing';
      for (let j = v + 2; j < sen.tokens.length && !/^[,.!?;:()]$/.test(sen.tokens[j]) && cats[j] !== 'subord' && cats[j] !== 'coord'; j++) if (cats[j] === 'where' || cats[j] === 'doing') cats[j] = 'what';
    }
  });
  // questions ("Where is the Mars rover?"): question word + being/having word + who
  const q0 = (sen.tokens[0] || '').toLowerCase();
  if (/^(where|when|how|what|why|who|which)$/.test(q0) && AUXW.test(sen.tokens[1] || '')){
    cats[0] = q0 === 'where' ? 'where' : q0 === 'when' ? 'when' : q0 === 'how' ? 'how' : 'lit';
    cats[1] = 'aux';
    for (let j = 2; j < sen.tokens.length && !/^[,.!?;:()]$/.test(sen.tokens[j]) && ['doing','what','who','describe','lit',null].includes(cats[j]); j++){
      if (j > 2 && cats[j - 1] === 'who' && /(ing|ed)$/.test(sen.tokens[j].toLowerCase())){ cats[j] = 'doing'; break; }
      cats[j] = 'who';
    }
  }
  // a who with no doing word ("the mars rover, which is a robot."): it is all who, up to the extra information
  const frag = sen.problems.find(p => p.type === 'fragment' || p.type === 'fragment-rel');
  if (frag) for (let j = frag.idea.start; j < sen.tokens.length; j++){
    if (/^[,.!?;:()]$/.test(sen.tokens[j]) || /^(who|which|that|whose)$/i.test(sen.tokens[j])) break;
    cats[j] = 'who';
  }
  // a fronted adverbial with its comma missing ("After lunch the astronaut…") is when / where / how
  const fc = sen.problems.find(p => p.type === 'frontcomma');
  if (fc){
    const first = sen.tokens.findIndex(x => !/^[,.!?;:()]$/.test(x));
    const fw = (sen.tokens[first] || '').toLowerCase();
    const kind = /ly$/.test(fw) ? 'how' : /^(after|before|during|until|since|yesterday|today|tomorrow|tonight|soon|later|meanwhile|finally|eventually|once|this|every|all|one|last|next|each|early)$/.test(fw) ? 'when' : 'where';
    for (let j = first; j < fc.at; j++) if (!/^[,.!?;:()]$/.test(sen.tokens[j])) cats[j] = kind;
  }
  return cats;
}
// Present-mode entries for a checked sentence (Show on the board).
function writingEntries(sen){
  const cats = colourCats(sen); if (!cats) return [];
  const items = [];
  sen.tokens.forEach((tk, i) => {
    if (/^[,.!?;:)]$/.test(tk)){ if (items.length) items[items.length - 1].text += tk; return; }
    const cat = cats[i] || 'lit';
    const lastIt = items[items.length - 1];
    if (lastIt && lastIt.cat === cat && !/[,.!?;:)]$/.test(lastIt.text)) lastIt.text += ' ' + tk;
    else items.push({cat, text: tk});
  });
  return [{title:'My sentence', items}];
}

function sentenceStrip(sen, si){
  const wrap = el('div', 'wr-strip');
  const ideaOf = new Array(sen.tokens.length).fill(-1);
  const roles = new Array(sen.tokens.length).fill('');
  let ci = 0;
  sen.ideas.forEach((x, k) => {
    const next = sen.ideas.slice(k + 1).find(y => y.start > x.start);
    const end = next ? next.start : sen.tokens.length;
    for (let i = x.start; i < end; i++) ideaOf[i] = x.kind === 'rel' ? 100 + k : (x.kind === 'main' || x.kind === 'sub' || x.kind === 'wh' ? ci : ci);
    if (x.kind !== 'rel'){
      if (x.verb != null){ for (let i = x.start; i < x.verb; i++) if (!roles[i] && !/^[,(]$/.test(sen.tokens[i])) roles[i] = 'w-who'; roles[x.verb] = 'w-doing'; }
      ci++;
    } else if (x.verb != null) roles[x.verb] = 'w-doing rel';
    if (x.joinAt != null) roles[x.joinAt] = 'w-join';
  });
  // a rel clause ends at the next comma
  sen.ideas.filter(x => x.kind === 'rel').forEach(x => {
    const host = sen.ideas.find(m => m.kind !== 'rel' && m.start < x.start && m.verb != null && m.verb > x.start);
    for (let i = x.start; i < sen.tokens.length; i++){ if ((i > x.start && /^[,)]$/.test(sen.tokens[i])) || (host && i >= host.verb)) break; ideaOf[i] = 'rel'; }
  });
  const gaps = new Map();
  sen.problems.forEach(pr => {
    if (pr.type === 'runon') gaps.set(pr.idea.start, 'runon');
    if (pr.type === 'splice') gaps.set(pr.at, 'splice');
    if (pr.type === 'subcomma') gaps.set(pr.idea.start, 'subcomma');
    if (pr.type === 'frontcomma' || pr.type === 'relclose') gaps.set(pr.at, 'subcomma');
    if (pr.type === 'relcomma'){ gaps.set(pr.at, 'subcomma'); gaps.set(pr.close, 'subcomma'); }
  });
  const ands = sen.problems.some(p => p.type === 'ands');
  // no doing word: mark the who, and show where the doing word is missing
  const frag = sen.problems.find(p => p.type === 'fragment' || p.type === 'fragment-rel');
  if (frag){
    for (let k = frag.idea.start; k < sen.tokens.length; k++){ const tk = sen.tokens[k]; if (/^[.,!?;(]$/.test(tk) || /^(who|which|that|whose)$/i.test(tk)) break; roles[k] = 'w-who'; }
  }
  // Colour-coding from the Teach tab's colour-coder (tagger.js), corrected by this checker's own
  // idea finder; if it isn't loaded or can't line up with the words, fall back to idea shading.
  const cats = colourCats(sen);
  let group = null, groupCat = null;
  const closeGroup = () => { group = null; groupCat = null; };
  sen.tokens.forEach((tk, i) => {
    if (gaps.get(i) === 'runon' || gaps.get(i) === 'subcomma'){
      closeGroup();
      const g = el('button', 'wr-gap', gaps.get(i) === 'runon' ? '▾ <small>full stop?</small>' : '▾ <small>comma?</small>');
      const rc = sen.problems.find(p => p.type === 'relcomma' && (p.at === i || p.close === i));
      g.onclick = () => gaps.get(i) === 'runon' ? fixStopBefore(sen, i) : rc ? fixRelCommas(sen, rc.at, rc.close) : fixCommaBefore(sen, i);
      wrap.appendChild(g);
    }
    const id = ideaOf[i];
    const cat = cats ? cats[i] : null;
    const cls = 'wr-w ' + (cats ? '' : (id === 'rel' ? 'idea-rel' : id >= 0 ? 'idea-' + (id % 4) : '') + ' ' + roles[i]) + (gaps.get(i) === 'splice' ? ' wr-bad' : '');
    const w = el(ands && /^and$/i.test(tk) ? 'button' : 'span', cls, esc(tk));
    if (ands && /^and$/i.test(tk)){ w.classList.add('wr-and'); w.onclick = () => fixAndToStop(sen, i); }
    w.dataset.s = si; w.dataset.t = i;
    if (frag && i === sen.tokens.length - 1 && /^[.!?]$/.test(tk)){ closeGroup(); wrap.appendChild(el('span', 'wr-missing', 'doing?')); }
    if (cats && cat && cat !== 'lit' && !(ands && /^and$/i.test(tk))){
      if (groupCat !== cat){
        group = el('span', 'wr-chip c-' + (cat === 'relative' ? 'rel' : cat));
        group.dataset.lab = WR_CAT_LABEL[cat] || cat;
        wrap.appendChild(group); groupCat = cat;
      }
      group.appendChild(w);
    } else {
      if (!/^[,.!?;:)]$/.test(tk)) closeGroup();
      wrap.appendChild(w);
    }
  });
  if (frag && !/^[.!?]$/.test(sen.tokens[sen.tokens.length - 1])) wrap.appendChild(el('span', 'wr-missing', 'doing?'));
  return wrap;
}

function readSentenceText(sen, si){
  const start = sen.offs[0][0], end = sen.offs[sen.offs.length - 1][1];
  const txt = wr.checkedText.slice(start, end);
  const words = [...document.querySelectorAll(`.wr-w[data-s="${si}"]`)];
  say(txt, ci => {
    const abs = start + ci;
    const k = sen.offs.findIndex(([a, b]) => abs >= a && abs < b);
    words.forEach(w => w.classList.toggle('speaking', +w.dataset.t === k));
  }, () => words.forEach(w => w.classList.remove('speaking')));
}

function renderWrite(){
  const line = $('#line'); line.innerHTML = '';
  const tools = $('#lineTools'); tools.innerHTML = '';
  const bank = $('#bank'); bank.innerHTML = '';
  // the writing box
  const ta = el('textarea', 'wr-text');
  ta.id = 'wrText'; ta.rows = 4; ta.placeholder = 'Type your sentence here…'; ta.value = wr.text;
  ta.setAttribute('autocapitalize', 'off'); ta.setAttribute('spellcheck', 'false');
  ta.oninput = () => { wr.text = ta.value; };
  line.appendChild(ta);
  const add = (html, cls, fn, dis) => { const b = el('button', 'btn ' + (cls || ''), html); b.onclick = fn; b.disabled = !!dis; tools.appendChild(b); return b; };
  if (canSpeak()) add('🔊 Read it to me', 'primary', () => { if (wr.text.trim()) say(wr.text); });
  add('🔍 Check my sentences', 'good', () => { if (wr.text.trim() && wr.loaded) runCheck(); }, !wr.loaded);
  add('🧹 Clear', '', () => { wr.text = ''; wr.result = null; render(); });


  const c = $('#coach');
  c.hidden = false; c.className = 'coach';
  if (wr.failed) c.innerHTML = '<span class="ic">⚠️</span><div>The checker could not load. Check the internet connection and reload the page.</div>';
  else if (!wr.loaded) c.innerHTML = '<span class="ic">⏳</span><div>Getting the checker ready…</div>';
  else if (!wr.result) c.innerHTML = `<span class="ic">📝</span><div>Write your sentence${wr.pic ? ' about the picture' : ''}. Press <b>Read it to me</b> and listen: does it make sense? Then press <b>Check my sentences</b>.</div>`;
  else if (wr.text !== wr.checkedText) c.innerHTML = '<span class="ic">✏️</span><div>You changed your writing. Press <b>Check my sentences</b> again.</div>';
  else {
    const all = wr.result.sentences.flatMap(x => x.problems);
    c.className = 'coach ' + (all.length ? 'think' : 'good');
    const nIdeas = wr.result.sentences.reduce((a, x) => a + x.ideas.filter(i => i.kind !== 'rel').length, 0);
    c.innerHTML = all.length
      ? `<span class="ic">🔎</span><div>I found <b>${wr.result.sentences.length}</b> sentence${plural(wr.result.sentences.length)} and <b>${nIdeas}</b> idea${plural(nIdeas)}. Each part is coloured by its job, as in the Teach tab: <span class="wr-chip c-who" data-lab="">who</span> <span class="wr-chip c-doing" data-lab="">doing</span> <span class="wr-chip c-what" data-lab="">what</span> <span class="wr-chip c-where" data-lab="">where</span>… A <b>▾</b> shows where something is missing. Look at the questions below.</div>`
      : `<span class="ic">🌟</span><div>Each sentence has a who and a doing word, the ideas are joined or separated, and I can't see any punctuation to fix. Now read it aloud one more time: <b>does it make sense?</b></div>`;
  }
  if (wr.choosing && !wr.pic){
    const g = el('div', 'bank-group');
    g.appendChild(el('div', 'bank-q', '<span>Choose a picture to write about</span>'));
    const grid = el('div', 'pic-grid mini-grid');
    TOPICS.forEach(tp => tp.pictures.forEach(p => {
      const b = el('button', 'pic-card', `<img src="${p.img}" alt="" loading="lazy"><div>${esc(p.title)}</div>`);
      b.onclick = () => { wr.choosing = false; topic = tp; startWrite(p); };
      grid.appendChild(b);
    }));
    g.appendChild(grid); bank.appendChild(g);
  }
  if (wr.result && wr.text === wr.checkedText){
    wr.result.sentences.forEach((sen, si) => {
      const card = el('div', 'bank-group wr-card');
      const head = el('div', 'bank-q', `<span>Sentence ${si + 1}</span>`);
      if (canSpeak()){ const rb = el('button', 'btn small', '🔊'); rb.onclick = () => readSentenceText(sen, si); head.appendChild(rb); }
      if (typeof autoTagSentence === 'function'){ const pb = el('button', 'btn small', '📺'); pb.title = 'Show on the board'; pb.style.marginLeft = '6px';
        pb.onclick = () => { const e = writingEntries(sen); if (e.length) window.open('teach/index.html#present=' + encodeURIComponent(JSON.stringify(e)), '_blank'); }; head.appendChild(pb); }
      card.appendChild(head);
      card.appendChild(sentenceStrip(sen, si));
      if (!sen.problems.length) card.appendChild(el('div', 'wr-ok', '✅ I can hear a who and a doing word, and the punctuation looks right. Does it make sense when you read it aloud?'));
      sen.problems.forEach(pr => card.appendChild(problemCard(sen, pr, si)));
      bank.appendChild(card);
    });
    bank.appendChild(el('p', 'note', 'The checker looks for patterns, so it can sometimes be wrong. You decide: read it aloud.'));
  }
}

/* ---------- teacher settings ---------- */
function openSettings(){
  const m = $('#modalBox');
  const seg = (key, opts) => `<div class="seg" data-k="${key}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(settings[key]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  m.innerHTML = `
    <h2>⚙️ Teacher settings</h2>
    <div class="row"><label>Extras allowed (Step 3 and Fix it)</label>${seg('extras', [[1,'1'],[2,'2'],[3,'3']])}</div>
    <div class="row"><label>Features allowed (Free build)</label>${seg('features', [[2,'2'],[3,'3'],[4,'4'],[5,'5']])}</div>
    <div class="row"><label>Read aloud</label>${seg('voice', [[true,'On'],[false,'Off']])}</div>
    <div class="row"><label>Reading speed</label>${seg('rate', [[0.7,'Slow'],[0.85,'Steady'],[1,'Normal']])}</div>
    <div class="row"><label>Say each block when tapped</label>${seg('readCards', [[true,'On'],[false,'Off']])}</div>
    <h3>How it works</h3>
    <ul>
      <li><b>Core first.</b> Children build who + doing (Step 1), then what or where (Step 2). Nothing else is offered until the core is done.</li>
      <li><b>Hear it, judge it.</b> The sentence is read back block by block. The child decides whether it makes sense. If it doesn't, the tool asks them to listen again and points at the block to change. It never says "wrong".</li>
      <li><b>Some doing words need a what</b> ("holds…what?") and some can't take one ("floats"). The word banks know which, so children meet this idea through listening.</li>
      <li><b>Extras last (Step 3).</b> The core locks once it makes sense. Extras (describe, how, when) are capped at the number above. <b>Check the core</b> hides the extras to show the core still stands on its own.</li>
      <li><b>One idea at a time (Steps 4–5).</b> The first idea must make sense and lock before a joining word is offered. Step 4 gives a full stop, <i>and</i>, <i>but</i> or <i>so</i>; Step 5 gives <i>because</i>, <i>when</i> or <i>if</i>. Each joining word shows what it means. The tool checks each idea; the child judges whether the joining word fits.</li>
      <li><b>Fronted adverbials (Step 6).</b> The sentence must make sense first. Then the child puts a when, where or how at the front (an existing where can be moved), and must add the comma themselves.</li>
      <li><b>Relative clauses (Step 7).</b> After the core makes sense, the child adds extra information about the who: <i>who</i> for a person, <i>which</i> for a thing (the tool explains if they pick the other), one more doing block, then two commas or brackets. Check the core hides it again.</li>
      <li><b>Move it.</b> When a sentence at Step 3, 5 or 6 makes sense, <b>Move it</b> shows every place its when / where / how or its because/when/if part can go, adds the comma when it moves to the front, and includes one place it cannot go for contrast. Each position is read aloud. The child can choose the order they want to write.</li>
      <li><b>Free build.</b> The child builds a core sentence that makes sense, then adds any tool in any order: describe, how, when, where, extra information about the who, a second idea, or moving a part. After every change they hear it read back and judge it before the next tool unlocks. The number of features is capped above, because too many features muddle a sentence.</li>
      <li><b>Check my writing.</b> The child types their own sentence. It is read back exactly as written (a run-on is read in one breath, so they can hear it). Each idea is shown in its own colour with its who and doing word, and the tool asks about run-ons, comma splices, a who with no doing word ("The Mars rover, which is a robot."), half sentences, long "and" chains, capital letters and full stops. One-tap fixes change their own text. It is a pattern checker, so it can be wrong: the child still reads it aloud and decides. Nothing typed is stored.</li>
      <li><b>Fix it.</b> Sentences are made from the picture's word cards, so there is always a new one: run-on, comma splice, missing comma after a fronted adverbial, "and… and…" chains, and too many extras.</li>
      <li><b>Steps are by need, not year group.</b> After ${GOAL} sentences at a step the child is told to ask you about moving on. You decide.</li>
    </ul>
    <h3>Setting a child's activity</h3>
    <p>Use <b>🎓 Teacher › Send a child to an activity</b>: choose the activity and pictures, then give the child the link or QR code. Tick <b>Keep them on this activity</b> to hide the menu.</p>
    <p style="font-size:.9rem;color:#666">No pupil information is stored. Settings are saved on this device only. Version ${VERSION}.</p>
    <div style="text-align:right;margin-top:14px"><button class="btn primary" id="closeSet">Done</button></div>`;
  m.querySelectorAll('.seg').forEach(sg => sg.querySelectorAll('button').forEach(b => b.onclick = () => {
    const k = sg.dataset.k, v = b.dataset.v;
    settings[k] = v === 'true' ? true : v === 'false' ? false : Number(v);
    saveSettings(); openSettings(); if (pic && !$('#build').hidden) render();
  }));
  $('#closeSet').onclick = () => { $('#modal').hidden = true; };
  $('#modal').hidden = false;
}

/* ---------- boot ---------- */
$('#ver').textContent = VERSION;
$('#homeLink').onclick = e => { e.preventDefault(); navTo('home'); };   // locked: back to the set activity
document.querySelectorAll('[data-nav]').forEach(b => b.onclick = () => navTo(b.dataset.nav));
window.addEventListener('popstate', () => { $('#modal').hidden = true; routing = true; try { route(); } finally { routing = false; }
fitHeader(); });
$('#teacherBtn').onclick = () => navTo('teacher');
// A device that has opened Teach on the board (the teacher's) keeps a button back to it here.
try { if (localStorage.getItem('wfa_sb_teach_seen') === '1') $('#teachLink').hidden = false; } catch(e) {}
const lockHome = location.pathname + location.search;   // where a locked child goes back to
if (locked){
  document.body.classList.add('locked');
  $('#lockNote').hidden = false;
  $('#unlockLink').onclick = e => { e.preventDefault(); if (confirm('Unlock Sentence Builder so the child can choose any activity?')){ locked = false; document.body.classList.remove('locked'); $('#lockNote').hidden = true; navTo('home'); } };
}
$('#modal').onclick = e => { if (e.target.id === 'modal') $('#modal').hidden = true; };

// Shows the screen the address describes (on load, and when Back / Forward is pressed).
function route(){
  if (window.speechSynthesis) speechSynthesis.cancel();
  const p = new URLSearchParams(location.search);
  if (p.get('target') && typeof sbTarget !== 'undefined') sbTarget = p.get('target');
  const tp = TOPICS.find(x => x.id === p.get('topic')); if (tp) topic = tp;
  const sp = p.get('step'); const st = isNaN(+sp) ? sp : +sp; if (STEPS[st]){ step = st; if (st !== 'F'){ settings.step = st; settings.lastStep = st; } }
  const goKey = p.get('go');
  if (goKey === 'board' && typeof boardRoute === 'function' && boardRoute(p)) return;
  if (goKey && SECTIONS[goKey]){ showHome(goKey); window.scrollTo(0, 0); return; }
  if (SOUND_LISTS[p.get('sounds')]){ startSounds(p.get('sounds')); return; }
  if (p.get('mode') === 'write'){ startWrite(); return; }
  const [tid, pid] = (p.get('pic') || '').split('.');
  const t = TOPICS.find(x => x.id === tid);
  if (t) topic = t;
  const pp = t && t.pictures.find(x => x.id === pid);
  const fix = p.get('fix');
  if (FIXES[fix]){ startFix(fix, pp || null); return; }
  const cp = p.get('complete');
  if (COMPLETE[cp]){ startComplete(cp, pp || null); return; }
  if (pp){ start(pp); return; }
  if (isFree() && !p.get('step')) step = settings.lastStep || 1;
  if (p.get('step')){ showHome(isFree() ? 'free' : 'build'); window.scrollTo(0, 0); return; }
  showHome('menu'); window.scrollTo(0, 0);
}
routing = true; try { route(); } finally { routing = false; }
fitHeader();
