/* Sentence Builder — Picture board (?go=board), a Colourful Semantics activity for the big board and iPads.
 *   A big picture, empty coloured boxes (who orange, doing yellow, what green, where blue) and a tray of
 *   word cards. Children drag a card into the box of its colour (or tap the card, then tap the box).
 *   A card dropped in a box of another colour slides back. A card that doesn't make sense with the
 *   others gets "Does that make sense?" (never "wrong"). The sentence builds underneath in pale grey,
 *   in big print or joined letters, for the child to trace with a finger; Read says it aloud.
 * URL: ?go=board (choose a picture) · ?go=board&pic=space.station · &topic=space · &boxes=who,doing,where
 *   &colours=off: plain white cards in the tray (no colour, icon or label), so children decide which box
 *   each card goes in. The boxes keep their colours; a card takes its box's colour once it is accepted.
 * Widgit pictures on the cards come from the staff-only site (symbols.js); without them the cards show words.
 * Loaded before app.js; uses app.js helpers only inside functions. Nothing about the child is stored.
 */
let bd = null;
const BD_LABEL = {who:'who', doing:'doing', what:'what', where:'where'};
const BD_FONTS = {print:"'WFA Sassoon Infant','Sassoon Infant','Andika',sans-serif",
                  joined:"'WFA Twinkl Cursive','Twinkl Cursive Looped','Playwrite GB J',cursive"};

function bdOn(){
  const b = Array.isArray(settings.boardBoxes) ? settings.boardBoxes : ['who','doing','where'];
  return {what: b.includes('what'), where: b.includes('where')};
}
const bdKinds = on => BOARD_KINDS.filter(k => k === 'who' || k === 'doing' || on[k]);
const bdIs = () => settings.boardIs !== false;
const bdPlain = () => settings.boardPlain === true;   // card colours off
const bdFont = () => settings.boardFont === 'joined' ? 'joined' : 'print';
// Joined letters fall back to a free UK school handwriting font when the school's own isn't installed.
function bdLoadJoined(){
  if (document.getElementById('bdJoinedFont')) return;
  const l = document.createElement('link'); l.id = 'bdJoinedFont'; l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?family=Playwrite+GB+J&display=swap';
  document.head.appendChild(l);
}

/* ---------- choosing a picture ---------- */
function boardHome(){
  const g = $('#boardPics'); if (!g) return;
  g.innerHTML = '';
  topic.pictures.forEach(p => {
    const b = el('button', 'pic-card', `<img src="${p.img}" alt="" loading="lazy"><div>${esc(p.title)}</div>`);
    b.onclick = () => startBoard(p);
    g.appendChild(b);
  });
  $('#boardRandom').onclick = () => startBoard(rnd(topic.pictures));
}
// ?go=board&pic=… opens a picture; &boxes=… sets the boxes. Returns true if it opened a picture.
function boardRoute(p){
  const bx = (p.get('boxes') || '').split(',').filter(k => BOARD_KINDS.includes(k));
  if (bx.length){ settings.boardBoxes = [...new Set(['who','doing', ...bx])]; saveSettings(); }
  const col = p.get('colours');
  if (col === 'off' || col === 'on'){ settings.boardPlain = col === 'off'; saveSettings(); }
  const [tid, pid] = (p.get('pic') || '').split('.');
  const t = TOPICS.find(x => x.id === tid);
  const pp = t && t.pictures.find(x => x.id === pid);
  if (!pp) return false;
  topic = t; startBoard(pp);
  return true;
}

