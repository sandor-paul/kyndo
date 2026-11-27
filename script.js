/* ==========================================================================
   kyndo — waitlist
   The page is one canvas (1658×872, the Figma mockup) scaled to cover the
   window. The background never moves; every cut-out on top can be dragged;
   the film roll plays the three clips in a loop on hover or click; the
   waitlist is a small form under the subtitle.
   ========================================================================== */
(() => {
  'use strict';

  /* ------------------------------------------------------------------------
     1. CONTENT — edit these
     ------------------------------------------------------------------------
     MOVABLES are stacked in this order (last one on top).
     desk / mobile: [left, top, width] in canvas px
                    (desktop canvas 1658×872 = the mockup, phone canvas 420×900)
     ratio:  image height / width
     box:    where the visible picture sits inside the PNG (0–1), used to keep
             pieces on screen when the window is narrower than the mockup
     desk positions were taken from a 2044×1062 window (DESIGN_ASPECT); pieces
     near an edge stay that far from (or hanging over) the edge on any window.
  */
  const M = 'assets/optimized/';    // web-sized copies of assets/Movables
  const MOVABLES = [
    { id: 'polaroid', src: `${M}polaroid.webp`,          alt: 'A pile of shoes on a wooden floor',           ratio: 746 / 642,  box: [.008, .005, .992, .992], desk: [-51.9, 6.9, 225.2],  mobile: [16, 66, 132] },
    { id: 'letter',   src: `${M}letter.webp`,            alt: 'A typed letter signed G.G.',                  ratio: 1202 / 1508, box: [.082, .07, .922, .917], desk: [-149.3, 617.7, 371],  mobile: [176, 566, 250] },
    { id: 'table',    src: `${M}table.webp`, alt: 'A lone table, “never again” written over it', ratio: 518 / 518,  box: [.012, .008, .988, .988], desk: [151.7, 667.2, 180.8],  mobile: [22, 704, 108] },
    { id: 'friends',  src: `${M}friends.webp`,           alt: 'Friends in a kitchen at night',               ratio: 649 / 849,  box: [.005, .006, .993, .991], desk: [1466.6, 54.8, 295.1], mobile: [128, 140, 116] },
    { id: 'slides',   src: `${M}slides.webp`,            alt: 'Two colour slides of a couple',               ratio: 692 / 926,  box: [.104, .197, .921, .795], desk: [1416.3, 255.1, 322.5], mobile: [-16, 556, 232] },
    { id: 'roll',     src: `${M}roll.webp`,              alt: '',                                            ratio: 600 / 601,  box: [.05, .043, .915, .95],   desk: [1531.5, 496.8, 206.5], mobile: [226, 50, 178], film: true },
  ];

  /* The film roll plays these one after another, on a loop */
  const CLIPS = [
    // small: a light, silent copy for the roll's little window; video/poster: full quality, for full screen
    { small: `${M}living-room-small.mp4`, thumb: `${M}living-room-poster.jpg`, video: 'assets/videos/living-room.mp4', poster: 'assets/posters/living-room.jpg', caption: 'the living room' },
    { small: `${M}dinner-small.mp4`,      thumb: `${M}dinner-poster.jpg`,      video: 'assets/videos/dinner.mp4',      poster: 'assets/posters/dinner.jpg',      caption: 'dinner for five' },
    { small: `${M}kitchen-small.mp4`,     thumb: `${M}kitchen-poster.jpg`,     video: 'assets/videos/kitchen.mp4',     poster: 'assets/posters/kitchen.jpg',     caption: 'kitchen, 1 a.m.' },
  ];

  /* Where sign-ups go. Paste a URL that accepts a JSON POST of { name, email }
     (Formspree, Loops, ConvertKit, your own API…). Empty = nothing is sent. */
  const WAITLIST_ENDPOINT = '';

  /* ------------------------------------------------------------------------
     2. Tunables
     ------------------------------------------------------------------------ */
  const CANVAS = { desk: { w: 1658, h: 872 }, mobile: { w: 420, h: 900 } };
  const DESIGN_ASPECT = 2044 / 1062; // window shape the desk positions were set in
  const BG_RATIO = 7053 / 3732;     // the background artwork's proportions
  const HOVER_SCALE = 1.7;          // the film roll grows on hover, like Clicky's windows
  const SPRING = 0.2;
  const FLIGHT_MS = 600;
  const FLIGHT_EASE = 'cubic-bezier(.2, .8, .2, 1)';
  const FILM_RATIO = 942 / 1000;    // the big film frame in the viewer

  /* ------------------------------------------------------------------------
     3. Setup
     ------------------------------------------------------------------------ */
  const $ = (s, r = document) => r.querySelector(s);
  const VW = () => document.documentElement.clientWidth;
  const VH = () => document.documentElement.clientHeight;
  const stage = $('#stage');
  const board = $('#board');
  const bg = $('#bg');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const now = new Date();

  const state = {
    mode: null,
    W: CANVAS.desk.w,
    H: CANVAS.desk.h,
    scale: 1,
    view: { x0: 0, y0: 0, x1: 0, y1: 0 },
    z: 30,
  };
  const items = [];
  const JOINED_KEY = 'kyndo-waitlist-joined';
  localStorage.removeItem('kyndo-light');   // the light switch is gone: nobody stays in the dark
  // for testing: open the page with ?reset to forget that you joined (and your ball)
  if (/[?&]reset\b/.test(location.search)) { localStorage.removeItem(JOINED_KEY); history.replaceState(null, '', location.pathname); }
  function readJoin() {
    const raw = localStorage.getItem(JOINED_KEY);
    if (raw === null) return null;
    try { const j = JSON.parse(raw); if (j && typeof j === 'object') return j; } catch (_) { /* older plain-name format */ }
    return { name: raw, at: Date.now() };
  }


  /* A reel: one <video> per clip, stacked; plays them in order, forever */
  class Reel {
    // nothing is downloaded until a clip is about to play (see load())
    constructor(container, clips, { small = false } = {}) {
      this.i = 0;
      this.playing = false;
      this.muted = true;
      this.videos = clips.map((c, n) => {
        const v = document.createElement('video');
        v.muted = true;
        v.playsInline = true;
        v.preload = 'none';
        v.dataset.src = small ? c.small : c.video;
        v.dataset.poster = small ? c.thumb : c.poster;
        if (small && n === 0) v.poster = c.thumb;      // the roll shows its first frame right away
        v.setAttribute('aria-hidden', 'true');
        v.addEventListener('ended', () => this.next());
        container.appendChild(v);
        return v;
      });
      this.show(0);
    }
    get cur() { return this.videos[this.i]; }
    load(v, eager = true) {
      if (!v.poster) v.poster = v.dataset.poster;
      if (!v.getAttribute('src')) v.src = v.dataset.src;
      if (eager) v.preload = 'auto';
    }
    show(n) {
      this.i = n;
      this.videos.forEach((v, j) => v.classList.toggle('on', j === n));
    }
    play() {
      this.playing = true;
      const v = this.cur;
      this.load(v);
      this.load(this.videos[(this.i + 1) % this.videos.length], false);
      v.muted = this.muted;
      v.play().catch(() => {
        this.setMuted(true);
        if (this.onmuted) this.onmuted();
        v.play().catch(() => {});
      });
    }
    pause() {
      this.playing = false;
      this.videos.forEach((v) => v.pause());
    }
    setMuted(m) {
      this.muted = m;
      this.videos.forEach((v) => (v.muted = m));
    }
    next() {
      const prev = this.cur;
      const n = (this.i + 1) % this.videos.length;
      const v = this.videos[n];
      this.load(v);
      try { v.currentTime = 0; } catch (_) { /* not loaded yet */ }
      this.show(n);                                   // crossfade (CSS)
      if (this.playing) { v.muted = this.muted; v.play().catch(() => {}); }
      prev.pause();
    }
    seek(n, t) {
      this.show(n);
      const v = this.cur;
      this.load(v);
      const go = () => { try { v.currentTime = t; } catch (_) { /* ignore */ } };
      if (v.readyState >= 1) go(); else v.addEventListener('loadedmetadata', go, { once: true });
    }
    get position() { return { i: this.i, t: this.cur.currentTime || 0 }; }
    get progress() {
      const v = this.cur;
      return (this.i + (v.duration ? v.currentTime / v.duration : 0)) / this.videos.length;
    }
    warm() { this.load(this.videos[0]); }   // just the first clip
  }

  /* build the movables */
  function addItem(m, i = items.length) {
    const el = document.createElement('div');
    el.className = `item${m.film ? ' roll' : ''}${m.cls ? ` ${m.cls}` : ''}`;
    el.dataset.id = m.id;
    el.style.setProperty('--d', `${0.25 + i * 0.07}s`);

    let reel = null;
    if (m.film) {
      el.tabIndex = 0;
      el.setAttribute('role', 'button');
      el.setAttribute('aria-label', 'Play the films');
      const win = document.createElement('div');
      win.className = 'roll-window';
      const reelBox = document.createElement('div');
      reelBox.className = 'reel';
      win.appendChild(reelBox);
      el.appendChild(win);
      reel = new Reel(reelBox, CLIPS, { small: true });
    }
    const shade = document.createElement('img');
    shade.className = 'shade';
    shade.src = m.src;
    shade.alt = '';
    shade.draggable = false;
    shade.setAttribute('aria-hidden', 'true');
    el.prepend(shade);
    const img = document.createElement('img');
    img.src = m.src;
    img.alt = m.alt;
    img.draggable = false;
    img.decoding = 'async';
    el.appendChild(img);
    board.appendChild(el);

    const it = {
      el, shade, data: m, film: !!m.film, reel,
      pos: { desk: m.desk, mobile: m.mobile || null },
      x: 0, y: 0, w: 0, b: 0, target: 0, raf: 0, z: 0,
    };
    items.push(it);
    return it;
  }
  MOVABLES.forEach((m, i) => addItem(m, i));
  const roll = items.find((it) => it.film);

  /* ------------------------------------------------------------------------
     4. Layout: scale the canvas to cover the window, size the background,
        keep every piece on screen
     ------------------------------------------------------------------------ */
  function render(it) {
    const s = 1 + (HOVER_SCALE - 1) * it.b;
    const r = it.data.rot || 0;
    it.el.style.transform = it.b || r ? `rotate(${r}deg) scale(${s.toFixed(4)})` : '';
  }

  function place(it, keepOrigin = false) {
    const h = it.w * it.data.ratio;
    if (!keepOrigin && it.film) {
      // grow away from the nearest edge
      const cx = it.x + it.w / 2;
      const cy = it.y + h / 2;
      const fx = cx < state.W * 0.34 ? 0 : cx > state.W * 0.66 ? 1 : 0.5;
      const fy = cy < state.H * 0.34 ? 0 : cy > state.H * 0.66 ? 1 : 0.5;
      it.el.style.transformOrigin = `${fx * 100}% ${fy * 100}%`;
    }
    it.el.style.left = `${it.x}px`;
    it.el.style.top = `${it.y}px`;
    it.el.style.width = `${it.w}px`;
    render(it);
  }

  // the visible part of the canvas for a window of the given shape
  function viewFor(W, H, aspect) {
    const vW = Math.min(W, H * aspect);
    const vH = Math.min(H, W / aspect);
    return { x0: (W - vW) / 2, y0: (H - vH) / 2, x1: (W + vW) / 2, y1: (H + vH) / 2 };
  }

  // a piece in the outer third follows that edge of the window, so a photo
  // that hangs off the right edge in the design hangs off it on every screen
  function pin(it) {
    const { W, H, view } = state;
    const ref = viewFor(W, H, DESIGN_ASPECT);
    const [bx0, by0, bx1, by1] = it.data.box;
    const h = it.w * it.data.ratio;
    const cx = it.x + ((bx0 + bx1) / 2) * it.w;
    const cy = it.y + ((by0 + by1) / 2) * h;
    if (cx < W / 3) it.x += view.x0 - ref.x0;
    else if (cx > (W * 2) / 3) it.x += view.x1 - ref.x1;
    if (cy < H / 3) it.y += view.y0 - ref.y0;
    else if (cy > (H * 2) / 3) it.y += view.y1 - ref.y1;
  }

  // nudge a piece back if too much of its picture is outside the window
  // (phone: keep it all in; desktop: pieces may hang off, half must show)
  function clamp(it) {
    const { x0, y0, x1, y1 } = state.view;
    const full = state.mode === 'mobile';
    const m = full ? 10 : 0;
    const [bx0, by0, bx1, by1] = it.data.box;
    const h = it.w * it.data.ratio;
    const left = it.x + bx0 * it.w;
    const right = it.x + bx1 * it.w;
    const top = it.y + by0 * h;
    const bottom = it.y + by1 * h;
    const ox = full ? 0 : (right - left) * 0.5;   // how far it may hang over
    const oy = full ? 0 : (bottom - top) * 0.5;
    if (right > x1 - m + ox) it.x -= right - (x1 - m + ox);
    if (left < x0 + m - ox) it.x += x0 + m - ox - left;
    if (bottom > y1 - m + oy) it.y -= bottom - (y1 - m + oy);
    if (top < y0 + m - oy) it.y += y0 + m - oy - top;
  }

  function layout(force = false) {
    const vw = document.documentElement.clientWidth;
    const vh = document.documentElement.clientHeight;
    const mobile = vw < 720 ? vw / vh < 1.1 : vw / vh < 0.9;
    const mode = mobile ? 'mobile' : 'desk';
    const { w: W, h: H } = CANVAS[mode];

    state.W = W;
    state.H = H;
    state.scale = Math.max(vw / W, vh / H);       // cover: no empty edges
    const vW = vw / state.scale;
    const vH = vh / state.scale;
    state.view = { x0: (W - vW) / 2, y0: (H - vH) / 2, x1: (W + vW) / 2, y1: (H + vH) / 2 };

    stage.style.width = `${W}px`;
    stage.style.height = `${H}px`;
    stage.style.setProperty('--scale', state.scale);
    stage.classList.toggle('is-mobile', mobile);

    // background covers the canvas (on phones it's a centred crop)
    const bgW = Math.max(W, H * BG_RATIO);
    const bgH = bgW / BG_RATIO;
    bg.style.width = `${bgW}px`;
    bg.style.height = `${bgH}px`;
    bg.style.left = `${(W - bgW) / 2}px`;
    bg.style.top = `${(H - bgH) / 2}px`;

    const reset = mode !== state.mode || force;
    state.mode = mode;
    items.forEach((it) => {
      const p = it.pos[mode];
      it.el.classList.toggle('is-hidden', !p);
      if (!p) return;
      if (reset) {
        [it.x, it.y, it.w] = p;
        if (mode === 'desk') pin(it);
      }
      clamp(it);
      place(it);
    });
  }

  layout(true);

  /* ------------------------------------------------------------------------
     5. Film roll hover: grow, play the reel, fade the other pieces
     ------------------------------------------------------------------------ */
  function animate(it) {
    if (reduceMotion) {
      it.b = it.target;
      render(it);
      return;
    }
    if (it.raf) return;
    const step = () => {
      it.b += (it.target - it.b) * SPRING;
      if (Math.abs(it.target - it.b) < 0.002) it.b = it.target;
      render(it);
      if (it.b !== it.target) {
        it.raf = requestAnimationFrame(step);
      } else {
        it.raf = 0;
        if (it.b === 0 && it.needsOrigin) { it.needsOrigin = false; place(it); }
      }
    };
    it.raf = requestAnimationFrame(step);
  }

  function setHover(it, on, instant = false) {
    if (!it.film || !!it.hover === on) return;
    it.hover = on;
    it.target = on ? 1 : 0;
    it.el.classList.toggle('active', on);
    it.el.style.zIndex = on ? 500 : it.z || '';
    document.body.classList.toggle('focus', on);

    if (on) {
      it.reel.setMuted(true);
      it.reel.play();
    } else {
      it.reel.pause();
    }

    if (instant) {
      if (it.raf) cancelAnimationFrame(it.raf);
      it.raf = 0;
      it.b = it.target;
      render(it);
    } else {
      animate(it);
    }
  }
  const resetHovers = () => items.forEach((x) => setHover(x, false, true));

  /* ------------------------------------------------------------------------
     6. Drag anything (threshold so a click still clicks)
     ------------------------------------------------------------------------ */
  function enableDrag(it) {
    const el = it.el;
    el.addEventListener('dragstart', (e) => e.preventDefault());
    el.addEventListener('pointerdown', (e) => {
      if ((e.button !== undefined && e.button !== 0) || modal.open || !it.landed) return;
      e.preventDefault();
      const sx = e.clientX;
      const sy = e.clientY;
      const ox = it.x;
      const oy = it.y;
      let moved = false;

      const move = (ev) => {
        const dx = ev.clientX - sx;
        const dy = ev.clientY - sy;
        if (!moved && Math.abs(dx) + Math.abs(dy) > 4) {
          moved = true;
          el.classList.add('dragging');
          it.z = ++state.z;
          if (!it.hover) el.style.zIndex = it.z;
        }
        if (!moved) return;
        it.x = ox + dx / state.scale;
        it.y = oy + dy / state.scale;
        place(it, true);
      };
      const up = () => {
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', up);
        removeEventListener('pointercancel', up);
        el.classList.remove('dragging');
        if (!moved) return;
        it.justDragged = true;
        setTimeout(() => (it.justDragged = false), 0);
        if (it.b === 0) place(it);
        else it.needsOrigin = true;
      };
      addEventListener('pointermove', move);
      addEventListener('pointerup', up);
      addEventListener('pointercancel', up);
    });
  }

  items.forEach(enableDrag);

  roll.el.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && !modal.open && roll.landed) setHover(roll, true); });
  roll.el.addEventListener('pointerleave', (e) => {
    if (e.pointerType === 'mouse' && !roll.el.classList.contains('dragging')) setHover(roll, false);
  });
  roll.el.addEventListener('focus', () => { if (!modal.open && roll.el.matches(':focus-visible')) setHover(roll, true); });
  roll.el.addEventListener('blur', () => setHover(roll, false));
  roll.el.addEventListener('click', () => { if (!roll.justDragged && roll.landed) openModal(); });
  roll.el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openModal();
    }
  });


  /* ------------------------------------------------------------------------
     7. Fullscreen viewer: a big film frame flies out of the roll
     ------------------------------------------------------------------------ */
  const modal = {
    el: $('#modal'),
    frame: $('#modal-frame'),
    photo: $('#modal-photo'),
    caption: $('#modal-caption'),
    sound: $('#modal-sound'),
    close: $('.modal-close'),
    bar: $('#modal-progress'),
    reel: new Reel($('#modal-reel'), CLIPS),
    open: false,
    busy: false,
  };
  modal.reel.onmuted = () => syncSoundUI();
  modal.reel.videos.forEach((v, n) => v.addEventListener('play', () => {
    modal.caption.textContent = CLIPS[n].caption;
  }));

  function filmSVG(n) {
    return `<svg class="film-frame" viewBox="0 0 1000 942" aria-hidden="true">
      <rect width="1000" height="942" fill="#0d0c0b" mask="url(#film-cut)" />
      <g class="film-print">
        <text x="238" y="30" font-size="33" letter-spacing="4">KYNDO&#160;&#160;&#160;KD·26</text>
        <text x="238" y="70" font-size="33" letter-spacing="4">KYNDO&#160;&#160;&#160;KD·26</text>
        <text x="812" y="40" font-size="54">${n}</text>
        <text x="812" y="80" font-size="54">${n}</text>
        <text x="206" y="932" font-size="17">36</text>
        <path d="M252 904h50l22 15-22 15h-50z" fill="none" stroke="#f2a516" stroke-width="7" />
        <text x="334" y="933" font-size="44">${n - 1}A</text>
        <text x="812" y="933" font-size="54">${n}</text>
      </g>
    </svg>`;
  }
  modal.frame.insertAdjacentHTML('beforeend', filmSVG(21));

  let ticking = false;
  function tickProgress() {
    if (!modal.open) { ticking = false; return; }
    modal.bar.style.transform = `scaleX(${modal.reel.progress})`;
    requestAnimationFrame(tickProgress);
  }

  function finalWidth() {
    const vw = VW();
    const vh = VH();
    const margin = vw < 600 ? 14 : 64;
    return Math.max(160, Math.min(vw - margin * 2, (vh - margin * 2 - 80) / FILM_RATIO, 1240));
  }

  // the transform that sets the big frame down on top of the roll
  function sourceTransform(fw) {
    const r = roll.el.getBoundingClientRect();
    const visualW = roll.el.offsetWidth * state.scale * (1 + (HOVER_SCALE - 1) * roll.b);
    const k = visualW / fw;
    const dx = r.left + r.width / 2 - VW() / 2;
    const dy = r.top + r.height / 2 - VH() / 2;
    return `translate(${dx}px, ${dy}px) rotate(17.5deg) scale(${k})`;
  }

  function sizeModal() {
    modal.frame.style.width = `${finalWidth()}px`;
  }

  function afterTransition(target, dur, done) {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      target.removeEventListener('transitionend', onEnd);
      done();
    };
    const onEnd = (e) => { if (e.target === target && e.propertyName === 'transform') finish(); };
    target.addEventListener('transitionend', onEnd);
    setTimeout(finish, dur + 120);
  }

  function openModal() {
    if (modal.open || modal.busy) return;
    modal.open = true;
    modal.busy = true;

    const fw = finalWidth();
    modal.frame.style.transition = 'none';
    modal.frame.style.width = `${fw}px`;
    modal.frame.style.transform = sourceTransform(fw);
    modal.frame.style.opacity = '0';

    // hand the reel over: same clip, same moment, now with sound
    const pos = roll.reel.position;
    resetHovers();
    roll.reel.pause();
    modal.reel.seek(pos.i, pos.t);
    modal.caption.textContent = CLIPS[pos.i].caption;
    modal.reel.setMuted(true);
    modal.reel.play();
    syncSoundUI();

    modal.el.hidden = false;
    modal.el.classList.add('flying');
    modal.frame.getBoundingClientRect();

    const dur = reduceMotion ? 0 : FLIGHT_MS;
    requestAnimationFrame(() => {
      modal.el.classList.add('open');
      modal.frame.style.transition = `transform ${dur}ms ${FLIGHT_EASE}, opacity ${dur * 0.35}ms linear`;
      modal.frame.style.transform = 'none';
      modal.frame.style.opacity = '1';
      afterTransition(modal.frame, dur, () => {
        modal.busy = false;
        modal.el.classList.remove('flying');
        modal.close.focus({ preventScroll: true });
      });
    });
    if (!ticking) { ticking = true; requestAnimationFrame(tickProgress); }
  }

  function closeModal() {
    if (!modal.open || modal.busy) return;
    modal.busy = true;
    const dur = reduceMotion ? 0 : FLIGHT_MS;

    modal.el.classList.add('flying');
    modal.el.classList.remove('open');
    modal.frame.style.transition = `transform ${dur}ms ${FLIGHT_EASE}, opacity ${dur * 0.35}ms linear ${dur * 0.6}ms`;
    modal.frame.style.transform = sourceTransform(modal.frame.offsetWidth);
    modal.frame.style.opacity = '0';

    afterTransition(modal.frame, dur, () => {
      const pos = modal.reel.position;
      modal.reel.pause();
      roll.reel.seek(pos.i, pos.t);
      modal.el.hidden = true;
      modal.el.classList.remove('flying');
      modal.open = false;
      modal.busy = false;
      roll.el.focus({ preventScroll: true });
    });
  }

  modal.el.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) closeModal(); });
  modal.photo.addEventListener('click', () => {
    if (modal.reel.playing) modal.reel.pause(); else modal.reel.play();
  });
  modal.sound.addEventListener('click', () => setSound(modal.reel.muted));

  /* ------------------------------------------------------------------------
     8. Sound
     ------------------------------------------------------------------------ */
  function syncSoundUI() {
    modal.sound.textContent = `sound: ${modal.reel.muted ? 'off' : 'on'}`;
  }
  function setSound(on) {
    modal.reel.setMuted(!on);
    syncSoundUI();
  }

  /* ------------------------------------------------------------------------
     9. Joining: the button brings up the letter. Fill in the two lines and
        send it: the letter is crumpled into a ball and dropped on the table,
        where it stays as one more thing you can push around.
     ------------------------------------------------------------------------ */
  const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  const joinBox = $('#join');
  const joinBtn = $('#join-open');
  const joinedMsg = $('#joined-msg');
  const sheet = {
    el: $('#sheet'),
    paper: $('#sheet-paper'),
    img: $('#sheet-img'),
    form: $('#sheet-form'),
    name: $('#s-name'),
    email: $('#s-email'),
    send: $('#s-send'),
    note: $('#s-note'),
    close: $('#sheet-close'),
    gl: $('#sheet-gl'),
    state: 'closed',
    lastFocus: null,
    k: 1,
    cy: 0,
  };
  const LETTER = { w: 1000, h: 648.67 };   // the letter is laid out at this size, then scaled
  const LETTER_TILT = -0.6;               // degrees, as in the CSS
  // what's typed on the letter: [row, column, text]. One monospaced grid, so the
  // printed words, the dotted lines and what people type all line up.
  const LETTER_TYPE = { size: 26, lead: 34.4, left: 91.4, base: 136.8, ch: 15.6 };
  const LETTER_WORDS = [
    [0, 0, 'To:'],
    [0, 6, 'name:'],
    [0, 12, '_______________'],
    [1, 6, 'email:'],
    [1, 13, '_____________'],
    [2, 6, 'address: Somewhere, waiting for the light.'],
    [6, 0, 'I am still shaping the light...'],
    [7, 3, 'it isn’t ready yet, but it will be soon,'],
    [8, 3, 'and I would like you to be the first to know.'],
    [10, 3, 'Leave me your contact above.'],
  ];
  const LETTER_INPUTS = { 's-name': [0, 12, 54], 's-email': [1, 13, 54] };   // row, first and last column
  const LETTER_SEND = [12, 3];            // "[ send the paper -> ]": row, column
  const LETTER_NOTE = [13, 3];            // "who should I write to?" and friends
  const LETTER_FONT = 18;                 // on screen the letter's type is as big as the join button's (canvas px)
  // baseline of a row, and the top of a box whose line is centred on it
  // (Roboto Mono: ascent 1.048, descent 0.271 → baseline sits 0.388 em below the middle)
  const rowBase = (row) => LETTER_TYPE.base + row * LETTER_TYPE.lead;
  const rowTop = (row) => rowBase(row) - LETTER_TYPE.lead / 2 - 0.3884 * LETTER_TYPE.size;
  const colX = (col) => LETTER_TYPE.left + col * LETTER_TYPE.ch;

  (function typeLetter() {
    const box = $('#sheet-words');
    for (const [row, col, text] of LETTER_WORDS) {
      const el = document.createElement('p');
      el.className = 'sheet-type';
      el.textContent = text;
      el.style.left = `${colX(col)}px`;
      el.style.top = `${rowTop(row)}px`;
      if (text.startsWith('_')) el.setAttribute('aria-hidden', 'true');
      box.appendChild(el);
    }
    for (const [id, [row, c0, c1]] of Object.entries(LETTER_INPUTS)) {
      const el = $(`#${id}`);
      el.style.left = `${colX(c0)}px`;
      el.style.top = `${rowTop(row)}px`;
      el.style.width = `${(c1 - c0) * LETTER_TYPE.ch}px`;
    }
    const send = $('#s-send');
    send.style.left = `${colX(LETTER_SEND[1])}px`;
    send.style.top = `${rowTop(LETTER_SEND[0])}px`;
    const note = $('#s-note');
    note.style.left = `${colX(LETTER_NOTE[1])}px`;
    note.style.top = `${rowTop(LETTER_NOTE[0]) + 6}px`;
  })();
  const BALL_W = { desk: 118, mobile: 84 };   // the ball on the table, canvas px
  const BALL_SPOT = { desk: [770, 560], mobile: [168, 486] };   // if it has to be placed, not thrown

  const setNote = (text, isError = false) => {
    sheet.note.textContent = text;
    sheet.note.classList.toggle('error', isError);
  };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  function loadLetter() {
    if (!sheet.img.getAttribute('src')) sheet.img.src = sheet.img.dataset.src;
    return Promise.all([
      sheet.img.decode ? sheet.img.decode().catch(() => {}) : Promise.resolve(),
      document.fonts.load('600 26px "Roboto Mono"').catch(() => {}),
    ]);
  }

  function sizeSheet() {
    const vw = VW();
    const vh = VH();
    const phone = vw < 720 && vw / vh < 1.1;
    // held at reading distance: its type the size of the join button's, never filling the screen
    let k = (LETTER_FONT * state.scale) / LETTER_TYPE.size;
    k = Math.min(k, (vw * (phone ? 0.96 : 0.8)) / LETTER.w, (vh * 0.78) / LETTER.h);
    if (phone) k = (vw * 0.96) / LETTER.w;
    sheet.k = k;
    sheet.cy = phone ? Math.round(-vh * 0.12) : 0;   // on phones, keep it above the keyboard
    sheet.paper.style.setProperty('--k', k.toFixed(4));
    sheet.paper.style.setProperty('--cy', `${sheet.cy}px`);
  }

  async function openSheet() {
    if (sheet.state !== 'closed' || modal.open) return;
    sheet.state = 'opening';
    sheet.lastFocus = document.activeElement;
    resetHovers();
    await loadLetter();
    sizeSheet();
    sheet.el.classList.remove('closing', 'sent', 'gl');
    sheet.el.hidden = false;
    void sheet.paper.offsetWidth;            // start from below the page
    sheet.el.classList.add('open');
    await wait(reduceMotion ? 0 : 600);
    sheet.state = 'open';
    sheet.name.focus({ preventScroll: true });
  }

  async function closeSheet() {
    if (sheet.state !== 'open') return;
    sheet.state = 'closing';
    sheet.el.classList.add('closing');
    sheet.el.classList.remove('open');
    await wait(reduceMotion ? 0 : 620);
    sheet.el.hidden = true;
    sheet.el.classList.remove('closing');
    sheet.state = 'closed';
    if (sheet.lastFocus && sheet.lastFocus.focus) sheet.lastFocus.focus({ preventScroll: true });
  }

  joinBtn.addEventListener('click', openSheet);

  /* A pen circling "join the waitlist" on hover, with the sound of it: a ballpoint
     scratching paper, made on the spot from filtered noise (no sound file). Its
     loudness follows the pen's speed round the loop (.6s, as in the CSS), with
     a little grain from the paper. Browsers only allow sound after the visitor
     has clicked or typed somewhere on the page, so the first hovers may be silent. */
  const PEN_LOOP_S = 0.6;
  const penSound = (() => {
    let ctx = null;
    let noise = null;
    let playing = null;
    const unlock = () => {
      if (!ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        ctx = new AC();
        noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const d = noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === 'suspended') ctx.resume();
    };
    addEventListener('pointerdown', unlock, { passive: true });
    addEventListener('keydown', unlock);

    function play() {
      if (!ctx || ctx.state !== 'running') return;
      stop();
      const t0 = ctx.currentTime + 0.005;
      const N = 96;
      const gain = new Float32Array(N);
      const tone = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        const u = i / (N - 1);
        const speed = Math.pow(Math.sin(Math.PI * u), 0.7);         // slow, fast, slow
        const grain = 0.7 + 0.3 * Math.random();                      // paper fibres
        gain[i] = 0.11 * speed * grain;
        tone[i] = 2300 + 1100 * Math.abs(Math.sin(Math.PI * 2 * u)) + 200 * Math.random();   // changes as the pen turns
      }
      gain[N - 1] = 0;
      const src = ctx.createBufferSource();
      src.buffer = noise;
      src.loop = true;
      src.playbackRate.value = 0.9 + Math.random() * 0.2;
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 900;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 0.9;
      bp.frequency.setValueCurveAtTime(tone, t0, PEN_LOOP_S);
      const g = ctx.createGain();
      g.gain.value = 0;
      g.gain.setValueCurveAtTime(gain, t0, PEN_LOOP_S);
      src.connect(hp).connect(bp).connect(g).connect(ctx.destination);
      src.start(t0, Math.random() * 0.4);
      src.stop(t0 + PEN_LOOP_S + 0.05);
      playing = { src, g };
      src.onended = () => { if (playing && playing.src === src) playing = null; };
    }
    // the pointer left before the loop was finished: lift the pen
    function stop() {
      if (!playing || !ctx) return;
      const { src, g } = playing;
      const t = ctx.currentTime;
      g.gain.cancelScheduledValues(t);
      g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(0, t + 0.04);
      src.stop(t + 0.05);
      playing = null;
    }
    return { play, stop };
  })();
  joinBtn.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') penSound.play(); });
  joinBtn.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') penSound.stop(); });
  sheet.el.querySelectorAll('[data-sheet-close]').forEach((b) => b.addEventListener('click', closeSheet));

  [sheet.name, sheet.email].forEach((input) =>
    input.addEventListener('input', () => {
      if (input.classList.contains('invalid')) {
        input.classList.remove('invalid');
        setNote('');
      }
    }));

  sheet.form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (sheet.state !== 'open') return;
    const name = sheet.name.value.trim();
    const email = sheet.email.value.trim();
    sheet.name.classList.toggle('invalid', !name);
    sheet.email.classList.toggle('invalid', !EMAIL_RE.test(email));
    if (!name) { setNote('who should I write to?', true); sheet.name.focus(); return; }
    if (!EMAIL_RE.test(email)) { setNote('that address doesn’t look quite right.', true); sheet.email.focus(); return; }

    sheet.state = 'sending';
    sheet.send.disabled = true;
    setNote('');
    try {
      if (WAITLIST_ENDPOINT) {
        const res = await fetch(WAITLIST_ENDPOINT, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({ name, email }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      } else {
        console.warn('[kyndo] WAITLIST_ENDPOINT is empty: this sign-up was not sent anywhere.');
      }
    } catch (err) {
      setNote('hmm, that didn’t send. try again?', true);
      sheet.send.disabled = false;
      sheet.state = 'open';
      return;
    }
    if (document.activeElement) document.activeElement.blur();
    sendAway(name);
  });

  // the letter as it looks right now, with what they typed on it
  function letterTexture() {
    const img = sheet.img;
    const W = Math.min(2048, img.naturalWidth || 2048);
    const sc = W / LETTER.w;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = Math.round(LETTER.h * sc);
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0, c.width, c.height);
    g.globalCompositeOperation = 'color-burn';
    g.fillStyle = '#111111';
    g.font = `600 ${LETTER_TYPE.size * sc}px "Roboto Mono"`;
    g.textBaseline = 'alphabetic';
    for (const [row, col, text] of LETTER_WORDS) g.fillText(text, colX(col) * sc, rowBase(row) * sc);
    for (const [id, [row, c0, c1]] of Object.entries(LETTER_INPUTS)) {
      const input = $(`#${id}`);
      g.save();
      g.beginPath();
      g.rect(colX(c0) * sc, rowTop(row) * sc, (c1 - c0) * LETTER_TYPE.ch * sc, LETTER_TYPE.lead * sc);
      g.clip();
      g.fillText(input.value, (colX(c0) - input.scrollLeft) * sc, rowBase(row) * sc);
      g.restore();
    }
    return c;
  }

  // how a sent letter leaves: 'fly' (out of the top, the way it came in) or
  // 'crumple' (screwed up into a ball that lands on the table: crumple.js)
  const SEND_EFFECT = 'fly';

  async function sendAway(name) {
    const join = { name, at: Date.now() };
    joinBox.classList.remove('show');
    if (reduceMotion) { await quietSend(join); return; }
    if (SEND_EFFECT === 'fly') { await flyAway(join); return; }
    sheet.send.style.opacity = '0';
    const canCrumple = window.kyndoCrumple && window.kyndoCrumple.supported();
    if (!canCrumple) { await quietSend(join); return; }

    await Promise.all([wait(200), document.fonts.load(`600 ${LETTER_TYPE.size}px "Roboto Mono"`).catch(() => {})]);   // the button fades off the paper
    const rect = {
      cx: VW() / 2,
      cy: VH() / 2 + sheet.cy,
      w: LETTER.w * sheet.k,
      h: LETTER.h * sheet.k,
      rot: LETTER_TILT,
    };
    let shot;
    try {
      sheet.state = 'crumpling';
      const done = window.kyndoCrumple({ canvas: sheet.gl, texture: letterTexture(), rect });
      sheet.el.classList.add('gl', 'sent');   // the 3D sheet takes over, same frame
      shot = await done;
    } catch (err) {
      console.warn('[kyndo] crumple failed:', err);
      sheet.el.classList.remove('gl');
      await quietSend(join);
      return;
    }
    await throwBall(shot, join);
  }

  // sent: the letter dips a touch, as if picked up, then flies off the top
  async function flyAway(join) {
    sheet.state = 'flying';
    const { k, cy } = sheet;
    const at = (y, r) => `translateY(${y}px) rotate(${r}deg) scale(${k})`;
    const away = -(VH() / 2 + LETTER.h * k * 0.75 + 80);   // clear of the top edge, even turned
    const anim = sheet.paper.animate([
      { transform: at(cy, -0.6) },
      { transform: at(cy + 14, -0.1), offset: 0.2, easing: 'cubic-bezier(.6, 0, .8, .25)' },
      { transform: at(away, -4.5) },
    ], { duration: 900, easing: 'cubic-bezier(.3, .1, .3, 1)', fill: 'forwards' });
    sheet.el.classList.add('sent');          // the room comes back
    await anim.finished.catch(() => {});
    resetSheet();
    anim.cancel();
    saveJoin(join);
    showJoined(join.name);
  }

  // no WebGL or reduced motion: the letter just slides away
  async function quietSend(join) {
    sheet.state = 'open';
    await closeSheet();
    resetSheet();
    saveJoin(join);
    showJoined(join.name);
  }

  function resetSheet() {
    sheet.el.classList.remove('open', 'sent', 'gl', 'closing');
    sheet.el.hidden = true;
    sheet.state = 'closed';
    sheet.send.disabled = false;
    sheet.send.style.opacity = '';
    sheet.name.value = '';
    sheet.email.value = '';
  }

  function saveJoin(join) {
    try { localStorage.setItem(JOINED_KEY, JSON.stringify(join)); }
    catch (_) {                            // too big to keep the ball: keep the name at least
      const { ball, ...rest } = join;
      try { localStorage.setItem(JOINED_KEY, JSON.stringify(rest)); } catch (__) { /* private mode */ }
    }
  }

  function ballData(ball) {
    const m = {
      id: 'ball',
      cls: 'ball',
      src: ball.url,
      alt: 'Your letter, crumpled into a ball',
      ratio: ball.ratio,
      box: [0.03, 0.03, 0.97, 0.97],
      rot: ball.rot || 0,
    };
    for (const mode of ['desk', 'mobile']) {
      const w = BALL_W[mode];
      const p = ball.pos && ball.pos[mode];
      m[mode] = p ? [p[0], p[1], w] : [BALL_SPOT[mode][0], BALL_SPOT[mode][1], w];
    }
    return m;
  }

  // the ball leaves the 3D view and becomes a picture on the table, mid-air
  async function throwBall(shot, join) {
    const mode = state.mode;
    const box = stage.getBoundingClientRect();
    const sc = state.scale;
    const from = {
      x: (shot.left + shot.width / 2 - box.left) / sc,
      y: (shot.top + shot.height / 2 - box.top) / sc,
    };
    const ratio = shot.height / shot.width;
    const inAir = shot.width / sc;                       // how wide it looks up there, canvas px
    const w = Math.min(BALL_W[mode], inAir * 0.85);
    const z0 = CAM * (1 - w / inAir);                   // the height that makes it look that big
    const to = mode === 'mobile'
      ? { x: 210 + rand(-70, 70), y: 526 + rand(-6, 8) }
      : { x: 829 + rand(-160, 160), y: 612 + rand(-10, 30) };
    const sim = simulateBall({ z0, from, to, r: w / 2 });
    const x = sim.end.x - w / 2;
    const y = sim.end.y - (w * ratio) / 2;

    const ball = { url: shot.url, ratio, rot: sim.endRot, pos: { [mode]: [x, y] } };
    const it = addItem(ballData(ball));
    it.pos[mode] = [x, y, w];
    [it.x, it.y, it.w] = [x, y, w];
    it.z = ++state.z;
    place(it);
    enableDrag(it);
    const img = it.el.querySelector('img:not(.shade)');
    if (img.decode) await img.decode().catch(() => {});

    const job = ballJob(it, sim, 0, false);
    job.apply(sim.at(0));                  // the picture appears exactly where the 3D ball is…
    resetSheet();                          // …and the 3D view goes, in the same frame
    joinBox.hidden = true;
    await runBall(job);
    join.ball = ball;
    saveJoin(join);
    showJoined(join.name);
  }

  function showJoined(name, animate = true) {
    const first = (name || '').trim().split(/\s+/)[0];
    joinBox.hidden = true;
    joinedMsg.hidden = false;
    joinedMsg.innerHTML = '';
    joinedMsg.append('you’re on the list', ...(first ? [', ', Object.assign(document.createElement('b'), { textContent: first })] : []), '. I’ll write to you the day the light is ready.');
    if (animate) requestAnimationFrame(() => joinedMsg.classList.add('show'));
    else joinedMsg.classList.add('show');
  }

  /* ------------------------------------------------------------------------
     10. Intro: the pictures are dropped onto the table
     ------------------------------------------------------------------------
     Each picture is simulated, not eased: it's let go above the table
     (camera's eye view, so higher = bigger, with a softer shadow further
     away), moving a little down the page. It falls under gravity against air
     drag; like a falling sheet it rocks from side to side, and every tilt
     makes it glide sideways. It touches the table, may hop once, slides on
     the cushion of air trapped underneath, then friction grabs it and it
     stops. The fall is worked out first; then the whole path is shifted so
     the picture comes to rest exactly on its spot.
     Units: canvas px and seconds; "z" is height above the table.
  */
  const rand = (a, b) => a + Math.random() * (b - a);
  const sign = () => (Math.random() < 0.5 ? -1 : 1);
  const RAD = Math.PI / 180;
  const CAM = 1500;                 // camera height above the table: sets how big things look up high
  const G = 2400;                   // gravity
  const STEP = 1 / 240;             // simulation step

  function simulateDrop() {
    const vt = rand(720, 980);      // terminal fall speed: paper doesn't fall fast
    const cD = G / (vt * vt);       // quadratic air drag that gives that speed
    const f1 = rand(1.5, 2.3);      // rocking frequencies (Hz)
    const f2 = rand(1.3, 2.1);
    const k1 = (2 * Math.PI * f1) ** 2;
    const k2 = (2 * Math.PI * f2) ** 2;
    const glide = rand(900, 1500);  // how hard a tilt pushes it sideways
    let x = 0;
    let y = 0;
    let z = rand(420, 620);
    let vx = rand(-90, 90);
    let vy = rand(170, 320);        // let go while the hand moves down the page
    let vz = rand(-160, 0);
    let rot = 0;
    let w = rand(15, 60) * sign();  // slow spin, degrees per second
    let tx = rand(8, 20) * sign();  // tilt about the page's x and y axes (degrees)
    let ty = rand(8, 20) * sign();
    let wx = 0;
    let wy = 0;
    let hops = 0;
    let onTable = false;
    let tLand = 0;
    const out = [];
    for (let t = 0; t < 6; t += STEP) {
      if (!onTable) {
        // falling: gravity against drag
        vz += (-G - cD * vz * Math.abs(vz)) * STEP;
        // rocking like a falling sheet, kept going by the air rushing past
        const flow = Math.min(1, Math.abs(vz) / vt);
        wx += (-k1 * tx - 1.1 * wx) * STEP + rand(-1, 1) * 60 * flow * STEP * 60;
        wy += (-k2 * ty - 1.1 * wy) * STEP + rand(-1, 1) * 60 * flow * STEP * 60;
        tx += wx * STEP;
        ty += wy * STEP;
        // a tilted sheet glides the way it leans; air slows sideways motion
        vx += (Math.sin(ty * RAD) * glide * flow - 1.6 * vx) * STEP;
        vy += (-Math.sin(tx * RAD) * glide * flow - 1.6 * vy) * STEP;
        w -= 0.6 * w * STEP;
        z += vz * STEP;
        if (z <= 0) {
          z = 0;
          if (vz < -140 && hops < 1) {
            vz = -vz * 0.15;          // one small hop
            hops += 1;
            wx *= 0.35; wy *= 0.35; tx *= 0.5; ty *= 0.5;
          } else {
            vz = 0;
            onTable = true;
            tLand = t;
            // landing flat squeezes the air out the low side: a little push
            vx += Math.sin(ty * RAD) * 140;
            vy -= Math.sin(tx * RAD) * 140;
          }
        }
      } else {
        // on the table: it settles flat, glides on the trapped air, then friction takes over
        const since = t - tLand;
        wx += (-900 * tx - 55 * wx) * STEP;
        wy += (-900 * ty - 55 * wy) * STEP;
        tx += wx * STEP;
        ty += wy * STEP;
        const cushion = since < 0.12;
        const decel = (cushion ? 160 : 1150) * STEP;
        const sp = Math.hypot(vx, vy);
        if (sp <= decel) { vx = 0; vy = 0; } else { vx -= (vx / sp) * decel; vy -= (vy / sp) * decel; }
        const wd = (cushion ? 260 : 1300) * STEP;
        w = Math.abs(w) <= wd ? 0 : w - Math.sign(w) * wd;
      }
      x += vx * STEP;
      y += vy * STEP;
      rot += w * STEP;
      out.push([x, y, z, rot, tx, ty]);
      if (onTable && t - tLand > 0.15 && vx === 0 && vy === 0 && w === 0 && Math.abs(tx) < 0.05 && Math.abs(ty) < 0.05) break;
    }
    // shift the whole path so it ends exactly where the picture belongs
    const [fx, fy, , fr] = out[out.length - 1];
    for (const p of out) { p[0] -= fx; p[1] -= fy; p[3] -= fr; }
    out[out.length - 1][4] = 0;
    out[out.length - 1][5] = 0;
    return { dur: (out.length - 1) * STEP, at(t) {
      const f = Math.min(out.length - 1, Math.max(0, t / STEP));
      const i = Math.floor(f);
      const j = Math.min(out.length - 1, i + 1);
      const a = f - i;
      const A = out[i];
      const B = out[j];
      return {
        ox: A[0] + (B[0] - A[0]) * a,
        oy: A[1] + (B[1] - A[1]) * a,
        z: A[2] + (B[2] - A[2]) * a,
        rot: A[3] + (B[3] - A[3]) * a,
        tx: A[4] + (B[4] - A[4]) * a,
        ty: A[5] + (B[5] - A[5]) * a,
        t,
      };
    } };
  }

  // the shadow falls straight down the page from the lamp, whatever way the picture is turned
  function shadeFor(it, p) {
    const off = 4 + p.z * 0.12;
    const r = p.rot + (it.data.rot || 0);
    it.shade.style.transform = `rotate(${(-r).toFixed(2)}deg) translate(${(p.z * 0.03).toFixed(1)}px, ${off.toFixed(1)}px) rotate(${r.toFixed(2)}deg) scale(${(1 + p.z * 0.0005).toFixed(4)})`;
    it.shade.style.opacity = Math.max(0.06, 0.2 - p.z * 0.00026).toFixed(3);
  }

  /* The crumpled letter: a ball, not a sheet. It drops, bounces a few times
     (each lower than the last), then rolls to a stop, spinning as it rolls. */
  const G_BALL = 3000;
  const ROLL = 520;                 // rolling friction (px/s²)
  function ballPath(z0, speed, r, spin) {
    let s = 0;
    let z = z0;
    let vz = 0;
    let v = speed;
    let rot = 0;
    let w = spin * 160;             // tumbling in the air, degrees per second
    let rolling = false;
    let hops = 0;
    const out = [[0, z0, 0]];
    for (let t = 0; t < 8; t += STEP) {
      if (!rolling) {
        vz -= G_BALL * STEP;
        z += vz * STEP;
        if (z <= 0) {
          z = 0;
          if (-vz > 150 && hops < 4) {
            vz = -vz * 0.36;        // paper balls don't bounce much
            v *= 0.75;
            hops += 1;
            w = (spin * v) / r / RAD;
          } else {
            vz = 0;
            rolling = true;
          }
        }
      } else {
        v = Math.max(0, v - ROLL * STEP);
        w = (spin * v) / r / RAD;
      }
      s += v * STEP;
      rot += w * STEP;
      out.push([s, z, rot]);
      if (rolling && v === 0) break;
    }
    return out;
  }

  // thrown from `from` (canvas px, height z0) so it comes to rest on `to`
  function simulateBall({ z0, from, to, r, spin = sign() }) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dy);
    const ux = dist > 0.5 ? dx / dist : 0;
    const uy = dist > 0.5 ? dy / dist : 1;
    let out = ballPath(z0, 0, r, spin);
    if (dist > 0.5) {
      let lo = 0;
      let hi = 4000;
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        out = ballPath(z0, mid, r, spin);
        if (out[out.length - 1][0] < dist) lo = mid; else hi = mid;
      }
    }
    // the lamp's light is baked into the ball's picture, so it can only turn
    // a little before the lit side ends up facing away from the lamp
    const turn = out[out.length - 1][2];
    const cap = Math.min(1, 26 / (Math.abs(turn) || 1));
    for (const o of out) o[2] *= cap;
    const last = out[out.length - 1];
    const endRot = last[2];
    return {
      end: { x: from.x + ux * last[0], y: from.y + uy * last[0] },
      endRot,
      dur: (out.length - 1) * STEP,
      at(t) {
        const f = Math.min(out.length - 1, Math.max(0, t / STEP));
        const i = Math.floor(f);
        const j = Math.min(out.length - 1, i + 1);
        const a = f - i;
        const A = out[i];
        const B = out[j];
        const sAt = A[0] + (B[0] - A[0]) * a;
        return {
          ox: ux * (sAt - last[0]),
          oy: uy * (sAt - last[0]),
          z: A[1] + (B[1] - A[1]) * a,
          rot: A[2] + (B[2] - A[2]) * a - endRot,
          tx: 0,
          ty: 0,
          t,
        };
      },
    };
  }

  function ballJob(it, sim, delay, fade) {
    const base = it.data.rot || 0;
    it.el.classList.add('tossing');
    it.el.style.transformOrigin = '50% 50%';
    it.el.style.zIndex = 300;
    return {
      delay,
      toss: sim,
      apply(p) {
        const s = CAM / (CAM - p.z);
        if (fade) it.el.style.opacity = Math.min(1, p.t / 0.14).toFixed(3);
        it.el.style.transform = `translate(${p.ox.toFixed(2)}px, ${p.oy.toFixed(2)}px) rotate(${(p.rot + base).toFixed(2)}deg) scale(${s.toFixed(4)})`;
        shadeFor(it, p);
      },
      done: () => landItem(it),
    };
  }

  function runBall(job) {
    return new Promise((resolve) => {
      const t0 = performance.now();
      const frame = (now) => {
        const t = (now - t0) / 1000;
        if (t >= job.toss.dur) { job.done(); resolve(); return; }
        job.apply(job.toss.at(t));
        requestAnimationFrame(frame);
      };
      requestAnimationFrame(frame);
    });
  }

  let introJobs = [];
  let introRaf = 0;

  function dropJob(it, delay) {
    const drop = simulateDrop();
    const base = it.data.rot || 0;
    it.el.classList.add('tossing');
    it.el.style.transformOrigin = '50% 50%';
    it.el.style.zIndex = 300;
    return {
      delay,
      toss: drop,
      apply(p) {
        const s = CAM / (CAM - p.z);                      // higher up = closer to the camera
        it.el.style.opacity = Math.min(1, p.t / 0.14).toFixed(3);
        it.el.style.transform = `translate(${p.ox.toFixed(2)}px, ${p.oy.toFixed(2)}px) perspective(1300px) rotateX(${p.tx.toFixed(2)}deg) rotateY(${p.ty.toFixed(2)}deg) rotate(${(p.rot + base).toFixed(2)}deg) scale(${s.toFixed(4)})`;
        shadeFor(it, p);
      },
      done: () => landItem(it),
    };
  }

  function runJobs(jobs, onDone) {
    jobs.forEach((j) => j.apply(j.toss.at(0)));     // every picture starts up in the air, unseen
    const t0 = performance.now();
    const frame = (now) => {
      const t = (now - t0) / 1000;
      let alive = false;
      jobs.forEach((j) => {
        if (j.finished) return;
        const lt = t - j.delay;
        if (lt < 0) { alive = true; return; }
        if (lt >= j.toss.dur) { j.finished = true; j.done(); return; }
        j.apply(j.toss.at(lt));
        alive = true;
      });
      if (alive) introRaf = requestAnimationFrame(frame);
      else if (onDone) onDone();
    };
    introRaf = requestAnimationFrame(frame);
  }

  function landItem(it) {
    it.landed = true;
    it.el.classList.remove('tossing');
    it.el.style.opacity = '';
    it.shade.style.transform = '';
    it.shade.style.opacity = '';
    it.el.style.zIndex = it.z || '';
    it.el.style.transformOrigin = '';
    place(it);
  }

  function finishIntro() {
    cancelAnimationFrame(introRaf);
    introJobs.forEach((j) => { if (!j.finished) { j.finished = true; j.done(); } });
    introJobs = [];
  }

  function startIntro() {
    // dropped one after another, in stacking order, so each lands on top of the last
    const order = ['letter', 'table', 'polaroid', 'friends', 'slides', 'roll', 'ball'];
    let delay = 0.25;
    order.forEach((id) => {
      const it = items.find((x) => x.data.id === id);
      if (!it || it.el.classList.contains('is-hidden')) { if (it) it.landed = true; return; }
      if (id === 'ball') {
        // your letter from last time, dropped back on the table
        const sim = simulateBall({ z0: rand(380, 520), from: { x: 0, y: 0 }, to: { x: rand(-90, 90), y: rand(60, 150) }, r: it.w / 2 });
        introJobs.push(ballJob(it, sim, delay + 0.2, true));
        return;
      }
      introJobs.push(dropJob(it, delay));
      delay += rand(0.17, 0.3);
    });
    document.body.classList.add('ready');
    runJobs(introJobs, () => { introJobs = []; afterIntro(); });
  }

  // once everything has landed: the form appears and the date types itself
  function afterIntro() {
    if (joinedMsg.hidden) joinBox.classList.add('show');
    setTimeout(loadLetter, 900);           // so the letter is ready before anyone presses join
    typeClock();
    setTimeout(() => roll.reel.warm(), 1500);
  }

  /* ------------------------------------------------------------------------
     11. Date and time, typed in the corner
     ------------------------------------------------------------------------ */
  const clock = $('#clock');
  const two = (n) => String(n).padStart(2, '0');
  const stamp = (d) =>
    `${d.getDate()} ${d.toLocaleDateString('en-GB', { month: 'long' }).toLowerCase()} ${d.getFullYear()}   ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
  function tickClock() {
    clock.textContent = stamp(new Date());
    setTimeout(tickClock, 1000 - (Date.now() % 1000) + 5);
  }
  let clockStarted = false;
  function typeClock() {
    if (clockStarted) return;
    clockStarted = true;
    if (reduceMotion) { tickClock(); return; }
    const text = stamp(new Date());
    let i = 0;
    const step = () => {
      i += 1;
      clock.innerHTML = '';
      clock.append(text.slice(0, i));
      const caret = document.createElement('span');
      caret.className = 'caret';
      caret.textContent = '_';
      clock.append(caret);
      if (i < text.length) setTimeout(step, rand(35, 85));
      else setTimeout(tickClock, 600);
    };
    step();
  }

  // start once the pictures are ready, so nothing drops in blank
  function whenReady() {
    const imgs = items.map((it) => it.el.querySelector('img')).filter(Boolean);
    const sharp = matchMedia('(min-resolution: 1.4dppx), (min-width: 2000px)').matches;
    const bgImg = new Image();
    bgImg.src = `${M}background-${sharp ? 3200 : 1920}.webp`;
    const all = imgs.concat(bgImg).map((im) => (im.decode ? im.decode().catch(() => {}) : Promise.resolve()));
    const timeout = new Promise((r) => setTimeout(r, 3000));
    return Promise.race([Promise.all(all), timeout]);
  }

  const savedJoin = readJoin();
  if (savedJoin) {
    showJoined(savedJoin.name, false);
    if (savedJoin.ball && savedJoin.ball.url) {
      enableDrag(addItem(ballData(savedJoin.ball)));
      layout(true);
    }
  }

  if (reduceMotion) {
    items.forEach((it) => { it.landed = true; });
    document.body.classList.add('ready');
    afterIntro();
  } else {
    whenReady().then(startIntro);
  }

  addEventListener('resize', () => {
    finishIntro();
    layout();
    if (modal.open) sizeModal();
    if (sheet.state === 'open' || sheet.state === 'opening') sizeSheet();
  });

  /* keyboard: Esc closes the letter or the film viewer; Tab stays inside it */
  document.addEventListener('keydown', (e) => {
    if (sheet.state === 'open') {
      if (e.key === 'Escape') { e.preventDefault(); closeSheet(); }
      else if (e.key === 'Tab') {
        const f = [sheet.name, sheet.email, sheet.send, sheet.close];
        const i = f.indexOf(document.activeElement);
        e.preventDefault();
        f[(i + (e.shiftKey ? f.length - 1 : 1) + f.length) % f.length].focus();
      }
      return;
    }
    if (sheet.state !== 'closed') { if (e.key === 'Tab') e.preventDefault(); return; }
    if (!modal.open) return;
    if (e.key === 'Escape') { e.preventDefault(); closeModal(); }
    else if (e.key === 'Tab') {
      const f = [modal.close, modal.sound];
      const i = f.indexOf(document.activeElement);
      e.preventDefault();
      f[(i + (e.shiftKey ? f.length - 1 : 1)) % f.length].focus();
    } else if (e.key === ' ' && !(document.activeElement instanceof HTMLButtonElement)) {
      e.preventDefault();
      modal.photo.click();
    }
  });
})();
