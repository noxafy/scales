'use strict';
// Shared settings, math, exact ratios and notes, the ratio library, the scale and note names.
(() => {
  const S = (window.S = { views: {}, parts: {}, state: {} });

  /* ---------- settings ---------- */

  // anchorMidi sounds at anchorHz (A4 = 440 by default); every other note is 12-TET from it
  const DEFAULTS = { anchorMidi: 69, anchorHz: 440, base: 60 };
  // the 1/1's range: octaves 0–7 for every note name, C0 … B7 (MIDI 12 … 107), so its octave dropdown is the same
  // whichever name
  S.BASE_MIN = 12; S.BASE_MAX = 107;
  S.settings = { ...DEFAULTS };
  // the anchor: its note A0 … C8 (MIDI 21 … 108) and its Hz, within half to twice what A4 = 440 gives that note (the
  // user, 2026-11-24): any note may be tuned, as far as A4 from 220 to 880 Hz would take it, so the 1/1 stays between
  // 8 Hz (C0) and 15.8 kHz (B7). The Hz had been 10 … 5000 at whichever note, which put the 1/1 at 0.04 Hz or 718 kHz.
  // A change of note keeps the tuning, so it always stays in range; a link and the store read what the menu can make
  S.ANCHOR_MIN = 21; S.ANCHOR_MAX = 108;
  S.hzRange = (m) => { const f = 440 * 2 ** ((m - 69) / 12); return [f / 2, f * 2]; };
  S.tuningOk = (m, hz) => {
    if (!Number.isInteger(m) || m < S.ANCHOR_MIN || m > S.ANCHOR_MAX || !Number.isFinite(hz)) return false;
    const [lo, hi] = S.hzRange(m);
    return hz >= lo - 0.005 && hz <= hi + 0.005;   // the field's 0.01 Hz: its ends as it shows them, rounded
  };
  try {
    // each value only if it can be one (a damaged entry would sound at NaN Hz)
    const o = JSON.parse(localStorage.getItem('scales.settings') || '{}') || {};
    const int = (x, a, b) => Number.isInteger(x) && x >= a && x <= b;
    if (S.tuningOk(o.anchorMidi, o.anchorHz)) { S.settings.anchorMidi = o.anchorMidi; S.settings.anchorHz = o.anchorHz; }
    if (int(o.base, S.BASE_MIN, S.BASE_MAX)) S.settings.base = o.base;
  } catch (e) {}
  // writes what the link also holds: the link's own values never reach localStorage (S.linkQuiet while it is read).
  // A save of the text last read or written (a view being drawn anew) is no change; any real change goes to both
  const last = {};
  S.linkQuiet = false;
  S.keep = (key, text) => {
    if (S.linkQuiet) { last[key] = text; return; }
    if (last[key] === text) return;
    last[key] = text;
    try { localStorage.setItem(key, text); } catch (e) {}
    if (S.link) S.link.dirty();
  };
  S.saveSettings = () => S.keep('scales.settings', JSON.stringify(S.settings));

  /* ---------- math ---------- */

  S.cents = (r) => 1200 * Math.log2(r);
  S.mod = (a, m) => ((a % m) + m) % m;
  // cents -> [0, 1200); within S.EXACT below the octave is the 1/1 (float error: 7 × 1\7 up and 7 down came to
  // −1.7e-13¢, which folded to 1199.9999999999998 and read as 2/1)
  S.fold = (c) => { const f = S.mod(c, 1200); return f > 1200 - S.EXACT ? 0 : f; };
  S.signed = (c) => S.mod(c + 600, 1200) - 600;   // cents -> [-600, 600)
  S.clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  S.gcd = (a, b) => { a = Math.abs(a); b = Math.abs(b); while (b) [a, b] = [b, a % b]; return a; };
  const bgcd = (a, b) => { while (b) [a, b] = [b, a % b]; return a; };
  const blog2 = (n) => {   // log2 of a BigInt without overflow
    const s = n.toString(2);
    const head = Number.parseInt(s.slice(0, 52), 2);
    return Math.log2(head) + Math.max(0, s.length - 52);
  };

  // exact ratio n/d (BigInt-safe), reduced and folded into [1, 2)
  S.foldRatio = (n, d) => {
    n = BigInt(n); d = BigInt(d);
    let g = bgcd(n, d); n /= g; d /= g;
    while (n >= 2n * d) d *= 2n;
    while (n < d) n *= 2n;
    g = bgcd(n, d);
    return [n / g, d / g];
  };
  S.ratioCents = (n, d) => 1200 * (blog2(BigInt(n)) - blog2(BigInt(d)));

  /* ---------- exact ratios as prime exponents ---------- */
  // A ratio is held as its prime exponents, {3: 12, 2: -19} for 3¹² / 2¹⁹ (the user, 2026-11-05: 665 fifths without
  // 4000-digit links): a product adds them, nothing is reduced, and nothing needs the numbers written out. Cents come
  // from them exactly, in log space (each prime's log2 held to 128 bits as an integer, so a sum of 10⁶ of them is
  // still exact far below S.EXACT); n/d is made only while it is short (S.Q_DIGITS)
  S.Q_DIGITS = 15;      // n/d while both sides have at most this many digits (a double holds them exactly), else powers
  // the most notes a scale (and the Lattice's notes) holds, whatever brings them: Use and Add as scale, Add to scale, a
  // typed note, a link, the store (the user, 2026-11-24). The list lays 1000 rows out again in 48 ms, 4000 in 870, 10 000
  // in 2.2 s (one grid, rows as subgrids); a 10 000-note scale froze the page 7 s and was gone after a reload, as a link
  // took 1000 at most already. Scala sets no limit
  S.SCALE_MAX = 1000;
  S.EXP_MAX = 999999;   // the largest exponent read (a 9999-step Spiral reaches about 200 000)
  // the most primes besides 2 a note in the scale has (2 comes and goes as it folds; S.noteKey). Its list costs the same
  // at any count (long ratios cut to 5 lines: 983 notes in about 1 s at 8 primes or 256); the link sets it: every note is
  // written whole in the address, and 1000 notes of 64 primes, every exponent at 6 digits, take 0.85 MB of it (Chrome
  // takes 2 MB; 256 primes of 2-digit exponents were 2 MB). Views may make notes past it, as past S.EXP_MAX: shown and
  // played, not kept; steps aren't held to it
  S.PRIMES_MAX = 64;
  S.TOO_MANY_PRIMES = `At most ${S.PRIMES_MAX} primes`;   // 2 not counted: a silent gift (the user, 2026-11-24)
  S.TOO_BIG_EXP = `Exponent too large (max. ${S.EXP_MAX})`;
  S.oddPrimes = (e) => { let n = 0; for (const p in e) if (p !== '2' && e[p]) n++; return n; };
  // the primes besides 2 of several exponents together, each once (a Spiral path's)
  S.primesIn = (es) => { const ps = new Set(); for (const e of es) if (e) for (const p in e) if (p !== '2' && e[p]) ps.add(p); return ps.size; };
  const LG_F = 128n, LG_ONE = 1n << LG_F, LG_SCALE = 2 ** 128;
  const lgMemo = new Map();
  const lg = (p) => {   // log2 p · 2^128, by squaring, bit by bit
    let v = lgMemo.get(p);
    if (v === undefined) {
      const b = BigInt(p), k = BigInt(b.toString(2).length - 1);
      let x = (b << LG_F) >> k;
      v = k << LG_F;
      for (let i = LG_F - 1n; i >= 0n; i--) { x = (x * x) >> LG_F; if (x >= LG_ONE << 1n) { x >>= 1n; v += 1n << i; } }
      lgMemo.set(p, v);
    }
    return v;
  };
  const lgSum = (e, odd) => { let s = 0n; for (const p in e) if (!(odd && p === '2')) s += BigInt(e[p]) * lg(+p); return s; };
  // cents of exponents as they are (a step: not folded)
  S.qCents = (e) => (1200 * Number(lgSum(e))) / LG_SCALE;
  // the same in two parts, for a path of steps: the exact log (an integer, so summed along with no error: the Spiral's
  // 9999 notes each summed 131 primes afresh, 160 ms a change) and its cents
  S.qLog = (e) => lgSum(e);
  S.logCents = (l) => (1200 * Number(l)) / LG_SCALE;
  // into [1, 2): { e, c }, the 2s set from the exact log (never a hair off an octave), c its cents
  S.qFold = (e) => {
    const odd = lgSum(e, true), oct = odd >> LG_F, f = { ...e }, two = -Number(oct);
    if (two) f[2] = two; else delete f[2];
    for (const p in f) if (!f[p]) delete f[p];
    return { e: f, c: (1200 * Number(odd - (oct << LG_F))) / LG_SCALE };
  };
  // a · b^k
  S.qMul = (a, b, k = 1) => {
    const e = { ...a };
    for (const p in b) { const x = (e[p] || 0) + k * b[p]; if (x) e[p] = x; else delete e[p]; }
    return e;
  };
  // n/d as BigInts while both have at most `max` digits, else null
  S.qND = (e, max = Infinity) => {
    let ln = 0, ld = 0;
    for (const p in e) { const l = e[p] * Math.log10(+p); if (l > 0) ln += l; else ld -= l; }
    if (ln > max + 1e-6 || ld > max + 1e-6) return null;
    let n = 1n, d = 1n;
    for (const p in e) { const x = e[p]; if (x > 0) n *= BigInt(p) ** BigInt(x); else if (x < 0) d *= BigInt(p) ** BigInt(-x); }
    return max === Infinity || (String(n).length <= max && String(d).length <= max) ? [n, d] : null;
  };
  const qPow = (e) => {
    const ps = Object.keys(e).map(Number).sort((a, b) => a - b);
    const side = (s) => ps.filter((p) => Math.sign(e[p]) === s).map((p) => (Math.abs(e[p]) > 1 ? `${p}**${Math.abs(e[p])}` : `${p}`)).join('*');
    const n = side(1), d = side(-1);
    return (n || '1') + (d ? '/' + d : '');
  };
  // the one spelling of a ratio (note key, step text, link): n/d while short (S.Q_DIGITS), else powers, 3**665/2**1054
  S.qText = (e) => { const nd = S.qND(e, S.Q_DIGITS); return nd ? `${nd[0]}/${nd[1]}` : qPow(e); };
  const isTwo = (e) => { const k = Object.keys(e); return k.length === 1 && k[0] === '2' && e[2] === 1; };
  // a ratio's note key: folded into [1, 2), exactly 2 kept as 2/1 (as S.noteKey keeps it)
  // a ratio's text for people, to read, copy and type: powers with ^ (3^600/2^950), on every keyboard and how most write
  // them; ** stays the address's (S.link), where ^ would be escaped to %5E. Both read back (S.qParse)
  S.caretText = (t) => t.replace(/\*\*/g, '^');
  // a ratio for people to read, copy and type, as the label it was taken from writes it: n/d within that label's digits
  // a side, else powers with ^ (a list row: 3²⁹ / 2⁴⁵ is 3^29/2^45, 2187/2048 stays). S.Q_DIGITS is the keys' border (what
  // a double holds), not a reader's: 68630377364883/35184372088832 opened a row's Edit (the user, 2026-11-23)
  S.qTyped = (e, digits) => { const nd = S.qND(e, digits); return nd ? `${nd[0]}/${nd[1]}` : S.caretText(qPow(e)); };
  // always as powers with ^ (3^12/2^19, 3^2*5/2^5): a row's copies, beside its n/d
  S.qPowText = (e) => S.caretText(qPow(e));
  S.qNote = (e) => (isTwo(e) ? '2/1' : S.qText(S.qFold(e).e));
  const SMALL_P = [];
  for (let i = 2; i < 1000; i++) if (SMALL_P.every((p) => i % p)) SMALL_P.push(i);
  const SAFE = 2n ** 53n;
  // the prime exponents of a whole number (BigInt or Number), or null where they can't be found: below 2⁵³ always (the
  // primes below 1000 by division, the rest by Miller–Rabin and Pollard's rho: a prime near 10¹² took 10⁶ divisions,
  // some 12 ms, and a link of a thousand of them froze the tab for seconds), past 2⁵³ (up to 4096 bits) only when the
  // primes below 1000 bring it under 2⁵³. Remembered: a step's text is read again at every redraw (the Spiral's
  // picker asks of each chip whether it is the run's interval); a copy goes out, so no caller changes what is kept
  const factorMemo = new Map();
  const factorInt = (b) => {
    const k = String(b);
    if (!factorMemo.has(k)) {
      if (factorMemo.size > 4000) factorMemo.clear();
      factorMemo.set(k, factorNew(BigInt(b)));
    }
    const e = factorMemo.get(k);
    return e && { ...e };
  };
  const powMod = (a, k, m) => { let r = 1n; a %= m; while (k) { if (k & 1n) r = (r * a) % m; a = (a * a) % m; k >>= 1n; } return r; };
  // Miller–Rabin with the first twelve primes as bases: exact for every n below 3·10²⁴
  const isPrimeB = (n) => {
    if (n < 2n) return false;
    for (const p of SMALL_P.slice(0, 12)) { const q = BigInt(p); if (n % q === 0n) return n === q; }
    let d = n - 1n, r = 0;
    while (!(d & 1n)) { d >>= 1n; r++; }
    for (const p of SMALL_P.slice(0, 12)) {
      let x = powMod(BigInt(p), d, n);
      if (x === 1n || x === n - 1n) continue;
      let i = 1;
      for (; i < r && x !== n - 1n; i++) x = (x * x) % n;
      if (x !== n - 1n) return false;
    }
    return true;
  };
  // a factor of a composite n (Pollard's rho, Brent's cycle, gcds taken a hundred steps at a time)
  const rho = (n) => {
    for (let c = 1n; ; c++) {
      const f = (x) => (x * x + c) % n;
      let y = 2n, x = y, g = 1n, q = 1n, ys = y, r = 1;
      while (g === 1n) {
        x = y;
        for (let i = 0; i < r; i++) y = f(y);
        for (let k = 0; k < r && g === 1n; k += 100) {
          ys = y;
          for (let i = 0; i < Math.min(100, r - k); i++) { y = f(y); q = (q * (x > y ? x - y : y - x)) % n; }
          g = bgcd(q, n);
        }
        r *= 2;
      }
      if (g === n) do { ys = f(ys); g = bgcd(x > ys ? x - ys : ys - x, n); } while (g === 1n);
      if (g !== n) return g;
    }
  };
  const factorNew = (b) => {
    if (b < 1n) return null;
    if (b >= 1n << 4096n) return null;
    const e = {}, add = (p, k = 1) => { e[p] = (e[p] || 0) + k; };
    for (const p of SMALL_P) {
      const bp = BigInt(p);
      if (bp * bp > b) break;
      while (b % bp === 0n) { b /= bp; add(p); }
      if (b >= SAFE && p === SMALL_P[SMALL_P.length - 1]) return null;
    }
    if (b >= SAFE) return null;
    // what is left has no factor below 1000: a prime, or split by rho until every part is one
    const split = (n) => {
      if (n === 1n) return;
      if (isPrimeB(n)) { add(Number(n)); return; }
      const d = rho(n);
      split(d); split(n / d);
    };
    split(b);
    return e;
  };
  // prime exponents of n/d, any primes; null if they can't be found (factorInt)
  S.monzoOf = (n, d) => { const a = factorInt(n), b = a && factorInt(d); return b ? S.qMul(a, b, -1) : null; };
  const SUP_IN = { '⁰': 0, '¹': 1, '²': 2, '³': 3, '⁴': 4, '⁵': 5, '⁶': 6, '⁷': 7, '⁸': 8, '⁹': 9, '⁻': '-' };
  // a ratio as typed or pasted: 3/2, 3:2, 3, powers (3^12/2^19, 3**12/2**19, 3¹² / 2¹⁹ as the labels write them), products
  // (3*5/4, 3x5/4, 3·5 / 2⁴); its exponents as written (not folded), or null. max: the largest exponent, S.EXP_MAX for
  // what is typed or kept; S.ratio reads any key a view made (a Spiral's notes pass it after 983 steps of 3·5·…/2¹⁰¹⁷,
  // and the readout showed a dash: the user, 2026-11-24, a limit never applies to what a view makes)
  S.qParse = (txt, max = S.EXP_MAX) => {
    let t = String(txt).replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, (m) => '^' + [...m].map((ch) => SUP_IN[ch]).join(''));
    t = t.replace(/\*\*/g, '^').replace(/[·x]/g, '*').replace(/−/g, '-').replace(/\s+/g, '');
    const sides = t.split(/[/:]/);
    if (sides.length > 2 || sides.some((s) => !s)) return null;
    let e = {};
    for (let i = 0; i < sides.length; i++) {
      for (const f of sides[i].split('*')) {
        const m = /^(\d+)(?:\^(-?\d+))?$/.exec(f), k = m && (m[2] == null ? 1 : +m[2]);
        if (!m || Math.abs(k) > max) return null;
        const b = factorInt(BigInt(m[1]));
        if (!b) return null;
        e = S.qMul(e, b, i ? -k : k);
      }
    }
    return Object.values(e).every((x) => Math.abs(x) <= max) ? e : null;
  };
  const SUP = { 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹', '-': '⁻' };
  S.sup = (k) => String(k).split('').map((c) => SUP[c]).join('');
  S.sub = (k) => String(k).split('').map((c) => '₀₁₂₃₄₅₆₇₈₉'[c]).join('');
  // a line of text's width in px in a CSS font, with tabular digits as every number here (a hidden span measures it; remembered)
  S.textWidth = (() => {
    let span = null;
    const memo = new Map();
    return (t, font) => {
      const key = font + '\u0000' + t;
      if (!memo.has(key)) {
        if (!span) { span = document.createElement('span'); span.setAttribute('aria-hidden', 'true'); span.style.cssText = 'position:absolute;left:-9999px;top:0;visibility:hidden;white-space:pre'; document.body.append(span); }
        span.style.font = font; span.style.fontVariantNumeric = 'tabular-nums'; span.textContent = t;   // after font, which resets it
        memo.set(key, span.getBoundingClientRect().width);
        if (memo.size > 2000) memo.delete(memo.keys().next().value);
      }
      return memo.get(key);
    };
  })();
  // HTML: a ratio label with its exponents set tight against their base (in mono every superscript
  // digit took a full cell, so 3⁴⁷ / 2⁷⁴ read like 347/274)
  S.labelHTML = (str) => S.esc(str).replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, '<span class="exp">$&</span>');
  // where a label may break when its box is narrower than it (a readout headline, a list's ratio): after an n/d's slash
  // (2048/<wbr>2025) and after each · of a power label (3³⁰⁰·7¹⁰⁰·… on a phone); 3¹² / 2¹⁹ only before its slash, which
  // keeps to the number after it (a break on both sides of it left a lone / on a line of its own)
  S.breakHTML = (h) => h.replace(/(\d)\/(\d)/, '$1/<wbr>$2').replace(/·/g, '·<wbr>').replace(/ \/ /g, ' /&nbsp;');
  S.fmtMonzo = (e) => {
    const part = (sign) => Object.keys(e).map(Number).sort((a, b) => a - b)
      .filter((p) => Math.sign(e[p]) === sign)
      .map((p) => p + (Math.abs(e[p]) > 1 ? S.sup(Math.abs(e[p])) : '')).join('·');
    const num = part(1), den = part(-1);
    return (num || '1') + (den ? ' / ' + den : '');
  };
  // the one rule for writing a ratio: "n/d" while both have at most `digits` digits (4: a Lattice node holds no
  // more, stacked), else prime powers (3¹² / 2¹⁹), any primes. Places with more room allow more digits (the list's
  // steps 5, the Lattice's tooltips 6). Only a ratio whose primes can't be found (S.monzoOf: none the app makes) is
  // n/d up to S.LONG_DIGITS, past that its cents
  S.LONG_DIGITS = 6;
  // a tooltip holds what isn't on display (the user, 2026-11-05): a ratio labelled in powers its n/d, while that is short
  // where there is room (readouts, chips, tooltips) a ratio reads as n/d up to 6 digits a side (below 10⁶), in tight places
  // (Lattice nodes, Diamond cells, the Cycle's arcs, the list) up to 4 (r.label): one rule, two budgets (the user, 2026-11-12;
  // no prime limit: it would write 19/16 as 19 / 2⁴)
  S.WIDE_DIGITS = 6;
  S.wideLabel = (r) => (r.mix ? r.wide : r.temp ? r.label : r.wide ?? (r.wide = S.fmtRatio(r.nd, S.WIDE_DIGITS, r.e)));
  S.ndTip = (r, shown = r && r.label) => { if (!r || r.temp || !r.nd) return ''; const s = `${r.nd[0]}/${r.nd[1]}`; return s === shown ? '' : s; };
  // a step's tooltip (S.parseStep's form): its ratio or k\N unless that is what it shows, then its exact cents
  S.stepTip = (s, shown) => {
    const t = !s.r ? (s.edo ? s.t : '') : s.t.includes('*') ? S.fmtMonzo(s.r) : s.t;
    return [t === shown ? '' : t, S.exactC(s.c)].filter(Boolean).join(' · ');
  };
  S.noteTitle = (r, c = r.cents) => [r.label, S.ndTip(r) || r.tip, S.exactC(c)].filter(Boolean).join(' · ');   // a dot's tooltip (a dot has no text)
  S.isPlainRatio = ([n, d], digits = 4) => String(n).length <= digits && String(d).length <= digits;
  // nd: [n, d] (null when only e is known); e: its prime exponents when already known, so they aren't found again
  S.fmtRatio = (nd, digits = 4, e) => {
    if (e === undefined) e = nd && S.monzoOf(nd[0], nd[1]);
    if (!nd && e) nd = S.qND(e, digits);
    if (nd && S.isPlainRatio(nd, digits)) return `${nd[0]}/${nd[1]}`;
    return e ? S.fmtMonzo(e) : S.isPlainRatio(nd, S.LONG_DIGITS) ? `${nd[0]}/${nd[1]}` : `${S.fmtC(S.ratioCents(nd[0], nd[1]))}¢`;
  };

  S.largestPrime = (n) => {
    let p = 1;
    for (let f = 2; f * f <= n; f++) while (n % f === 0) { p = f; n /= f; }
    return n > 1 ? Math.max(p, n) : p;
  };
  // a prime's colour class (17 and up share p17)
  const clsOfPrime = (p) => (p <= 2 ? 'p2' : p <= 13 ? 'p' + p : 'p17');
  // a number's colour class (its largest prime's): only the primes up to 13 have colours of their own, so they are
  // divided out and anything left is 17 or more; no factoring past 13 (S.largestPrime on 4115224881 for each of a
  // Spiral's 10000 notes took 6 s)
  S.primeClass = (n) => {
    let top = 2;
    for (const p of [3, 5, 7, 11, 13]) while (n > 1 && n % p === 0) { top = p; n /= p; }
    while (n > 1 && n % 2 === 0) n /= 2;
    return n > 1 ? 'p17' : clsOfPrime(top);
  };
  S.ratioClass = (n, d, e = S.monzoOf(n, d)) => {
    if (!e) return 'p17';
    const ps = Object.keys(e).map(Number).filter((p) => e[p]);
    return clsOfPrime(ps.length ? Math.max(...ps) : 2);
  };

  // a ratio as S.qParse reads it -> [n, d] as BigInts, reduced, folded to [1, 2] (2/1 kept); for small ones only
  S.parseRatio = (str, fold = true) => {
    const e = S.qParse(str);
    return e && S.qND(!fold || isTwo(e) ? e : S.qFold(e).e);
  };

  // closest simple fraction to a cents value (for labels)
  S.nearestSimple = (cents, maxDen = 16, tol = 12) => {
    let best = null;
    for (let q = 1; q <= maxDen; q++) {
      for (let p = q; p <= 2 * q; p++) {
        if (S.gcd(p, q) !== 1) continue;
        const err = Math.abs(S.cents(p / q) - cents);
        if (err > tol) continue;
        if (!best || p + q < best.p + best.q || (p + q === best.p + best.q && err < best.err)) best = { p, q, err };
      }
    }
    return best;
  };

  /* ---------- ratio library & the scale ---------- */

  S.RATIO_GROUPS = [
    { id: '3', label: '3', list: ['256/243', '9/8', '32/27', '81/64', '4/3', '729/512', '3/2', '128/81', '27/16', '16/9', '243/128'] },   // 1/1 and 2/1 are no 3-limit notes, and the everyday chips hold them
    { id: '5', label: '5', list: ['16/15', '10/9', '6/5', '5/4', '45/32', '64/45', '8/5', '5/3', '9/5', '15/8', '25/24', '125/64'] },
    { id: '7', label: '7', list: ['21/20', '8/7', '7/6', '9/7', '7/5', '10/7', '14/9', '12/7', '7/4', '15/14'] },
    { id: '11', label: '11·13', list: ['12/11', '11/10', '13/11', '11/9', '13/10', '11/8', '16/11', '13/8', '18/11', '11/6', '13/7', '16/13'] },
  ];
  // Tempered notes sit in the scale next to the ratios, as strings of their own: "edo12:7" is step 7 of
  // 12-EDO (shown 7\12, reduced: 14\24 is 7\12), "c696.58" a pitch in cents (shown 696.58¢). They have
  // no n/d (n and d are null, temp is true) and their class is pt. The keys hold no backslash, so they
  // are safe in unescaped attribute selectors.
  S.edoKey = (k, N) => {
    k = S.mod(k, N);
    if (!k) return '1/1';
    const e = S.edoSpell(k, N);
    return e ? `edo${e[1]}:${e[0]}` : 'c' + S.roundC((1200 * k) / N);
  };
  // the one rule for how a step of an EDO is written (the user, 2026-11-23), k unfolded and signed: [k, N], or null when
  // it is written as cents. Reduced, except that 2-, 3-, 4- and 6-EDO are twelfths (400 is 4\12, 600 6\12); whole cents
  // only in EDOs up to S.EDO_WHOLE (240 is 1\5, 50 1\24, but 20 stays 20, not 1\60: whole cents are exact and read as
  // they are; k\N is for an EDO people name or cents that never end, 1\7, 1\72); past S.EDO_MAX cents while they are
  // exact in S.CENTS_DIGITS decimals (1\200 is 6), else k\N of that EDO (1607\2800 stays exact)
  S.EDO_WHOLE = 24;
  S.edoSpell = (k, N) => {
    if (!k) return [0, 1];
    const g = S.gcd(k, N);
    k /= g; N /= g;
    if (12 % N === 0) return [(k * 12) / N, 12];
    const cents = N <= S.EDO_MAX ? 1200 % N === 0 && N > S.EDO_WHOLE : (1200 * 10 ** S.CENTS_DIGITS) % N === 0;
    return cents ? null : [k, N];
  };
  // a pitch kept as cents (a key, a typed size, a shut lock) holds this many decimals: two more than
  // the app's precision (S.EXACT, 1e-6¢), so 100 of them added up still land within it (each is off by at
  // most 5e-9¢) and the sum still reads as its ratio. Float error sits near 1e-11¢ and below
  S.CENTS_DIGITS = 8;
  S.roundC = (c) => +c.toFixed(S.CENTS_DIGITS);
  S.EXACT = 1e-6;   // two pitches closer than this are the same
  // how many decimals cents are written with, everywhere, deviations too (the user, 2026-11-05): five characters below
  // 1000¢, six from there (1199.2, 696.6, 23.46, 1.949, 0.036); decided after rounding (99.996 is 100.0); exactly 0 is
  // 0.0, a value that only rounds to zero 0.000. Below 1¢ four decimals until 2026-11-23 (0.0359: six characters, and a
  // deviation one wider than any other)
  const centsBand = (a) => (a >= 100 ? 1 : a >= 10 ? 2 : 3);
  S.centsDigits = (c) => {
    const a = Math.abs(c);
    if (a < S.EXACT) return 1;
    return Math.min(centsBand(a), centsBand(+a.toFixed(centsBand(a))));
  };
  // a pitch in Hz, everywhere: 2 decimals below 1000 Hz (0.01 Hz is 0.07¢ at middle C), 1 from there
  S.fmtHz = (f) => (+f.toFixed(2) < 1000 ? f.toFixed(2) : f.toFixed(1));
  // cents, no sign when positive, never −0.0
  // rounded as it is, also onto a whole octave (1199.999999 is 1200.0): the deviation beside it (−0.000¢, the 2/1's ±0.0¢)
  // and the tooltip say it isn't one. Kept off the octave for a day (1199.9, 2400.1: wrong by up to a last digit)
  S.fmtC = (c, k = S.centsDigits(c)) => (Math.abs(c) < 0.5 * 10 ** -k ? (0).toFixed(k) : (c < 0 ? '−' : '') + Math.abs(c).toFixed(k));
  // one spelling per pitch (the user, 2026-11-04: the app must be consistent): cents that are a step of an EDO, k\N
  // with N up to S.EDO_MAX (the Cycle's most steps), within S.EXACT, are that step, typed or computed: 700 is 7\12,
  // 171.42857143 1\7, a 19-step cycle's dots 19ths, written as S.edoSpell has it (400 is 4\12; 20 null: cents).
  // [k, N] or null; c unfolded, ≥ 0
  S.EDO_MAX = 120;
  // k\N is written as k\N while N has 4 digits at most, the budget of a ratio in tight places (15\122, 1607\2800); past
  // it as cents, the k\N in the tooltip and the copied text (only sums make one: 4\7 + 3.1234 is k\N of 840000000000)
  S.EDO_SHOWN = 9999;
  const edoMemo = new Map();
  S.edoOf = (c) => {
    const key = c.toFixed(9);
    if (!edoMemo.has(key)) {
      let e = null;
      for (let N = 1; N <= S.EDO_MAX && !e; N++) { const k = Math.round((c * N) / 1200); if (Math.abs(c - (1200 * k) / N) < S.EXACT) e = [k, N]; }
      edoMemo.set(key, e && S.edoSpell(e[0], e[1]));
    }
    return edoMemo.get(key);
  };
  S.centsKey = (c) => {
    const f = S.roundC(S.fold(c)), e = f > 0 && f < 1200 && S.edoOf(f);
    return f <= 0 || f >= 1200 ? '1/1' : e ? S.edoKey(e[0], e[1]) : 'c' + f;
  };
  const parseTemp = (str) => {
    let m = /^edo(\d+):(\d+)$/.exec(str);
    if (m) {
      const N = +m[1], k = +m[2];
      if (!N || !k || k >= N || !Number.isSafeInteger(N)) return null;
      const key = S.edoKey(k, N);   // one key per note (S.edoSpell): edo3:1 is edo12:4, edo60:1 c20
      if (key !== str) return parseTemp(key);
      // past S.EDO_SHOWN written as cents; the key, the copied text (S.tempText) and the tooltip (tip) stay k\\N
      const big = N > S.EDO_SHOWN, c = (1200 * k) / N;
      return { str, n: null, d: null, temp: true, edo: [k, N], cents: c, cls: 'pt', label: big ? `${S.fmtC(c)}¢` : `${k}\\${N}`, tip: big ? `${k}\\${N}` : '' };
    }
    m = /^c(\d+(?:\.\d+)?)$/.exec(str);
    const c = m && S.roundC(+m[1]);
    if (m && c > 0 && c < 1200 && S.edoOf(c)) return parseTemp(S.centsKey(c));   // one key per note: c700 is 7\12, as S.centsKey spells it
    if (m && c > 0 && c < 1200) return { str: 'c' + c, n: null, d: null, temp: true, cents: c, cls: 'pt', label: `${S.fmtC(c)}¢` };
    return null;
  };
  // A note is a ratio and a tempered part, as a complex number (the user, 2026-11-21): "3/2+c42" is 42¢ above 3/2,
  // "3/2-edo12:1" 1\12 below it. One key per note, folded as a whole and written as its pitch (the user, 2026-11-23): the
  // ratio in the octave, the tempered part signed so the two add up to the pitch, 3/2 − 42¢ is "3/2-c42" (S.mixKey makes
  // it); the key, the label and the link say the same. Either part alone is the note as before (3/2, c42, edo12:7). Made
  // exactly where notes add up (Lattice points, Spiral paths, partials of tempered tones) or typed ("3/2+42", "3/2 - 1\12");
  // never guessed from cents. r.mix, r.rpart (the ratio), r.tshown (the tempered part as written, r.down its minus) and
  // r.tpart (the same part folded into 0–1200¢, what arithmetic takes: S.noteParts); temp, as it has no n/d; its cents
  // the whole pitch, folded
  const mixInfo = (str) => {
    const m = /^(.+?)([+-])(c\d+(?:\.\d+)?|edo\d+:\d+)$/.exec(str);
    if (!m) return null;
    const rk = S.noteKey(m[1]), t = parseTemp(m[3]), a = rk && S.ratio(rk);
    if (!a || a.temp || !t) return null;
    const down = m[2] === '-', b = down ? S.ratio(tempNeg(t)) : t;
    const key = S.mixKey(rk, b.str);
    if (key !== str) return S.ratio(key);
    const sg = down ? '−' : '+';
    return { str, n: null, d: null, temp: true, mix: true, rpart: a, tpart: b, down, tshown: t, cents: S.fold(a.cents + b.cents), cls: 'pt pm',   // hollow as tempered, brown (pm)
      label: `${a.label} ${sg} ${t.label}`, wide: `${S.wideLabel(a)} ${sg} ${t.label}`, tip: t.tip ? `${a.label} ${sg} ${t.tip}` : '' };
  };
  // a tempered note's key the other way round, folded: 1200¢ minus it (edo12:1 is edo12:11, c42 is c1158)
  const tempNeg = (t) => (t.edo ? S.edoKey(-t.edo[0], t.edo[1]) : S.centsKey(1200 - t.cents));
  // a tempered note as text that reads back exactly (S.parseStep): k\\N, else its cents as kept (no ¢)
  S.tempText = (t) => (t.edo ? `${t.edo[0]}\\${t.edo[1]}` : String(S.roundC(t.cents)));
  // a ratio with a tempered part as a step's text, as it is written (signed: 3/2-42), so it reads back as that pitch
  S.mixText = (r) => `${r.rpart.str}${r.down ? '-' : '+'}${S.tempText(r.tshown)}`;
  // a note from its two parts: ratio a key or prime exponents (folded here), temp a tempered key or cents; null past
  // what a ratio key may hold
  S.mixKey = (ratio, temp) => {
    const rk = typeof ratio === 'string' ? S.noteKey(ratio) : S.ratioOfMonzo(ratio);
    const tk = typeof temp === 'number' ? S.centsKey(temp) : S.noteKey(temp);   // in its one spelling (1\200 is 6¢)
    if (!rk || !tk) return null;
    if (rk === '1/1' || rk === '2/1') return tk;
    // a tempered part within S.EXACT of a simple ratio is that ratio, as typed cents are (S.parseStep): 3/2 + 498.04499913
    // is 3/2 · 4/3, the 1/1; 3/2 + 386.31371386 is 15/8
    const tr = S.ratio(tk), q = tr && S.simpleRatio(tr.cents);
    if (q) return S.ratioOfMonzo(S.qMul(S.qParse(rk), q));
    if (tk === '1/1') return rk;
    // the pitch the two make, within S.EXACT of a simple ratio or of k\N, is that note, as any computed pitch is
    // (3/2 − 1.95500087¢ is 7\12, 5e-9¢ from it; it was a note of its own beside 7\12)
    const tot = S.fold(S.ratio(rk).cents + tr.cents), tq = S.simpleRatio(tot), te = !tq && S.edoOf(tot);
    if (tq) return S.qNote(tq);
    if (te) return S.edoKey(te[0], te[1]);
    // folded as a whole: the part down where up would pass the octave (3/2 + 1158¢ is 3/2-c42)
    return S.ratio(rk).cents + tr.cents >= 1200 - S.EXACT ? `${rk}-${tempNeg(tr)}` : `${rk}+${tk}`;
  };
  // [ratio key, tempered key] of a note ('1/1' for a part it hasn't)
  S.noteParts = (str) => {
    const r = S.ratio(str);
    if (!r) return null;
    return r.mix ? [r.rpart.str, r.tpart.str] : r.temp ? ['1/1', r.str] : [S.noteKey(str), '1/1'];
  };
  // a note shown by its cents alone: a tempered note that is no k\N
  S.isCents = (r) => !!r && r.temp && !r.edo && !r.mix;
  // a tempered part as an exact fraction of the octave, [n, d] BigInts in [0, 1): k\N is k/N, cents are kept with
  // S.CENTS_DIGITS decimals, so 42¢ is 42/1200 exactly; the 1/1 is 0/1; null for anything else
  const CENT_D = 1200n * 10n ** BigInt(S.CENTS_DIGITS);
  const gcdB = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };
  S.tempFrac = (key) => {
    if (key === '1/1') return [0n, 1n];
    const r = S.ratio(key);
    if (!r || !r.temp || r.mix) return null;
    const n = r.edo ? BigInt(r.edo[0]) : BigInt(Math.round(r.cents * 10 ** S.CENTS_DIGITS)), d = r.edo ? BigInt(r.edo[1]) : CENT_D, g = gcdB(n, d);
    return [n / g, d / g];
  };
  // and back, folded, spelled by S.edoSpell (as typed cents are: 100 is 1\12, 20 stays 20; 1\133 stays exact)
  S.tempKey = ([n, d]) => {
    const g = gcdB(n, d), m = (((n / g) % (d / g)) + d / g) % (d / g);
    return S.edoKey(Number(m), Number(d / g));   // spelled by S.edoSpell
  };
  // one note string (a ratio or a tempered note) -> everything we display about it
  // the cache keeps only the latest LONG_KEPT of keys past LONG_KEY characters: a 999-step Spiral's keys run to
  // thousands of digits each. Room for a whole scale of them and as many more: at 64, a scale of 983 long notes
  // parsed each again on every pass over it (Use as scale took 30 s)
  const infoCache = new Map(), longKeys = [], LONG_KEY = 200, LONG_KEPT = 2 * S.SCALE_MAX;
  const cacheInfo = (str, r) => {
    infoCache.set(str, r);
    if (str.length > LONG_KEY && longKeys.push(str) > LONG_KEPT) infoCache.delete(longKeys.shift());
  };
  // e: folded; nd its n/d while short (S.Q_DIGITS), else null, and n, d made only if asked for (nothing here asks)
  const ratioInfo = (str, e, c) => {
    const nd = S.qND(e, S.Q_DIGITS);
    const r = { str, e, nd, cents: c, cls: S.ratioClass(null, null, e), label: S.fmtRatio(nd, 4, e), long: false };
    if (nd) { r.n = nd[0]; r.d = nd[1]; } else {
      let big = null;
      const part = (i) => ({ get: () => (big || (big = S.qND(e)))[i], enumerable: true });
      Object.defineProperties(r, { n: part(0), d: part(1) });
    }
    return r;
  };
  S.ratio = (str) => {
    let r = infoCache.get(str);
    if (!r) {
      const e = S.qParse(str, Infinity), f = e && (isTwo(e) ? { e, c: 1200 } : S.qFold(e));
      r = f ? ratioInfo(String(str), f.e, f.c) : parseTemp(String(str)) || mixInfo(String(str));
      if (!r) return null;
      cacheInfo(str, r);
    }
    return r;
  };
  // A note's pitch exactly, in the units the logs are kept in (2⁻¹²⁸ of an octave, a BigInt, folded into [0, 1) octave;
  // 2/1 is 1): its cents as a double say nothing past about 10⁻¹³¢ near 700¢, where two ratios may still differ (the
  // user, 2026-11-24). { q, err }: err bounds how far q may be off (each prime's log is cut after 128 bits; a fraction
  // of the octave once). A ratio is its exponents' log sum, k\N and cents their fraction of the octave, a ratio with a
  // tempered part the two added (folded as its cents are)
  const pitchMemo = new Map();
  const pitchQ = (str) => {
    let v = pitchMemo.get(str);
    if (v) return v;
    const r = S.ratio(str);
    if (!r) return { q: 0n, err: 0n };
    const frac = (t) => { const f = S.tempFrac(t.str); return { q: (f[0] << LG_F) / f[1], err: 1n }; };
    const rat = (x) => ({ q: x.str === '2/1' ? LG_ONE : lgSum(x.e), err: Object.values(x.e).reduce((a, k) => a + BigInt(Math.abs(k)), 0n) });
    if (r.mix) { const a = rat(r.rpart), b = frac(r.tpart); v = { q: (a.q + b.q) % LG_ONE, err: a.err + b.err }; }
    else v = r.temp ? frac(r) : rat(r);
    if (pitchMemo.size > 20000) pitchMemo.clear();
    pitchMemo.set(str, v);
    return v;
  };
  S.pitchQ = pitchQ;
  S.LG_ONE = LG_ONE;
  // two notes in pitch order, exactly: by the logs while they tell, else two ratios by their products (n·d' against n'·d,
  // as BigInts: reached only within about 10⁻³⁰¢), else by key, so the order never depends on what was added first
  const bigOf = (e, sg) => { let x = 1n; for (const p in e) if (Math.sign(e[p]) === sg) x *= BigInt(p) ** BigInt(Math.abs(e[p])); return x; };
  S.pitchCmp = (a, b) => {
    if (a === b) return 0;
    const x = pitchQ(a), y = pitchQ(b), d = x.q - y.q;
    if (d > x.err + y.err) return 1;
    if (-d > x.err + y.err) return -1;
    const ra = S.ratio(a), rb = S.ratio(b);
    if (ra && rb && !ra.temp && !rb.temp) {
      const ea = ra.str === '2/1' ? { 2: 1 } : ra.e, eb = rb.str === '2/1' ? { 2: 1 } : rb.e;
      const l = bigOf(ea, 1) * bigOf(eb, -1), r = bigOf(eb, 1) * bigOf(ea, -1);
      if (l !== r) return l > r ? 1 : -1;
    }
    return a < b ? -1 : 1;
  };
  // a ratio note from its prime exponents ({prime: exponent}, not yet folded): its key, with S.ratio's entry made
  // from them, so a long product (a Spiral path) is never parsed again
  S.ratioOfMonzo = (o) => {
    const f = S.qFold(o), str = S.qText(f.e);
    if (!infoCache.has(str)) cacheInfo(str, ratioInfo(str, f.e, f.c));
    return str;
  };
  // [n, d] -> its text: n/d while short, else powers (S.qText)
  S.ratioKey = ([n, d]) => (S.isPlainRatio([n, d], S.Q_DIGITS) ? `${n}/${d}` : S.qText(S.monzoOf(n, d) || {}));
  const RATIO_TXT = /[/:*^x·⁰¹²³⁴⁵⁶⁷⁸⁹]/;
  // an interval as typed (Cycle steps, Spiral): a ratio (S.qParse), cents (700, 696.58¢, −5), or k\N; null if it reads
  // as none. A ratio's r is its exponents, not folded; t its one spelling (S.qText)
  S.parseStep = (txt) => {
    const t = String(txt).trim().replace(/¢$/, '').trim().replace('−', '-');
    if (RATIO_TXT.test(t)) {
      const e = S.qParse(t);   // and its note too: 3**999999 folds by 2**-1584960, past S.EXP_MAX, and has none
      return e && Math.abs(S.qFold(e).e[2] || 0) <= S.EXP_MAX ? { t: S.qText(e), c: S.qCents(e), r: e } : null;
    }
    // signed as edoStep writes a step down (−700 is −7\12), so every step's text reads back here
    const m = t.match(/^(-?\d+)\s*\\\s*(\d+)$/);
    // k and N as whole numbers a double holds exactly (2\9007199254740994 was read as 1\4503599627370497)
    if (m) return +m[2] && Number.isSafeInteger(+m[1]) && Number.isSafeInteger(+m[2]) && Math.abs(+m[1]) / +m[2] <= S.EXP_MAX ? edoStep(+m[1], +m[2]) : null;
    // cents and k\N no further than 2**999999 (S.EXP_MAX octaves), as far as a ratio goes: 10¹²¢ was a billion Spiral turns
    // cents within S.EXACT of a simple ratio are it (the user, 2026-11-23: 701.95500087 is 3/2 as kept in cents, so
    // 3/2 − 701.95500087 is ratio arithmetic, the 1/1); near is not the same: 702 stays cents
    if (/^-?(\d+\.?\d*|\.\d+)$/.test(t) && Math.abs(+t) <= 1200 * S.EXP_MAX) {
      // either way: −700 is 7\12 down (−7\12), as 700 is 7\12 (it stayed cents, −700)
      const c = S.roundC(+t), e = S.edoOf(Math.abs(c));
      if (e) return edoStep(Math.sign(c) * e[0], e[1]);
      const q = S.simpleRatio && S.simpleRatio(c);   // (defined further down)
      return q ? S.ratioStep(q) : { t: String(c), c };
    }
    return null;
  };
  // prime exponents as a step (S.parseStep's form): the one way a computed ratio becomes a step
  S.ratioStep = (e) => S.parseStep(S.qText(e));
  // k\N as a step (k signed), one spelling per interval (the user, 2026-11-04: 700 and 7\12 are one, as notes are):
  // whole octaves a ratio (12\12 is 2/1, 0\12 the 1/1), else as S.edoSpell writes it (1\3 is 4\12, 1\60 is 20)
  const edoStep = (k, N) => {
    const c = (1200 * k) / N, q = Math.round(c / 1200);
    // within S.EXACT of whole octaves it is them (1\1700000000 is the 1/1, as 0.0000006 is; it was a note of its own)
    if (Math.abs(c - 1200 * q) < S.EXACT) return S.ratioStep(octs(q));
    const e = S.edoSpell(k, N), v = S.roundC(c);
    return e ? { t: `${e[0]}\\${e[1]}`, c, edo: e } : v > 0 ? S.parseStep(String(v)) : { t: String(v), c: v };
  };
  // an interval as typed, taken as a note: what every note field and a link's notes read (p/q folded into the
  // octave, 2/1 kept as S.parseRatio keeps it; k\N; cents); null if it reads as none
  S.parseNote = (txt) => {
    const s = S.parseStep(txt);
    if (!s) return mixIn(txt);
    return s.r ? S.qNote(s.r) : s.edo ? S.edoKey(s.edo[0], s.edo[1]) : S.centsKey(s.c);
  };
  // a ratio, then + or - and cents or k\N: "3/2+42", "3/2 - 42", "3/2 + 1\12" (¢ and spaces as they come; the sign not
  // an exponent's, 3^-2). The tempered part folded as any note's: 3/2-42 is 3/2 + 1158¢
  const mixIn = (txt) => {
    const s = S.parseMixStep(txt);
    if (!s) return null;
    if (s.frac) return s.r ? S.qNote(s.r) : S.tempKey(s.frac);   // two tempered parts: their sum, folded (4\7+3; 700+500 is 2/1, as typed 2/1)
    return s.m ? S.mixKey(s.r, s.m.edo ? S.edoKey(s.m.edo[0], s.m.edo[1]) : S.centsKey(s.m.c)) : S.qNote(s.r);   // 3/2+0 is 3/2
  };
  // an exact fraction n/d of the octave ([BigInt, BigInt], unfolded, signed) as a step: whole octaves a ratio, else as
  // S.edoSpell writes it (4\7+3 is 1607\2800: exact, as S.tempKey keeps notes); frac kept. Down (n < 0) has no spelling that reads back (the Spiral
  // turns it, S.parts.spiral's upright)
  S.tempStep = ([n, d]) => {
    const g = gcdB(n, d) || 1n;
    n /= g; d /= g;
    if (d === 1n) { const o = S.ratioStep(octs(Number(n))); return o && { ...o, frac: [n, d] }; }
    // the same pitch as whole octaves or a simple ratio (S.EXACT) is it, decided before anything is written: no sum that
    // small is ever written as cents
    const c = (1200 * Number(n)) / Number(d), snap = octSnap(c);
    if (snap) return snap;
    const s = edoStep(Number(n), Number(d));
    return s && { ...s, frac: [n, d] };
  };
  // a step within S.EXACT of whole octaves or of a simple ratio (S.simpleRatio) is that ratio (the app's one rule for "the
  // same pitch": 700 + 500.0000001 is 2/1); else null
  const octSnap = (c) => {
    const q = Math.round(c / 1200);
    if (Math.abs(c - 1200 * q) < S.EXACT) return Math.abs(c - 1200 * q) > 0 ? S.ratioStep(octs(q)) : null;
    const r = S.simpleRatio(c);   // a sum that is a simple ratio within S.EXACT, as typed cents are
    return r ? S.ratioStep(r) : null;
  };
  const octs = (q) => (q ? { 2: q } : {});   // whole octaves as exponents
  // a step's tempered value as an exact fraction of the octave (k\N, or cents as kept), signed by k
  const tempFracOf = (x, k) => (x.edo ? [BigInt(k * x.edo[0]), BigInt(x.edo[1])] : [BigInt(k) * BigInt(Math.round(x.c * 10 ** S.CENTS_DIGITS)), CENT_D]);
  // a sum as typed, split into its terms: [{k: ±1, x: text}], a sign before the first term its own (−3/2 + 5/4 is 5/6);
  // + and − after ^ or * belong to an exponent (3^-2, 3**-2). lead: the first term was signed
  S.sumTerms = (txt) => {
    let t = String(txt).replace(/¢/g, '').replace(/−/g, '-').trim(), k = 1;
    const lead = /^[+-]/.test(t), out = [];
    if (lead) { k = t[0] === '-' ? -1 : 1; t = t.slice(1); }
    let i0 = 0;
    for (let i = 1; i < t.length; i++) {
      const ch = t[i];
      if ((ch !== '+' && ch !== '-') || /[\^*]\s*$/.test(t.slice(0, i))) continue;
      out.push({ k, x: t.slice(i0, i) }); k = ch === '-' ? -1 : 1; i0 = i + 1;
    }
    out.push({ k, x: t.slice(i0) });
    return { terms: out, lead };
  };
  S.SUM_TERMS = 64;   // the most terms a sum takes
  // a sum of intervals as one step (the user, 2026-11-23: any number of terms, any kinds; what a Spiral path does, typed
  // as one interval): the ratios multiply (3/2 + 5/4 is 15/8), the tempered parts add exactly (4\7 + 3 is 1607\2800),
  // whole octaves join whichever there is. The result is one spelling: a ratio, a tempered step, or a ratio with a
  // tempered part (S.parseStep's form with m {c, edo?}, signed: 3/2-42 is 42¢ below 3/2), in any order typed (3 + 3/2 is
  // 3/2+3). Null for a single term with no sign (S.parseStep's), a term that reads as none, more than S.SUM_TERMS terms,
  // or a tempered sum past what is kept exactly (2^53 in its fraction of the octave, S.EXP_MAX octaves)
  S.parseMixStep = (txt) => {
    const { terms, lead } = S.sumTerms(txt);
    if ((terms.length < 2 && !lead) || terms.length > S.SUM_TERMS) return null;
    let R = {}, n = 0n, d = 1n;
    for (const { k, x } of terms) {
      const s = S.parseStep(x);
      if (!s) return null;
      if (s.r) { R = S.qMul(R, s.r, k); continue; }
      const [a, b] = tempFracOf(s, k);
      n = n * b + a * d; d *= b;
      const g = gcdB(n, d) || 1n;
      n /= g; d /= g;
    }
    // the limits on the result only, as for the ratios: a sum's order never decides (1199998799 + 1201 − 1201 was refused
    // while − 1201 + 1201 was not, and 1\a + 1\b − 1\b for large coprime a, b)
    if (d >= SAFE || n >= SAFE || -n >= SAFE || n / d > BigInt(S.EXP_MAX) || -n / d > BigInt(S.EXP_MAX)) return null;
    if (!n) return S.ratioStep(R);
    // tempered with whole octaves: one tempered step (4\7 + 2/1 is 11\7)
    if (Object.keys(R).every((p) => p === '2')) return S.tempStep([n + BigInt(R[2] || 0) * d, d]);
    const t = S.tempStep([n, d]);   // the tempered part in its one spelling, a ratio when it is one (3/2 − 701.95500087)
    if (!t) return null;
    if (t.r) return S.ratioStep(S.qMul(R, t.r));
    return mixStep(R, t.edo ? { c: t.c, edo: t.edo } : { c: t.c });
  };
  // a step's text in either form: one part (S.parseStep) or a sum, a ratio with a tempered part among them (S.parseMixStep:
  // S.stepText writes 5/4+14 between a mixed note and a ratio, which S.parseStep alone can't read)
  S.readStep = (t) => S.parseStep(t) || S.parseMixStep(t);
  // why a typed interval or note reads as none (S.parseStep and S.parseMixStep both refused it): a few words for the toast
  // (S.refuse), the first term that fails named when there are several; null for an empty field. "Too large" says its
  // limit (the user, 2026-11-24): S.EXP_MAX octaves, 2^53 steps per octave for k\N and sums, 2^53 for a factor past 1000
  const TOO_FAR = `Too large (max. ${S.EXP_MAX} octaves)`, TOO_FINE = 'Too large (max. 2^53 steps per octave)';
  S.stepWhy = (txt) => {
    const { terms } = S.sumTerms(txt);
    if (!String(txt).trim()) return null;   // nothing typed: nothing to explain
    if (terms.length > S.SUM_TERMS) return `At most ${S.SUM_TERMS} terms`;
    const bad = terms.find(({ x }) => !S.parseStep(x));
    if (bad) {
      const why = termWhy(bad.x);
      return terms.length > 1 && why === NOT_READ ? `${NOT_READ}: ${bad.x.trim()}` : why;
    }
    // every term reads, and so does the sum: refused only as a note (S.noteKey: S.PRIMES_MAX), in a note's field
    const note = S.parseNote(txt), kw = note && S.keyWhy(note);
    if (kw) return kw;
    // every term reads: the sum is past what is kept exactly, too far or too fine (S.parseMixStep's limits)
    let oct = 0;
    for (const { k, x } of terms) oct += (k * S.parseStep(x).c) / 1200;
    return Math.abs(oct) > S.EXP_MAX ? TOO_FAR : TOO_FINE;
  };
  const NOT_READ = 'Only p/q, ¢ or k\\N';
  const termWhy = (x) => {
    const t = String(x).trim().replace(/¢$/, '').trim().replace('−', '-');
    if (!t) return 'A term is missing';
    const m = t.match(/^(-?\d+)\s*\\\s*(\d+)$/);
    if (m) return !+m[2] ? 'An EDO can’t have 0 steps' : Number.isSafeInteger(+m[1]) && Number.isSafeInteger(+m[2]) ? TOO_FAR : TOO_FINE;
    if (/^-?(\d+\.?\d*|\.\d+)$/.test(t)) return TOO_FAR;
    if (!RATIO_TXT.test(t)) return NOT_READ;
    const n = t.replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, '^1').replace(/\*\*/g, '^').replace(/[·x]/g, '*').replace(/\s+/g, '');
    const sides = n.split(/[/:]/), fs = sides.flatMap((f) => f.split('*'));
    if (sides.length > 2 || fs.some((f) => !/^\d+(\^-?\d+)?$/.test(f))) return NOT_READ;
    if (fs.some((f) => /^0+(\^|$)/.test(f))) return 'No 0 in a ratio';
    if (fs.some((f) => Math.abs(+(f.split('^')[1] || 1)) > S.EXP_MAX)) return `Exponents can be at most ${S.EXP_MAX}`;
    if (!S.qParse(t)) return fs.some((f) => !factorInt(BigInt(f.split('^')[0]))) ? 'Too large to factor (max. 2^53)' : `Exponents can be at most ${S.EXP_MAX}`;
    return TOO_FAR;
  };
  // a ratio (exponents) and a signed tempered part {c, edo?} as one step, in its one spelling (3/2-42, 8/5+1\6); the ratio
  // alone when the part is 0, a simple ratio when the two make one (octSnap)
  const mixStep = (r, m) => {
    const a = S.ratioStep(r);
    if (!a || !m.c) return a;
    const snap = octSnap(a.c + m.c);
    if (snap) return snap;
    // a k\N within S.EXACT is that k\N (3/2 − 1.95500087 is 7\12), as typed cents are
    const e = S.edoOf(Math.abs(a.c + m.c));
    if (e) return S.tempStep([BigInt(Math.sign(a.c + m.c) * e[0]), BigInt(e[1])]);
    const mt = m.edo ? `${Math.abs(m.edo[0])}\\${m.edo[1]}` : String(S.roundC(Math.abs(m.c)));
    return { t: `${a.t}${m.c < 0 ? '-' : '+'}${mt}`, c: a.c + m.c, r: a.r, m };
  };
  // a step's inverse, the same interval the other way (S.parseStep's or S.parseMixStep's form): 3/2 is 2/3, 3/2-42 is
  // 2/3+42, 1607\2800 down (S.tempStep: a spelling that doesn't read back), −700 is 7\12
  S.invStep = (s) => (s.frac ? S.tempStep([-s.frac[0], s.frac[1]])
    : s.m ? mixStep(S.qMul({}, s.r, -1), s.m.edo ? { c: -s.m.c, edo: [-s.m.edo[0], s.m.edo[1]] } : { c: -s.m.c })
    : s.r ? S.ratioStep(S.qMul({}, s.r, -1))
    : s.edo ? S.tempStep([BigInt(-s.edo[0]), BigInt(s.edo[1])])
    : S.parseStep(String(S.roundC(-s.c))));
  // the canonical string of a note, or null: "3:2" -> "3/2", 3^12/2^19 -> 531441/524288; tempered keys as they are
  // a note as kept, or null past what a kept note may be (S.EXP_MAX, S.PRIMES_MAX): what the scale and a link's scale
  // take (S.keyWhy says why not); S.anyKey with any number of primes, the Lattice's own notes (the user, 2026-11-24: they
  // only can't go in the scale)
  // a ratio's key only if it reads back: folded, its power of 2 within S.EXP_MAX too (3^700000 folds by 2^-1109473, a key
  // S.qParse refuses, so a scale or a store held a note it dropped on the next read)
  const foldReads = (e) => isTwo(e) || Math.abs(S.qFold(e).e[2] || 0) <= S.EXP_MAX;
  const keyOf = (x, cap) => {
    const e = S.qParse(x);
    if (e) {
      if (cap && S.oddPrimes(e) > S.PRIMES_MAX) return null;
      if (isTwo(e)) return '2/1';
      const f = S.qFold(e).e;   // folded once (S.qNote's own way), its 2s checked
      return Math.abs(f[2] || 0) <= S.EXP_MAX ? S.qText(f) : null;
    }
    const t = parseTemp(String(x)) || mixInfo(String(x));
    return t && t.str;
  };
  S.noteKey = (x) => keyOf(x, true);
  S.anyKey = (x) => keyOf(x, false);
  S.keyWhy = (x) => {
    const e = S.qParse(x, Infinity);
    if (!e) return null;
    if (Object.values(e).some((k) => Math.abs(k) > S.EXP_MAX) || !foldReads(e)) return S.TOO_BIG_EXP;
    return S.oddPrimes(e) > S.PRIMES_MAX ? S.TOO_MANY_PRIMES : null;
  };
  // the step from note a up to note b (+ an octave if wrap): a ratio between two ratios, k\N between
  // steps of one EDO (or of two where one divides the other: 12 and 24), else null (only its cents)
  S.stepLabel = (a, b, wrap = false) => {
    if (wrap && a.str === b.str) return '2/1';
    if (!a.temp && !b.temp) return S.fmtRatio(null, 4, S.qFold(S.qMul(b.e, a.e, -1)).e);   // 4 digits a side, as the rows beside it (5 until 2026-11-23)
    const frac = (r) => (r.edo ? r.edo : r.temp ? null : r.str === '1/1' ? [0, 1] : null);
    const fa = frac(a), fb = frac(b);
    if (!fa || !fb) return null;
    const N = (fa[1] * fb[1]) / S.gcd(fa[1], fb[1]);
    if (N > Math.max(fa[1], fb[1])) return null;
    const e = S.edoSpell((fb[0] * N) / fb[1] - (fa[0] * N) / fa[1] + (wrap ? N : 0), N);
    return e && `${e[0]}\\${e[1]}`;   // null: cents (S.edoSpell)
  };
  // an interval as a step field takes it (S.parseStep): from note a up to note b (+ an octave if wrap);
  // a ratio, k\N, else cents, in S.parseStep's one spelling
  S.stepText = (a, b, wrap = false) => {
    if (wrap && a.str === b.str) return '2/1';
    if (!a.temp && !b.temp) return S.qText(S.qFold(S.qMul(b.e, a.e, -1)).e);
    return mixedStepText(a, b, wrap) || S.parseStep(S.stepLabel(a, b, wrap) || String(S.roundC((wrap ? 1200 : 0) + b.cents - a.cents))).t;
  };
  // a note as its ratio part (prime exponents) and its tempered part, signed ({c, edo: [k, N] when k\N}): 3/2 − 14¢ is
  // 3/2 and −14¢, 7\12 is 1/1 and 7\12, 5/4 is 5/4 and nothing
  const noteParts = (r) => {
    if (!r.temp) return [r.e, { c: 0, edo: [0, 1] }];
    if (!r.mix) return [{}, r.edo ? { c: r.cents, edo: r.edo } : { c: r.cents }];
    const t = r.tshown, sg = r.down ? -1 : 1;
    return [r.rpart.e, t.edo ? { c: sg * t.cents, edo: [sg * t.edo[0], t.edo[1]] } : { c: sg * t.cents }];
  };
  // from a to b when one is a mixed note and the other a ratio or mixed: the ratio parts' step and the tempered parts'
  // (k\N while both are, else cents), so a step stays what it is (3/2 − 14¢ up to 15/8 is 5/4 + 14¢, not 400.3); null
  // otherwise (a note tempered alone, k\N or cents, makes the step k\N or cents, as before: 3/2 up to 7\12 is not 2/3 + 7\12)
  function mixedStepText(a, b, wrap) {
    if ([a, b].some((r) => r.temp && !r.mix)) return null;
    const [ea, ta] = noteParts(a), [eb, tb] = noteParts(b);
    let e = S.qMul(eb, ea, -1);
    if (!Object.keys(e).some((p) => p !== '2' && e[p])) return null;   // no ratio part between them: tempered alone
    let tt;
    if (ta.edo && tb.edo) {
      const N = (ta.edo[1] * tb.edo[1]) / S.gcd(ta.edo[1], tb.edo[1]), k = (tb.edo[0] * N) / tb.edo[1] - (ta.edo[0] * N) / ta.edo[1];
      if (!k) return null;   // the tempered parts cancel: a ratio (S.stepText's own path)
      const sp = S.edoSpell(Math.abs(k), N);
      tt = [Math.sign(k), sp ? `${sp[0]}\\${sp[1]}` : String(S.roundC(Math.abs(tb.c - ta.c)))];
    } else {
      const d = S.roundC(tb.c - ta.c);
      if (!d) return null;
      tt = [Math.sign(d), String(Math.abs(d))];
    }
    // the ratio part in the octave that makes the step's own size (b above a, past the octave when wrapped)
    const want = (wrap ? 1200 : 0) + b.cents - a.cents, k = Math.round((want - S.qCents(e) - (tb.c - ta.c)) / 1200);
    if (k) e = S.qMul(e, { 2: k });
    const s = S.parseMixStep(`${S.qText(e)}${tt[0] < 0 ? '-' : '+'}${tt[1]}`);
    return s && Math.abs(s.c - want) < 1e-6 ? s.t : null;
  }
  // the same interval for people (S.qTyped), within a label's digits: what a list row or step puts into a step field
  S.stepTyped = (a, b, wrap, digits) => (wrap && a.str === b.str) || a.temp || b.temp
    ? S.caretText(S.stepText(a, b, wrap)) : S.qTyped(S.qFold(S.qMul(b.e, a.e, -1)).e, digits);
  // the step fields (Cycle, Spiral): field -> put(text). While one has the focus (or put.open() says it is open: the
  // Cycle's, opened unfocused on touch), a press on a scale list row or step puts that interval into it (a row: its note
  // above the 1/1) instead of picking it
  S.stepFields = new Map();

  // The scale: one list of ratios for the whole app. Every tab adds to it ("Add to scale"), its
  // circle shows it on the rim, and the list under the circle plays and removes its notes.
  const loadList = (k) => { try { const v = JSON.parse(localStorage.getItem(k)); return Array.isArray(v) ? v : null; } catch (e) { return null; } };
  // 2/1 is the 1/1, folded: one note, as its Add button says
  const keysOf = (list, key = S.noteKey) => [...new Set(list.map(key).filter(Boolean).map((x) => (x === '2/1' ? '1/1' : x)))];
  // Notes within S.EXACT of each other are one note, kept in its most exact spelling: a ratio, then k\N, then a ratio
  // with a tempered part, then cents; of two alike the shorter key (the user, 2026-11-24: 611.73000519 typed before
  // 729/512 was added made two notes 2·10⁻⁹¢ apart, while typed after it, it read as 729/512 (S.simpleRatio's scale
  // ratios), so the order of adding decided). Two ratios are never one: they are exact, and differ however close
  // (9007199254740881/9007199254740847 is 6.5·10⁻¹²¢ above the 1/1; merged, it could not be added beside it, the
  // user, 2026-11-24). { list: sorted, to: Map of each merged key to the one kept }
  const exactRank = (s) => { const r = S.ratio(s); return r.mix ? 2 : r.edo ? 1 : r.temp ? 3 : 0; };
  const better = (a, b) => exactRank(a) - exactRank(b) || a.length - b.length || (a < b ? -1 : 1);
  const joins = (a, b) => exactRank(a) > 0 || exactRank(b) > 0;
  const mergePitches = (keys) => {
    const cs = (s) => S.ratio(s).cents, ks = [...keys].sort(S.pitchCmp), out = [], to = new Map();
    const join = (i, k) => { const w = better(k, out[i]) < 0 ? k : out[i]; to.set(w === k ? out[i] : k, w); out[i] = w; };
    for (const k of ks) { const l = out.length - 1; if (l >= 0 && cs(k) - cs(out[l]) < S.EXACT && joins(k, out[l])) join(l, k); else out.push(k); }
    // across the octave: a note within S.EXACT below 1200¢ is the lowest one an octave up
    if (out.length > 1 && cs(out[0]) + 1200 - cs(out[out.length - 1]) < S.EXACT && joins(out[0], out[out.length - 1])) join(0, out.pop());
    for (const [k, w] of to) { let x = w; while (to.has(x)) x = to.get(x); to.set(k, x); }
    return { list: out, to };
  };
  const clean = (list) => mergePitches(keysOf(list)).list;
  // the scale and its mutes from any spellings: a merged note is silent when any of its spellings was
  const scaleOf = (list, silent) => {
    const m = mergePitches(keysOf(list));
    return { scale: m.list, silent: new Set(keysOf(silent).map((x) => m.to.get(x) ?? x).filter((x) => m.list.includes(x))) };
  };
  // a first visit: the 1/1 alone. The stored notes are read at the end of this file (readStored): reading a note may
  // need anything defined here (a ratio with cents asks S.simpleRatio, which is further down: read here, it threw and
  // the page stayed blank)
  S.scale = ['1/1'];
  // silent notes stay in the scale (list, rim) but Scale, Chord and the keys leave them out
  S.silent = new Set();
  // Undo: the states before each change of notes or mutes, for this page's life; Redo: those undone, until a fresh change
  const snap = () => ({ scale: [...S.scale], silent: [...S.silent] });
  const undos = [], redos = [];
  let stepping = false;   // an undo or redo is being saved: it is no fresh change
  let kept = snap();
  let linkMark = 0;   // how many undos there were when the link began: going further back ends it
  const saveScale = () => {
    S.scale.sort(S.pitchCmp);   // exactly (S.pitchCmp): two ratios one double apart were in the order they were added
    S.silent.forEach((x) => { if (!S.scale.includes(x)) S.silent.delete(x); });
    const now = snap();
    // only the mutes changed: 'mute', which only what shows or plays the mutes follows (the list's rows and steps, the rims'
    // dots, the keys, a sounding Chord); 'scale' made every view draw anew, 140 ms for one M in a 1000-note scale
    const mutes = now.scale.join() === kept.scale.join() && now.silent.join() !== kept.silent.join();
    if (JSON.stringify(now) !== JSON.stringify(kept)) {
      if (!stepping) { undos.push(kept); redos.length = 0; if (undos.length > 200) { undos.shift(); linkMark = Math.max(0, linkMark - 1); } }
      kept = now;
    }
    S.keep('scales.scale', JSON.stringify(S.scale));
    S.keep('scales.silent', JSON.stringify([...S.silent]));
    if (mutes) { S.emit('mute'); return; }
    document.querySelectorAll('[data-add]').forEach((b) => { const on = !!S.scaleKey(b.dataset.add); b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); b.title = addTip(on, b.dataset.add); b.disabled = !addable(b.dataset.add); });
    if (S.latticeNotes && S.latticeNotes.linked) { const r = scaleRatios(); if (r.join() !== S.latticeNotes.notes.join()) { S.latticeNotes.notes = r; latticeSave(); } }
    S.emit('scale');
  };
  S.inScale = (str) => S.scale.includes(str);
  // the scale's note for any spelling: the note itself, or the one it would merge into (c611.73000519 is 729/512 there),
  // null when adding it adds a note or respells one (a ratio for those cents). What Add to scale and the list's fields go by
  S.scaleKey = (str) => {
    str = S.noteKey(str);
    if (str === '2/1') str = '1/1';
    if (!str || S.inScale(str)) return str || null;
    const c = S.ratio(str).cents;
    for (const m of S.scale) {
      const d = Math.abs(c - S.ratio(m).cents);
      if (Math.min(d, 1200 - d) < S.EXACT && joins(m, str) && better(m, str) < 0) return m;
    }
    return null;
  };
  S.isSilent = (str) => S.silent.has(str);
  S.audible = () => S.scale.filter((x) => !S.silent.has(x));
  // setSilent, addToScale and removeFromScale take any spelling of a note (c700, 7:4): the scale holds canonical keys only
  S.setSilent = (str, on) => { str = S.noteKey(str); if (!S.inScale(str) || on === S.isSilent(str)) return; on ? S.silent.add(str) : S.silent.delete(str); saveScale(); };
  // false, and no change, past S.SCALE_MAX (what offers it is off by then: this is the last guard)
  S.setScale = (list, silent) => {
    const o = scaleOf(list, silent || [...S.silent]);
    if (o.scale.length > S.SCALE_MAX) return false;
    ({ scale: S.scale, silent: S.silent } = o);
    saveScale();
    return true;
  };
  // whether these notes would fit in beside the scale's (merged as the scale merges them)
  S.fitsScale = (list) => list.length + S.scale.length <= S.SCALE_MAX || scaleOf([...S.scale, ...list], []).scale.length <= S.SCALE_MAX;
  S.scaleFull = () => S.scale.length >= S.SCALE_MAX;
  // a note at the pitch of one in the scale replaces it if spelled more exactly (S.setScale merges them), else is no change
  S.addToScale = (str) => { str = S.noteKey(str); if (!str || str === '2/1' || S.inScale(str)) return; S.setScale([...S.scale, str]); };
  // As many of list's notes, in its order, as the scale holds beside base's (Use as scale, Add to scale: the user,
  // 2026-11-24, which ones doesn't matter, Undo is easy): { list: base and those, full: how many pitches stayed out for
  // room }. A note at a pitch already in takes no room (it merges, as mergePitches merges); one no key can hold
  // (S.noteKey) can't be added at all, so it isn't counted (the user, 2026-11-24: notes that can be added come first)
  S.fillScale = (base, list) => {
    const cs = (k) => S.ratio(k).cents, at = (arr, c) => { let lo = 0, hi = arr.length; while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m][0] < c) lo = m + 1; else hi = m; } return lo; };
    // an entry at this pitch that it joins: beside where it would go, or across the octave from the other end
    const has = (arr, c, k) => {
      const i = at(arr, c), near = (j) => j >= 0 && j < arr.length && Math.min(Math.abs(arr[j][0] - c), 1200 - Math.abs(arr[j][0] - c)) < S.EXACT && joins(k, arr[j][1]);
      return near(i - 1) || near(i) || near(0) || near(arr.length - 1);
    };
    const put = (arr, c, k) => arr.splice(at(arr, c), 0, [c, k]);
    const kept = [], gone = [], add = [];
    for (const b of keysOf(base)) if (!has(kept, cs(b), b)) put(kept, cs(b), b);
    let room = S.SCALE_MAX - kept.length;
    for (const x of list) {
      const k0 = S.noteKey(x), k = k0 === '2/1' ? '1/1' : k0;   // folded into the octave they are one note
      if (!k) continue;
      const c = cs(k);
      if (has(kept, c, k)) add.push(k);
      else if (room > 0) { room--; put(kept, c, k); add.push(k); } else if (!has(gone, c, k)) put(gone, c, k);
    }
    return { list: [...base, ...add], full: gone.length };
  };
  // the scale set to fill's list (anything left out said in a toast); false if it couldn't be (a chain of notes each
  // within S.EXACT of the next merges otherwise than fill counts: the last ones go until it holds)
  S.fillTo = (base, list) => {
    const f = S.fillScale(base, list), l = f.list;
    let full = f.full;
    while (l.length > base.length && !S.setScale(l)) { l.pop(); full++; }
    if (full) S.toast(`${full} note${full === 1 ? '' : 's'} not added (scale full)`);
    return l.length > base.length || !list.length;
  };
  S.addAllToScale = (list) => S.fillTo(S.scale, list);   // one undo
  S.removeFromScale = (str) => { str = S.noteKey(str); const i = S.scale.indexOf(str); if (i < 0) return; S.scale.splice(i, 1); saveScale(); };
  S.canUndoScale = () => undos.length > 0;
  S.canRedoScale = () => redos.length > 0;
  const stepTo = (o) => {
    S.scale = [...o.scale]; S.silent = new Set(o.silent);
    stepping = true;
    try { saveScale(); } finally { stepping = false; }
  };
  S.undoScale = () => {
    const o = undos.pop();
    if (!o) return;
    redos.push(snap());
    if (S.latticeNotes.linked && undos.length < linkMark) S.latticeNotes.setLinked(false);
    stepTo(o);
  };
  S.redoScale = () => {
    const o = redos.pop();
    if (!o) return;
    undos.push(snap());
    stepTo(o);
  };
  // the Lattice tab's own notes, what its preset menu chooses and Edit changes, as the Cycle's are the Cycle tab's:
  // apart from the scale unless linked, then they are the scale. Any notes, tempered ones too (a Lattice of k\N steps
  // chooses them). A first visit: the 1/1 alone
  const scaleRatios = () => [...S.scale];
  const latticeClean = (list) => mergePitches(keysOf(list, S.anyKey)).list.sort((a, b) => S.ratio(a).cents - S.ratio(b).cents);
  const latticeSave = () => {
    S.keep('scales.latNotes', JSON.stringify(S.latticeNotes.notes));
    if (S.latticeNotes.linked && scaleRatios().join() !== S.latticeNotes.notes.join()) S.setScale(S.latticeNotes.notes);
    S.emit('latticeset');
  };
  S.latticeNotes = {
    notes: ['1/1'],   // the stored ones: readStored
    has: (str) => S.latticeNotes.notes.includes(str),
    // as many as a scale holds; linked, they are the scale, so a note the scale can't keep (S.noteKey) stays out
    set: (list) => {
      let ns = latticeClean(list);
      if (ns.length > S.SCALE_MAX) return;
      if (S.latticeNotes.linked) ns = ns.filter((x) => S.noteKey(x));
      S.latticeNotes.notes = ns; latticeSave();
    },
    add: (str) => {
      if (str === '2/1' || S.latticeNotes.has(str)) return;
      if (S.latticeNotes.linked && !S.noteKey(str)) { S.refuse(null, S.keyWhy(str)); return; }   // linked, they are the scale: a point past S.PRIMES_MAX is shown, not kept
      S.latticeNotes.set([...S.latticeNotes.notes, str]);
    },
    remove: (str) => { if (S.latticeNotes.has(str)) S.latticeNotes.set(S.latticeNotes.notes.filter((x) => x !== str)); },
    setLinked: (on) => {
      if (on === S.latticeNotes.linked) return;
      S.latticeNotes.linked = on;
      if (on) linkMark = undos.length;
      S.keep('scales.latLink', JSON.stringify(on ? [1] : []));
      S.emit('latticelink');
    },
    // the source replaces the other as far as that can hold it: the scale all of it, these notes its ratios
    linkTo: () => {
      S.useAsScale(S.latticeNotes.notes);   // a note the scale can't keep stays out (S.fillScale), and out of these
      S.latticeNotes.setLinked(true);
      if (scaleRatios().join() !== S.latticeNotes.notes.join()) { S.latticeNotes.notes = latticeClean(scaleRatios()); latticeSave(); }
    },
    linkFrom: () => { S.latticeNotes.set(scaleRatios()); S.emit('preset'); S.latticeNotes.setLinked(true); },
    // these notes join the scale, and the Lattice keeps its own (Add to scale: the user's idea, 2026-11-19): linked only
    // if the two are then the same, else left apart (the user, 2026-11-21: the scale's notes don't come in); the view
    // stays where it is
    linkAdd: () => { S.addAllToScale(S.latticeNotes.notes); if (S.latticeNotes.linkWay() === 'same') S.latticeNotes.setLinked(true); },
    // which way needs asking only when both hold something different
    linkWay: () => {
      if (scaleRatios().join() === S.latticeNotes.notes.join()) return 'same';
      if (!S.latticeNotes.notes.length) return 'from';
      return !S.scale.length || S.scale.join() === '1/1' ? 'to' : 'ask';
    },
  };
  // linked from the start
  const storedLink = loadList('scales.latLink');
  S.latticeNotes.linked = storedLink ? storedLink[0] === 1 : true;
  // "Add to scale" next to a ratio, an icon alone: a round icon button, a plus while the note is out; ticked, on as every
  // toggle, while it is in, and pressed again it takes it out. Drawn, not glyphs; its title says what a press does (addTip),
  // its name stays "In scale" with aria-pressed saying which.
  // 2/1 adds the 1/1: folded into the octave they are one note
  // A note the app can't read back (S.noteKey: an exponent over S.EXP_MAX, a long Spiral path) can't go in, nor any into a
  // full scale (S.SCALE_MAX): disabled, as Undo with nothing to undo
  // In the scale by its pitch (S.scaleKey): a spelling the scale holds as another is in, and a press takes that one out
  S.addBtn = (str) => { const on = !!S.scaleKey(str); return str === '2/1' ? S.addBtn('1/1') :
    `<button class="icon-btn add-btn${on ? ' on' : ''}" data-add="${str}" aria-pressed="${on}" title="${addTip(on, str)}" aria-label="In scale"${addable(str) ? '' : ' disabled'}>` +
    '<svg viewBox="0 0 16 16" aria-hidden="true"><path class="plus" d="M8 3.5v9M3.5 8h9"/><path class="tick" d="M3.6 8.4l2.8 2.8 6-6.4"/></svg></button>'; };
  function addTip(on, str) { return on ? 'Remove from scale' : S.keyWhy(str) || (S.scaleFull() ? `Scale full: ${S.SCALE_MAX} notes` : 'Add to scale'); }   // disabled, it says why
  // in the scale (a press takes it out), or readable and with room for it (a full scale takes no more: S.SCALE_MAX)
  function addable(str) { return !!S.scaleKey(str) || (!!S.noteKey(str) && !S.scaleFull()); }
  document.addEventListener('click', (e) => {
    const b = e.target.closest('[data-add]');
    if (b) { e.stopPropagation(); const k = S.scaleKey(b.dataset.add); k ? S.removeFromScale(k) : S.addToScale(b.dataset.add); return; }
    const m = e.target.closest('[data-mute]');
    if (m) { e.stopPropagation(); S.setSilent(m.dataset.mute, !S.isSilent(m.dataset.mute)); S.emit('pick', m.dataset.mute); }   // muting also picks the note
  });
  // these buttons sit inside pressable things (a list row, a partial): pressing them plays nothing
  document.addEventListener('pointerdown', (e) => { if (e.target.closest('[data-add], [data-mute], [data-more], .srow-edit')) e.stopPropagation(); }, true);

  /* ---------- note names ---------- */

  const NAMES = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
  S.NAMES = NAMES;   // the pitch clock's letters
  S.midiFreq = (m) => S.settings.anchorHz * 2 ** ((m - S.settings.anchorMidi) / 12);
  S.freqMidi = (f) => S.settings.anchorMidi + 12 * Math.log2(f / S.settings.anchorHz);
  S.baseFreq = () => S.midiFreq(S.settings.base);
  // a ratio's pitch above the 1/1, oct octaves up
  // a pitch c cents above the 1/1; every note's frequency comes from here
  S.centsFreq = (c) => S.baseFreq() * 2 ** (c / 1200);
  S.ratioFreq = (str, oct = 0) => S.centsFreq(S.ratio(str).cents + 1200 * oct);
  // a run that climbs (Chain, Path), cents above the 1/1 to frequencies at their real height: its lowest note is the
  // 1/1 or above (a run that goes down moves up by whole octaves), and it goes on past hearing, never back into it (the user's call)
  S.climb = (cs) => {
    const k = Math.max(0, Math.ceil(-Math.min(...cs) / 1200 - S.EXACT / 1200));
    return cs.map((c) => S.centsFreq(c + 1200 * k));
  };
  S.baseIdx = () => S.mod(S.settings.base, 12);
  S.noteOf = (f) => {
    const m = S.freqMidi(f);
    const r = Math.round(m);
    return { name: NAMES[S.mod(r, 12)], oct: Math.floor(r / 12) - 1, dev: (m - r) * 100 };
  };
  S.midiName = (m) => NAMES[S.mod(m, 12)] + (Math.floor(m / 12) - 1);
  // nearest 12-TET note to a pitch given in cents above 1/1
  S.nearestET = (cents) => {
    const s = Math.round(cents / 100);
    return { name: NAMES[S.mod(S.baseIdx() + s, 12)], dev: cents - s * 100 };
  };
  // spelling on the line of fifths (k fifths above C)
  S.fifthName = (k) => {
    const letter = 'FCGDAEB'[S.mod(k + 1, 7)];
    const acc = Math.floor((k + 1) / 7);
    const n = Math.abs(acc), sign = acc > 0 ? '♯' : '♭';
    return letter + (n > 3 ? S.sub(n) + sign : sign.repeat(n));   // from four on, how many: C₂₄♭ (lowered: a plain C24 reads as an octave, a raised C⁶ as a sixth chord)
  };
  S.baseFifths = () => { let k = S.mod(7 * S.baseIdx(), 12); if (k > 7) k -= 12; return k; };
  // a ratio's note name and its deviation from that 12-TET note: spelled on the line of fifths when
  // it is made of 3, 5 and 7 (as on the lattice: 5/4 is four fifths up, 7/4 two down), else nearest.
  // Settled (the user, 2026-10-31, and again 2026-11-24): the spelled name stays even when its key is not the nearest one,
  // so its deviation can pass ±50¢ (3⁶⁶⁵ / 2¹⁰⁵⁴ is C₉₅♯ +100.1¢: 95 sharps on C is B in 12-TET). That is what the name
  // means; the readout gives the nearest key (S.noteOf). Long names are a matter of width only: the count keeps them
  // to a letter, digits and a sign, and Lattice nodes fit their text. Don't propose the nearest name again
  S.spell = (str) => {
    const r = S.ratio(str);
    if (r.temp) return S.nearestET(r.cents);   // tempered: the nearest note
    const e = r.e;
    if (Object.keys(e).some((p) => e[p] && p > 7)) return S.nearestET(r.cents);
    const k = (e[3] || 0) + 4 * (e[5] || 0) - 2 * (e[7] || 0);
    return { name: S.fifthName(S.baseFifths() + k), dev: S.signed(r.cents - S.mod(k * 700, 1200)) };
  };

  // a readout's cents and deviations show one decimal; the tooltip the cents and the deviation to
  // S.CENTS_DIGITS, as a cents note holds them (past that a double shows only float error: 3/2 is
  // 701.955000865386, Carlos β's step 63.832932570000004; 700.1423 − 700 is 0.14229999999997744)
  S.exactC = (c) => `${S.roundC(c)}¢`;
  // a frequency to 7 decimals (1e-7 Hz is under S.EXACT's 1e-6¢ at middle C), trailing zeros dropped: the readouts' Hz tooltip
  S.exactHz = (f) => `${+f.toFixed(7)} Hz`;
  S.exactDev = (c) => {
    const v = S.roundC(c);
    return (v < 0 ? '−' : v > 0 ? '+' : '±') + Math.abs(v) + '¢';
  };
  // c cents above the 1/1 against the nearest 12-TET step (the 1/1 is one), from the cents themselves:
  // S.noteOf's, from a frequency, carries float error
  S.etDev = (c) => c - 100 * Math.round(c / 100);
  // an interval (S.parseStep's form, or S.parseMixStep's) as written where there is room (a chip, the readout): n/d up to 6
  // digits a side, k\N, else cents; a ratio with a tempered part as both, 8/5 + 1\6
  S.ivText = (s) => {
    const r = (e) => S.fmtRatio(null, S.WIDE_DIGITS, e);
    // k\\N past S.EDO_SHOWN as cents, as notes are written (S.stepTip holds the k\\N)
    const kn = (e, c) => (e[1] > S.EDO_SHOWN ? `${S.fmtC(c)}¢` : `${Math.abs(e[0])}\\${e[1]}`);
    if (s.m) return `${r(s.r)} ${s.m.c < 0 ? '−' : '+'} ${s.m.edo ? kn(s.m.edo, Math.abs(s.m.c)) : `${S.fmtC(Math.abs(s.m.c))}¢`}`;
    return s.r ? r(s.r) : s.edo ? (s.edo[1] > S.EDO_SHOWN ? kn(s.edo, s.c) : s.t) : `${S.fmtC(s.c)}¢`;
  };
  // the readout: the selection (S.sel), one for every tab; each side panel has its box (S.sideTop), drawn whenever the
  // selection, the scale or the settings change, so no view draws it. A note: its ratio and "Add to scale", then cents ·
  // Hz · nearest 12-TET note and deviation; nothing selected: an empty placeholder of the same height. An interval
  // (S.sel.iv; the user, 2026-11-22): what sounds is two tones, so the headline is its size, unfolded, and the line below
  // its cents, its octaves and the note + adds (0 oct + 3/2); no Hz or note name, since neither tone that sounds
  // has them. The headline plays the selection (S.playSel)
  // SPOKEN: what a screen reader says for a note or a step (aria-label, the readout's live line; the user, 2026-12-08:
  // 3^2/2^3 was read "three caret 2 slash 2 caret 3"): a ratio short enough to say (6 digits a side) as "9 over 8", else
  // its powers ("3 to the 29, over 2 to the 45"); k\N as "2 steps of 12"; cents as "702.0 cents" (¢ is read "cent")
  const sayExp = (e, powers = false) => {
    const nd = !powers && S.qND(e, S.WIDE_DIGITS);
    if (nd) return `${nd[0]} over ${nd[1]}`;   // 1 over 1, 2 over 1: as a ratio is said
    const side = (sg) => Object.keys(e).map(Number).sort((a, b) => a - b).filter((p) => Math.sign(e[p]) === sg)
      .map((p) => (Math.abs(e[p]) > 1 ? `${p} to the ${Math.abs(e[p])}` : `${p}`)).join(' times ');
    const n = side(1) || '1', d = side(-1);
    return d ? `${n}, over ${d}` : n;
  };
  const sayC = (c) => `${S.fmtC(c).replace('−', 'minus ')} cents`;
  const sayEdo = ([k, N]) => `${Math.abs(k)} ${Math.abs(k) === 1 ? 'step' : 'steps'} of ${N}`;
  S.sayCents = sayC;
  S.spoken = (str) => {
    const r = str && S.ratio(str);
    if (!r) return String(str || '');
    if (r.mix) return `${S.spoken(r.rpart.str)} ${r.down ? 'minus' : 'plus'} ${r.tshown.edo ? sayEdo(r.tshown.edo) : sayC(r.tshown.cents)}`;
    if (r.temp) return r.edo ? sayEdo(r.edo) : sayC(r.cents);
    return sayExp(r.str === '2/1' ? { 2: 1 } : r.e);
  };
  // a text as written for people (a copy line: 9/8, 3^2/2^3, 203.91000173¢, 7\12), said as it is written
  S.spokenText = (t) => {
    t = String(t).trim();
    if (t.endsWith('¢')) return `${t.slice(0, -1).replace('−', 'minus ').replace(/^-/, 'minus ')} cents`;
    const kn = /^(-?\d+)\\(\d+)$/.exec(t);
    if (kn) return sayEdo([+kn[1], +kn[2]]);
    const e = S.qParse(t, Infinity);
    return e ? sayExp(e, /[\^*]/.test(t)) : t;
  };
  S.spokenStep = (s) => {
    if (!s) return '';
    if (s.m) return `${sayExp(s.r)} ${s.m.c < 0 ? 'minus' : 'plus'} ${s.m.edo ? sayEdo(s.m.edo) : sayC(Math.abs(s.m.c))}`;
    return s.r ? sayExp(s.r) : s.edo ? sayEdo(s.edo) : sayC(s.c);
  };
  // the readout said aloud (ui.js speaks it when the selection changes): the note, its cents, its note name and octave;
  // an interval its size
  S.readSpoken = () => {
    const { note, iv } = S.sel, r = note && S.ratio(note);
    if (!r) return '';
    if (iv) return `Interval ${S.spokenStep(iv.s)}, ${sayC(iv.s.c)}`;
    const n = S.noteOf(S.ratioFreq(r.str, S.noteOct(r.str))), name = `${n.name} ${n.oct}`;
    return S.isCents(r) ? `${sayC(r.cents)}, ${name}` : `${S.spoken(r.str)}, ${sayC(r.cents)}, ${name}`;
  };
  const readHTML = () => {
    const { note, iv } = S.sel, r = note && S.ratio(note);
    if (!r) return '<div class="big"><span class="mono hl none">&nbsp;</span></div><div class="sub mono">&nbsp;</div>';
    if (iv) {
      // the line below: its cents, then its octaves and the note + adds (the user, 2026-11-22: 2421.5¢ · 2 oct + 81/80;
      // 2026-11-23: always, 0 oct + 3/2, and whole octaves + 1/1: 2/1 is 1 oct + 1/1, 1/1 is 0 oct + 1/1); one line, cut
      // with "…" (the folded note differs from the headline only in its power of 2, and the headline opens)
      const txt = S.ivText(iv.s), fc = S.fold(iv.s.c), oct = Math.round((iv.s.c - fc) / 1200), one = fc < S.EXACT;
      const nt = one ? '1/1' : S.isCents(r) ? `${S.fmtC(r.cents)}¢` : S.labelHTML(S.wideLabel(r));
      const parts = `${oct} oct + <span title="${S.exactC(one ? 0 : r.cents)}">${nt}</span>`;
      return `<div class="big"><span class="sr-only">Interval ${S.spokenStep(iv.s)}</span><span class="mono hl" data-ro aria-hidden="true" data-rn="${iv.ends.join(' ')}" title="${S.stepTip(iv.s, txt)}">${S.breakHTML(S.labelHTML(txt))}</span>${S.addBtn(r.str)}</div>
      <div class="sub mono iv"><span class="sr-only">${sayC(iv.s.c)}, ${oct} ${oct === 1 ? 'octave' : 'octaves'} plus ${one ? '1 over 1' : S.spoken(r.str)}</span><span aria-hidden="true"><b title="${S.exactC(iv.s.c)}">${S.fmtC(iv.s.c)}¢</b> · ${parts}</span></div>`;
    }
    const f = S.ratioFreq(r.str, S.noteOct(r.str)), n = S.noteOf(f);   // the octave a key played it in
    // a pitch in cents is its own headline; the cents open the line below all the same, where a tap on a touch
    // screen shows every digit (.tip-pop; the headline plays)
    const c = `<b title="${S.exactC(r.cents)}">${S.fmtC(r.cents)}¢</b>`, inC = S.isCents(r), nd = S.ndTip(r, S.wideLabel(r));
    return `<div class="big"><span class="sr-only">${S.isCents(r) ? sayC(r.cents) : S.spoken(r.str)}</span><span class="mono hl" data-ro aria-hidden="true" data-rn="${r.str}"${inC ? ` title="${S.exactC(r.cents)}"` : nd ? ` title="${nd}"` : r.tip ? ` title="${r.tip}"` : ''}>${inC ? `${S.fmtC(r.cents)}¢` : S.breakHTML(S.labelHTML(S.wideLabel(r)))}</span>${S.addBtn(r.str)}</div>
      <div class="sub mono"><span class="sr-only">${sayC(r.cents)}, ${S.fmtHz(f)} hertz, ${n.name} ${n.oct}${S.fmtDev(n.dev).startsWith('±') ? '' : ' ' + S.fmtDev(n.dev).replace('−', 'minus ').replace('+', 'plus ').replace('¢', ' cents')}</span><span aria-hidden="true">${c} · <span title="${S.exactHz(f)}">${S.fmtHz(f)} Hz</span> · <b>${n.name}${n.oct}</b> <span title="${S.exactDev(S.etDev(r.cents))}">${S.fmtDev(n.dev)}</span></span></div>`;
  };
  S.readBox = () => `<div class="readout">${readHTML()}</div>`;
  S.showRead = () => { const h = readHTML(); document.querySelectorAll('.readout').forEach((el) => { el.innerHTML = h; }); S.lightRead?.(); };
  // Ratios are stored wherever they are known. A computed size (the Cycle's free steps and notes, the
  // Spiral's notes past a tempered step) is read back as one only in good faith: the simplest ratio
  // within the app's precision (S.EXACT: a sum of values kept to S.CENTS_DIGITS still finds its ratio; about 1 in
  // 40 000 other values reads as one by chance) with a denominator up to
  // S.SIMPLE_D, what "simple" means here (every everyday or dip chip is far inside it, 16/15 the most).
  // its prime exponents, not folded (a step may span more than an octave), or null. Raise the cap if a
  // simple ratio is ever missed
  S.SIMPLE_D = 256;
  // also read back, at any octave, though their denominators are larger: the commas (the Cycle's comma
  // presets) and every ratio in the scale (so a dot that is a scale note carries its name)
  S.COMMAS = ['531441/524288', '81/80', '32805/32768', '2048/2025', '128/125', '648/625', '64/63', '15625/15552',
    // 7-limit
    '36/35', '49/48', '50/49', '875/864', '245/243', '126/125', '1029/1024', '225/224', '3136/3125', '5120/5103',
    '6144/6125', '2401/2400', '4375/4374',
    // 11-limit
    '33/32', '45/44', '55/54', '99/98', '100/99', '121/120', '176/175', '896/891', '243/242', '385/384',
    '441/440', '540/539', '3025/3024', '9801/9800'];
  // the commas' and the scale's ratios, read again only when the scale changes (kept: its latest snapshot)
  let knownOf = null, knownList = [];
  const known = (c) => {
    if (knownOf !== kept) { knownOf = kept; knownList = [...S.COMMAS, ...S.scale].map(S.ratio).filter((r) => r && !r.temp); }
    for (const r of knownList) {
      const k = Math.round((c - r.cents) / 1200);
      if (Math.abs(c - r.cents - 1200 * k) >= S.EXACT) continue;
      return S.qMul(r.e, { 2: k });
    }
    return null;
  };
  // Simple is decided in the octave, then the octaves join: a ratio's 2s say nothing about how simple it is. Searched
  // unfolded, n/d had no bound on n, and far up every value lay within S.EXACT of one (from 9 octaves on, all of them
  // from 18: 24000.5 read as 27270851/26; 2026-11-23)
  const simpleMemo = new Map();
  S.simpleRatio = (c) => {
    const kn = known(c);
    if (kn) return kn;
    const f = S.fold(c), k = Math.round((c - f) / 1200), key = f.toFixed(9);
    if (!simpleMemo.has(key)) {
      let r = null;
      const x = 2 ** (f / 1200), tol = x * S.EXACT * (Math.LN2 / 1200) * 2;   // a loose first test, the exact one after
      for (let d = 1; d <= S.SIMPLE_D && !r; d++) {
        const n = Math.round(d * x);
        if (n >= 1 && Math.abs(n / d - x) < tol && Math.abs(1200 * Math.log2(n / d) - f) < S.EXACT && S.gcd(n, d) === 1) r = S.monzoOf(n, d);
      }
      if (simpleMemo.size > 4000) simpleMemo.clear();
      simpleMemo.set(key, r);
    }
    const r = simpleMemo.get(key);
    return r && (k ? S.qMul(r, { 2: k }) : { ...r });
  };
  // the note a computed pitch is, folded into the octave: a simple ratio, else k\N when it lands on one (S.edoOf),
  // else cents (Cycle, Spiral)
  S.noteOfCents = (c) => {
    const f = S.fold(c), r = S.simpleRatio(f);
    return r ? S.qNote(r) : S.centsKey(f);   // else k\N (S.edoOf), else cents
  };
  // pitches (cents, unfolded) in pitch order, each once (S.EXACT), then the octave: [[folded cents, first index]…] (Scale in Cycle, Spiral)
  S.pitchOrder = (cs) => {
    if (!cs.length) return [];
    const all = cs.map((c, i) => [S.fold(c), i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]), ord = [];
    for (const x of all) if (!ord.length || x[0] - ord[ord.length - 1][0] >= S.EXACT) ord.push(x);
    ord.push([1200, ord[0][1]]);
    return ord;
  };
  // a deviation, signed, decimals as S.fmtC: ±0.0¢ only when exact, −0.000¢ when it only rounds to zero
  S.fmtDev = (c) => {
    if (Math.abs(c) < S.EXACT) return '±0.0¢';
    const k = S.centsDigits(c);
    return (c > 0 ? '+' : '−') + Math.abs(c).toFixed(k) + '¢';
  };

  // the stored notes, read once everything a note may need is defined
  (function readStored() {
    // more than S.SCALE_MAX stored is not read, as a link's isn't
    const fit = (l) => (l && l.length <= S.SCALE_MAX ? l : null);
    ({ scale: S.scale, silent: S.silent } = scaleOf(fit(loadList('scales.scale')) || ['1/1'], loadList('scales.silent') || []));
    kept = snap();
    S.latticeNotes.notes = latticeClean(fit(loadList('scales.latNotes')) || ['1/1']);
  })();
})();