/* ---------- starting a picture ---------- */
function startBoard(p, keepUrl){
  const on = bdOn();
  let made = boardTray(p, on, settings.boardPer || 3);
  // (every picture can make every box at the moment; this is a safety net if one is added that can't)
  if (!made){
    const other = shuffle(topic.pictures).find(x => x !== p && boardTray(x, on));
    if (other){ p = other; made = boardTray(p, on, settings.boardPer || 3); }
  }
  if (!made) return;
  mode = 'board'; pic = p;
  if (window.speechSynthesis) speechSynthesis.cancel();
  const items = [];
  bdKinds(on).forEach(k => made.tray[k].forEach(card => items.push({uid:items.length, kind:k, card})));
  bd = {pic:p, on, target:made.target, items:shuffle(items), placed:{}, sel:null, coach:null, coachKind:null, problem:null};
  $('#home').hidden = true; $('#build').hidden = true; $('#board').hidden = false;
  setCrumbs('<b>🖼️ Picture board</b>', p.title);
  if (!keepUrl) go(`?go=board&pic=${topic.id}.${p.id}`);
  if (bdFont() === 'joined') bdLoadJoined();
  if (SYM.state === 'idle') symLoad();
  bdBuild();
  window.scrollTo(0, 0);
}
symOnChange(() => { if (mode === 'board' && bd) renderBoard(); });

// The screen's frame (built once per picture; renderBoard fills it)
function bdBuild(){
  const b = $('#board');
  b.innerHTML = `
    <div class="bd-top">
      <div class="bd-pic"><img id="bdPic" src="${bd.pic.img}" alt="${esc(bd.pic.title)}"></div>
      <div class="bd-side">
        <div class="bd-boxes" id="bdBoxes"></div>
        <div class="bd-btns">
          <button class="btn primary" id="bdRead">🔊 Read it to me</button>
          <button class="btn" id="bdClear">🧽 Clear my tracing</button>
          <button class="btn" id="bdReset">↩️ Start again</button>
          <button class="btn" id="bdNext">🔀 New picture</button>
          <button class="btn" id="bdHome">🏠 Home</button>
        </div>
        <div class="coach" id="bdCoach" aria-live="polite"></div>
      </div>
    </div>
    <div class="bd-tray" id="bdTray"></div>
    <div class="bd-sent-wrap" id="bdSentWrap">
      <div class="bd-sent" id="bdSent"></div>
      <canvas id="bdTrace" aria-label="Trace the sentence with your finger"></canvas>
    </div>`;
  $('#bdRead').onclick = bdRead;
  $('#bdClear').onclick = bdClearTrace;
  $('#bdReset').onclick = () => { bd.placed = {}; bd.sel = null; bd.coach = null; bd.problem = null; renderBoard(); };
  $('#bdNext').onclick = () => { const ps = topic.pictures.filter(x => x !== bd.pic); startBoard(ps.length ? rnd(ps) : bd.pic); };
  $('#bdHome').onclick = () => navTo('home');
  bdTraceSetup();
  renderBoard();
}

/* ---------- drawing ---------- */
function bdCardText(it){
  if (it.kind === 'who') return np(it.card);
  if (it.kind === 'doing') return boardDoingText(it.card, bdIs());
  return it.card.t;
}
function bdCardHtml(it){
  const text = bdCardText(it);
  const s = symForCard(it.kind, text);
  const img = s ? `<span class="bd-sym"><img src="${esc(symUrl(s))}" alt="" draggable="false" onerror="this.parentNode.remove()"></span>` : '';
  return `${img}<span class="bd-w">${esc(text)}</span>`;
}
// Card colours off: a card in the tray is plain, with nothing (class, label) that says which box it goes in.
// Once a box has accepted it, it takes that box's colour.
function bdCardEl(it, where){
  const plain = bdPlain() && where === 'tray';
  const c = el('button', `bd-card ${plain ? 'plain' : 'c-' + it.kind}${bd.sel === it.uid ? ' sel' : ''}`, bdCardHtml(it));
  c.type = 'button'; c.dataset.uid = it.uid; c.dataset.where = where;
  c.setAttribute('aria-label', plain ? `Card: ${bdCardText(it)}` : `${BD_LABEL[it.kind]} card: ${bdCardText(it)}`);
  c.addEventListener('pointerdown', bdDown);
  return c;
}
const bdItem = uid => bd.items.find(i => i.uid === uid);
const bdPlacedCards = () => { const o = {}; Object.entries(bd.placed).forEach(([k, uid]) => { o[k] = bdItem(uid).card; }); return o; };
const bdComplete = () => bdKinds(bd.on).every(k => bd.placed[k] != null);

