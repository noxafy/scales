'use strict';
// Harmonic series: sculpt a spectrum and hear single partials.
// Its Play sounds the 1/1 with these overtones. Below it, tones of that spectrum beat against each other
// (S.parts.beats).
S.views.harmonics = (() => {
  const defaultN = () => 8;   // on every screen, so a link shows the same bars everywhere (the user, 2026-11-21)
  const st = { N: defaultN() };
  const amps = () => S.state.amps;
  const f0 = () => S.baseFreq();   // the fundamental is the top bar's 1/1
  S.state.ampsN = st.N;
  let el, grid, playBtn, markN, halt;   // halt: Play's stop that also ends its held look (S.playHold)

  // the colour key: each prime is also a partial (hold to hear it); 11 and 13 matter less. 2 stands for
  // the 1/1 and its octaves (partials 1, 2, 4, 8 …)
  const PRIMES = [[2, 'octave'], [3, 'fifth'], [5, 'third'], [7, 'seventh'], [11, ''], [13, '']];
  const ofPrime = (p, n) => S.primeClass(n) === S.primeClass(p);

  const foldN = (n) => { let d = 1; while (d * 2 <= n) d *= 2; const g = S.gcd(n, d); return [n / g, d / g]; };

  function mount(root) {
    el = root;
    el.innerHTML = `
      <div class="split">
      <div class="harm-main">
      <div class="panel harm-panel">
        <div class="panel-head">
          <h3>Timbre</h3>
          <div class="toolbar">
            <span class="tone-slot" data-tone-slot></span>   <!-- the settings menu's Timbre (app.js) -->
            <div class="seg" data-seg="N" aria-label="Partials"><button data-v="8">8</button><button data-v="16">16</button><button data-v="32">32</button><button data-v="64">64</button></div>
          </div>
          <button class="btn quiet" data-act="harm"><span class="ico play"></span><span>Play</span></button>
        </div>
        <div class="primes" data-primes>${PRIMES.map(([p, name]) => `<button class="pbtn ${S.primeClass(p)}${p > 7 ? ' sm' : ''}" data-p="${p}">
          ${name ? `<b>${p}</b><small><span>${foldN(p).join('/')}</span> <span>${name}</span></small>` : `<b>${foldN(p).join('/')}</b>`}</button>`).join('')}</div>
        <div class="partials" data-grid></div>
      </div>
      <div class="beats-part" data-beats-part></div>
      </div>
      <!-- the side panel (S.side), with Beats' circle, from the top -->
      </div>`;
    grid = el.querySelector('[data-grid]');

    markN = S.seg(el, 'N', st.N, (v) => { st.N = +v; S.state.ampsN = st.N; renderGrid(); changed(); });
    // Tone (the header's field, shown in this toolbar) changed the spectrum
    S.on('spectrum', (src) => { if (src === 'header') renderFills(); });   // Play follows by itself (S.audio.retone)

    // Play: the 1/1 with the painted overtones, nothing else
    playBtn = el.querySelector('[data-act="harm"]');
    halt = S.playHold(playBtn, startPlay, stopPlay);   // while held, looking held
    S.on('settings', () => { if (st.play) st.play.setFreq(f0()); });
    S.on('panic', halt);

    // hold a partial number to hear it alone; glide across them
    const partialHold = (b) => {
      const n = +b.dataset.n;
      S.select(S.ratioKey(foldN(n)), 'harmonics', 31 - Math.clz32(n));   // selects its ratio inside the circle, in the octave it sounds in, as a lattice node does
      const v = S.audio.tone(n * f0(), { amps: [1] });
      hot(n, true);
      return () => { v.stop(); hot(n, false); };
    };
    S.holdOn(grid, '.pnum', partialHold, { list: true });   // a finger moving on scrolls, as along the list
    // a prime button sounds every shown partial of its colour as painted (just the prime itself if all
    // are silent) and picks them out
    const primesEl = el.querySelector('[data-primes]');
    S.holdOn(primesEl, '.pbtn', (b) => {
      const p = +b.dataset.p;
      S.select(S.ratioKey(foldN(p)), 'harmonics', p === 2 ? 0 : 31 - Math.clz32(p));   // selects its ratio (2: the 1/1) in partial p's octave, as a partial number does
      const a = amps().slice(0, st.N).map((x, i) => (ofPrime(p, i + 1) ? x : 0));
      if (!a.some((x) => x > 0)) a[p - 1] = 1;
      const ns = a.flatMap((x, i) => (x > 0 ? [i + 1] : []));
      const v = S.audio.tone(f0(), { amps: a });
      ns.forEach((n) => hot(n, true));
      b.classList.add('held'); markPrime(p);
      return () => { v.stop(); ns.forEach((n) => hot(n, false)); b.classList.remove('held'); };
    }, { list: true });
    primesEl.addEventListener('pointerover', (e) => { const b = e.target.closest('.pbtn'); if (b) markPrime(+b.dataset.p); });
    primesEl.addEventListener('pointerleave', () => markPrime(0));

    paintable();
    renderGrid();
    S.parts.beats.mount(el.querySelector('[data-beats-part]'), { host: el.querySelector('.split') });
    S.on('settings', () => renderMeta());
  }

  // p = 0 clears; partials are coloured by their largest prime
  function markPrime(p) {
    grid.classList.toggle('pmarking', !!p);
    grid.querySelectorAll('.pcol').forEach((c) => c.classList.toggle('pmark', !!p && ofPrime(p, +c.dataset.n)));
  }

  function startPlay() {
    st.play = S.audio.press(() => S.audio.tone(f0()));   // Chord's loudness for one note
    S.markScale(['1/1'], true);
    return st.play;
  }
  function stopPlay() {
    if (!st.play) return;
    st.play.stop(); st.play = null;
    S.markScale(['1/1'], false);
  }

  /* ---- painting the spectrum ---- */
  // while painting, the 1/1 sounds with the spectrum as it is painted, as Play does: one pitch, its sound changing (the
  // user's test, 2026-11-29: each bar sounding its own partial made the bars read as pitches). While anything else sounds
  // (a held key, Play, Chord) it keeps quiet and that sound takes the new spectrum instead
  function paintable() {
    let painting = false, rects = [], voice = null;
    const sound = () => {
      if (voice) return;
      voice = S.audio.press(() => S.audio.tone(f0()));   // follows the spectrum by itself (S.audio.retone)
      S.markScale(['1/1'], true);
    };
    const quiet = () => { if (voice) { voice.stop(); S.markScale(['1/1'], false); } voice = null; };
    const paintAt = (e) => {
      for (const r of rects) {
        if (e.clientX >= r.left && e.clientX < r.right) {
          let a = 1 - (e.clientY - r.top) / r.height;
          a = S.clamp(a, 0, 1);
          if (a < 0.03) a = 0;
          amps()[r.n - 1] = a;
          r.fill.style.height = a * 100 + '%';
          r.col.classList.toggle('silent', a === 0);
          if (S.audio.othersSound(voice)) quiet(); else sound();
          break;
        }
      }
      changed();
    };
    grid.addEventListener('pointerdown', (e) => {
      if (e.button || !e.target.closest('.bar')) return;
      e.preventDefault();
      painting = true;
      rects = [...grid.querySelectorAll('.bar')].map((b) => {
        const r = b.getBoundingClientRect();
        return { left: r.left - 3, right: r.right + 3, top: r.top, height: r.height, n: +b.parentNode.dataset.n, fill: b.firstElementChild, col: b.parentNode };
      });
      try { grid.setPointerCapture(e.pointerId); } catch (err) {}
      paintAt(e);
    });
    grid.addEventListener('pointermove', (e) => { if (painting) paintAt(e); });
    // with .bar's touch-action: none, for browsers that still start a swipe of their own (back, forward, reload)
    grid.addEventListener('touchstart', (e) => { if (e.target.closest('.bar')) e.preventDefault(); }, { passive: false });
    const end = () => {
      if (!painting) return;
      painting = false;
      quiet();
      // painted back (near enough) onto a preset: snap to it and name it
      const k = S.shapeOf(0.03);
      if (k !== 'custom') { S.setShape(k, 'harmonics'); renderFills(); }   // which saves it
      else { S.keepToneSlot(); S.saveAmps(); }
    };
    grid.addEventListener('pointerup', end);
    grid.addEventListener('pointercancel', end);
    // the window losing focus ('release', as S.holdOn): its pointerup may never come; Stop ends the stroke too
    S.on('release', end);
    S.on('panic', end);
  }

  function renderGrid() {
    let s = '';
    for (let n = 1; n <= st.N; n++) {
      const a = amps()[n - 1];
      s += `<div class="pcol ${S.primeClass(n)}${a === 0 ? ' silent' : ''}" data-n="${n}">
        <div class="bar" role="slider" tabindex="${n === Math.min(barAt, st.N) ? 0 : -1}" aria-label="Partial ${n}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(a * 100)}" aria-valuetext="${a ? Math.round(a * 100) + ' percent' : 'off'}"><div class="fill" style="height:${a * 100}%"></div></div>
        <button class="pnum" data-n="${n}" title="hold to hear partial ${n}">${n}</button>
      </div>`;
    }
    grid.innerHTML = s;
    grid.style.setProperty('--cols', st.N);
    // with 8 bars there is no partial 11 or 13 to point at
    el.querySelector('[data-primes]').classList.toggle('upto8', st.N < 11);
    renderMeta();
  }

  function renderFills() {
    grid.querySelectorAll('.pcol').forEach((c) => {
      const a = amps()[c.dataset.n - 1];
      c.querySelector('.fill').style.height = a * 100 + '%';
      c.classList.toggle('silent', a === 0);
      barValue(c.querySelector('.bar'), a);
    });
  }
  // the bars as sliders, for the keyboard and screen readers (the user, 2026-12-08: painting was the only way): one Tab
  // stop for them all, ← → go from bar to bar, ↑ ↓ change its loudness by a twentieth (Shift: a fifth), Home and End
  // silence it and make it full. The 1/1 sounds with the spectrum, as painting does; saved as a stroke's end is
  let barAt = 1;
  function barValue(b, a) {
    if (!b) return;
    b.setAttribute('aria-valuenow', Math.round(a * 100));
    b.setAttribute('aria-valuetext', a ? `${Math.round(a * 100)} percent` : 'off');
  }
  function barKey(code, e) {
    const b = document.activeElement;
    if (!b || !b.matches || !b.matches('.bar') || !grid.contains(b)) return false;
    const n = +b.parentNode.dataset.n;
    if (code === 'ArrowLeft' || code === 'ArrowRight') {
      const to = grid.querySelector(`.pcol[data-n="${n + (code === 'ArrowRight' ? 1 : -1)}"] .bar`);
      if (to) { b.tabIndex = -1; to.tabIndex = 0; barAt = +to.parentNode.dataset.n; to.focus(); }
      return true;
    }
    const d = e.shiftKey ? 0.2 : 0.05, was = amps()[n - 1];
    const a = code === 'ArrowUp' ? Math.min(1, was + d) : code === 'ArrowDown' ? Math.max(0, was - d) : code === 'Home' ? 0 : code === 'End' ? 1 : null;
    if (a == null) return false;
    amps()[n - 1] = Math.round(a * 100) / 100;
    renderFills();
    changed();
    S.click(() => S.audio.tone(f0()));
    const k = S.shapeOf(0.03);
    if (k !== 'custom') S.setShape(k, 'harmonics'); else { S.keepToneSlot(); S.saveAmps(); }
    return true;
  }

  // nothing under the bars but their numbers: a ratio and a deviation there showed a pitch without playing it, and pushed
  // the Beats curve down (the user, 2026-11-19). The readout names a pressed partial, the circle shows the bars' notes
  function renderMeta() {
    grid.querySelectorAll('.pcol').forEach((c) => {
      const n = +c.dataset.n, f = n * f0(), note = S.noteOf(f), [p, q] = foldN(n);
      c.title = `${n} · ${S.fmtHz(f)} Hz · ${p}/${q} · ${note.name}${note.oct} ${S.fmtDev(note.dev)}`;
    });
  }

  function hot(n, on) {
    S.markScale([S.ratioKey(foldN(n))], on);
    const c = grid.querySelector(`.pcol[data-n="${n}"]`);
    c && c.classList.toggle('hot', on);
  }

  /* ---- sound ---- */
  // the spectrum changed: the beating pair, its curve and its signal follow
  function changed() { S.emit('spectrum'); }

  return {
    title: 'Harmonics',
    mount,
    N: () => st.N,
    defaultN,
    // the link's bar count
    setN(n) {
      st.N = n; S.state.ampsN = n;
      if (el) { markN(n); renderGrid(); }
      changed();
    },
    playSel: () => S.parts.beats.playSel(),
    onHide() { halt(); S.parts.beats.stop(); },
    onKeyDown(code, e) {
      // the piano keys, as in every tab with a circle and a scale list
      return barKey(code, e) || S.parts.beats.onKeyDown(code, e) || S.scaleKeys.down(code);
    },
  };
})();
