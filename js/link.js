'use strict';
// The address is the state: #tab&s=…&j=… holds what this browser tab has, live. A reload reads it back, so tabs
// don't overwrite each other; copying it shares it. See "The link" in REFERENCE.md.
// Fields: a anchor,Hz,1/1 · s scale · m its silent notes · h tone · hc its Custom · j the Lattice's notes ·
// jc their Custom · l 0: not linked with the scale · c the Cycle · cc its Custom · p the Spiral · pc its Custom ·
// x the Lattice's axes, up then right (3/2,5/4 left out) · ln its labels (ratio, cents) · lc 1: Chords · lv its plane;up;right
// once moved by hand · d the Diamond's numbers, in the order added ·
// b Beats' tones · ba the one in hand (0 the first; left out when the last) · tp Table's primes · tx its
// typed primes past 19 that are off · sp, sx Scatter's · hd Hasse's directions (−3: ÷3, 0: none).
// A preset goes by its exact label.
S.link = (() => {
  const KEYS = ['settings', 'scale', 'silent', 'amps', 'toneSlot', 'latNotes', 'latLink', 'latSlot', 'cycle', 'cycleSlot', 'spiral', 'spiralSlot', 'latAxes', 'latView', 'diamond', 'beats', 'table', 'hasse', 'scatter'];
  const DEF = { a: [69, 440, 60], s: ['1/1'], j: '1/1', c: '12-TET', tone: 'saw' };
  const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  const LEVELS = 4095;   // two characters a partial
  const SHAPE_NAME = { pure: 'sine' };
  const shapeKey = (t) => (t === 'sine' ? 'pure' : t === 'pure' ? null : t);

  /* notes and steps */
  const noteOut = (str) => {
    const r = S.ratio(str);
    if (r.mix) return `${r.rpart.str}${r.down ? '-' : '+'}${noteOut(r.tshown.str)}`;   // as its key and label: 3/2-42
    if (!r.temp) return str;
    return r.edo ? `${r.edo[0]}_${r.edo[1]}` : str.slice(1);
  };
  // A link only verifies (the user, 2026-11-24): it holds what the app writes, each value in its one spelling, and is read
  // back by that spelling alone, not through the fields' arithmetic (a sum, 700 for 7\\12, 3:2). Anything else is unreadable.
  // A note: 5/4 or 3**665/2**1054, 611.73 (cents), 7_12 (k of N), 3/2+42 and 3/2-1_12 (a ratio with cents or k of N), as
  // noteOut writes it; read as its key directly (S.parseNote would read typed cents against the scale's ratios)
  const tempIn = (x) => { const m = /^(\d+)_(\d+)$/.exec(x); return m ? `edo${m[2]}:${m[1]}` : /^\d+(\.\d+)?$/.test(x) ? 'c' + x : null; };
  // key: S.noteKey for the scale's notes, S.anyKey for the Lattice's (any number of primes)
  const noteIn = (t, key = S.noteKey) => {
    const m = /^([\d*/]+)([+-])([\d._]+)$/.exec(t), tp = m ? tempIn(m[3]) : null;
    const k = m ? tp && `${m[1]}${m[2]}${tp}` : /^[\d*]+\/[\d*]+$/.test(t) ? t : tempIn(t);
    return k && key(k) === k && noteOut(k) === t ? k : null;
  };
  const notesIn = (v, key = S.noteKey) => {
    const parts = v.split(',');
    if (parts.length > S.SCALE_MAX) return null;   // no more than a scale holds (a hundred thousand would freeze the tab)
    const list = parts.map((t) => noteIn(t, key));
    return list.every(Boolean) ? list : null;
  };
  // a step as the app writes it (S.parseStep's one spelling, a ratio with a tempered part too), the backslash as _
  const stepIn = (t) => {
    const x = t.replace('_', '\\'), p = !x.includes('_') && (S.parseStep(x) || S.parseMixStep(x));
    return p && p.t === x ? p.t : null;
  };
  // equal neighbours as one run, its count first as the Spiral's chips read: 12x3/2 (an empty one, a free step: 10x)
  const runsOut = (list) => {
    const runs = [];
    list.forEach((x) => { const l = runs[runs.length - 1]; if (l && l[0] === x) l[1]++; else runs.push([x, 1]); });
    return runs.map(([x, n]) => (n > 1 ? `${n}x${x}` : x)).join(',');
  };
  // null past RUN_MAX: more than any field holds, and a link's number shouldn't build a list that size
  const RUN_MAX = 1000;
  const runsIn = (v) => {
    const runs = v.split(',').map((x) => { const m = x.match(/^([2-9]|[1-9]\d+)x(.*)$/); return m ? [m[2], +m[1]] : [x, 1]; });   // a count only past 1, as runsOut writes it
    if (runs.reduce((a, r) => a + r[1], 0) > RUN_MAX) return null;
    return runs.flatMap(([x, n]) => Array(n).fill(x));
  };

  /* the Cycle: steps;inner;pins, a free step and an unset pin being empty */
  const cycleOut = (o) => {
    const t = (x) => x.replace('\\', '_');
    const pins = o.pins.some((p) => p != null) ? `;${runsOut(o.pins.map((p) => p ?? ''))}` : '';
    return `${runsOut(o.steps.map((x) => (x == null ? '' : t(x))))};${runsOut(o.inner.map(t))}${pins}`;
  };
  const cycleIn = (v) => {
    const [a, b, c] = v.split(';');   // a may be empty: one free step
    if (a == null || !b) return null;
    const as = runsIn(a), bs = runsIn(b), cs = c ? runsIn(c) : null;
    if (!as || !bs || (c && !cs)) return null;
    const steps = as.map((x) => (x === '' ? null : stepIn(x))), inner = bs.map(stepIn);
    if (inner.some((x) => !x) || as.some((x, i) => x !== '' && !steps[i])) return null;
    const pins = cs ? cs.map((x) => (x === '' ? null : +x)) : Array(inner.length - 1).fill(null);
    return { n: steps.length, steps, inner, pins };
  };

  /* the Spiral: runs as its chips read, count, direction (~ down), interval: 12x3/2, 5x~81/80 */
  const pathOut = (path) => path.map((p) => `${p.n > 1 ? `${p.n}x` : ''}${p.down ? '~' : ''}${p.t.replace('\\', '_')}`).join(',');
  const pathIn = (v) => {
    const path = v.split(',').map((x) => {
      // a descending interval (1/3, -7_12) as the Spiral keeps it: its inverse, the arrow turned (uprightRun)
      // as pathOut writes it: upright, its count left out when 1
      const m = x.match(/^(?:([1-9]\d*)x)?(~?)(.+)$/), r = m && stepIn(m[3]) && S.parts.spiral.uprightRun({ t: m[3].replace('_', '\\'), down: !!m[2] });
      return r && r.t === m[3].replace('_', '\\') && r.down === !!m[2] && m[1] !== '1' ? { t: r.t, down: r.down, n: m[1] ? +m[1] : 1 } : null;
    });
    return path.every(Boolean) && path.every((p) => p.n <= S.parts.spiral.MAXN) && path.reduce((a, p) => a + p.n, 0) <= S.parts.spiral.MAXP && !S.parts.spiral.tooManyPrimes(path) ? path : null;
  };

  /* Beats' tones: a note (5/4, 7_12, 696.57842847, a nudged one 5/4+1.2 as any ratio with cents), else ~cents */
  const toneOut = (t) => (t.str && S.noteKey(t.str) ? noteOut(t.str) : `~${+t.c.toFixed(S.CENTS_DIGITS)}`);   // a note no link holds (S.PRIMES_MAX): its cents
  const toneIn = (x) => {
    if (x[0] === '~') { const c = +x.slice(1); return x.length > 1 && Number.isFinite(c) && `~${+c.toFixed(S.CENTS_DIGITS)}` === x ? { c, str: null } : null; }
    const str = noteIn(x);
    return str && { c: S.ratio(str).cents, str };
  };
  const primesIn = (v) => (v ? v.split(',').map(Number).filter(Number.isInteger) : null);

  /* the spectrum: 12 bits a partial; trailing silence is left out (never below 8 partials: no shape's name reads as a spectrum) */
  const ampsOut = (a) => {
    let s = a.map((x) => { const v = Math.round(S.clamp(x, 0, 1) * LEVELS); return B64[v >> 6] + B64[v & 63]; }).join('');
    while (s.length > 16 && s.endsWith('AA')) s = s.slice(0, -2);
    return s;
  };
  const ampsIn = (t) => {
    if (t.length % 2 || t.length > 128 || t.length < 16 || (t.length > 16 && t.endsWith('AA')) || [...t].some((ch) => !B64.includes(ch))) return null;
    return Array.from({ length: 64 }, (_, i) => (2 * i < t.length ? (B64.indexOf(t[2 * i]) * 64 + B64.indexOf(t[2 * i + 1])) / LEVELS : 0));
  };
  const timbreOut = () => {
    const H = S.views.harmonics, shape = !S.state.toneCustom && S.shapeOf();
    const name = shape ? SHAPE_NAME[shape] || shape : ampsOut(S.state.amps);
    if (shape === DEF.tone && H.N() === H.defaultN()) return null;
    return H.N() === H.defaultN() ? name : `${name},${H.N()}`;
  };

  /* state -> fields */
  const enc = (v) => encodeURIComponent(v).replace(/%(2F|2C|3A|2B|3B)/g, (m) => decodeURIComponent(m));   // * ~ _ stay as they are
  function fields() {
    const J = S.views.lattice, C = S.parts.cycle, P = S.parts.spiral, T = S.views.spiral, set = S.settings, f = [];
    const put = (k, v) => { if (v != null) f.push(`${k}=${enc(v)}`); };
    const a = [set.anchorMidi, set.anchorHz, set.base];
    if (a.some((x, i) => x !== DEF.a[i])) put('a', a.join(','));
    const s = S.scale.map(noteOut).join(',');
    const j = J.presetName();
    // linked, a scale that is just a preset goes by its label, as `j` does; `j` itself is left out
    if (s !== DEF.s.join(',')) put('s', S.latticeNotes.linked && j ? j : s);
    if (S.silent.size) put('m', [...S.silent].map(noteOut).join(','));
    put('h', timbreOut());
    if (!S.state.toneCustom && S.state.toneSlot) put('hc', ampsOut(S.state.toneSlot));
    if (!S.latticeNotes.linked) {
      put('l', '0');
      const jt = j || S.latticeNotes.notes.map(noteOut).join(',');
      if (jt !== DEF.j) put('j', jt);
    }
    if ((j || J.noPreset()) && J.slot()) put('jc', J.slot().map(noteOut).join(','));
    const k = C.match();
    if (k === 'custom') put('c', cycleOut(C.state()));
    else if (C.presets.find((q) => q[0] === k)[1] !== DEF.c) put('c', C.presets.find((q) => q[0] === k)[1]);
    if (k !== 'custom' && C.slot()) put('cc', cycleOut(C.slot()));
    const pn = T.pathName(), pt = pathOut(P.path());
    if (!pn) put('p', pt);
    else if (pt !== pathOut(DEF_PATH)) put('p', pn);
    if (pn && T.pathSlot()) put('pc', pathOut(T.pathSlot()));
    const ax = S.parts.lattice.axes();
    if (ax.join() !== S.parts.lattice.DEF_AX.join()) put('x', ax.map(noteOut).join(','));
    const lv = S.parts.lattice.view();
    if (lv.label !== 'name') put('ln', lv.label);
    if (lv.view === 'chords') put('lc', '1');
    if (lv.moved) put('lv', `${lv.plane};${lv.ob};${lv.oc}`);
    const D = S.parts.diamond, dop = D.opts();
    if (dop.ids.join() !== D.DEF_IDS.join()) put('d', dop.ids.join(','));
    const B = S.parts.beats.state();
    if (B.tones.length) { put('b', B.tones.map(toneOut).join(',')); if (B.act !== B.tones.length - 1) put('ba', String(B.act)); }
    // Table's and Scatter's primes on, and the typed ones past 19 that are off (their chips stay)
    for (const [k, on, off] of [['table', 'tp', 'tx'], ['scatter', 'sp', 'sx']]) {
      const T = S.parts[k], ts = T.state();
      if (ts.primes.join() !== T.DEF.primes.join()) put(on, ts.primes.join(','));
      const tx = ts.extra.filter((p) => !ts.primes.includes(p));
      if (tx.length) put(off, tx.join(','));
    }
    const hs = S.parts.hasse.state();
    if (hs.hax.join() !== S.parts.hasse.DEF.hax.join()) put('hd', hs.hax.join(','));
    return f;
  }
  const DEF_PATH = [{ t: '3/2', down: false, n: 12 }];

  /* fields -> state: what is missing or unreadable is the default, and the toast names what wasn't read (the user,
     2026-11-24: on opening a link or pasting one, not on a tab switch, which reads no fields) */
  const NAMES = { a: '1/1', s: 'scale', m: 'mutes', h: 'timbre', hc: 'timbre', j: 'Lattice notes', jc: 'Lattice notes', l: 'Lattice notes', c: 'Cycle', cc: 'Cycle',
    p: 'Spiral', pc: 'Spiral', x: 'axes', ln: 'Lattice view', lc: 'Lattice view', lv: 'Lattice view', d: 'Diamond', b: 'Beats', ba: 'Beats',
    tp: 'Table', tx: 'Table', sp: 'Scatter', sx: 'Scatter', hd: 'Hasse' };
  // fields read back by what the state writes again (fields()): a value it doesn't write, nor leaves out as its default, wasn't
  // taken as written (2_1 in a scale, 7,3,5 for 3,5,7, a mute not in the scale, one Beats tone); the default each leaves out
  const CHECKED = ['l', 'm', 'b', 'ba', 'ln', 'lc', 'lv', 'tp', 'tx', 'sp', 'sx', 'hd'];
  const leftOut = () => {
    const B = S.parts.beats.state();
    return { l: '1', b: '1/1,3/2', ba: String(B.tones.length ? B.tones.length - 1 : 1), ln: 'name', tp: S.parts.table.DEF.primes.join(), sp: S.parts.scatter.DEF.primes.join(),
      hd: S.parts.hasse.DEF.hax.join() };
  };
  function apply(f) {
    const J = S.views.lattice, C = S.parts.cycle, P = S.parts.spiral, T = S.views.spiral, H = S.views.harmonics;
    const bad = new Set(), miss = (k, unread) => { if (unread) bad.add(NAMES[k]); };
    let long = false;   // the scale past S.SCALE_MAX: said as such
    S.linkQuiet = true;
    try {
      S.latticeNotes.setLinked(false);   // while the fields are read, the scale and these notes stay apart
      const a = (f.a || '').split(',').map(Number);
      const good = a.length === 3 && S.tuningOk(a[0], a[1]) && Number.isInteger(a[2]) && a[2] >= S.BASE_MIN && a[2] <= S.BASE_MAX;
      miss('a', f.a != null && !good);
      [S.settings.anchorMidi, S.settings.anchorHz, S.settings.base] = good ? a : DEF.a;
      S.saveSettings();
      S.emit('settings');

      // an empty value is an empty list, not a missing one
      const scale = f.s === '' ? [] : f.s && (J.presetByName(f.s) || notesIn(f.s));
      if (f.s && !scale) { if (f.s.split(',').length > S.SCALE_MAX) long = true; else miss('s', true); }
      miss('m', f.m && !notesIn(f.m));
      S.setScale(scale || DEF.s, (f.m && notesIn(f.m)) || []);

      // the scale as written: in order, each once, no 2/1 (S.scale's own form)
      if (f.s && scale && !J.presetByName(f.s) && scale.join() !== S.scale.join()) miss('s', true);

      const [tone, n] = (f.h || '').split(',');
      const shape = tone ? shapeKey(tone) : DEF.tone, amps = tone && !S.SHAPES[shape] ? ampsIn(tone) : null;
      miss('h', (tone && !S.SHAPES[shape] && !amps) || (n != null && ![8, 16, 32, 64].includes(+n)) || (f.hc && !ampsIn(f.hc)));
      H.setN([8, 16, 32, 64].includes(+n) ? +n : H.defaultN());
      if (amps) { amps.forEach((x, i) => { S.state.amps[i] = x; }); S.saveAmps(); S.keepToneSlot(); S.emit('spectrum', 'header'); }
      else S.setShape(S.SHAPES[shape] ? shape : DEF.tone, 'header');
      // a Custom slot the link leaves out is none (a painted spectrum is its own), as for the Lattice, Cycle and Spiral
      const slot = f.hc && ampsIn(f.hc);
      S.state.toneSlot = slot || (amps ? S.state.amps.slice() : null);
      S.saveToneSlot();

      miss('j', f.j && !(J.presetByName(f.j) || notesIn(f.j, S.anyKey)));
      S.latticeNotes.set(f.j === '' ? [] : (f.j && (J.presetByName(f.j) || notesIn(f.j, S.anyKey))) || notesIn(DEF.j));
      // a missing field is the default, linked; an address with its own `j` keeps the two apart
      if (f.l === '1' || (f.l !== '0' && f.j == null)) { S.latticeNotes.setLinked(true); S.latticeNotes.set(S.scale); }
      S.emit('preset');
      const jc = f.jc && notesIn(f.jc, S.anyKey);
      miss('j', f.jc && !jc);
      J.setSlot(jc || null);

      const named = f.c && C.presets.find((q) => q[1] === f.c);
      const cy = !named && f.c ? cycleIn(f.c) : null;
      if (!(cy && C.setState(cy))) { miss('c', f.c && !named); C.use(named ? named[0] : 'tet'); }
      const cc = f.cc && cycleIn(f.cc);
      miss('c', f.cc && !cc);
      C.setSlot(cc || null);

      const pnamed = f.p && T.pathByName(f.p);
      const path = pnamed || (f.p === '' ? [] : (f.p && pathIn(f.p)) || DEF_PATH.map((x) => ({ ...x })));
      miss('p', f.p && !pnamed && !pathIn(f.p));
      P.setPath(path);
      const pc = f.pc && pathIn(f.pc);
      miss('p', f.pc && !pc);
      T.keepPath(pc);

      miss('x', !S.parts.lattice.setAxes((f.x && notesIn(f.x)) || S.parts.lattice.DEF_AX) || (f.x && !notesIn(f.x)));
      const [lp, lb, lc] = (f.lv || '').split(';');
      S.parts.lattice.setView({ label: f.ln || 'name', view: f.lc === '1' ? 'chords' : 'notes', moved: f.lv != null, plane: lp, ob: +lb, oc: +lc });

      miss('d', !S.parts.diamond.setOpts({ ids: f.d ? f.d.split(',').map(Number) : S.parts.diamond.DEF_IDS }));

      const bt = f.b ? f.b.split(',').slice(0, RUN_MAX).map(toneIn).filter(Boolean) : [];
      miss('b', f.b && bt.length < f.b.split(',').length);
      S.parts.beats.setState({ tones: bt, act: f.ba != null ? +f.ba : bt.length - 1 });
      S.parts.table.setState({ primes: primesIn(f.tp) || S.parts.table.DEF.primes, extra: primesIn(f.tx) || [] });
      S.parts.scatter.setState({ primes: primesIn(f.sp) || S.parts.scatter.DEF.primes, extra: primesIn(f.sx) || [] });
      S.parts.hasse.setState({ hax: primesIn(f.hd) || S.parts.hasse.DEF.hax });

      if (S.sel.rim && !S.inScale(S.sel.note)) S.sel.rim = false;

      const out = {}, def = leftOut();
      fields().forEach((x) => { const i = x.indexOf('='); out[x.slice(0, i)] = decodeURIComponent(x.slice(i + 1)); });
      for (const k of CHECKED) if (f[k] != null && f[k] !== (out[k] ?? def[k])) miss(k, true);
      for (const k of Object.keys(f)) if (!NAMES[k]) bad.add(k);   // a field no link has
    } finally { S.linkQuiet = false; }
    const names = [...bad];
    if (long || names.length) S.toast(long && !names.length ? `Link: scale over ${S.SCALE_MAX} notes` : `Link: ${[...(long ? ['scale'] : []), ...names].join(', ')} not read`);
  }

  /* the address */
  function read() {
    const [tab, ...rest] = location.hash.slice(1).split('&');
    if (!rest.length) return { tab, fields: null };
    const f = {};
    rest.forEach((p) => {
      const i = p.indexOf('=');
      if (i < 1) return;
      try { f[p.slice(0, i)] = decodeURIComponent(p.slice(i + 1)); } catch (e) {}
    });
    return { tab, fields: f };
  }
  const saved = () => { try { return KEYS.some((k) => localStorage.getItem('scales.' + k) != null); } catch (e) { return false; } };
  let tab = '', timer = null, off = false;
  function write(t) {
    if (t) tab = t;
    clearTimeout(timer); timer = null;
    if (off || !tab) return;
    const f = fields();
    // all default: a bare address would bring this browser's last state back, "&" keeps it default
    const hash = '#' + tab + (f.length ? '&' + f.join('&') : saved() ? '&' : '');
    try { if (location.hash !== hash || !own()) history.replaceState({ scales: 1 }, '', hash); } catch (e) {}
  }
  // this history entry's address was written here, not typed or pasted
  const own = () => !!(history.state && history.state.scales);
  // bars being painted wait a second; anything else is written nearly at once, since a reload reads the address
  const dirty = (ms = 200) => { if (off || !tab) return; clearTimeout(timer); timer = setTimeout(write, ms); };
  S.on('spectrum', () => dirty(1000));
  window.addEventListener('beforeunload', () => { if (timer) write(); });
  window.addEventListener('pagehide', () => { if (timer) write(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && timer) write(); });

  return { read, apply, write, dirty, own, stop: () => { off = true; clearTimeout(timer); } };
})();