function renderBoard(){
  if (!bd || !$('#bdBoxes')) return;
  const kinds = bdKinds(bd.on);
  // boxes
  const bx = $('#bdBoxes'); bx.innerHTML = ''; bx.style.setProperty('--n', kinds.length);
  kinds.forEach(k => {
    const box = el('div', `bd-box b-${k}${bd.problem === k ? ' think' : ''}${bd.sel != null && (bdPlain() || bdItem(bd.sel).kind === k) ? ' ready' : ''}`);
    box.dataset.kind = k;
    box.innerHTML = `<div class="bd-lab">${icon(CAT[k].icon)}<span>${BD_LABEL[k]}</span></div>`;
    const zone = el('div', 'bd-zone');
    if (bd.placed[k] != null) zone.appendChild(bdCardEl(bdItem(bd.placed[k]), 'box'));
    box.appendChild(zone);
    box.onclick = e => { if (e.target.closest('.bd-card')) return; if (bd.sel != null) bdDrop(bd.sel, k, null); };
    bx.appendChild(box);
  });
  // tray (cards not in a box), mixed colours (or all plain)
  const tr = $('#bdTray'); tr.innerHTML = '';
  tr.classList.toggle('plain', bdPlain());
  const placedIds = new Set(Object.values(bd.placed));
  bd.items.forEach(it => {
    if (placedIds.has(it.uid)) { tr.appendChild(el('span', 'bd-card bd-gap')); return; }
    tr.appendChild(bdCardEl(it, 'tray'));
  });
  // the sentence
  const st = boardState(bdPlacedCards(), bdIs());
  const tk = parts(st, {core:true});
  const done = bdComplete() && !bd.problem;
  const sent = $('#bdSent');
  sent.style.fontFamily = BD_FONTS[bdFont()];
  sent.classList.toggle('joined', bdFont() === 'joined');
  if (!tk.length) sent.innerHTML = '<span class="bd-empty">The sentence will grow here.</span>';
  else {
    if (done) tk.push({kind:'stop', t:'.'});
    const {text, ranges} = textOf(tk);
    sent.innerHTML = ranges.map(([a, b, i]) => {
      const k = tk[i].kind === 'aux' ? 'doing' : tk[i].kind;
      return `<span class="u-${k}">${esc(text.slice(a, b))}</span>`;
    }).join(' ').replace(/ <span class="u-stop">/, '<span class="u-stop">');
  }
  const key = sent.textContent + '|' + bdFont();
  if (key !== bd.traceKey){ bd.traceKey = key; bdClearTrace(); }
  bdSizeTrace();
  // coach
  const co = $('#bdCoach');
  let msg = bd.coach, kind = bd.coachKind;
  if (!msg){
    if (done){ msg = 'You made a sentence! Trace it with your finger, then press <b>Read it to me</b>.'; kind = 'good'; }
    else msg = bdPlain() ? 'Drag each card into the box where it makes sense. Or tap a card, then tap a box.'
                         : 'Drag each card into the box of the same colour. Or tap a card, then tap its box.';
  }
  co.className = 'coach' + (kind ? ' ' + kind : '');
  co.innerHTML = `<span class="ic">${kind === 'good' ? '🌟' : kind === 'think' ? '🤔' : '👉'}</span><span>${msg}</span>`;
}

