/* Sentence Builder — shared sentence engine (used by the app and the printables page).
 * Pure functions only: building sentence parts, turning them into text, the sense check and
 * the random sentence maker for Fix it. No DOM, no state.
 */

const JOINS = {
  stop:    {t:'.',       kind:'stop',   help:'two separate sentences'},
  and:     {t:'and',     kind:'coord',  help:'adds another idea'},
  but:     {t:'but',     kind:'coord',  help:'something different or surprising'},
  so:      {t:'so',      kind:'coord',  help:'what happens because of the first idea'},
  because: {t:'because', kind:'subord', help:'gives the reason'},
  when:    {t:'when',    kind:'subord', help:'tells you the time it happens'},
  if:      {t:'if',      kind:'subord', help:'it only happens if…'},
  or:      {t:'or',      kind:'coord',  help:'another choice'},
  while:   {t:'while',   kind:'subord', help:'both happen at the same time'},
  although:{t:'although',kind:'subord', help:'one is surprising, given the other'},
  after:   {t:'after',   kind:'subord', help:'this happens first, then the other'},
  before:  {t:'before',  kind:'subord', help:'the other happens first'},
  until:   {t:'until',   kind:'subord', help:'keeps going up to that moment'},
  as:      {t:'as',      kind:'subord', help:'at the same moment'}
};
// joining words in the order children meet them
const COORD_JOINS = ['and','but','so','or'];
const SUBORD_JOINS = ['because','when','while','as','if','although','after','before','until'];

