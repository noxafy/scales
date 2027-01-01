'use strict';
// Tones against each other: hear and see beating partials, scrub the dissonance curve.
// Tones as sliders on the curve (the 1/1 and 3/2 at first), one in hand: the curve is its roughness against the others.
// Dragging a slider, the nudges, the side panel and the keys move it; a press where no slider is adds one there, × or a
// right click takes it out.
// Lives inside the Harmonics tab and sounds with the spectrum painted there.
S.parts.beats = (() => {
  const WINDOWS = [0.1, 0.5, 2];
  const CMAX = 1200;   // one octave, 1/1 to 2/1, as everywhere: past it the circle and the names would fold
  // the step buttons and the keys that do the same
  const NUDGES = [[-1, '←'], [-0.1, 'Alt+←'], [0.1, 'Alt+→'], [1, '→']];   // ±10 went (the user, 2026-11-30): Shift+arrow keys still step 10
  // "+ more": every dip the curve labels for some spectrum preset (each shape at 8 or 16 partials,
  // 1/1 at C3, C4 or C5), apart from the everyday chips.
  const DIPS = [
    { label: '3', list: ['16/9'] },
    { label: '5', list: ['10/9', '9/5'] },
    { label: '7', list: ['8/7', '7/6', '9/7', '10/7', '12/7'] },
    { label: '11', list: ['12/11', '11/10', '11/9', '14/11', '15/11', '11/8', '16/11', '11/7', '11/6'] },
    { label: '13', list: ['14/13', '13/12', '15/13', '13/11', '16/13', '13/10', '13/9', '13/8', '13/7'] },
  ];
  // tones: sliders at a pitch each ({ c: cents above the app's 1/1, 0…1200, str: its note when it has one }), in the order
  // added; act: the one in hand, always one. The curve is its roughness against the others. At least two (one alone has
  // nothing to beat against: the curve would go flat the moment it is grabbed), at most MAXT. None is special: the 1/1's
  // slider moves as any (the user, 2026-11-30: sliders, after a row of chips and a ball on the curve went unseen or unliked)
  const MAXT = 12, MINT = 2;
  const DEF = ['1/1', '3/2'], DEF_ACT = 1;
  const tone = (str) => ({ c: S.ratio(str).cents, str });
  const st = { tones: [], act: null, scrub: null, press: null, snap: true, win: 0.5, curve: null, fromKeys: false };   // the keys held: S.keysNow()
  // the tones are kept across reloads (scales.beats), as the scale is; as kept ({c, str} each, act its index), read back:
  // what is unreadable is left out; fewer than two left, the default
  function setTones(list, act) {
    const ts = (Array.isArray(list) ? list : []).filter((t) => t && Number.isFinite(t.c) && t.c >= 0 && t.c <= CMAX && (t.str == null || S.ratio(t.str)))
      .map((t) => { const str = t.str ?? noteAt(t.c); return str ? tone(str) : { c: t.c, str: null }; }).slice(0, MAXT);
    if (ts.length < MINT) { st.tones = DEF.map(tone); st.act = st.tones[DEF_ACT]; return; }
    st.tones = ts;
    st.act = ts[Number.isInteger(act) && act >= 0 && act < ts.length ? act : ts.length - 1];
  }
  const isDefault = () => st.tones.length === DEF.length && st.tones.every((t, i) => t.str === DEF[i]) && st.tones.indexOf(st.act) === DEF_ACT;
  // a tone kept or linked as cents alone, within S.EXACT of a note, is that note (as any computed pitch): ~0.000000001 is
  // the 1/1, ~1199.9999999 the 2/1, ~701.955000865 3/2, ~700 7\12; else it stays cents
  function noteAt(c) {
    if (c < S.EXACT) return '1/1';
    if (CMAX - c < S.EXACT) return '2/1';
    const r = S.simpleRatio(c), e = !r && S.edoOf(c);
    return r ? S.qNote(r) : e ? S.edoKey(e[0], e[1]) : null;
  }
  function load() {
    try {
      const v = JSON.parse(localStorage.getItem('scales.beats') || 'null');
      setTones(v && v.tones, v && v.act);
    } catch (e) { setTones(); }
  }
  let saveTimer = null;
  function store() {
    clearTimeout(saveTimer); saveTimer = null;
    S.keep('scales.beats', JSON.stringify({ tones: st.tones.map((t) => ({ c: t.c, str: t.str })), act: st.tones.indexOf(st.act) }));
  }
  // at most every 200 ms while a tone moves; a reload in between still keeps the last one
  function save() { if (!saveTimer) saveTimer = setTimeout(store, 200); }
  window.addEventListener('pagehide', () => { if (saveTimer) store(); });
  load();
  let el, playBtn, halt, curveEl, waveEl, clockEl, beatsEl;

  const fOf = (t) => S.centsFreq(t.c);
  // what sounds and counts (sound, curve, signal, pairs): every tone
  const heard = () => st.tones;
  const others = () => heard().filter((t) => t !== st.act);
  const sameNote = (t, s, c) => (s ? t.str === s : !t.str && Math.abs(t.c - c) < 0.001);
  // a tone as the chips name it: its ratio, else its cents
  const toneLabel = (t, oneLine) => { const r = t.str && S.ratio(t.str); return r && !S.isCents(r) ? (oneLine ? (h) => h : S.breakHTML)(S.labelHTML(S.wideLabel(r))) : `${S.fmtC(r ? r.cents : t.c)}¢`; };   // as the readout (S.fmtC: a chip keeps its width while it moves); oneLine: no break points, for a pair's row (Chrome breaks at a <wbr> even under nowrap)
  // the Harmonics spectrum, every partial shown there
  const partials = () => S.amps();

  function mount(root, opt = {}) {
    el = root;
    // the one side panel (S.side) goes where the page puts it (opt.host: Harmonics runs it from the top of the page,
    // beside its bars), with this circle
    el.innerHTML = `
        <div class="panel beats-panel">
          <div class="panel-head">
            <h3>Roughness</h3>
            <button class="btn quiet" data-act="play"><span class="ico play"></span><span>Play</span></button>
          </div>
          <div class="beats-head">
            <div class="tools beats-tools">
              <div class="nudges">${NUDGES.map(([d, key]) => `<button class="nudge" data-d="${d}" title="${key}" aria-label="${d < 0 ? 'Down' : 'Up'} ${Math.abs(d)} cent">${d < 0 ? '−' + -d : '+' + d}</button>`).join('')}</div>
              <span class="beats-end">
                <button class="btn quiet on" data-act="snap" aria-pressed="true" title="Lock onto dips (Shift: the opposite)">Snap</button>
              </span>
            </div>
          </div>
          <div class="curve" data-curve></div>
          <div class="beats-low">
            <div class="beats-signal">
              <div class="wave-head"><h3>Signal</h3>
                <div class="seg small" data-seg="win">${WINDOWS.map((k) => `<button data-v="${k}">${k}s</button>`).join('')}</div>
              </div>
              <canvas class="wave" data-wave height="110"></canvas>
            </div>
            <div class="beats-pairs">
              <h3>Partial pairs within ±40 Hz</h3>
              <div class="beat-list" data-beats></div>
            </div>
          </div>
        </div>`;
    clockEl = document.createElement('div');
    clockEl.className = 'clockwrap beats-clock';
    S.side(opt.host || el, clockEl);
    playBtn = el.querySelector('[data-act="play"]');
    halt = S.playHold(playBtn, startPlay, stopPlay);
    curveEl = el.querySelector('[data-curve]');
    S.instrument(curveEl, 'Roughness curve', 'Arrow keys move the tone in hand, Alt by a tenth of a cent, Shift by ten. Page up and Page down take the next or previous tone in hand. Plus adds a tone on the deepest free dip, Delete removes the tone in hand. Enter plays the selection, Escape stops all sound.');
    waveEl = el.querySelector('[data-wave]');
    beatsEl = el.querySelector('[data-beats]');

    // a nudge steps the tone once; held, it keeps stepping (like a held arrow key)
    const nudge = (b) => nudgeAct(+b.dataset.d);
    let repeat = null;
    const release = () => { clearTimeout(repeat); clearInterval(repeat); repeat = null; };
    // A touch steps on lifting, or at the repeat's start if held: it may become a scroll, which steps nothing (the user,
    // 2026-11-29); a mouse steps on the press
    let owed = false;   // a touch's step, not yet taken
    el.querySelectorAll('.nudge[data-d]').forEach((b) => {
      b.addEventListener('pointerdown', (e) => {
        if (e.button) return;
        release();
        owed = e.pointerType === 'touch';
        if (!owed) nudge(b);
        repeat = setTimeout(() => { if (owed) { owed = false; nudge(b); } repeat = setInterval(() => nudge(b), 50); }, 400);
      });
      b.addEventListener('pointerup', () => { if (owed) nudge(b); owed = false; release(); });
      ['pointerleave', 'pointercancel'].forEach((t) => b.addEventListener(t, () => { owed = false; release(); }));
      b.addEventListener('click', (e) => { if (!e.detail) nudge(b); });   // keyboard Enter/Space
    });

    // the circle: a tone's dot plays it alone and takes it in hand, as its slider's label does; a rim note moves the one
    // in hand there, and so does a bar's note (data-pick: S.clockHold picks it as it picks a rim note)
    S.clockHold(clockEl, '[data-ti]', (d) => {
      const t = st.tones[+d.dataset.ti];
      if (!t) return null;
      S.select(tKey(t), 'beats');   // selected inside: its own dot is ringed
      if (st.act !== t) take(t); else rowPlayed();
      const v = S.audio.tone(fOf(t), { amps: partials() });
      st.dotHeld = t;
      // everything showing its note lights with it, the scale's dot and list row too, as with any note pressed
      let lit = [tKey(t)];   // emptied on the first stop: S.holdOn may call a stop twice
      S.markScale(lit, true);
      renderClock();
      return () => { v.stop(); S.markScale(lit, false); lit = []; if (st.dotHeld === t) { st.dotHeld = null; renderClock(); } };
    }, rimPick);

    // a list row picks its note, as a rim note does (only while this page shows: 'pick' comes from every
    // tab). Keys go their own way: a press makes the row what the keys hold then, a release leaves it; their
    // note is still picked on the rim (S.sel), so the ring moves there
    S.on('pick', (s, key) => {
      synced = true; ivDue = false;
      if (!el.offsetParent) noteDue = true;
      else if (s && S.touchHeld) { noteDue = true; part(); renderClock(); }
      else if (key) renderClock();
      else if (s) rimPick(s);
      else followNote();   // nothing selected (Use as scale with no note on the key): no active tone
    });
    // Beats changes only through the side panel (rim, list, keys, MIDI, the circle's tones) and its own controls (the
    // user, 2026-11-12). A note selected anywhere else (Harmonics' bars, prime buttons and partial numbers, a pair's
    // partial, another tab's picture) shows in the readout and is marked on the circle; the tones stay
    // A step picked in the list is the side panel's too: its two notes become the row, as two keys held (the user,
    // 2026-11-24)
    S.on('select', (s, src) => {
      if (src === 'beats') { synced = true; return; }
      part();
      noteDue = false; ivDue = false;
      if (src === 'list' && S.sel.iv) {
        if (el.offsetParent && !S.touchHeld) { takeIv(S.sel.iv); return; }
        ivDue = true;
        if (!el.offsetParent) return;
      }
      if (el.offsetParent) renderClock(); else selDue = true;
    });
    // a touch in the list selects at once, but moves the tones only when it is let go there: one that became a scroll
    // leaves them (a step would have put its two notes in place of the whole row), its note marked only
    S.on('lift', (there) => {
      if (!there) { noteDue = false; ivDue = false; part(); return; }
      if (!el.offsetParent) return;
      if (ivDue) { ivDue = false; takeIv(S.sel.iv); }
      else if (noteDue) { synced = true; followNote(); }
    });
    // a press on the readout takes what it shows into the row (the user, 2026-11-24: an interval chosen in the Cycle,
    // then its pairs here): a note as a list row does, an interval as a step does. Enter the same (playSel)
    document.addEventListener('pointerdown', (e) => { if (el.offsetParent && e.button === 0 && e.target.closest?.('[data-ro]')) takeSel(); });
    S.on('keys', (_, pressed) => {
      if (!el.offsetParent) { keysMissed = true; return; }
      if (pressed) rowFromKeys();
      keysSoon(pressed);
    });
    // keys that came or went while another tab showed: held on into this one, they are the row as if pressed here
    keysMissed = S.keysNow().length > 0;
    // starts on the selected note when it was picked in the side panel; one selected elsewhere is only marked
    if (S.sel.note && !S.sel.rim) synced = false; else noteDue = true;
    S.on('shown', () => {
      if (el.closest('[hidden]')) return;
      if (ivDue) { ivDue = false; if (S.sel.iv) takeIv(S.sel.iv); }
      else if (noteDue) followNote();
      else if (selDue) { selDue = false; renderClock(); }
      if (keysMissed) { keysMissed = false; const on = S.keysNow().length > 0; if (on) rowFromKeys(); keysSoon(on); }
      else if (Object.values(due).some(Boolean)) drawDue();
    });

    const snapBtn = el.querySelector('[data-act="snap"]');
    snapBtn.addEventListener('click', (e) => {
      st.snap = !st.snap;
      snapBtn.classList.toggle('on', st.snap);
      snapBtn.setAttribute('aria-pressed', st.snap);
      // turned on near a dip: go there at once
      const m = st.snap && st.act && nearDip(st.act.c);
      if (m && (st.act.str !== m.str || Math.abs(st.act.c - m.c) > 0.001)) moveAct(m.c, m.str);
    });
    beatsEl.addEventListener('click', (e) => { if (e.target.closest('[data-earmore]')) { rowsN += ROWS_STEP; renderBeats(); } });
    // hold a pair: only those two partials sound, as plain sines, each as loud as it is in the whole sound
    // (glide along); hold a partial's number: that one alone, as loud
    S.holdOn(beatsEl, '.pair .pnum, .brow[data-pp], .brow[data-ear]', (d) => {
      const k = partialGain();
      if (d.dataset.pf) {
        const t = st.tones[+d.dataset.pt];
        const [str, oct] = t ? partialNote(+d.dataset.pn, t) : [];
        if (t) S.select(str, 'pairs', oct);   // selects its pitch: the readout and the circle show it, the tones stay
        const [f, a] = d.dataset.pf.split(',').map(Number), v = S.audio.tone(f, { amps: [1], gain: k * a }), off = S.lightNotes([str]);
        return () => { v.stop(); off(); };
      }
      let vs, sel, env;
      if (d.dataset.ear) {
        // a beat the ear makes: the partials that make it. Its dot swings as two equal partials
        // would, |cos(x/2)|, like a real pair's (the ear tones are far too faint for their true depth to show)
        vs = d.dataset.ear.split(';').map((s) => s.split(',').map(Number)).map(([f, a]) => S.audio.tone(f, { amps: [1], gain: k * a }));
        const [df, kp, kq] = d.dataset.env.split(',').map(Number);
        sel = `.brow[data-ear="${d.dataset.ear}"] .pulse`;
        env = (t) => Math.sqrt(0.5 + 0.5 * Math.cos(2 * Math.PI * df * t + (earPh[kq] - earPh[kp]) * Math.PI / 180));
      } else {
        const [fa, aa, fb, ab] = d.dataset.pp.split(',').map(Number);
        vs = [S.audio.tone(fa, { amps: [1], gain: k * aa }), S.audio.tone(fb, { amps: [1], gain: k * ab })];
        // two sines started together, a·sin + b·sin, swell and fade with |a + b·e^(2πiΔf·t)|
        sel = `.brow[data-pp="${d.dataset.pp}"] .pulse`;
        env = (t) => Math.sqrt(aa * aa + ab * ab + 2 * aa * ab * Math.cos(2 * Math.PI * (fa - fb) * t)) / (aa + ab);
      }
      // only its own pulse runs: the other pairs don't sound
      // its dot follows the loudness heard, drawn at the time that reaches the ears (a row redrawn meanwhile too)
      const t0 = vs[0].t0;
      let raf = 0;
      heldRows.add(d);
      const draw = () => {
        const p = beatsEl.querySelector(sel);
        if (p) {
          p.closest('.brow').classList.add('hot');
          p.style.animationName = 'none';   // the name only: the shorthand would wipe the row's inline duration
          p.style.transform = `scale(${Math.max(0.12, env(Math.max(0, S.audio.heard() - t0))).toFixed(3)})`;
        }
        raf = requestAnimationFrame(draw);
      };
      draw();
      return () => {
        vs.forEach((v) => v.stop());
        cancelAnimationFrame(raf);
        heldRows.delete(d);
        if (pairsKept) { pairsKept = false; due.pairs = true; drawDue(); }   // the list it was kept in: after a glide, with the next row held
        beatsEl.querySelectorAll('.brow.hot').forEach((r) => r.classList.remove('hot'));
        beatsEl.querySelectorAll('.pulse').forEach((p) => { p.style.animationName = ''; p.style.transform = ''; });
      };
    });
    S.seg(el, 'win', String(st.win), (v) => { st.win = +v; drawWave(); });

    // a slider moves only by dragging it (the user, 2026-12-05, trying it): a press on one (its label, or within 8 px of
    // its line) takes it in hand, and it stays where it is until the pointer moves; a press where no slider is adds one
    // there (a dip's label: on that dip), in hand, and the drag goes on with it. The sound follows the cursor
    const scrubTo = (e) => {
      const svg = curveEl.querySelector('svg'), r = svg.getBoundingClientRect();
      const dip = e.dipAt;
      if (dip) { moveAct(dip.c, dip.str); return; }
      const c = ((e.clientX - r.left) / r.width) * CMAX;
      // gentle magnet towards minima while Snap is on; Shift does the opposite
      const m = st.snap !== e.shiftKey && nearDip(c);
      if (m) moveAct(m.c, m.str);   // exactly on the dip, as a press on its label
      else moveAct(...gridNote(S.clamp(c, 0, CMAX)));   // a position: on the 0.1¢ grid
    };
    // a new slider where a press landed (begin), in hand: the curve is now its roughness against all the others, morphing
    // as for a take, and the press goes on as its drag. A dip's label puts it on that dip (as the curve showed it before)
    addTone = addAt;   // for the keys (toneKey), outside this mount
    function addAt(e) {
      const dip = e.dip != null ? st.curve?.minima[e.dip] : null;
      if (st.curve) morph = { ds: st.curve.ds, max: st.curve.max, t0: performance.now() };
      const t = { c: 0, str: null };
      st.tones.push(t);
      st.act = t;
      st.fromKeys = false;
      computeCurve();   // against the others: where t stands doesn't change it
      scrubTo(dip ? { dipAt: dip } : e);
      rowPlayed();
    }
    // pressed on a dip's label or a slider, the tone stays there until the pointer moves away (6 px)
    let scrubbing = null, onDip = null;
    const begin = (e) => {
      if (e.grab == null && st.tones.length >= MAXT) { S.refuse(null, `At most ${MAXT} tones`); return; }
      scrubbing = e.pointerId;
      onDip = e.dip != null || e.grab != null ? e.clientX : null;
      try { curveEl.setPointerCapture(e.pointerId); } catch (err) {}
      if (e.grab != null) { const t = st.tones[e.grab]; if (t) { take(t); S.select(tKey(t), 'beats'); rowPlayed(); } }
      else addAt(e);
      if (st.scrub) st.scrub.stop();   // one scrub at a time: a press whose release never came ends here
      st.scrub = S.audio.press(startVoices);   // a quick tap lasts 50 ms, like every press
      markPlaying();
    };
    // a finger may only be passing on its way up or down the page (the curve is pan-y): it takes the curve once it
    // moves sideways, rests still for a moment, or lifts where it touched; moving up or down first leaves the tone alone
    let pend = null;
    const unpend = () => { if (pend) { clearTimeout(pend.t); pend = null; } };
    curveEl.addEventListener('pointerdown', (e) => {
      lastType = e.pointerType;
      if (e.button || !e.target.closest('svg')) return;
      e.preventDefault();
      unpend();
      if (e.target.closest('[data-slx]')) return;   // ×: its click
      const d = e.target.closest('[data-dip]'), dip = d ? +d.dataset.dip : null;
      const down = { pointerId: e.pointerId, clientX: e.clientX, clientY: e.clientY, shiftKey: e.shiftKey, dip, grab: dip == null ? grabAt(e) : null };
      if (e.pointerType !== 'touch') { begin(down); return; }
      pend = { id: e.pointerId, x: e.clientX, y: e.clientY, down, t: setTimeout(() => { pend = null; begin(down); }, 150) };
    });
    curveEl.addEventListener('pointermove', (e) => {
      if (pend && pend.id === e.pointerId) {
        const dx = Math.abs(e.clientX - pend.x), dy = Math.abs(e.clientY - pend.y);
        if (dy > 6 && dy >= dx) unpend();
        else if (dx > 6) { const d = pend.down; unpend(); begin(d); }   // from where it touched: on a slider, that one
        return;
      }
      if (scrubbing !== e.pointerId) return;
      if (onDip !== null && Math.abs(e.clientX - onDip) < 6) return;
      onDip = null;
      scrubTo(e);
    });
    const end = (e) => {
      if (pend && pend.id === e.pointerId) {
        const down = pend.down;
        unpend();
        if (e.type === 'pointerup') begin(down);   // a tap: placed and played, its 50 ms
        else return;
      }
      if (scrubbing !== e.pointerId) return;
      scrubbing = null;
      if (st.scrub) { st.scrub.stop(); st.scrub = null; }
      markPlaying();
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
    // the slider under a press: its label, else the nearest line within 8 px (the one in hand first: it is what a press
    // near it means); null: none
    const grabAt = (e) => {
      const l = e.target.closest('[data-sl]');
      if (l) return +l.dataset.sl;
      const r = curveEl.querySelector('svg').getBoundingClientRect(), x = (c) => r.left + (c / CMAX) * r.width;
      if (Math.abs(x(st.act.c) - e.clientX) <= 8) return st.tones.indexOf(st.act);
      let best = null, bd = 9;
      st.tones.forEach((t, i) => { const dd = Math.abs(x(t.c) - e.clientX); if (dd < bd) { bd = dd; best = i; } });
      return best;
    };
    curveEl.addEventListener('click', (e) => { if (e.target.closest('[data-slx]')) removeTone(st.act); });
    // a right click on a slider takes it out, as its × (not a touch's long press: that holds a slider, it doesn't remove it)
    let lastType = 'mouse';
    curveEl.addEventListener('contextmenu', (e) => {
      if (!e.target.closest('svg')) return;
      e.preventDefault();
      if (lastType === 'touch') return;
      const i = grabAt(e);
      if (i == null) return;
      if (st.tones.length <= MINT) { S.refuse(null, `At least ${MINT} tones`); return; }
      removeTone(st.tones[i]);
    });
    // the window losing focus ('release', as S.holdOn): its pointerup may never come
    S.on('release', () => { unpend(); if (scrubbing !== null) end({ pointerId: scrubbing, type: 'pointercancel' }); });

    new ResizeObserver(() => drawWave()).observe(waveEl);
    let curveW = 0;   // relabel the curve when its on-screen width changes
    new ResizeObserver(() => { if (curveEl.clientWidth !== curveW && st.curve) { curveW = curveEl.clientWidth; renderCurve(); } }).observe(curveEl);
    S.on('settings', () => { computeCurve(); render(); sync(); });   // sounding tones follow the 1/1
    // painting the spectrum reshapes the curve, the signal and the sounding tones
    let specQueued = false;
    S.on('spectrum', () => {
      [st.play, st.scrub, st.press].forEach((v) => v && v.setAmps(partials()));
      if (specQueued) return;
      specQueued = true;
      requestAnimationFrame(() => { specQueued = false; computeCurve(); render(); });
    });
    S.on('theme', () => drawWave());   // the signal is painted on a canvas with the accent colour
    S.on('scale', () => { shareAct(); renderClock(); });
    S.on('panic', () => { halt(); st.scrub = null; st.press = null; markPlaying(); });
    computeCurve();
    render();
  }

  // the ratios a position or the readout can name: every chip (everyday, the scale, typed ones, the
  // "+ more" dips) and 2/1
  const known = () => [...new Set([...S.CORE_RATIOS, ...S.scale, ...S.typed, ...DIPS.flatMap((g) => g.list), '2/1'])];
  // a place named as every note is, the way a tone read back from storage or the link is (noteAt: within S.EXACT of a
  // ratio, of the 1/1 or 2/1, or an EDO's step k\N: 500.0 is 5\12, 240.0 1\5), else plain cents; one spelling live and
  // reloaded. A position on the curve sits on the 0.1¢ grid first, exactly: 702.0 is not 3/2 (Snap reaches the ratios)
  const placeNote = (c) => [c, noteAt(c)];
  // Snap's dip: the nearest within 6¢ (two can lie closer than that: 21/16 and a dip from a cents slider)
  const nearDip = (c) => (st.curve?.minima || []).reduce((b, m) => (Math.abs(m.c - c) < 6 && (!b || Math.abs(m.c - c) < Math.abs(b.c - c)) ? m : b), null);
  const gridNote = (c) => placeNote(Math.round(c * 10) / 10);
  // a nudge (or arrow key), in tenths of a cent, moves a tone with a ratio part in its cents part: 3/2 nudged by 2¢ is the
  // note 3/2 + 2¢ (S.mixKey), − 2¢ gives 3/2 again, and 3/2 + 42¢ goes to 3/2 + 42.1¢. A tone without one (7\12, a curve
  // position, a dip with no name, a cents note) moves by the step from where it is, kept to S.CENTS_DIGITS as cents notes
  // are (a dip at 466.94499913… + 0.1 is 467.04499913, not the grid's 467.0; 7\12 + 2¢ is 702.0)
  function nudgeAct(d) {
    const t = st.act, str = t.str, step = Math.round(d * 10) / 10;
    const c = (str ? S.ratio(str).cents : t.c) + step, parts = str && S.noteParts(str);
    const k = parts && parts[0] !== '1/1' && c >= 0 && c <= CMAX && S.mixKey(parts[0], S.roundC((parts[1] === '1/1' ? 0 : S.ratio(parts[1]).cents) + step));
    moveAct(...(k ? [c, k] : placeNote(S.roundC(S.clamp(c, 0, CMAX)))));
  }
  // a scale note (rim, list row, piano key) moves the tone there
  // the tone and the selected note are one across tabs: what was selected while another page showed, and back
  function followNote() {
    noteDue = false;
    if (S.sel.note) rimPick(S.sel.note);
    else renderClock();   // nothing selected: the tone stays
  }
  // a tone as a note: its own ratio, or a chip's note it is exactly on (a 12-TET chip on a tempered note of the
  // scale), else its cents
  const tKey = (t) => {
    if (t.str) return t.str;
    const r = known().map(S.ratio).find((x) => x && Math.abs(x.cents - t.c) < S.EXACT);
    return S.noteKey(r && !S.isCents(r) ? r.str : S.centsKey(t.c));
  };
  // partial n of tone t as a note, folded, and the octave it sounds in (as Harmonics' partial numbers): exactly, the tone's
  // ratio part times n, its tempered part as it is (the 3rd partial of 7\12 is 3/2 + 7\12); a tone of cents alone by its cents
  function partialNote(n, t) {
    const c = t.c + 1200 * Math.log2(n), oct = Math.floor(c / 1200 + 1e-9);
    const parts = S.noteParts(tKey(t));
    if (parts) { const k = S.mixKey(S.qMul(S.qParse(parts[0]), S.monzoOf(n, 1)), parts[1]); if (k) return [k, oct]; }
    return [S.noteOfCents(c - 1200 * oct), oct];
  }
  function shareAct() {
    if (noteDue || !st.act) return;
    if (st.act !== lastAct || st.act.c !== lastC) { lastAct = st.act; lastC = st.act.c; synced = true; }   // moved by Beats' own controls
    if (!synced) return;
    const str = tKey(st.act);
    if (str !== S.sel.note) S.select(str, 'beats');
  }
  // the selected note (S.sel) moves the tone in hand there (a slider already on it is taken in hand instead: two on one
  // note say nothing); whether it was picked on the rim (rim, list row, key) or inside is S.sel's, and renderClock rings
  // the rim dot or the tone's own dot by it, as every view does
  function rimPick(s) {
    const c = S.ratio(s).cents;
    if (sameNote(st.act, s, c) || c > CMAX) { shareAct(); renderClock(); return; }
    const oct = S.sel.oct, there = st.tones.find((t) => sameNote(t, s, c));
    if (there) take(there); else moveAct(c, s);
    S.setOct(oct);
  }
  // another slider in hand: the curve is now its roughness against the rest, so it changes, and it changes over
  // MORPH ms (renderCurve), so it reads as the answer to the press
  const MORPH = 150;
  let morph = null;
  function take(t) {
    if (st.act === t) return;
    if (st.curve) morph = { ds: st.curve.ds, max: st.curve.max, t0: performance.now() };
    st.act = t;
    tonesChanged();
  }
  // × or a right click: the slider goes (never below MINT); if it was in hand, the one before it in the order added is
  // taken in hand
  function removeTone(t) {
    const i = st.tones.indexOf(t);
    if (i < 0 || st.tones.length <= MINT) return;
    st.tones.splice(i, 1);
    if (st.act === t) take(st.tones[Math.max(0, i - 1)]); else tonesChanged();
  }
  // the selection into the row: an interval as its two notes, a note moves the active tone there
  function takeSel() {
    if (!el || !el.offsetParent) return;
    if (S.sel.iv) takeIv(S.sel.iv);
    else if (S.sel.note) { synced = true; rimPick(S.sel.note); }
  }
  // an interval: the tone goes its size above the 1/1 (the note it makes there, S.sel.note; one octave exactly: the 2/1),
  // so the curve holds it. The interval stays selected: the tone is not the selected note (synced)
  // an interval (a list step, an interval chosen in another tab and taken by a press on the readout): the sliders become
  // its two notes, the upper in hand. The lower folded into the octave, the upper above it while that is within CMAX (5/4
  // up to the 1/1 is 2/1), else folded too, as keys fold. The interval stays selected: the tone in hand is not the selected
  // note (synced)
  function takeIv(iv) {
    const lo = iv.low - 1200 * Math.floor(iv.low / 1200), [a, b] = iv.ends;
    const fold = (c) => ((c % 1200) + 1200) % 1200, near = (x, y) => Math.abs(fold(x - y + 600) - 600) < S.EXACT;
    const [ls, hs] = near(S.ratio(a).cents, lo) ? [a, b] : [b, a];
    const top = Math.abs(lo + iv.s.c - CMAX) < S.EXACT;
    setSliders([ls, top ? '2/1' : hs]);
    synced = false; lastAct = st.act; lastC = st.act.c;
  }
  // the sliders become these notes, in this order, the last in hand: a slider already on one stays the same slider.
  // quiet: the keys, which draw it all once they pause (keysSoon)
  function setSliders(strs, quiet) {
    const keep = st.tones.slice(), next = strs.slice(0, MAXT).map((str) => {
      const c = str === '2/1' ? CMAX : S.ratio(str).cents, i = keep.findIndex((t) => sameNote(t, str, c));
      return i >= 0 ? keep.splice(i, 1)[0] : { c, str };
    });
    if (st.curve && next[next.length - 1] !== st.act) morph = { ds: st.curve.ds, max: st.curve.max, t0: performance.now() };
    st.tones = next;
    st.act = next[next.length - 1];
    if (!quiet) tonesChanged();
  }
  // keys: one key moves the slider in hand to its note, folded (as a list row does); two or more held become the sliders,
  // the last pressed in hand (the user's way to hear two notes of the scale beat). The keys sound themselves
  function rowFromKeys() {
    const keys = S.keysNow(), strs = [...new Set(keys.map((k) => S.noteKey(k.str)))];
    const last = keys.length && S.noteKey(keys[keys.length - 1].str);
    if (strs.length >= MINT) { setSliders([...strs.filter((x) => x !== last), last], true); return; }
    if (!last) return;
    const c = S.ratio(last).cents, there = st.tones.find((t) => sameNote(t, last, c));
    if (there) { if (there !== st.act) { if (st.curve) morph = { ds: st.curve.ds, max: st.curve.max, t0: performance.now() }; st.act = there; } return; }
    Object.assign(st.act, { c, str: last });
  }
  // the keys of a chord land within milliseconds and sound must not wait for this: drawn once they pause, in pieces, so
  // a note coming in waits for one piece at most and the pieces still to come start over with what it changed
  // synced: the active tone is the selected note (lastAct, lastC: the active tone when they parted; it moving joins them again)
  const part = () => { synced = false; lastAct = st.act; lastC = st.act?.c; };
  let synced = true, lastAct = null, lastC = null, selDue = false, ivDue = false;
  let keysRow = false, keysMissed = false, noteDue = false, due = { curve: false, wave: false, clock: false, pairs: false };
  function keysSoon(row) {
    keysRow = keysRow || row;
    due.pairs = true;
    S.later('beats:row', () => {
      if (!keysRow) return;
      keysRow = false; due.curve = due.wave = due.clock = true;
      curveRun = null;
      st.fromKeys = false; save(); sync(); st.fromKeys = true;
      shareAct();
      drawDue();
    });
    drawDue();
  }
  // the pairs follow every chord; the curve and wave are heavy, so they wait for a pause. What the drawer covers or
  // holds stays due until it shows
  function drawDue() {
    S.later('beats:pairs', () => { if (due.pairs && !S.mainCovered()) { due.pairs = false; renderBeats(); } });
    S.later('beats:curve', () => { if (due.curve && !S.mainCovered()) { due.curve = false; curveSoon(renderCurve); } }, S.LATER.REST);
    S.later('beats:wave', () => { if (due.wave && !S.mainCovered()) { due.wave = false; drawWave(); } }, S.LATER.REST);
    S.later('beats:clock', () => { if (due.clock && !S.sideClosed()) { due.clock = false; renderClock(); } }, S.LATER.REST);
  }
  // the row, played or edited by hand: the readout leaves the key's octave
  function rowHeard() { if (st.fromKeys) { st.fromKeys = false; S.setOct(0); shareAct(); } }
  // the row sounds in its one octave, so the readout does too
  function rowPlayed() { rowHeard(); S.setOct(0); shareAct(); }
  // the curve focused (a keyboard's or screen reader's way to what a press on it does, the user, 2026-12-08): the next or
  // previous tone in hand, a tone added on the deepest dip no tone stands on, the tone in hand removed. Each says where
  // it is (the selection, spoken) and sounds as a press does
  let addTone = null;
  function toneKey(code) {
    const i = st.tones.indexOf(st.act), heard = () => { S.select(tKey(st.act), 'beats'); rowPlayed(); S.click(startVoices); };
    if (code === 'PageUp' || code === 'BracketRight' || code === 'PageDown' || code === 'BracketLeft') {
      const d = code === 'PageUp' || code === 'BracketRight' ? 1 : -1;
      take(st.tones[(i + d + st.tones.length) % st.tones.length]); heard(); return true;
    }
    if (code === 'Equal' || code === 'NumpadAdd' || code === 'Insert') {
      if (st.tones.length >= MAXT) { S.refuse(null, `At most ${MAXT} tones`); return true; }
      const free = (st.curve?.minima || []).map((m, k) => ({ m, k })).filter(({ m }) => !st.tones.some((t) => Math.abs(t.c - m.c) < 0.5));
      if (!free.length) return true;
      addTone({ dip: free.reduce((b, x) => (x.m.d < b.m.d ? x : b)).k });
      tonesChanged(); heard(); return true;
    }
    if (code === 'Delete' || code === 'Backspace') {
      if (st.tones.length <= MINT) { S.refuse(null, `At least ${MINT} tones`); return true; }
      removeTone(st.act); heard(); return true;
    }
    return false;
  }
  // the tone in hand to c cents above the 1/1, as given (str: its note, from a note picked, a dip or a nudge; a note
  // keeps its exact cents, 3/2: 701.955000865…, as it sounds). A position, not a place of its own, comes through gridNote
  function moveAct(c, str = null) {
    c = str ? S.ratio(str).cents : S.clamp(c, 0, CMAX);
    rowHeard();
    Object.assign(st.act, { c, str });
    save();
    sync();
    renderSoon();
  }
  // the tone set anew (the link): all of it follows
  function tonesChanged() {
    st.fromKeys = false;
    save();
    computeCurve();
    sync();
    renderSoon();
  }
  const sync = () => [st.play, st.scrub, st.press].forEach((v) => v && v.sync());

  /* ---- sound ---- */
  // one voice per tone; sync() follows the tone as it moves
  // a painted amplitude as a sine's gain, as loud as that partial in the whole sound: every tone sounding at
  // startVoices' gain, its wave scaled to a peak of 1 (a PeriodicWave is normalised to its peak)
  let peakOf = { key: '', peak: 1 };
  function partialGain() {
    const amps = partials(), n = heard().length, key = amps.join(',');
    if (peakOf.key !== key) {
      let peak = 0;
      for (let s = 0; s < 4096; s++) {
        let y = 0;
        for (let i = 0; i < amps.length; i++) if (amps[i]) y += amps[i] * Math.sin(2 * Math.PI * (i + 1) * s / 4096);
        peak = Math.max(peak, Math.abs(y));
      }
      peakOf = { key, peak: peak || 1 };
    }
    return S.gainOf(n) / peakOf.peak;
  }
  // each voice keeps its fundamental's phase (radians, context time; partial n is at n times it), carried
  // over every move, so the pair dots can follow the beating heard
  // Each sounding tone's note lights wherever it shows (S.markScale: the scale's dots, the list rows), as every note
  // that sounds; a tone moved to another note moves its mark, and the stop unmarks all, once
  function startVoices() {
    const vs = new Map(), ph = new Map(), marked = new Map();
    const mark = (ts) => {
      // a tone's key is looked for among the whole scale (tKey), so only for one that moved
      const same = (t) => { const m = marked.get(t); return m && m.c === t.c && m.str === t.str; };
      for (const [t, m] of marked) if (!ts.includes(t) || !same(t)) { S.markScale([m.key], false); marked.delete(t); }
      for (const t of ts) if (!marked.has(t)) { const key = tKey(t); marked.set(t, { c: t.c, str: t.str, key }); S.markScale([key], true); }
    };
    const sync = () => {
      const ts = heard();
      mark(ts);
      for (const [t, v] of vs) if (!ts.includes(t)) { v.stop(); vs.delete(t); ph.delete(t); }
      const gain = S.gainOf(ts.length);   // as loud as Chord
      for (const t of ts) {
        const v = vs.get(t), f = fOf(t);
        if (!v) { const nv = S.audio.tone(f, { amps: partials(), gain, own: true }); vs.set(t, nv); ph.set(t, { f, p: 0, t0: nv.t0 }); continue; }
        const e = ph.get(t);
        if (e.f !== f) { const now = S.audio.now(); e.p += 2 * Math.PI * e.f * (now - e.t0); e.t0 = now; e.f = f; }
        v.setFreq(f, 0.01);
      }
    };
    sync();
    return {
      stop: (d) => { vs.forEach((v) => v.stop(d)); mark([]); },
      sync,
      setAmps: (x) => vs.forEach((v) => v.setAmps(x)),
      phase: (t, at) => { const e = ph.get(t); return e ? e.p + 2 * Math.PI * e.f * (at - e.t0) : null; },
    };
  }
  // a chip sounds the tones together (same voices, same envelope as every note), for a moment; it is
  // stopped by a timer, not scheduled ahead, so its release is exactly a press's in every browser
  // Play: the tones together while held, as Chord and Harmonics' Play
  function startPlay() {
    rowPlayed();
    st.play = S.audio.press(startVoices);
    markPlaying();
    return st.play;
  }
  function stopPlay() {
    if (!st.play) return;
    st.play.stop(); st.play = null;
    markPlaying();
  }

  /* ---- Sethares/Plomp–Levelt roughness ---- */
  // pairs: partials² of them (4096 at 64), but only near ones add anything: far ones are skipped before
  // the exponentials (e^-12 is nothing)
  function roughness(fa, fb, amps) {
    let d = 0;
    for (let i = 0; i < amps.length; i++) {
      if (!amps[i]) continue;
      const x = (i + 1) * fa;
      // from sd = 3.42 below x up: 3.42 / 0.24 · (0.0207 y + 18.96) = x − y gives y = (x − 270.2) / 1.295, a little under it here
      for (let j = Math.max(0, Math.floor((x - 271) / 1.295 / fb) - 1); j < amps.length; j++) {
        if (!amps[j]) continue;
        const y = (j + 1) * fb;
        const s = 0.24 / (0.0207 * (x < y ? x : y) + 18.96), sd = s * (x > y ? x - y : y - x);
        if (sd > 3.42) { if (y > x) break; continue; }   // 3.51 · 3.42 = 12; higher j only gets farther
        d += Math.min(amps[i], amps[j]) * (Math.exp(-3.51 * sd) - Math.exp(-5.75 * sd));
      }
    }
    return d;
  }
  // the curve: the active tone (or the one "+" would add) at every cent above the 1/1, against all the
  // other tones. Each dip is named as a note: the simplest step from one of the other tones
  function curveAt(c, os, amps) {
    const f = S.centsFreq(c);
    return os.reduce((d, t) => d + roughness(fOf(t), f, amps), 0);
  }
  function nameDip(c, os) {
    let best = null;
    for (const t of os) {
      const up = c >= t.c, r = S.nearestSimple(Math.abs(c - t.c), 16, 6);
      if (!r || (best && r.p + r.q >= best.w)) continue;
      const exact = t.c + (up ? 1 : -1) * S.cents(r.p / r.q);
      let str = null, key = `${S.fmtC(exact)}¢`, cls = 'pt';
      if (t.str && !S.ratio(t.str).temp) {   // a tempered tone (k\N) has no ratio to multiply
        const x = S.ratio(S.qNote(S.qMul(S.ratio(t.str).e, S.monzoOf(r.p, r.q), up ? 1 : -1)));
        // past the octave the note folds back: keep the cents, not the folded ratio
        if (Math.abs(x.cents - exact) < 0.01) { str = x.str; key = x.label; cls = x.cls; }
      }
      best = { w: r.p + r.q, c: str ? exact : S.roundC(exact), str, key, cls };   // no note: cents as a cents note keeps them
    }
    return best;
  }
  function computeCurve() {
    curveRun = null;
    const it = curveSteps();
    while (!it.next().done);
  }
  // the same a little at a time, so a note gets in between; a new chord drops what is under way (curveRun = null).
  // With many partials this is the heaviest thing on the page
  let curveRun = null;
  function curveSoon(done) {
    const it = curveSteps();
    curveRun = it;
    const step = () => {
      if (curveRun !== it) return;
      const t = performance.now();
      let r;
      do r = it.next(); while (!r.done && performance.now() - t < 6);
      if (r.done) { curveRun = null; done(); } else setTimeout(step, 0);
    };
    step();
  }
  function* curveSteps() {
    const amps = partials(), os = others();
    const xs = [], ds = [];
    for (let c = 0; c <= CMAX; c += 1) { xs.push(c); ds.push(curveAt(c, os, amps)); yield; }
    const max = Math.max(...ds) || 1;
    const minima = [];
    for (let i = 0; i < ds.length; i++) {
      yield;
      let isMin = true, rimL = 0, rimR = 0;
      for (let k = -6; k <= 6 && isMin; k++) if (k && ds[i + k] !== undefined && ds[i + k] < ds[i]) isMin = false;
      if (!isMin) continue;
      // prominence: how far it dips below its surroundings within ±40¢ (at 0¢ only the right side counts, at 1200¢ the left)
      for (let k = 1; k <= 40; k++) {
        if (ds[i - k] !== undefined) rimL = Math.max(rimL, ds[i - k]);
        if (ds[i + k] !== undefined) rimR = Math.max(rimR, ds[i + k]);
      }
      if (Math.min(i > 0 ? rimL : Infinity, i < ds.length - 1 ? rimR : Infinity) - ds[i] < 0.006 * max) continue;   // a rim of 0 is a rim: past roughness' cutoff the curve is flat, no dip
      let best = xs[i], bd = ds[i];
      for (let c = Math.max(0, xs[i] - 1); c <= Math.min(CMAX, xs[i] + 1); c += 0.05) {
        const d = curveAt(c, os, amps);
        if (d < bd) { bd = d; best = c; }
        yield;
      }
      const m = nameDip(best, os);
      if (m && m.c >= 0 && m.c <= CMAX && !minima.some((x) => Math.abs(x.c - m.c) < 0.01)) minima.push({ ...m, d: curveAt(m.c, os, amps) });
    }
    st.curve = { xs, ds, max, minima };
  }

  /* ---- rendering ---- */
  let queued = false;
  function renderSoon() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => { queued = false; render(); });
  }
  function render() { shareAct(); renderCurve(); drawWave(); renderBeats(); renderClock(); }

  // the tones inside the circle (their prime colour, hollow without a ratio; the active one with the
  // blue edge, a muted 1/1 faint), the scale on its own ring
  // the bars' notes (Harmonics' partials 1…N), folded, each once
  const barNotes = () => {
    const N = S.views.harmonics.N ? S.views.harmonics.N() : 0, out = [];
    for (let n = 1; n <= N; n++) { let d = 1; while (d * 2 <= n) d *= 2; const k = S.noteKey(`${n}/${d}`); if (!out.includes(k)) out.push(k); }
    return out;
  };
  function renderClock() {
    if (S.sideWait(renderClock)) return;
    if (!clockEl) return;
    // not synced: the tone that is the selected note is ringed, or the note gets a dot of its own (mark)
    const shown = S.shownNote();   // an interval selected elsewhere: no tone and no mark
    const selTone = synced || S.sel.rim || !shown ? null : st.tones.find((t) => tKey(t) === shown) || null;
    const mark = !synced && !S.sel.rim && shown && !selTone ? shown : null;
    const playing = !!(st.play || st.scrub || st.press), on = heard();
    // picked on the rim: its rim dot (the tone moved off it by a nudge: the tone's dot again); inside: the tone's dot; nothing: none
    const rimSel = S.sel.rim && (!synced || !st.act || st.act.str === S.sel.note) ? S.sel.note : null;
    // data-r: a note sounding anywhere (a partial, a key, a row) lights its dot here too
    // under the tones: the notes of Harmonics' bars, faint until pressed or sounding (as the Lattice's notes on screen);
    // a press moves the active tone there, as a rim note does (data-pick)
    // (not where a tone of that pitch sits: a dot hidden under it rippled with it, twice as strong; the user, 2026-11-19)
    const toneAt = new Set(st.tones.map((t) => t.str).filter(Boolean));
    const points = barNotes().filter((str) => !toneAt.has(str)).map((str) => ({ cents: S.ratio(str).cents, cls: S.ratio(str).cls, faint: true, attrs: `data-pick data-r="${str}"` }));
    // the tones, faint while not heard (a muted 1/1); the active tone first: of two tones in unison S.clock draws the
    // first, one dot to a spot. Described whole each time: S.clock moves a moving tone's dot and its sparks
    const order = st.tones.map((t, i) => i).sort((a, b) => (st.tones[b] === st.act) - (st.tones[a] === st.act));
    points.push(...order.map((i) => {
      const t = st.tones[i], lit = on.includes(t);
      return {
        cents: t.c,
        cls: (t.str ? S.ratio(t.str).cls : 'pt') + ((playing && lit) || st.dotHeld === t || (t.str && S.isHot(t.str)) ? ' hot' : ''),
        faint: !lit,
        sel: !!(synced ? t === st.act && (!rimSel || !S.scale.includes(rimSel)) && S.sel.note : t === selTone),
        attrs: `data-ti="${i}"${t.str ? ` data-r="${t.str}"` : ''}`,
      };
    }));
    // the selected note when it is none of the tones (selected outside the side panel): S.clock rings a bar's dot of it,
    // or draws its own
    S.clock(clockEl, { points, sel: mark, rimSel });
  }

  // The picture, top down: a lane of the sliders' labels (each in its colour, the one in hand solid, with × while more
  // than MINT are left; labels that would touch step down a row, as many as it takes: a hidden label would be a tone out of reach), the curve
  // with a line from each label to the bottom (the one in hand thicker, with a dot where it meets the curve; the others
  // stand in the unison dip they make), the
  // dips' labels under the curve, the cent numbers. Labels are 14 px on screen at any width (k: drawing units per px)
  function renderCurve() {
    if (!st.curve) return;
    const { xs, ds, max, minima } = st.curve;
    const against = others();
    const k = 640 / (curveEl.clientWidth || 640);
    const W = 640, X = (c) => (c / CMAX) * W;
    const cs = getComputedStyle(curveEl), font = `600 ${cs.getPropertyValue('--fs-m').trim() || '14px'} ${cs.getPropertyValue('--sans')}`;
    const textW = (t) => S.textWidth(t, font);
    const cr = curveEl.getBoundingClientRect(), pr = (curveEl.closest('.panel') || curveEl).getBoundingClientRect();
    const mL = Math.max(0, cr.left - pr.left - 4) * k, mR = Math.max(0, pr.right - cr.right - 4) * k;   // 4 px clear of its edge
    const hits = (a, b) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
    // the lane: labels in pitch order, each in the first row where it touches none
    const PH = 24 * k, ROWH = PH + 4 * k, XW = 18 * k, removable = st.tones.length > MINT;
    const lab = (t) => { const r = t.str && S.ratio(t.str); return r && !S.isCents(r) ? r.label : `${S.fmtC(r ? r.cents : t.c)}¢`; };
    const rowsEnd = [];
    const pills = st.tones.map((t, i) => ({ t, i })).sort((a, b) => a.t.c - b.t.c).map((p) => {
      const on = p.t === st.act, w = textW(lab(p.t)) * k + 20 * k + (on && removable ? XW - 6 * k : 0);
      const x0 = S.clamp(X(p.t.c) - w / 2, -mL, W + mR - w);
      let row = rowsEnd.findIndex((end) => end + 4 * k <= x0);
      if (row < 0) row = rowsEnd.length;
      rowsEnd[row] = x0 + w;
      return { ...p, on, w, x0, row };
    });
    const laneH = Math.max(1, rowsEnd.length) * ROWH + 4 * k, base = laneH;
    const top = base + 10, total = base + 180 + Math.round(104 * k), limit = total - 28 * k;   // dip labels end above the cent numbers
    // the dips: not where a slider stands (its unison: its label is in the lane), simplest first
    const sorted = minima.filter((m) => !against.some((t) => Math.abs(t.c - m.c) < 0.5)).sort((a, b) => a.w - b.w || a.c - b.c);
    // dip labels sit below each dip; one that would touch a placed label or leader line steps down a row (dips have
    // different heights, so rows don't line up: test the actual boxes). Simple ratios are placed first, so a crowded
    // stretch keeps 5/4 and drops 13/12, not the other way round
    function layout(H) {
      const Y = (d) => H - (d / max) * (H - top);
      // lowest point of the curve between x0 and x1 (largest y), so a label clears it across its width
      const low = (x0, x1) => xs.reduce((lo, c, i) => { const cx = X(c); return cx >= x0 && cx <= x1 ? Math.max(lo, Y(ds[i])) : lo; }, -Infinity);
      const boxes = [], lines = [];
      let out = '', shown = 0;
      sorted.forEach((m) => {
        const key = m.key, i = minima.indexOf(m);
        const x = X(m.c), y = Y(m.d), w = (textW(key) + 4) * k;
        const tx = S.clamp(x, w / 2 - mL, W + mR - w / 2);   // a label at either end stays inside the panel
        const ty0 = Math.max(y + 22 * k, low(x - w / 2, x + w / 2) + 20 * k);
        let place = null;
        for (let ty = ty0; w <= W + mL + mR && ty <= limit; ty += 17 * k) {   // wider than the panel: no room anywhere, its dot alone
          const box = { x0: tx - w / 2, x1: tx + w / 2, y0: ty - 13 * k, y1: ty + 3 * k };
          const line = ty - y > 28 * k ? { x0: x - k, x1: x + k, y0: y + 3, y1: ty - 14 * k } : null;
          if (boxes.some((b) => hits(b, box) || (line && hits(b, line))) || lines.some((l) => hits(l, box))) continue;
          place = { ty, box, line };
          break;
        }
        if (!place) { out += `<g class="min ${m.cls}" data-dip="${i}"><circle cx="${x}" cy="${y}" r="${2.6 * k}"><title>${key}</title></circle></g>`; return; }
        const { ty, box, line } = place;
        boxes.push(box);
        if (line) lines.push(line);
        shown++;
        // the label is pressable: the tone in hand goes to its dip (a box behind it takes the press between its letters)
        out += `<g class="min ${m.cls}" data-dip="${i}"><circle cx="${x}" cy="${y}" r="${2.6 * k}"/>
          ${line ? `<line x1="${x}" y1="${y + 3}" x2="${x}" y2="${ty - 14 * k}"/>` : ''}<rect class="hit" x="${box.x0}" y="${box.y0}" width="${box.x1 - box.x0}" height="${box.y1 - box.y0}"/><text x="${tx}" y="${ty}">${key}</text></g>`;
      });
      return { H, Y, out, shown };
    }
    let L = layout(base + 180);
    for (let h = Math.floor(total - 50 * k); h > base + 180; h -= 4) {
      const t = layout(h);
      if (t.shown >= L.shown) { L = t; break; }
    }
    const { H, Y } = L;
    // another slider just taken in hand: the curve goes from the old one's shape to the new over MORPH ms
    const p = morph ? Math.min(1, (performance.now() - morph.t0) / MORPH) : 1;
    const yAt = (i) => (p < 1 && morph.ds.length === ds.length ? H - ((1 - p) * morph.ds[i] / morph.max + p * ds[i] / max) * (H - top) : Y(ds[i]));
    if (p < 1) requestAnimationFrame(renderCurve); else morph = null;
    let path = '';
    xs.forEach((c, i) => (path += (i ? 'L' : 'M') + X(c).toFixed(1) + ' ' + yAt(i).toFixed(1)));
    let svg = `<svg viewBox="0 0 ${W} ${total}" class="curve-svg" aria-hidden="true">`;
    // cent numbers every 100¢, or every 200 / 300¢ when they would be under 40 px apart (phones)
    const every = [1, 2, 3].find((n) => X(n * 100) / k >= 40) || 4;
    const axis = total - 20 * k;   // the lines run through the dip labels' room under the curve to the cent numbers, so those read as the curve's
    for (let i = 0; i <= 12; i++) svg += `<line class="grid" x1="${X(i * 100)}" x2="${X(i * 100)}" y1="${top}" y2="${axis}"/>${i % every || i === 12 ? '' : `<text class="gl" x="${X(i * 100)}" y="${total - 4 * k}">${i * 100}</text>`}`;
    svg += `<path class="fillarea" d="${path}L${W} ${H}L0 ${H}Z"/><path class="line" d="${path}"/>` + L.out;
    // the sliders: the others first, the one in hand on top
    const cy = (c) => Y(curveAt(c, against, partials()));
    pills.sort((a, b) => a.on - b.on);
    const clsOf = (t) => (t.str ? S.ratio(t.str).cls : 'pt');
    pills.forEach(({ t, on, row }) => {   // each line from its label to the bottom, under every label
      const x = X(t.c), dot = on;
      svg += `<g class="sl ${clsOf(t)}${on ? ' on' : ''}"><line x1="${x}" x2="${x}" y1="${row * ROWH + 2 * k + PH}" y2="${axis}"/>${dot ? `<circle class="sl-dot" cx="${x}" cy="${cy(t.c)}" r="${2.6 * k}"/>` : ''}</g>`;
    });
    pills.forEach(({ t, i, on, w, x0, row }) => {
      const y0 = row * ROWH + 2 * k;
      svg += `<g class="sl ${clsOf(t)}${on ? ' on' : ''}" data-sl="${i}">
        <rect x="${x0}" y="${y0}" width="${w}" height="${PH}" rx="${PH / 2}"/><text x="${x0 + 10 * k}" y="${y0 + PH / 2}" dy="${S.DY_SANS}">${lab(t)}</text>
        ${on && removable ? `<g class="sl-x" data-slx><rect x="${x0 + w - XW - 4 * k}" y="${y0}" width="${XW + 4 * k}" height="${PH}"/><path d="M${x0 + w - XW + 1 * k} ${y0 + PH / 2 - 4 * k}l${8 * k} ${8 * k}m0 ${-8 * k}l${-8 * k} ${8 * k}"/><title>Remove</title></g>` : ''}</g>`;
    });
    curveEl.innerHTML = svg + '</svg>';
  }

  function drawWave() {
    const dpr = window.devicePixelRatio || 1;
    const w = Math.max(200, waveEl.clientWidth), h = waveEl.clientHeight || 110;
    if (waveEl.width !== Math.round(w * dpr) || waveEl.height !== Math.round(h * dpr)) { waveEl.width = Math.round(w * dpr); waveEl.height = Math.round(h * dpr); }
    const g = waveEl.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const amps = partials(), fs = heard().map(fOf);
    if (!fs.length) return;
    const norm = amps.reduce((a, b) => a + b, 0) * fs.length || 1;
    const T = st.win, mid = h / 2, amp = h / 2 - 4;
    const at = (t) => {
      let v = 0;
      // the partials' sines from the first's: sin((k + 1)θ) = 2 cos θ · sin kθ − sin((k − 1)θ)
      for (const f of fs) {
        const th = 2 * Math.PI * f * t, c2 = 2 * Math.cos(th);
        let s0 = 0, s1 = Math.sin(th);
        for (let i = 0; i < amps.length; i++) {
          v += amps[i] * s1;
          const s2 = c2 * s1 - s0;
          s0 = s1; s1 = s2;
        }
      }
      return mid - (v / norm) * amp;
    };
    const accent = getComputedStyle(el).getPropertyValue('--accent').trim() || '#2f6bff';
    // periods of the highest sounding partial per screen pixel; samples: at least 3 per device pixel and
    // 8 per period of that partial. Few enough: one line through them all (it stays whole when zoomed in).
    // Too many (long windows): each pixel's lowest to highest value, joined to its neighbours
    const top = amps.reduce((m, a, i) => (a ? i + 1 : m), 1) * Math.max(...fs);
    const per = Math.ceil(Math.max(3 * dpr, (8 * top * T) / w));
    if (per * w <= 24000) {
      const n = per * w;
      g.strokeStyle = accent; g.lineWidth = 1.25; g.lineJoin = 'round';
      g.beginPath();
      for (let k = 0; k <= n; k++) { const x = (k / n) * w, y = at((k / n) * T); k ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke();
      return;
    }
    g.fillStyle = accent;
    const sub = 16;
    let prev = at(0);
    for (let px = 0; px < w; px++) {
      let lo = prev, hi = prev;
      for (let k = 1; k <= sub; k++) {
        const y = at(((px + k / sub) / w) * T);
        if (y < lo) lo = y;
        if (y > hi) hi = y;
        prev = y;
      }
      g.fillRect(px, lo - 0.6, 1, hi - lo + 1.2);
    }
  }

  // the pulses only animate while the tones are actually sounding
  function markPlaying() {
    const on = !!(st.play || st.scrub || st.press || S.keysNow().length);
    beatsEl.classList.toggle('playing', on);
    if (on && !pulseRaf) pulseRaf = requestAnimationFrame(drawPulses);
    renderClock();
  }
  // while the tones sound, every pair's dot follows its beat in their phases (as a held row does); a held
  // row draws its own
  let pulseRaf = 0, rowMeta = [];
  function drawPulses() {
    const vs = st.play || st.scrub || st.press;
    const rows = beatsEl.querySelectorAll('.brow[data-i]');
    if (!vs || !vs.phase) {
      pulseRaf = 0;
      rows.forEach((r) => { if (!r.classList.contains('hot')) { const p = r.querySelector('.pulse'); p.style.animationName = ''; p.style.transform = ''; } });
      return;
    }
    const at = S.audio.heard(), phi = (terms) => terms.reduce((s, [p, c]) => s + c * p.n * vs.phase(p.t, at), 0);
    rows.forEach((r) => {
      const m = rowMeta[r.dataset.i], p = r.querySelector('.pulse');
      if (!m || r.classList.contains('hot') || p.classList.contains('still')) return;
      if (m.tp.some(([q]) => vs.phase(q.t, at) == null) || m.tq.some(([q]) => vs.phase(q.t, at) == null)) return;
      const x = phi(m.tq) - phi(m.tp) + m.c;
      const e = m.ear ? Math.sqrt(0.5 + 0.5 * Math.cos(x)) : Math.sqrt(m.a * m.a + m.b * m.b + 2 * m.a * m.b * Math.cos(x)) / (m.a + m.b);
      p.style.animationName = 'none';
      p.style.transform = `scale(${Math.max(0.12, e).toFixed(3)})`;
    });
    pulseRaf = requestAnimationFrame(drawPulses);
  }

  // tones the ear adds to two partials of different tones: the cubic difference tone 2f₁ − f₂, strong
  // only while the two are close (−20 dB or so at 11:10, next to nothing past 3:2), and the weaker
  // difference tone f₂ − f₁. Loudness crude, relative to the painted amplitudes of every partial shown
  const EAR_PARTIALS = 8, ROWS_FIRST = 5, ROWS_STEP = 20;   // rows shown at first, and added by each "+ more"
  let rowsN = ROWS_FIRST;
  // the ear tones' phases in degrees, by kind (0 a real partial, 1 the b − a tone, 2 the 2a − b tone)
  const earPh = [0, 135, 90];
  function earTones(ts, amps, floor) {
    const ps = [];
    // each tone's EAR_PARTIALS loudest partials only (the lower one first when equal)
    const loud = amps.map((a, i) => i).filter((i) => amps[i] && amps[i] >= floor).sort((i, j) => amps[j] - amps[i] || i - j).slice(0, EAR_PARTIALS);
    ts.forEach((t, k) => { const f = fOf(t); for (const i of loud) ps.push({ f: (i + 1) * f, a: amps[i], k, t, n: i + 1 }); });
    const out = [];
    for (let x = 0; x < ps.length; x++) for (let y = x + 1; y < ps.length; y++) {
      if (ps[x].k === ps[y].k) continue;   // one tone's own ear tones fall on its partials
      if (Math.abs(ps[x].f - ps[y].f) < 40) continue;   // two partials that close beat as they are: the pair is listed
      const [lo, hi] = ps[x].f <= ps[y].f ? [ps[x], ps[y]] : [ps[y], ps[x]], m = Math.min(lo.a, hi.a), r = hi.f / lo.f;
      const cdt = 0.25 * m * Math.exp(-(r - 1) / 0.12), dt = 0.03 * m;
      // ph: the phase against a sine started with the partials, set by ear, as the ear's own delays shift
      // what the maths gives (x²: cos(b − a), π/2; x³: ±sin(2a − b)). 1/1 + 1195¢ (pure) fixes the b − a
      // tone (against a real partial), 1/1 + 700¢ (pure) the 2a − b one (against the b − a tone)
      if (cdt >= floor && 2 * lo.f - hi.f > 20) out.push({ f: 2 * lo.f - hi.f, a: cdt, k: 2, terms: [[lo, 2], [hi, -1]], src: [lo, hi] });
      if (dt >= floor && hi.f - lo.f > 20) out.push({ f: hi.f - lo.f, a: dt, k: 1, terms: [[hi, 1], [lo, -1]], src: [lo, hi] });
    }
    return { ps, ear: out };
  }
  // beats in which an ear tone takes part (against a partial or another ear tone); locked ones left out.
  // The n loudest, exactly, without making them all (12 tones make some 200 000): the components are placed
  // loudest first, and a beat is as loud as its quieter part, so each one placed makes its beats with those
  // already placed at its own level, in falling order; once n + 1 are found the rest can only be quieter.
  // Left out: rows whose partials hold a real beating pair (holding one, that pair is what is heard; it has
  // its own row). And one row per set of partials (the loudest): holding it plays them, so two rows would
  // sound the same. Ordered by the level estimate: no audibility measure, but it put the heard rows on top
  function earBeats(ts, amps, floor, n) {
    const { ps, ear } = earTones(ts, amps, floor);
    const order = ps.map((p) => ({ f: p.f, a: p.a, k: 0, terms: [[p, 1]], src: [p] })).concat(ear).sort((a, b) => b.a - a.a);
    const real = (src) => src.some((p, i) => src.some((q, j) => j > i && p.k !== q.k && Math.abs(p.f - q.f) >= 0.05 && Math.abs(p.f - q.f) < 40));
    const at = (f) => { let lo = 0, hi = placed.length; while (lo < hi) { const m = (lo + hi) >> 1; if (placed[m].f < f) lo = m + 1; else hi = m; } return lo; };
    const placed = [], rows = [], keys = new Set(), sets = new Set();
    // components of one level go together (the same partial of two tones), so ties fall by beat rate
    for (let g = 0, h; g < order.length; g = h) {
      const a = order[g].a;
      for (h = g; h < order.length && order[h].a === a; h++);
      if (rows.length > n && a < rows[rows.length - 1].w) break;
      const fresh = [], pair = (p, q) => {
        const bf = Math.abs(q.f - p.f);
        if (bf < 0.05 || bf >= 40 || (!p.src[1] && !q.src[1])) return;
        const [lo, hi] = p.f <= q.f ? [p, q] : [q, p];
        fresh.push({ fa: lo.f, fb: hi.f, kp: lo.k, kq: hi.k, tp: lo.terms, tq: hi.terms, bf, w: a, src: [...new Set([...p.src, ...q.src])] });
      };
      for (let x = g; x < h; x++) {
        const q = order[x];
        for (let i = at(q.f - 40); i < placed.length && placed[i].f < q.f + 40; i++) pair(placed[i], q);
        for (let y = g; y < x; y++) pair(order[y], q);
      }
      for (const b of fresh.sort((a, b) => a.bf - b.bf || a.fa - b.fa || a.fb - b.fb)) {
        const key = `${b.fa.toFixed(2)},${b.fb.toFixed(2)}`, set = b.src.map((p) => p.f.toFixed(3)).sort().join(',');
        if (keys.has(key) || sets.has(set) || real(b.src)) continue;
        keys.add(key); sets.add(set); rows.push(b);
      }
      for (let x = g; x < h; x++) placed.splice(at(order[x].f), 0, order[x]);
    }
    rows.sort((a, b) => b.w - a.w || a.bf - b.bf || a.fa - b.fa || a.fb - b.fb);
    return { rows: rows.slice(0, n), more: rows.length > n };
  }
  // only what can be heard: the quieter of the two at most 50 dB under the loudest partial. The pair
  // count only guards the page (the list scrolls past five)
  const FLOOR = 10 ** (-50 / 20), PAIR_ROWS = 200;
  // pairs of partials from two different tones, named by partial number and tone: 3·5/4 ~ 2·3/2. The
  // beating ones first, then the locked ones, each by loudness; then the beats the ear makes
  // the pairs' tones: the keys sounding now at their real pitch (far below the row's one octave and above
  // it; LIVE_MAX guards the page under a held pedal), else the row, so a chord let go leaves its pairs to press
  const LIVE_MAX = 24;
  function pairTones() {
    const keys = S.keysNow();
    if (!keys.length) return heard();
    const seen = new Map();
    for (const k of keys.slice(-LIVE_MAX)) seen.set(`${k.str}@${k.oct}`, { c: S.ratio(k.str).cents + 1200 * k.oct, str: k.str });
    return [...seen.values()];
  }
  // a held row sounds, so it stays whatever the list becomes meanwhile, where it is on screen, under the finger
  const heldRows = new Set();
  let pairsKept = false;
  function renderBeats() {
    const rows = [...heldRows], at = rows.map((r) => [[...beatsEl.children].indexOf(r), r.getBoundingClientRect().top]);
    drawBeats();
    rows.forEach((r, k) => {
      [...beatsEl.children].find((x) => x.dataset.pp === r.dataset.pp && x.dataset.ear === r.dataset.ear)?.remove();
      beatsEl.insertBefore(r, beatsEl.children[at[k][0]] || null);
      r.style.marginTop = '';
      const room = at[k][1] - r.getBoundingClientRect().top;
      if (room > 0) r.style.marginTop = `${room}px`;
      pairsKept = true;
    });
  }
  function drawBeats() {
    markPlaying();
    const amps = partials(), ts = pairTones(), amax = Math.max(...amps), floor = FLOOR * amax;
    // the tooltip: the quieter partner's loudness, in dB under the loudest partial
    const dB = (w) => `${(20 * Math.log10(w / amax)).toFixed(1).replace('-', '−')} dB`;
    if (ts.length < 2) { beatsEl.innerHTML = ''; return; }
    const list = [];
    for (let a = 0; a < ts.length; a++) for (let b = a + 1; b < ts.length; b++) {
      const [ta, tb] = ts[a].c <= ts[b].c ? [ts[a], ts[b]] : [ts[b], ts[a]], fa = fOf(ta), fb = fOf(tb);
      for (let i = 0; i < amps.length; i++) {
        if (!amps[i] || amps[i] < floor) continue;
        // only the partials of b within 40 Hz of this one
        const fi = (i + 1) * fa, jEnd = Math.min(amps.length - 1, Math.floor((fi + 40) / fb) - 1);
        for (let j = Math.max(0, Math.ceil((fi - 40) / fb) - 1); j <= jEnd; j++) {
          if (!amps[j] || amps[j] < floor) continue;
          const bf = Math.abs(fi - (j + 1) * fb);
          if (bf < 40) list.push({ i: i + 1, j: j + 1, ta, tb, bf, w: Math.min(amps[i], amps[j]), lock: bf < 0.05 });
        }
      }
    }
    list.sort((a, b) => a.lock - b.lock || b.w - a.w || a.bf - b.bf);
    // the ear's beats are the costly ones: only made if the first rows have room for them
    const top = list.slice(0, Math.min(rowsN, PAIR_ROWS)), room = rowsN - top.length;
    const { rows: ear, more: earMore } = room > 0 ? earBeats(ts, amps, floor, room) : { rows: [], more: true };
    const more = list.length > top.length || earMore;
    const wmax = top.reduce((m, b) => Math.max(m, b.w), 0) || ear.reduce((m, b) => Math.max(m, b.w), 0);
    const pulse = (bf, w) => `<span class="pulse${bf < 0.05 ? ' still' : ''}" style="--w:${0.3 + 0.7 * Math.min(1, w / wmax)};animation-duration:${bf < 0.05 ? 0 : 1 / Math.min(bf, 12)}s"></span>`;
    rowMeta = top.map((b) => ({ tp: [[{ t: b.ta, n: b.i }, 1]], tq: [[{ t: b.tb, n: b.j }, 1]], a: amps[b.i - 1], b: amps[b.j - 1], c: 0 }))
      .concat(ear.map((b) => ({ ear: true, tp: b.tp, tq: b.tq, c: (earPh[b.kq] - earPh[b.kp]) * Math.PI / 180 })));
    // one partial of one tone: its number, Harmonics' partial button (hold: that partial alone), then the tone
    const part = (n, t) => `<span class="half"><button class="pnum ${S.primeClass(n)}" data-pf="${n * fOf(t)},${amps[n - 1]}" data-pn="${n}" data-pt="${st.tones.indexOf(t)}">${n}</button><span class="tl">${toneLabel(t, true)}</span></span>`;
    let ri = 0;
    beatsEl.innerHTML = top.length || ear.length
      ? top.map((b) => `<div class="brow" data-i="${ri++}" title="${dB(b.w)}" data-pp="${b.i * fOf(b.ta)},${amps[b.i - 1]},${b.j * fOf(b.tb)},${amps[b.j - 1]}"><span class="mono pair"><span class="pw">${part(b.i, b.ta)}${part(b.j, b.tb)}</span></span>
          ${pulse(b.bf, b.w)}
          <span class="mono num">${b.lock ? 'locked' : S.fmtHz(b.bf) + ' Hz'}</span></div>`).join('')
        + ear.map((b) => `<div class="brow" data-i="${ri++}" title="${dB(b.w)}" data-ear="${b.src.map((p) => `${p.f},${p.a}`).join(';')}" data-env="${b.fb - b.fa},${b.kp},${b.kq}"><span class="mono ear-pair"><span>${S.fmtHz(b.fa)} ~\u00a0${S.fmtHz(b.fb)}</span><span class="ear">ear</span></span>
          ${pulse(b.bf, b.w)}
          <span class="mono num">${S.fmtHz(b.bf)} Hz</span></div>`).join('')
        + (more ? '<button class="btn quiet" data-earmore>More</button>' : '')
      : '';
  }

  return {
    mount,
    stop: () => halt && halt(),
    // the tones for the link, {c, str} each, and the one in hand (its index); none while they are the default
    state: () => (isDefault() ? { tones: [], act: 0 } : { tones: st.tones.map((t) => ({ c: t.c, str: t.str })), act: st.tones.indexOf(st.act) }),
    setState: (o) => { setTones(o.tones, o.act); store(); if (el) tonesChanged(); },
    playSel: () => { takeSel(); return S.playSel(); },   // Enter: the readout's selection, as every view; taken into the row as a press on it is
    onKeyDown(code, e) {
      if (el && document.activeElement === curveEl && toneKey(code)) return true;
      const step = e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
      if (code === 'ArrowRight' || code === 'ArrowUp') { nudgeAct(step); return true; }
      if (code === 'ArrowLeft' || code === 'ArrowDown') { nudgeAct(-step); return true; }
      return false;
    },
  };
})();