/* ---------- dragging (pointer events: mouse, pen and touch) ---------- */
let bdDrag = null;
function bdDown(e){
  if (e.button > 0) return;
  const c = e.currentTarget;
  bdDrag = {uid:+c.dataset.uid, from:c.dataset.where, src:c, x0:e.clientX, y0:e.clientY, ghost:null, id:e.pointerId};
  try { c.setPointerCapture(e.pointerId); } catch(err) {}
  c.addEventListener('pointermove', bdMove);
  c.addEventListener('pointerup', bdUp);
  c.addEventListener('pointercancel', bdCancel);
}
function bdMove(e){
  const d = bdDrag; if (!d || e.pointerId !== d.id) return;
  if (!d.ghost){
    if (Math.hypot(e.clientX - d.x0, e.clientY - d.y0) < 8) return;
    const r = d.src.getBoundingClientRect();
    d.dx = d.x0 - r.left; d.dy = d.y0 - r.top; d.rect = r;
    d.ghost = d.src.cloneNode(true); d.ghost.classList.add('bd-ghost');
    d.ghost.style.width = r.width + 'px'; d.ghost.style.height = r.height + 'px';
    document.body.appendChild(d.ghost);
    d.src.classList.add('lifted');
    bd.sel = null;
    document.querySelectorAll('.bd-box').forEach(b => b.classList.toggle('ready', bdPlain() || b.dataset.kind === bdItem(d.uid).kind));
  }
  e.preventDefault();
  d.ghost.style.left = (e.clientX - d.dx) + 'px'; d.ghost.style.top = (e.clientY - d.dy) + 'px';
  const box = bdBoxAt(e.clientX, e.clientY);
  document.querySelectorAll('.bd-box').forEach(b => b.classList.toggle('over', b === box));
  // near the top or bottom of the screen: keep scrolling (even with the finger still), so a box off the screen can be reached
  d.cx = e.clientX; d.cy = e.clientY;
  if (!d.timer) d.timer = setInterval(() => {
    const step = d.cy < 220 ? -16 : d.cy > innerHeight - 70 ? 16 : 0;
    if (!step) return;
    const y = scrollY; window.scrollBy(0, step);
    if (scrollY !== y){ const b = bdBoxAt(d.cx, d.cy); document.querySelectorAll('.bd-box').forEach(x => x.classList.toggle('over', x === b)); }
  }, 20);
}
function bdBoxAt(x, y){ const n = document.elementFromPoint(x, y); return n && n.closest('.bd-box'); }
function bdEnd(){
  const d = bdDrag; if (!d) return null;
  d.src.removeEventListener('pointermove', bdMove); d.src.removeEventListener('pointerup', bdUp); d.src.removeEventListener('pointercancel', bdCancel);
  clearInterval(d.timer);
  bdDrag = null; return d;
}
function bdUp(e){
  const d = bdEnd(); if (!d) return;
  if (!d.ghost) return bdTap(d.uid, d.from);
  const box = bdBoxAt(e.clientX, e.clientY);
  if (box) bdDrop(d.uid, box.dataset.kind, d);
  else bdSlideBack(d, () => { if (d.from === 'box') bdBackToTray(d.uid); else renderBoard(); });
}
function bdCancel(){ const d = bdEnd(); if (d && d.ghost) bdSlideBack(d, renderBoard); }
function bdSlideBack(d, after){
  const g = d.ghost;
  g.style.transition = 'left .35s ease, top .35s ease';
  const r = d.src.isConnected ? d.src.getBoundingClientRect() : d.rect;
  g.style.left = r.left + 'px'; g.style.top = r.top + 'px';
  setTimeout(() => { g.remove(); d.src.classList.remove('lifted'); after && after(); }, 360);
}

/* ---------- tap, tap ---------- */
function bdTap(uid, from){
  if (from === 'box') return bdBackToTray(uid);
  bd.sel = bd.sel === uid ? null : uid;
  if (bd.sel != null){
    const it = bdItem(uid);
    bd.coach = bdPlain() ? 'Now tap the box where it makes sense.' : `Now tap the <b>${BD_LABEL[it.kind]}</b> box.`; bd.coachKind = null;
    if (settings.readCards && canSpeak()) say(bdCardText(it));
  } else bd.coach = null;
  renderBoard();
}
function bdBackToTray(uid){
  Object.keys(bd.placed).forEach(k => { if (bd.placed[k] === uid) delete bd.placed[k]; });
  bd.sel = null; bdCheck();
  renderBoard();
}

