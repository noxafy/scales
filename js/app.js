'use strict';
// Shell: tabs, hash routing, global controls, keyboard dispatch.
(() => {
  // five tabs (the user, 2026-11-12; before, a Just intonation tab and a Temperament tab held them as sub-views)
  const ORDER = ['harmonics', 'lattice', 'cycle', 'spiral', 'numbers'];
  // the hashes of a tab's sub-views (Numbers' Table, Hasse, Scatter, Diamond) open that tab; the tab's own hash
  // (#numbers) opens its last one
  const tabOf = (id) => ORDER.find((t) => t !== id && S.views[t].subs && S.views[t].subs.includes(id));
  const main = document.getElementById('main');
  // main is two columns: the tabs' views, and the one side panel beside them (S.side puts it there), which stays where
  // it is when the tab changes: only its circle is swapped. Moved into each tab (until 2026-11-24), its 1000-note list was
  // laid out again on every switch, 170 of 240 ms
  const views = document.createElement('div');
  views.className = 'views';
  main.appendChild(views);
  const tabs = document.getElementById('tabs');
  const mounted = {};
  // the 1/1 and Tone fields live in the settings menu; a view with a [data-tone-slot] (Harmonics) shows a
  // copy of Tone in its own head (the user prefers the menu staying the same in every tab)
  const toneField = document.querySelector('.g-tone');
  const toneSels = [];
  let current = null;
  // Enter plays what is selected, as a press does: at least 50 ms, as long as it is held (the view's playSel)
  const enter = S.keyVoices(() => { const v = S.views[current]; return v.playSel ? v.playSel() : null; });

  tabs.innerHTML = ORDER.map((id) => `<a href="#${id}" data-id="${id}">${S.views[id].title}</a>`).join('');

  function show(id) {
    let sub = null;
    if (tabOf(id)) { sub = id; id = tabOf(id); }
    if (!ORDER.includes(id)) id = ORDER[0];   // an unknown hash (#edo, gone; #constructor) shows the first tab
    if (id === current) { if (S.views[id].subs) pickSub(id, sub); return; }
    if (current) {
      S.views[current].onHide && S.views[current].onHide();
      mounted[current].hidden = true;
    }
    if (!mounted[id]) {
      const el = document.createElement('section');
      el.className = 'view view-' + id;
      views.appendChild(el);
      S.views[id].mount(el);
      el.insertAdjacentHTML('afterbegin', `<h2 class="sr-only">${S.esc(S.views[id].title)}</h2>`);   // the heading a screen reader lists
      mounted[id] = el;
      const slot = el.querySelector('[data-tone-slot]');
      if (slot) {
        const c = toneField.cloneNode(true), sel = c.querySelector('select');
        sel.removeAttribute('id'); slot.append(c); wireTone(sel);
      }
    }
    mounted[id].hidden = false;
    S.emit('shown');
    if (S.views[id].subs) pickSub(id, sub);
    current = id;
    pin();
    document.body.dataset.view = id;
    tabs.querySelectorAll('a').forEach((a) => { const on = a.dataset.id === id; a.classList.toggle('on', on); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
    S.views[id].onShow && S.views[id].onShow();
  }

  function pickSub(id, sub) {
    S.views[id].pick(sub);
    const k = S.views[id].sub();
    tabs.querySelector(`[data-id="${id}"]`).href = '#' + k;   // the tab goes back to the last one
  }

  // phones: the tabs share settings' row; tabs that don't fit wrap within their own box (Numbers first), so settings
  // keeps the first line (style.css; the user, 2026-11-12: settings alone on a line above two lines of tabs looked odd)
  const top = document.querySelector('header.top');

  // narrow windows: the view's readout ([data-pin]) is pinned to the window's bottom, so a press in the picture
  // shows its note while the drawer is shut; a comment keeps its place to go back to
  const narrow = matchMedia('(max-width: 960px)'), pinSlot = document.querySelector('[data-pin-slot]'), homes = new Map();
  function pin() {
    for (const [p, home] of homes) home.replaceWith(p);
    homes.clear();
    const p = current && narrow.matches && main.querySelector(':scope > .side-col [data-pin]');
    if (p) { const home = document.createComment('pin'); p.replaceWith(home); homes.set(p, home); pinSlot.append(p); }
    headH();
  }
  // the drawer runs from the header to the bar, and its tab stands on the bar
  const pinBar = document.getElementById('g-pin');
  function headH() {
    document.documentElement.style.setProperty('--pin-b', Math.max(0, top.getBoundingClientRect().bottom) + 'px');
    document.documentElement.style.setProperty('--pin-h', pinBar.offsetHeight + 'px');
    // the link or arrow the drawer picks up (style.css): where the menu's button is with the page at its top, and, while it
    // is there, its distance from the window's right edge
    const b = narrow.matches && current && mounted[current].querySelector('.link-btn.in-menu');
    if (!b || !b.offsetWidth) return;
    const r = b.getBoundingClientRect(), y0 = r.top + scrollY, there = Math.abs(r.top - y0) < 1;
    document.documentElement.style.setProperty('--ride-y', y0 + 'px');
    document.documentElement.style.setProperty('--rest-r', there ? document.documentElement.clientWidth - r.right + 'px' : '-60px');
  }
  narrow.addEventListener('change', () => { if (!narrow.matches) openDrawer(false); pin(); });
  // the pinned headline: past 2 lines it is cut after the last factor that fits them with an ellipsis, and the ellipsis,
  // a tap, shows the rest, scrolling within 2.5 lines (the half line shows there is more); the side panel's
  // headline too (the user, 2026-11-12), the same, as it stands above the scrolling list there. Opened, headlines stay whole, new
  // notes too, until the chevron at the end shuts them again (the user: a new note collapsing it was a surprise)
  const MORE = '<span class="hl-more" role="button" tabindex="0" aria-label="Whole ratio" title="Whole ratio">…</span>';
  const LESS = '<span class="hl-less" role="button" tabindex="0" aria-label="Shorten" title="Shorten"><svg viewBox="0 0 12 8" aria-hidden="true"><path d="M2 6.5 6 2.5 10 6.5"/></svg></span>';
  let whole = false;
  // the first n characters of a headline's HTML, its tags kept (exponents, break points)
  const cutHTML = (html, n) => {
    const t = document.createElement('template');
    t.innerHTML = html;
    let left = n, last = null;
    const walk = (node) => {
      for (const c of [...node.childNodes]) {
        if (left <= 0) { c.remove(); continue; }
        if (c.nodeType === 3) { const cp = Array.from(c.data); if (cp.length > left) c.data = cp.slice(0, left).join(''); left -= Array.from(c.data).length; last = c; } else walk(c);
      }
    };
    walk(t.content);
    if (last) last.data = last.data.replace(/\s+$/, '');   // no space before the ellipsis: it would break there
    return t.innerHTML;
  };
  const fit = (hl) => {
    // the slash breaks before or after it, whichever fills line 1 (tied to the denominator, 9007199254740881 /
    // 9007199254740847 could not be shown whole in two lines)
    const full = (hl.dataset.full ?? (hl.dataset.full = hl.innerHTML)).replace(/ \/&nbsp;/g, ' / ');
    // a held readout (a press in the side panel, panel.js) is cut the same way, to the lines it had, opened or not: the
    // browser's own clamp drew another ellipsis and other spacing, and changed again on release (the user, 2026-11-24)
    const held = hl.closest('.side-top.hold'), lines = held ? +held.style.getPropertyValue('--hl-lines') || 1 : 2;
    const lh = parseFloat(getComputedStyle(hl).lineHeight), two = lines * lh + 1;
    hl.innerHTML = full;
    hl.classList.remove('open', 'scrolls');
    if (hl.scrollHeight <= 2 * lh + 1) return;
    // opened: whole, with the chevron that shuts it; held, still whole while its box fits the lines it had (an opened
    // headline went down to two lines on a press: the user, 2026-11-24), else cut to them; one at the cap (half the
    // column, style.css) scrolls inside it, and so stays whole
    if (whole) {
      hl.classList.add('open');
      hl.insertAdjacentHTML('beforeend', LESS);
      hl.classList.toggle('scrolls', hl.scrollHeight > hl.clientHeight + 1);   // at the cap: Add's column kept clear (style.css)
      if (!held || hl.offsetHeight <= two) return;
      hl.classList.remove('open');
    }
    // line 1 breaks where the label may (after each ·, around the slash); line 2 is filled to its end, inside a factor
    // if need be, and the ellipsis follows (the user, 2026-11-24: cut only after whole factors, a wide factor left
    // most of line 2 empty, "17¹³·…" on one line). The most characters that still fit its lines with it
    const n = Array.from(hl.textContent).length, fits = (k) => { hl.innerHTML = cutHTML(full, k) + MORE; return hl.scrollHeight <= two; };
    let lo = 0, hi = n - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (fits(m)) lo = m; else hi = m - 1; }
    fits(lo);
  };
  // only shown readouts are fitted (a hidden one has no lines to count). A new headline is cut as soon as it is
  // written, before it is painted (the MutationObserver's callback; in the next frame, one written during a frame's
  // work showed whole for a frame first: the user, 2026-11-24). A readout is fitted again when its width changes: a
  // first fit can come before the panel has its width (or the font), which cut a headline to one line until the next note
  let fitQueued = false;
  const widths = new WeakMap();
  const ro = new ResizeObserver((es) => { for (const e of es) { const w = Math.round(e.contentRect.width); if (widths.get(e.target) !== w) { widths.set(e.target, w); fitSoon(); } } });
  const fitAll = () => {
    fitQueued = false;
    document.querySelectorAll(':is(.pin-slot, .side-top) .readout .hl[data-ro]').forEach((hl) => { if (hl.offsetParent) { ro.observe(hl.closest('.readout')); fit(hl); } });
    mo.takeRecords();   // its own changes are no news
  };
  const fitSoon = () => { if (!fitQueued) { fitQueued = true; requestAnimationFrame(fitAll); } };
  S.fitReadouts = fitAll;   // a held readout let go (panel.js): cut at once, before what is below is put back in place
  const mo = new MutationObserver((recs) => { if (recs.some((r) => r.target === pinSlot || r.target.closest?.('.readout'))) fitAll(); });
  mo.observe(document.body, { childList: true, subtree: true });
  window.addEventListener('resize', fitSoon);
  document.fonts?.ready.then(fitSoon);
  S.on('shown', fitSoon);
  const toggleWhole = (on) => { whole = on; fitAll(); };
  const ctl = (e) => e.target.closest('.hl-more, .hl-less');
  document.addEventListener('pointerdown', (e) => { if (ctl(e)) e.stopPropagation(); }, true);   // not the headline's press: it plays
  document.addEventListener('click', (e) => { const m = ctl(e); if (m) toggleWhole(m.classList.contains('hl-more')); });
  document.addEventListener('keydown', (e) => {
    const m = (e.key === 'Enter' || e.key === ' ') && ctl(e);
    if (!m) return;
    e.preventDefault(); e.stopPropagation();
    toggleWhole(m.classList.contains('hl-more'));
    document.querySelector(`.readout .hl:is(.open) .hl-less, .readout .hl-more`)?.focus();   // the focus stays on the headline's control
  }, true);
  window.addEventListener('resize', headH);
  new ResizeObserver(headH).observe(pinBar);   // a readout that wraps makes the bar taller
  window.addEventListener('scroll', () => { if (document.body.classList.contains('drawer-open')) headH(); }, { passive: true });

  /* globals */
  const anchor = document.getElementById('g-anchor');
  const hz = document.getElementById('g-hz');
  // the 1/1 as two dropdowns, its name (C … B) and its octave (each with its Hz): changing one leaves the other
  const base = document.getElementById('g-base'), basePc = document.getElementById('g-base-pc');
  for (let k = 0; k < 12; k++) basePc.add(new Option(S.midiName(60 + k).replace(/-?\d+$/, ''), k));
  const fillBase = () => {
    const pc = S.mod(S.settings.base, 12);
    base.innerHTML = '';
    for (let m = S.BASE_MIN + pc; m <= S.BASE_MAX; m += 12) base.add(new Option(`${Math.floor(m / 12) - 1} · ${S.fmtHz(S.midiFreq(m))} Hz`, m));
    base.value = S.settings.base;
    basePc.value = pc;
  };
  S.basePitchClass = (pc) => {
    const m = 12 * Math.floor(S.settings.base / 12) + pc;   // octaves 0–7 hold every name: always in range
    if (m === S.settings.base) return;
    S.settings.base = m; S.saveSettings();
    S.emit('settings');
  };
  basePc.addEventListener('change', () => S.basePitchClass(+basePc.value));
  for (let m = S.ANCHOR_MIN; m <= S.ANCHOR_MAX; m++) anchor.add(new Option(S.midiName(m), m));
  anchor.value = S.settings.anchorMidi;
  hz.value = S.settings.anchorHz;
  // switching the anchor note keeps the tuning: the new note takes its exact frequency, derived afresh from the
  // note and Hz last given (ref), so going back gives those again; only the box shows it rounded
  let ref = { m: S.settings.anchorMidi, hz: S.settings.anchorHz };
  const hzAt = (m) => (m === ref.m ? ref.hz : ref.hz * 2 ** ((m - ref.m) / 12));
  // the field's arrows stop at the note's range (S.hzRange), rounded to its 0.01 Hz as its value is
  const showHz = () => {
    const m = S.settings.anchorMidi, [lo, hi] = S.hzRange(m);
    hz.min = Math.round(lo * 100) / 100; hz.max = Math.round(hi * 100) / 100;
    hz.value = m === ref.m ? ref.hz : Math.round(S.settings.anchorHz * 100) / 100;
  };
  anchor.addEventListener('change', () => {
    const m = +anchor.value;
    S.settings.anchorHz = hzAt(m);
    S.settings.anchorMidi = m;
    showHz();
    S.saveSettings();
  });
  hz.addEventListener('change', () => {
    const v = parseFloat(hz.value);
    if (!S.tuningOk(S.settings.anchorMidi, v)) { showHz(); return; }
    S.settings.anchorHz = v; ref = { m: S.settings.anchorMidi, hz: v }; S.saveSettings(); S.emit('settings');
  });
  fillBase();
  S.on('settings', () => {
    const { anchorMidi: m, anchorHz: f } = S.settings;
    if (hzAt(m) !== f) ref = { m, hz: f };   // a link's tuning
    anchor.value = m; showHz(); fillBase();
  });
  base.addEventListener('change', () => {
    S.settings.base = +base.value; S.saveSettings();
    S.emit('settings');
  });

  // Tone: the Harmonics spectrum by name (in the settings menu; on Harmonics also in its panel's head)
  const showTone = () => toneSels.forEach((t) => (t.value = S.toneName()));
  function wireTone(timbre) {
    toneSels.push(timbre);
    timbre.innerHTML = '';
    Object.entries(S.SHAPES).forEach(([k, [label]]) => timbre.add(new Option(label, k)));
    timbre.add(new Option('Custom', 'custom'));
    timbre.value = S.toneName();
    timbre.addEventListener('change', () => {
      if (timbre.value === 'custom') S.useToneSlot('header'); else S.setShape(timbre.value, 'header');
      showTone();
    });
  }
  wireTone(document.getElementById('g-timbre'));
  S.on('spectrum', showTone);

  // the settings menu: tuning anchor, theme, deleting what this site saved
  const setBtn = document.getElementById('g-settings'), menu = document.getElementById('g-menu');
  const openMenu = (on) => { if (!on) menu.dispatchEvent(new Event('shut')); menu.hidden = !on; setBtn.setAttribute('aria-expanded', on); };
  // opened from the keyboard, the focus goes in; Esc brings it back to the gear (S.closeMenu)
  S.menuBtn(window, '#g-settings', (b, byKey) => { openMenu(menu.hidden); if (!menu.hidden && byKey) menu.querySelector('select, input, button')?.focus(); });
  document.addEventListener('pointerdown', (e) => { if (!menu.hidden && !e.target.closest('.settings')) openMenu(false); });
  S.closeMenu = () => { if (menu.hidden) return false; const inside = menu.contains(document.activeElement); openMenu(false); if (inside) setBtn.focus(); return true; };

  // theme: follow the system (auto), or force light / dark
  const applyTheme = (t) => {
    if (t === 'auto') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = t;
    try { t === 'auto' ? localStorage.removeItem('scales.theme') : localStorage.setItem('scales.theme', t); } catch (e) {}
    S.emit('theme');
  };
  S.seg(menu, 'theme', document.documentElement.dataset.theme || 'auto', applyTheme);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => S.emit('theme'));

  // MIDI input: disabled where the browser has none (Safari); a refusal turns it back off and names why
  const midiSeg = menu.querySelector('[data-seg="midi"]');
  if (!S.midi.supported) {
    midiSeg.querySelectorAll('button').forEach((b) => (b.disabled = true));
    midiSeg.querySelector('[data-v="off"]').classList.add('on');
    midiSeg.title = 'Not available in this browser. Try Chrome, Edge or Firefox.';
  } else {
    const result = (r) => { markMidi(r.on ? 'on' : 'off'); midiSeg.title = r.why || ''; };
    const markMidi = S.seg(menu, 'midi', 'off', async (v) => result(await S.midi.set(v === 'on')));
    if (S.midi.stored()) S.midi.set(true).then(result);
  }

  // Experimental (Beta): the same page from the scales_beta folder (the beta deploy), and back; the view (hash) comes along
  const beta = document.getElementById('g-beta'), BASE = /\/scales(_beta)?(?=\/|$)/;
  const dir = location.pathname.match(BASE);
  beta.setAttribute('aria-checked', !!(dir && dir[1]));
  if (!dir) { beta.disabled = true; beta.title = 'Only where the page is served from a scales or scales_beta folder'; }
  beta.addEventListener('click', () => {
    const on = beta.getAttribute('aria-checked') !== 'true';
    beta.setAttribute('aria-checked', on);
    S.link.stop();
    location.href = location.pathname.replace(BASE, on ? '/scales_beta' : '/scales') + location.search + location.hash;
  });

  // the scale as a Scala file; greyed out while no note of it sounds
  const scl = document.getElementById('g-scl');
  const sclOn = () => { scl.disabled = !S.audible().length; };
  scl.addEventListener('click', () => S.saveScl());
  S.on('scale', sclOn); S.on('mute', sclOn); sclOn();
  // the deployed commit under Reset: the deploy stamps it into the CSS and JS addresses (?v=…); none on this computer's server
  const ver = (() => { try { return new URL(document.querySelector('script[src*="?v="]').src).searchParams.get('v'); } catch (e) { return null; } })();
  // the hash alone, leading to it on GitHub (a new tab: this one keeps its state)
  if (ver && /^[0-9a-f]{4,40}$/.test(ver)) {
    const v = document.getElementById('g-ver');
    v.textContent = ver; v.title = 'GitHub'; v.href = `https://github.com/noxafy/scales/commit/${ver}`; v.parentElement.hidden = false;
  }
  // Reset to defaults: every scales.* key in this browser; a second press within 4 s confirms, then the page starts fresh
  const wipe = document.getElementById('g-wipe');
  let wipeArmed = null;
  // shutting the menu lets go of the question at once
  const disarm = () => { clearTimeout(wipeArmed); wipeArmed = null; wipe.classList.remove('armed'); wipe.textContent = 'Reset to defaults'; };
  menu.addEventListener('shut', disarm);
  wipe.addEventListener('click', () => {
    if (!wipeArmed) {
      wipe.classList.add('armed'); wipe.textContent = 'Reset? Press again';
      wipeArmed = setTimeout(disarm, 4000);
      return;
    }
    try { Object.keys(localStorage).filter((k) => k.startsWith('scales.')).forEach((k) => localStorage.removeItem(k)); } catch (e) {}
    S.link.stop();
    history.replaceState(null, '', '#' + S.link.read().tab);
    location.reload();
  });

  // narrow windows (the side panel would go under the picture): it is a drawer from the right instead,
  // opened by its tab above the pinned bar; the picture stays playable beside it
  const drawerBtn = document.getElementById('g-drawer'), scrim = document.getElementById('g-scrim');
  const openDrawer = (on) => { headH(); document.body.classList.toggle('drawer-open', on); drawerBtn.setAttribute('aria-expanded', on); S.emit('shown'); };
  let drag = null, dragged = false;
  drawerBtn.addEventListener('click', (e) => {
    if (dragged) { dragged = false; return; }
    openDrawer(!document.body.classList.contains('drawer-open'));
    // opened from the keyboard, the focus goes in; Esc brings it back to the tab (S.closeDrawer)
    if (!e.detail && document.body.classList.contains('drawer-open')) main.querySelector(':scope > .side-col > .panel.side')?.querySelector('button:not(:disabled), [tabindex="0"], input')?.focus();
  });
  // so does a tap on the pinned bar's background, begun and ended there, off any text (Stop, Add to scale and pressable
  // notes keep theirs; a tap on the readout's cents shows their exact value (panel.js, .tip-pop) and opens nothing)
  const onText = (t, x, y) => {
    const w = document.createTreeWalker(t, NodeFilter.SHOW_TEXT), r = document.createRange();
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (!n.textContent.trim()) continue;
      r.selectNodeContents(n);
      for (const b of r.getClientRects()) if (x >= b.left - 4 && x <= b.right + 4 && y >= b.top - 4 && y <= b.bottom + 4) return true;
    }
    return false;
  };
  const pinOwn = (e) => !e.target.closest('button, a, input, select, label, [data-ro]') && !onText(e.target, e.clientX, e.clientY);
  let pinDown = false;
  pinBar.addEventListener('pointerdown', (e) => { pinDown = pinOwn(e); });
  pinBar.addEventListener('click', (e) => { if (pinDown && pinOwn(e)) drawerBtn.click(); });
  // the tab can be dragged either way, and a finger swiping right anywhere on the open drawer pushes it back; it follows,
  // and on letting go it goes the way it was flung, else to the nearer side. Controls and the circle's notes keep their own presses
  drawerBtn.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    const side = main.querySelector(':scope > .side-col > .panel.side');
    if (!side) return;
    headH();
    const x0 = document.body.classList.contains('drawer-open') ? 0 : side.offsetWidth;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, side, w: side.offsetWidth, x0, at: x0, t: e.timeStamp, v: 0, moved: false, tab: true };
    dragged = false;
  });
  main.addEventListener('pointerdown', (e) => {
    const side = e.target.closest('.panel.side');
    if (!side || e.pointerType !== 'touch' || !narrow.matches || !document.body.classList.contains('drawer-open')) return;
    if (e.target.closest('button, select, input, a, .clock-dot, .clock-hit, .clock-et, .clock-label')) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, side, w: side.offsetWidth, x0: 0, at: 0, t: e.timeStamp, v: 0, moved: false };
  });
  window.addEventListener('pointermove', (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved) {
      if (drag.tab) { if (Math.abs(dx) < 6) return; }
      else {
        if (Math.abs(dy) > 10 && Math.abs(dy) >= dx) { drag = null; return; }   // the list scrolling
        if (dx < 10 || dx < 1.5 * Math.abs(dy)) return;
      }
      drag.moved = true;
      document.body.classList.add('drawer-drag');
      if (drag.tab) S.emit('shown');   // the circle that waited for the drawer
      else {
        const id = drag.id;
        drag.id = null;   // this cancel is for a note the press started (S.holdOn), not for the swipe
        window.dispatchEvent(new PointerEvent('pointercancel', { pointerId: id }));
        drag.id = id;
      }
    }
    const at = S.clamp(drag.x0 + dx, 0, drag.w), dt = e.timeStamp - drag.t;
    if (dt > 0) drag.v = 0.7 * ((at - drag.at) / dt) + 0.3 * drag.v;   // px per ms, + towards shut, smoothed
    drag.at = at; drag.t = e.timeStamp;
    drag.side.style.transform = `translateX(${at}px)`;
    drawerBtn.style.transform = `translateX(${at - drag.w + 1}px)`;
    scrim.style.opacity = 1 - at / drag.w;   // dimmed as far as the drawer is out
    document.body.style.setProperty('--drawer-x', at + 'px');
  });
  const dragEnd = (e) => {
    if (!drag || drag.id !== e.pointerId) return;
    const d = drag;
    drag = null;
    if (!d.moved) return;
    dragged = d.tab;   // the click that follows is not a tap
    const open = Math.abs(d.v) > 0.5 ? d.v < 0 : d.at < d.w / 2;   // a fling: 500 px/s
    d.side.style.transform = drawerBtn.style.transform = scrim.style.opacity = '';
    document.body.style.removeProperty('--drawer-x');
    document.body.classList.remove('drawer-drag');
    openDrawer(open);
    setTimeout(() => { dragged = false; }, 0);
  };
  window.addEventListener('pointerup', dragEnd);
  window.addEventListener('pointercancel', dragEnd);
  // the page behind the open drawer: the scrim takes a press there, and it only shuts the drawer (the user, 2026-11-30: it
  // played and changed what lay under it; a scrim since 2026-12-04, so what lies on the drawer's layer, the riding link
  // or arrow, keeps its press). Its click goes no further: the page's background tap would let go of the selection
  scrim.addEventListener('pointerdown', (e) => { if (!e.button) openDrawer(false); });
  scrim.addEventListener('click', (e) => e.stopPropagation());
  scrim.addEventListener('contextmenu', (e) => e.preventDefault());
  S.closeDrawer = () => {
    if (!document.body.classList.contains('drawer-open')) return false;
    const inside = main.querySelector(':scope > .side-col')?.contains(document.activeElement);
    openDrawer(false);
    if (inside) drawerBtn.focus();
    return true;
  };

  const panic = document.getElementById('g-panic'), corner = top.querySelector('.corner');
  // where the side panel is a drawer, Stop moves into the pinned bar's edge strip, at the same width as the drawer comes
  // (it moved only on phones, so it had three looks: header, header beside a drawer, bar)
  const placeStop = () => { (narrow.matches ? document.querySelector('[data-stop-slot]') : corner).prepend(panic); document.body.classList.toggle('stop-pin', narrow.matches); };
  narrow.addEventListener('change', placeStop);
  placeStop();
  // on touch-down: a phone sends no click for a second finger while another one holds a note (the user's test)
  panic.addEventListener('pointerdown', (e) => { if (e.button === 0) S.audio.panic(); });
  panic.addEventListener('click', (e) => { if (!e.detail) S.audio.panic(); });   // Enter or Space on it
  S.on('activity', (on) => panic.classList.toggle('live', on));

  // a link read on opening, or typed or pasted over an open page; a tab or sub-view link has no fields, and Back's
  // old addresses (written here) only say which tab: the state stays. Then the address is written back
  const route = (opening) => {
    const { tab, fields } = S.link.read();
    // a link that can't be read must still leave a page
    if (fields && (opening || !S.link.own())) { try { S.link.apply(fields); } catch (e) { console.warn('link not read:', e); } }
    show(tab);
    S.link.write(S.views[current].subs ? S.views[current].sub() : current);
  };
  window.addEventListener('hashchange', () => route(false));
  route(true);

  // a dropdown chosen by mouse or finger lets go of focus, so the keys reach the page again; one reached by the keyboard keeps it
  document.addEventListener('change', (e) => { if (e.target.matches('select') && !S.byKeyboard(e.target)) e.target.blur(); });

  /* keyboard */
  const isEnter = (code) => code === 'Enter' || code === 'NumpadEnter';
  S.on('release', () => enter.releaseAll());
  const typing = (e) => e.target.closest && e.target.closest('input[type=text], input[type=search], input[type=number], textarea, select');
  // what a field held when it got the focus: Esc puts it back
  const atFocus = new WeakMap();
  document.addEventListener('focusin', (e) => { if (e.target.matches('input')) atFocus.set(e.target, e.target.value); });
  // Space and Enter belong to a control reached by keyboard (Tab); one that a mouse or finger left focused keeps
  // the focus but no claim on them (S.byKeyboard tells the two apart)
  const claimsKey = (code) => {
    const a = document.activeElement;
    if (!S.byKeyboard(a)) return false;
    return a.matches('button') ? code === 'Space' || isEnter(code) : a.matches('a') && isEnter(code);
  };
  window.addEventListener('keydown', (e) => {
    // Esc is Stop, wherever the focus is; it also leaves a field or shuts the menu or drawer
    if (e.code === 'Escape') {
      const popped = !!document.querySelector('.sel-pop:is(.note-pop, .link-pop, .axis-pop)');   // a note's, the link's or an axis's menu: Esc shuts that alone (Stop shuts it)
      S.audio.panic();
      if (!popped) S.closeMenu() || (matchMedia('(max-width: 960px)').matches && S.closeDrawer());
      const f = document.activeElement;
      if (f && f.matches('input')) { e.preventDefault();   /* a search field would empty itself */ if (atFocus.has(f)) f.value = atFocus.get(f); f.classList.remove('bad'); f.blur(); }
      return;
    }
    // an open list has the arrows and Enter; the piano keys go on playing
    if (pop && (e.code === 'ArrowUp' || e.code === 'ArrowDown' || isEnter(e.code))) {
      e.preventDefault();
      const opts = [...pop.querySelectorAll('.sel-opt')], cur = pop.querySelector('.cur');
      if (isEnter(e.code)) { if (cur && !e.repeat) popChoose(cur); return; }
      const to = opts[S.clamp(opts.indexOf(cur) + (e.code === 'ArrowDown' ? 1 : -1), 0, opts.length - 1)];
      popCur(to); to.scrollIntoView({ block: 'nearest' });
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.code === 'KeyC' && !e.shiftKey && !e.altKey && !(e.target.closest && e.target.closest('input, textarea, select')) && S.copyNote()) { e.preventDefault(); return; }
    if ((e.metaKey || e.ctrlKey) && e.code === 'KeyZ' && !e.shiftKey && !typing(e)) { e.preventDefault(); S.undoScale(); return; }
    if ((e.metaKey || e.ctrlKey) && ((e.code === 'KeyZ' && e.shiftKey) || (e.code === 'KeyY' && !e.shiftKey)) && !typing(e)) { e.preventDefault(); S.redoScale(); return; }
    // Alt reaches the views only with arrows (Beats: Alt+arrow = 0.1¢)
    if (e.metaKey || e.ctrlKey || (e.altKey && !e.code.startsWith('Arrow')) || typing(e)) return;
    if (claimsKey(e.code)) return;
    // Space doesn't press again whatever button was clicked last (nor scroll the page): it keeps the focus, not the key
    if (e.code === 'Space' && document.activeElement && document.activeElement.matches('button')) e.preventDefault();
    const v = S.views[current];
    // held arrows keep stepping; held note keys don't retrigger
    if (e.repeat && !e.code.startsWith('Arrow')) { if (isEnter(e.code) || S.PIANO.includes(e.code)) e.preventDefault(); return; }
    // Enter is the selection's, not the last clicked button's (which keeps the focus)
    if (isEnter(e.code)) {
      e.preventDefault();
      enter.down('Enter');
      return;
    }
    if ((v.onKeyDown && v.onKeyDown(e.code, e)) || (v.scaleKeys && S.scaleKeys.down(e.code))) e.preventDefault();
  });
  window.addEventListener('keyup', (e) => {
    // a clicked button's Space presses it on the key's lift: not its key (keydown, above)
    if (e.code === 'Space' && !claimsKey('Space') && document.activeElement && document.activeElement.matches('button')) e.preventDefault();
    const v = S.views[current];
    v.onKeyUp && v.onKeyUp(e.code, e);
    S.scaleKeys.up(e.code);
    if (isEnter(e.code)) enter.up('Enter');
  });
  window.addEventListener('blur', () => S.emit('release'));
  // the browser's dropdown takes held keys' repeats as a search and never lets their keyups through. With a mouse a list
  // of our own opens instead, which leaves the piano keys alone (touch keeps the phone's picker, the keyboard the browser's)
  let pop = null, popSel = null;
  const closePop = () => { if (pop) { pop.remove(); popSel.setAttribute('aria-expanded', 'false'); pop = popSel = null; } };   // open: style.css, Open
  const mouse = matchMedia('(hover: hover) and (pointer: fine)');
  const popChoose = (o) => {
    const sel = popSel;
    closePop();
    sel.value = o.dataset.v;
    sel.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const popCur = (o) => { pop.querySelector('.cur')?.classList.remove('cur'); o.classList.add('cur'); };
  const openPop = (sel) => {
    closePop();
    popSel = sel;
    sel.setAttribute('aria-expanded', 'true');
    pop = document.createElement('div');
    pop.className = 'sel-pop';
    pop.setAttribute('role', 'listbox');
    const row = (o) => `<div class="sel-opt${o.selected ? ' on cur' : ''}" role="option" data-v="${o.value.replace(/"/g, '&quot;')}">${o.textContent}</div>`;
    const usable = (o) => !o.disabled && !o.hidden;
    pop.innerHTML = [...sel.children].map((c) => (c.matches('optgroup')
      ? `<div class="sel-group">${c.label}</div>${[...c.children].filter(usable).map(row).join('')}`
      : usable(c) ? row(c) : '')).join('');
    document.body.append(pop);
    const box = sel.getBoundingClientRect(), gap = 4, edge = 8;
    const below = innerHeight - box.bottom - gap - edge, above = box.top - gap - edge, down = below >= pop.offsetHeight || below >= above;
    pop.style.maxHeight = `${down ? below : above}px`;
    pop.style.minWidth = `${box.width}px`;
    pop.style.left = `${S.clamp(box.left, edge, Math.max(edge, innerWidth - pop.offsetWidth - edge))}px`;
    pop.style.top = `${down ? box.bottom + gap : box.top - gap - pop.offsetHeight}px`;
    pop.querySelector('.on')?.scrollIntoView({ block: 'nearest' });
    pop.addEventListener('pointerdown', (e) => e.stopPropagation());   // the settings menu and this list stay open
    pop.addEventListener('click', (e) => {
      const o = e.target.closest('.sel-opt');
      if (o) popChoose(o);
    });
    pop.addEventListener('pointermove', (e) => { const o = e.target.closest('.sel-opt'); if (o) popCur(o); });
  };
  const ourList = () => mouse.matches || S.scaleKeys.any() || enter.any();
  document.addEventListener('mousedown', (e) => {
    const sel = e.target.closest('select');
    if (!sel || sel.disabled || !ourList()) return;
    e.preventDefault();
    if (popSel === sel) closePop(); else openPop(sel);
  }, true);
  // a pill's own edge and padding (.g-field: the settings' fields, whose controls have no edge of their own) is a press on
  // the control nearest it, as a dropdown's or a field's edge is elsewhere: a dropdown opens, a field takes the cursor
  // (the user, 2026-12-08: the label only focused its first dropdown, and Hz's pill did nothing)
  // the pointer there takes that control's shape (the hand for a dropdown, the text cursor for a field), decided by the same rule
  const pillCtl = (f, x) => {
    const gap = (c) => { const r = c.getBoundingClientRect(); return Math.max(r.left - x, x - r.right, 0); };
    return [...f.querySelectorAll('select, input')].filter((c) => !c.disabled && c.offsetParent).sort((a, b) => gap(a) - gap(b))[0];
  };
  document.addEventListener('pointermove', (e) => {
    const f = e.target.closest?.('.g-field');
    if (!f || e.target.closest('select, input')) return;
    const c = pillCtl(f, e.clientX);
    e.target.style.cursor = c && c.matches('input') ? 'text' : c ? 'pointer' : '';
  });
  document.addEventListener('mousedown', (e) => {
    const f = e.button === 0 && e.target.closest?.('.g-field');
    if (!f || e.target.closest('select, input')) return;
    const c = pillCtl(f, e.clientX);
    if (!c) return;
    e.preventDefault();   // and the label's own click, which would focus its first dropdown
    f.addEventListener('click', (k) => { if (!k.target.closest('select, input')) k.preventDefault(); }, { once: true });
    if (c.matches('input')) { c.focus(); return; }
    if (ourList()) { if (popSel === c) closePop(); else openPop(c); }
    else { c.focus(); try { c.showPicker(); } catch (err) {} }   // touch: the phone's picker
  }, true);
  document.addEventListener('pointerdown', (e) => { if (pop && !e.target.closest('select, .g-field')) closePop(); });
  // it stands where its dropdown stood: anything moving that away shuts it
  window.addEventListener('scroll', (e) => { if (pop && !pop.contains(e.target)) closePop(); }, true);
  window.addEventListener('resize', closePop);
  S.on('panic', closePop);
})();