const esc = t => String(t).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const cap = t => t ? t[0].toUpperCase() + t.slice(1) : t;
const rnd = a => a[Math.floor(Math.random() * a.length)];
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--){ const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const blank = () => ({who:null, doing:null, what:null, where:null, describe:null, how:null, when:null, stop:false});
const fits = (card, key, val) => !card[key] || !val || card[key].includes(val.id);

// "the astronaut", or just "King Henry" for a name with no "the".
const np = w => w.det ? `${w.det} ${w.t}` : w.t;
function whoPhrase(st){
  if (!st.who) return 'they';
  if (st.describe && st.who.det) return `${st.who.det} ${st.describe.t} ${st.who.t}`;
  return np(st.who);
}

/* ---------- being / having words (is, was, has, had, will) ---------- */
// Word cards hold the present tense ("fights", "picks up"). These turn it into the form that
// follows a being/having word: is/was + -ing, has/had + past participle, will + base.
const AUX_WORDS = ['is','was','has','had','will'];
const PARTICIPLE = (() => {
  const m = {};
  ('be:been have:had do:done go:gone see:seen eat:eaten fall:fallen fly:flown swim:swum run:run sit:sat stand:stood hold:held '+
   'find:found make:made take:taken give:given write:written ride:ridden drive:driven throw:thrown blow:blown grow:grown '+
   'know:known draw:drawn break:broken speak:spoken wake:woken freeze:frozen choose:chosen steal:stolen sing:sung ring:rung '+
   'drink:drunk begin:begun sink:sunk shrink:shrunk swing:swung sting:stung stick:stuck dig:dug spin:spun win:won catch:caught '+
   'teach:taught bring:brought buy:bought think:thought fight:fought seek:sought keep:kept sleep:slept sweep:swept weep:wept '+
   'feel:felt leave:left meet:met feed:fed lead:led read:read bleed:bled say:said pay:paid lay:laid tell:told sell:sold '+
   'hear:heard light:lit shine:shone shoot:shot lose:lost send:sent spend:spent build:built bend:bent lend:lent cut:cut hit:hit '+
   'put:put set:set let:let shut:shut hurt:hurt cost:cost burst:burst spread:spread split:split quit:quit come:come '+
   'become:become get:got forget:forgotten hide:hidden bite:bitten strike:struck wear:worn tear:torn beat:beaten mean:meant '+
   'deal:dealt kneel:knelt creep:crept leap:leapt slide:slid cling:clung fling:flung hang:hung rise:risen arise:arisen '+
   'shake:shaken forgive:forgiven lie:lain mow:mown sew:sewn sow:sown show:shown swell:swollen grind:ground wind:wound '+
   'bind:bound sweat:sweated weave:woven tread:trodden').split(' ').forEach(x => { const [a, b] = x.split(':'); m[a] = b; });
  return m;
})();
const IRREG_BASE = {has:'have', does:'do', goes:'go', is:'be'};
function verbBase(w){
  if (IRREG_BASE[w]) return IRREG_BASE[w];
  if (/ies$/.test(w) && w.length > 4) return w.slice(0, -3) + 'y';
  if (/(ches|shes|sses|xes|zzes|oes)$/.test(w)) return w.slice(0, -2);
  if (/s$/.test(w) && !/ss$/.test(w)) return w.slice(0, -1);
  return w;
}
const DOUBLE_LAST = new Set('begin forget admit permit refer prefer occur regret upset control patrol compel rebel propel equip kidnap worship unwrap unzip unpin unplug rerun'.split(' '));
// run -> running, sit -> sitting, begin -> beginning; British travel -> travelling
// British l-doubling after two vowel letters: dial -> dialling, fuel -> fuelling
const DOUBLE_L = new Set('dial fuel duel'.split(' '));
const cvc1 = b => /^[^aeiou]*[aeiou][bdgklmnprtvz]$/.test(b) && !/(w|x|y)$/.test(b);
const cvc = b => DOUBLE_LAST.has(b) || DOUBLE_L.has(b) || cvc1(b) || /[^aeiou][aeiou]l$/.test(b) && b.length > 4;
function ingForm(b){
  if (b === 'be') return 'being';
  if (/ie$/.test(b)) return b.slice(0, -2) + 'ying';
  if (/[^eoy]e$/.test(b)) return b.slice(0, -1) + 'ing';
  if (cvc(b)) return b + b.slice(-1) + 'ing';
  return b + 'ing';
}
function participle(b){
  if (PARTICIPLE[b]) return PARTICIPLE[b];
  if (/e$/.test(b)) return b + 'd';
  if (/[^aeiou]y$/.test(b)) return b.slice(0, -1) + 'ied';
  if (cvc(b)) return b + b.slice(-1) + 'ed';
  return b + 'ed';
}
// "picks up" + "was" -> "picking up"
function doingWith(t, aux){
  if (!aux) return t;
  const [head, ...rest] = t.split(' ');
  // "does not dissolve" -> "is not dissolving", "has not dissolved", "will not dissolve"
  if ((head === 'does' || head === 'do') && rest[0] === 'not' && rest.length > 1) return ['not', doingWith(rest.slice(1).join(' '), aux)].join(' ');
  const b = verbBase(head);
  const f = (aux === 'is' || aux === 'was') ? ingForm(b) : (aux === 'has' || aux === 'had') ? participle(b) : b;
  return [f, ...rest].join(' ');
}

// Core + extras in order: The [describe] who doing what [how] where [when]
function parts(st, opts = {}){
  const hideExtras = opts.core;
  const out = [];
  if (st.who){
    const ds = st.describes || (st.describe ? [st.describe] : []);
    if (ds.length && !hideExtras && st.who.det){
      out.push({kind:'lit', t:st.who.det});
      ds.forEach(d => out.push({kind:'describe', card:d, t:d.t}));
      out.push({kind:'who', card:st.who, t:st.who.t});
    } else out.push({kind:'who', card:st.who, t:np(st.who)});
  }
  if (st.doing){
    if (st.aux) out.push({kind:'aux', t:st.aux});
    out.push({kind:'doing', card:st.doing, t:doingWith(st.doing.t, st.aux)});
  }
  if (st.what) out.push({kind:'what', card:st.what, t:st.what.t});
  if (!hideExtras) (st.hows || (st.how ? [st.how] : [])).forEach(h => out.push({kind:'how', card:h, t:h.t}));
  if (st.where) out.push({kind:'where', card:st.where, t:st.where.t});
  if (st.when && !hideExtras) out.push({kind:'when', card:st.when, t:st.when.t});
  return out;
}

// Tokens -> text. '.' ',' ')' attach to the word before; '(' attaches to the word after; the
// word after a full stop gets a capital letter. Returns text + each token's char range.
function textOf(tokens){
  let text = '', ranges = [], capNext = true, glueNext = false;
  tokens.forEach((tk, i) => {
    let t = tk.t;
    const left = t === '.' || t === ',' || t === ')';
    const isWord = !left && t !== '(';
    if (isWord && capNext) t = cap(t);
    if (text && !left && !glueNext) text += ' ';
    ranges.push([text.length, text.length + t.length, i]);
    text += t;
    glueNext = t === '(';
    if (isWord || t === '.') capNext = t === '.';
  });
  return {text, ranges};
}

// The sense check. Returns the first problem as {slot, msg}, or null. Never says "wrong": it
// asks the child to listen again and points at the block to change. stp = the child's step.
function check(st, scope, stp){
  const who = st.who;
  // quote the doing word as the child built it ("is splashing", not "splashes")
  const doing = st.doing ? {...st.doing, t:(st.aux ? st.aux + ' ' : '') + doingWith(st.doing.t, st.aux)} : null;
  const listen = t => `Listen again: <q>${esc(t)}</q>.`;
  if (doing && !fits(st.doing, 'who', who))
    return {slot:'doing', msg:`${listen(cap(whoPhrase(st)) + ' ' + doing.t)} Does that make sense? Try a different <b>doing</b> block.`};
  if (doing && st.doing.needs === 'what' && !st.what){
    if (stp === 1) return {slot:'doing', msg:`<q>${esc(cap(whoPhrase(st)))} ${esc(doing.t)}…</q> ${esc(doing.t)} what? This doing word needs a <b>what</b> after it. Try a doing word that makes sense on its own.`};
    return {slot:'what', msg:`<q>${esc(cap(whoPhrase(st)))} ${esc(doing.t)}…</q> ${esc(doing.t)} what? This doing word needs a <b>what</b>. Add a what block.`};
  }
  if (doing && st.doing.needs === 'none' && st.what)
    return {slot:'what', msg:`${listen(doing.t + ' ' + st.what.t)} Does that go together? Take the <b>what</b> away, or try a different doing block.`};
  if (st.what && (!fits(st.what, 'doing', st.doing) || !fits(st.what, 'who', who)))
    return {slot:'what', msg:`${listen(cap(whoPhrase(st)) + ' ' + doing.t + ' ' + st.what.t)} Does that go together? Try a different <b>what</b> block.`};
  if (st.where && (!fits(st.where, 'who', who) || !fits(st.where, 'doing', st.doing)))
    return {slot:'where', msg:`${listen(cap(whoPhrase(st)) + ' ' + doing.t + ' ' + st.where.t)} Does that make sense? Try a different <b>where</b> block.`};
  if (scope === 'all'){
    if (st.describe && !fits(st.describe, 'who', who))
      return {slot:'describe', msg:`${listen(cap(whoPhrase(st)))} Does that word describe it? Try a different <b>describe</b> block.`};
    // how words are not checked: "meanders steadily" is fine even if the card only listed "flows"; the child judges by ear
  }
  return null;
}

// Does a fronted adverbial card fit the core sentence?
function frontFits(st, f){
  if (!f || f.cat === 'how') return true;          // how words are judged by ear (see check())
  return fits(f.card, 'who', st.who) && fits(f.card, 'doing', st.doing);
}

/* ---------- random sentences for Fix it and the printables ---------- */

// A random clause from the picture's word bank that passes the sense check.
function genClause(p, avoidWho){
  for (let n = 0; n < 200; n++){
    const st = blank();
    const whos = p.who.filter(w => !avoidWho || !avoidWho.includes(w.id));
    st.who = rnd(whos.length ? whos : p.who);
    const doings = p.doing.filter(d => fits(d, 'who', st.who));
    if (!doings.length) continue;
    st.doing = rnd(doings);
    const whats = p.what.filter(w => fits(w, 'doing', st.doing) && fits(w, 'who', st.who));
    const wheres = p.where.filter(w => fits(w, 'who', st.who) && fits(w, 'doing', st.doing));
    if (st.doing.needs === 'what'){ if (!whats.length) continue; st.what = rnd(whats); }
    else if (st.doing.needs !== 'none' && whats.length && Math.random() < .5) st.what = rnd(whats);
    if (!st.what && wheres.length && Math.random() < .6) st.where = rnd(wheres);
    if (check(st, 'core', 2)) continue;
    return st;
  }
  return null;
}

// A core clause stuffed with extras: two describes, two hows (where the bank allows) and a when.
function overloaded(p, limit){
  for (let n = 0; n < 200; n++){
    const st = genClause(p);
    if (!st.who.det) continue;
    const ds = shuffle(p.describe.filter(d => fits(d, 'who', st.who))).slice(0, 2);
    const hs = shuffle(p.how.filter(h => fits(h, 'doing', st.doing) && fits(h, 'who', st.who))).slice(0, 2);
    const total = ds.length + hs.length + 1;
    if (total < limit + 2 || (ds.length < 2 && hs.length < 2)) continue;
    st.describes = ds; st.hows = hs; st.when = rnd(p.when);
    return st;
  }
  return genClause(p);
}
const xCount = st => (st.describes || []).length + (st.hows || []).length + (st.when ? 1 : 0);

// A clause plus a fronted adverbial that fits it: {clause, front:{cat, card}}.
function genFronted(p){
  for (let n = 0; n < 200; n++){
    const st = genClause(p);
    const opts = [
      ...p.when.map(card => ({cat:'when', card})),
      ...p.how.filter(h => fits(h, 'doing', st.doing) && fits(h, 'who', st.who)).map(card => ({cat:'how', card}))
    ];
    if (st.where){ opts.push({cat:'where', card:st.where}); }
    const f = rnd(opts);
    if (!f) continue;
    if (f.cat === 'where') st.where = null;
    return {clause:st, front:f};
  }
  return null;
}

// Word tiles for one clause: [{t, clause}] — multi-word blocks split into single words.
function wordTiles(st, clause){
  const out = [];
  parts(st).forEach(p => p.t.split(' ').forEach(w => out.push({t:w, clause})));
  return out;
}

/* ---------- incomplete sentences (Complete it) ----------
 * A fragment is a sentence with a part taken away, the way children often write them:
 *   who   "Floats in the space station."        no who
 *   doing "The astronaut by the window."         no doing word
 *   what  "The astronaut holds."                 the doing word needs a what
 *   idea  "In the space station."                only a where: no who and no doing
 *   join  "Because the rocket blasts off."       a joining idea on its own, no main idea
 * Returns {miss, clause} (+ join for 'join'). The clause keeps every part, so the missing one
 * is known and a complete version can be shown. A 'join' fragment's main idea is left as "…":
 * a random main idea rarely gives a sensible reason ("The candle shines because…").
 */
function genFragment(p, kinds){
  for (let n = 0; n < 300; n++){
    const miss = rnd(kinds || ['who','doing','what']);
    if (miss === 'join'){
      const sub = genClause(p);
      if (!sub) continue;
      return {miss, clause:sub, join:rnd(['because','because','when','if'])};
    }
    const st = genClause(p);
    if (!st) continue;
    if (miss === 'what' && !(st.doing.needs === 'what' && st.what)) continue;
    if (miss === 'doing' || miss === 'idea'){
      if (st.doing.needs === 'what') continue;
      st.what = null;
      if (!st.where){
        const ws = p.where.filter(w => fits(w, 'who', st.who) && fits(w, 'doing', st.doing));
        if (!ws.length) continue;
        st.where = rnd(ws);
      }
      if (check(st, 'core', 2)) continue;
    }
    return {miss, clause:st};
  }
  return null;
}
// What the child sees: the fragment's parts, with the missing ones left out.
function fragParts(f){
  if (f.miss === 'idea') return parts(f.clause).filter(x => x.kind === 'where');
  if (f.miss === 'join') return [{kind:'join', t:f.join}, ...parts(f.clause)];
  return parts(f.clause).filter(x => x.kind !== f.miss);
}
// One complete sentence the fragment could become.
function fragFixed(f){
  if (f.miss === 'join') return [{kind:'lit', t:'…'}, {kind:'join', t:f.join}, ...parts(f.clause)];
  return parts(f.clause);
}
const FRAG_WHY = {
  who:'There is no who.',
  doing:'There is no doing word.',
  what:'The doing word needs a what.',
  idea:'It only tells you where. There is no who and no doing word.',
  join:'A joining idea cannot stand on its own. It needs a main idea.'
};

/* ---------- what counts as making sense ----------
 * The word cards record who does what IN THE PICTURE. Taken strictly, that rejects good sentences
 * ("The dog is splashing in a puddle" when only the girl's card says "splashes"). So, once, at load:
 *   - a person can do / have / be anywhere any other person in the picture can;
 *   - an animal can do people's (and other animals') physical actions, and be in their places;
 *   - things stay strict ("The rocket waves" is still flagged), and so do animal-only actions for
 *     people ("The girl barks").
 */
const ANIMAL_RE = /\b(dog|puppy|cat|kitten|fox|owl|horse|pony|cow|calf|pig|hen|chicken|crab|seagull|gull|parrot|squirrel|mammoth|dragon|snail|ladybird|worm|butterfly|bee|bird|robin|eagle|goat|sheep|lamb|deer|stag|wolf|bear|seal|turtle|tortoise|fish|shoal|frog|froglet|tadpole|toad|hedgehog|monkey|toucan|sloth|jaguar|macaw|elephant|giraffe|zebra|camel|donkey|ox|buffalo|iguana|finch|penguin|swan|heron|duck|mouse|rabbit|beetle|spider|dinosaur|triceratops|pterosaur|octopus|starfish|bison|buzzard|terrier|woodlouse|woodlice|lion|tiger|ant)s?$/i;
const isAnimal = w => !!w && !w.person && ANIMAL_RE.test(w.t);
const ANIMAL_OK = new Set('walk run splash jump swim sit stand lie look watch sleep play chase climb dig drink eat hide crouch roll wait shake shiver sniff listen hop crawl rest wander follow paddle dive race stare peep peer explore drift float glide fly wade trot gallop leap'.split(' '));
function expandPicture(p){
  const byId = id => p.who.find(w => w.id === id);
  const people = p.who.filter(w => w.person), animals = p.who.filter(isAnimal);
  const grow = (card, kind) => {
    if (!card.who) return;
    const listed = card.who.map(byId).filter(Boolean);
    const anyPerson = listed.some(w => w.person), anyAnimal = listed.some(isAnimal);
    const add = w => { if (!card.who.includes(w.id)) card.who.push(w.id); };
    if (anyPerson && kind !== 'animalOnly') people.forEach(add);
    if (kind === 'doing'){
      if ((anyPerson || anyAnimal) && ANIMAL_OK.has(verbBase(card.t.split(' ')[0]))) animals.forEach(add);
    } else if (kind === 'describe'){
      if (anyPerson || anyAnimal) animals.forEach(add);
    } else if (anyPerson || anyAnimal) animals.forEach(add);
  };
  p.doing.forEach(c => { const listed = (c.who || []).map(byId).filter(Boolean);
    // animal-only actions (barks, moos, hoots) stay with animals
    if (listed.length && listed.every(isAnimal)) grow(c, 'animalOnly'); else grow(c, 'doing'); });
  ['what','where','describe','how'].forEach(k => (p[k] || []).forEach(c => grow(c, k)));
}
if (typeof TOPICS !== 'undefined') TOPICS.forEach(t => t.pictures.forEach(expandPicture));

/* ---------- Picture board (Colourful Semantics) and its worksheet ----------
 * Four coloured boxes: who (orange), doing (yellow), what (green), where (blue). Who and doing are
 * always on; the teacher turns what and where on or off. on = {what:true, where:false}.
 * The doing word is "is jumping" (useIs) or "jumps". Verbs about having, liking or knowing keep
 * "has", "likes", "knows": never "is having".
 */
const BOARD_KINDS = ['who','doing','what','where'];
const BOARD_STATIVE = new Set('be have like love hate know want need own belong contain prefer mean seem believe understand remember see hear weigh cost fit deserve matter'.split(' '));
function boardAux(doing, useIs){
  if (!useIs || !doing) return null;
  const head = doing.t.split(' ')[0];
  if (AUX_WORDS.includes(head) || BOARD_STATIVE.has(verbBase(head))) return null;
  return 'is';
}
const boardDoingText = (doing, useIs) => { const a = boardAux(doing, useIs); return (a ? a + ' ' : '') + doingWith(doing.t, a); };
// Can this doing card finish a sentence with these boxes? (a "holds" needs the what box; a "floats" can't have one)
const boardDoingFits = (d, on) => on.what ? d.needs !== 'none' : d.needs !== 'what';
// The sentence state for the cards in the boxes (for parts(), textOf() and check())
function boardState(placed, useIs){
  const st = blank();
  BOARD_KINDS.forEach(k => { st[k] = placed[k] || null; });
  st.aux = boardAux(st.doing, useIs);
  return st;
}
// A random sentence for this picture with every box that is on filled. null if the picture can't.
function boardClause(p, on){
  for (let n = 0; n < 300; n++){
    const st = blank();
    st.who = rnd(p.who);
    const doings = p.doing.filter(d => fits(d, 'who', st.who) && boardDoingFits(d, on));
    if (!doings.length) continue;
    st.doing = rnd(doings);
    if (on.what){
      const bare = t => String(t).toLowerCase().replace(/^(the|a|an|some) /, '');
      const whats = p.what.filter(w => fits(w, 'doing', st.doing) && fits(w, 'who', st.who) && bare(w.t) !== bare(np(st.who)));
      if (!whats.length) continue;
      st.what = rnd(whats);
    }
    if (on.where){
      const wheres = p.where.filter(w => fits(w, 'who', st.who) && fits(w, 'doing', st.doing));
      if (!wheres.length) continue;
      st.where = rnd(wheres);
    }
    if (check(st, 'core', 2)) continue;
    return st;
  }
  return null;
}
// The word cards for the tray: the cards of up to three good sentences, topped up with other cards
// from the picture (some of which won't fit every other card: the child listens and decides).
// per = most cards for each box. Returns {target, tray:{who:[...], ...}} or null.
function boardTray(p, on, per = 3){
  const target = boardClause(p, on);
  if (!target) return null;
  const kinds = BOARD_KINDS.filter(k => k === 'who' || k === 'doing' || on[k]);
  const tray = {};
  kinds.forEach(k => { tray[k] = [target[k]]; });
  for (let n = 0; n < 6; n++){
    const st = boardClause(p, on);
    if (st) kinds.forEach(k => { if (tray[k].length < per - 1 && !tray[k].includes(st[k])) tray[k].push(st[k]); });
  }
  kinds.forEach(k => {
    const pool = shuffle((p[k] || []).filter(c => !tray[k].includes(c) && (k !== 'doing' || boardDoingFits(c, on))));
    while (tray[k].length < per && pool.length) tray[k].push(pool.pop());
  });
  return {target, tray};
}