/* ---------- dropping ---------- */
function bdDrop(uid, kind, d){
  const it = bdItem(uid);
  if (it.kind !== kind){
    // the wrong colour: the card slides back to where it came from
    bd.sel = null;
    // (card colours off: never say which box is right, so the child still decides)
    bd.coach = bdPlain() ? `Does that make sense in the <b>${BD_LABEL[kind]}</b> box? Try another box.` : `That is a <b>${BD_LABEL[it.kind]}</b> card. It goes in the ${{who:'orange', doing:'yellow', what:'green', where:'blue'}[it.kind]} <b>${BD_LABEL[it.kind]}</b> box.`;
    bd.coachKind = 'think';
    const shake = () => { renderBoard(); const b = document.querySelector(`.bd-box[data-kind="${kind}"]`); if (b){ b.classList.add('nope'); setTimeout(() => b.classList.remove('nope'), 500); } };
    if (d) bdSlideBack(d, shake); else shake();
    return;
  }
  if (d){ d.ghost.remove(); d.src.classList.remove('lifted'); }
  Object.keys(bd.placed).forEach(k => { if (bd.placed[k] === uid) delete bd.placed[k]; });
  bd.placed[kind] = uid;          // a card already in the box goes back to the tray
  bd.sel = null;
  if (settings.readCards && canSpeak()) say(bdCardText(it));
  bdCheck();
  renderBoard();
}
// The engine's sense check, in the board's words ("card", not "block"). Never says "wrong".
function bdCheck(){
  bd.coach = null; bd.coachKind = null; bd.problem = null;
  const st = boardState(bdPlacedCards(), bdIs());
  const res = check(st, 'core', 2);
  if (!res) return;
  if (res.slot === 'what' && !st.what) return;   // "needs a what": the green box is still empty
  if (!bd.placed[res.slot] && res.slot !== 'doing') return;
  bd.problem = res.slot;
  bd.coach = res.msg.replace(/\bblocks?\b/g, m => m === 'blocks' ? 'cards' : 'card')
    .replace(/Add a what card\./, 'Put a card in the green what box.');
  bd.coachKind = 'think';
}

/* ---------- read aloud ---------- */
function bdRead(){
  const st = boardState(bdPlacedCards(), bdIs());
  const tk = parts(st, {core:true});
  if (!tk.length){ bd.coach = 'Put some cards in the boxes first.'; bd.coachKind = null; return renderBoard(); }
  if (!canSpeak()){ bd.coach = 'Reading aloud is turned off. A teacher can turn it on in 🎓 Teacher, Settings.'; bd.coachKind = null; return renderBoard(); }
  if (bdComplete()) tk.push({kind:'stop', t:'.'});
  const {text, ranges} = textOf(tk);
  const spans = [...document.querySelectorAll('#bdSent span[class^="u-"]')];
  const light = i => spans.forEach((s, n) => s.classList.toggle('speaking', n === i));
  say(text, ci => { const r = ranges.findIndex(r => ci >= r[0] && ci < r[1]); if (r >= 0) light(r); }, () => light(-1));
}

/* ---------- tracing ---------- */
function bdTraceSetup(){
  const cv = $('#bdTrace'); const ctx = cv.getContext('2d');
  let drawing = null;
  const pt = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.addEventListener('pointerdown', e => {
    drawing = e.pointerId; try { cv.setPointerCapture(e.pointerId); } catch(err) {}
    const [x, y] = pt(e); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + .1, y + .1); ctx.stroke();
    cv.dataset.inked = '1'; e.preventDefault();
  });
  cv.addEventListener('pointermove', e => { if (drawing !== e.pointerId) return; const [x, y] = pt(e); ctx.lineTo(x, y); ctx.stroke(); e.preventDefault(); });
  const stop = e => { if (drawing === e.pointerId) drawing = null; };
  cv.addEventListener('pointerup', stop); cv.addEventListener('pointercancel', stop);
  if (window.ResizeObserver){ new ResizeObserver(bdSizeTrace).observe($('#bdSentWrap')); }
}
function bdPen(ctx){
  const w = parseFloat(getComputedStyle($('#bdSent')).fontSize) || 60;
  ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = '#1b3a8f'; ctx.lineWidth = Math.max(5, w / 9);
}
function bdSizeTrace(){
  const cv = $('#bdTrace'), wrap = $('#bdSentWrap'); if (!cv || !wrap) return;
  const dpr = window.devicePixelRatio || 1, w = wrap.clientWidth, h = wrap.clientHeight;
  if (cv.width === Math.round(w * dpr) && cv.height === Math.round(h * dpr)) return;
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);   // (resizing clears the tracing)
  cv.style.width = w + 'px'; cv.style.height = h + 'px';
  const ctx = cv.getContext('2d'); ctx.setTransform(dpr, 0, 0, dpr, 0, 0); bdPen(ctx);
  cv.dataset.inked = '';
}
function bdClearTrace(){
  const cv = $('#bdTrace'); if (!cv) return;
  const ctx = cv.getContext('2d');
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height); ctx.restore();
  bdPen(ctx); cv.dataset.inked = '';
}

/* ---------- for the adult (buttons in the bar under the header; hidden when a child is locked to the board) ---------- */
function bdSheet(){
  const boxes = bdKinds(bd.on).join(',');
  window.open(`print.html?kind=board&pics=${topic.id}.${bd.pic.id}&boxes=${boxes}&is=${bdIs() ? 1 : 0}&colours=${bdPlain() ? 'off' : 'on'}`, '_blank', 'noopener');
}
function bdOptions(){
  const b = new Set(bdKinds(bdOn()));
  const seg = (key, opts, cur) => `<div class="seg" data-k="${key}">${opts.map(([v, t]) => `<button type="button" data-v="${v}" class="${String(v) === String(cur) ? 'on' : ''}">${t}</button>`).join('')}</div>`;
  openModal(`<h2>⚙️ Boxes and letters</h2>
    <div class="bd-opts">
      <div class="row"><label>Boxes</label><div class="bd-tog">
        <label class="t-check"><input type="checkbox" checked disabled> <span class="t-key c-who">who</span></label>
        <label class="t-check"><input type="checkbox" checked disabled> <span class="t-key c-doing">doing</span></label>
        <label class="t-check"><input type="checkbox" id="bdoWhat" ${b.has('what') ? 'checked' : ''}> <span class="t-key c-what">what</span></label>
        <label class="t-check"><input type="checkbox" id="bdoWhere" ${b.has('where') ? 'checked' : ''}> <span class="t-key c-where">where</span></label>
      </div></div>
      <div class="row"><label>Card colours</label>${seg('boardPlain', [[false, 'On: each card has its box colour'], [true, 'Off: plain white cards, children decide']], bdPlain())}</div>
      <div class="row"><label>Doing words</label>${seg('boardIs', [[true, 'is jumping'], [false, 'jumps']], bdIs())}</div>
      <div class="row"><label>Letters</label>${seg('boardFont', [['print', 'Print (Sassoon)'], ['joined', 'Joined (cursive)']], bdFont())}</div>
      <div class="row"><label>Cards for each box</label>${seg('boardPer', [[2, '2'], [3, '3'], [4, '4']], settings.boardPer || 3)}</div>
      <p class="note">Saved on this device. Who and doing are always on. Changing the boxes or the number of cards starts the picture again. Card colours off: the cards are plain white, so children work out which box each card goes in. A card takes its box colour once it is in the right box.</p>
    </div>`);
  document.querySelectorAll('.bd-opts .seg').forEach(sg => sg.querySelectorAll('button').forEach(btn => btn.onclick = () => {
    const k = sg.dataset.k, v = btn.dataset.v;
    settings[k] = k === 'boardIs' || k === 'boardPlain' ? v === 'true' : k === 'boardPer' ? +v : v;
    sg.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === btn));
    saveSettings();
    if (k === 'boardFont' && v === 'joined') bdLoadJoined();
    if (k === 'boardPer') startBoard(bd.pic, true); else renderBoard();
  }));
  const tog = () => {
    settings.boardBoxes = ['who', 'doing', ...($('#bdoWhat').checked ? ['what'] : []), ...($('#bdoWhere').checked ? ['where'] : [])];
    saveSettings(); startBoard(bd.pic, true);
  };
  $('#bdoWhat').onchange = tog; $('#bdoWhere').onchange = tog;
}
