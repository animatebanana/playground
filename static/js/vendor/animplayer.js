

const RATES = [0.5, 1, 1.5, 2];
const ICON = {
  play: '<svg viewBox="0 0 24 24"><path d="M7 4.5l13 7.5-13 7.5z" fill="currentColor"/></svg>',
  pause: '<svg viewBox="0 0 24 24"><path d="M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z" fill="currentColor"/></svg>',
  prev: '<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  next: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  cc: '<svg viewBox="0 0 24 24"><rect x="2.5" y="5" width="19" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M10.5 10.2a2.4 2.4 0 1 0 0 3.6M17.5 10.2a2.4 2.4 0 1 0 0 3.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
  fs: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};
export const HIDE = "#narration_banner, #narration_banner *, [id^='narr_ts'], .narr-text, .narr_text, .narration-text { visibility: hidden !important; }";



export function measureTimeline(doc, N) {
  const anims = doc.getAnimations ? doc.getAnimations() : [];

  const shownAt = (el) => {
    const as = el?.getAnimations ? el.getAnimations() : [];
    let best = null;
    for (const a of as) {
      const tm = a.effect?.getTiming?.() || {}, delay = (tm.delay || 0) / 1000;
      const dur = (typeof tm.duration === "number" ? tm.duration : 0) / 1000;
      let at = delay;
      try {
        const ks = a.effect.getKeyframes();
        const op = (k) => (k.opacity === undefined || k.opacity === "" ? null : parseFloat(k.opacity));
        for (let i = 0; i < ks.length; i++) {
          if ((op(ks[i]) ?? 0) > 0.05) { at = delay + dur * (i ? ks[i - 1].computedOffset ?? ks[i - 1].offset ?? 0 : ks[i].computedOffset ?? 0); break; }
        }
      } catch {  }
      best = best == null ? at : Math.min(best, at);
    }
    return best;
  };
  let end = 0;
  for (const a of anims) {
    const t = a.effect?.getComputedTiming?.();
    const e = t ? (Number.isFinite(t.endTime) ? t.endTime : (t.delay || 0) + (t.duration || 0)) : 0;
    if (Number.isFinite(e)) end = Math.max(end, e / 1000);
  }
  let starts = [];
  for (let k = 1; k <= N; k++) {
    const d = shownAt(doc.getElementById(`narr_ts${k}`));
    if (d == null) break;
    starts.push(d);
  }
  const rising = (xs) => xs.length === N && xs.every((x, i) => !i || x > xs[i - 1] + 1e-3);
  if (!rising(starts)) {

    const ds = [...new Set(anims.filter((a) => !/^narr_ts/.test(a.effect?.target?.id || ""))
      .map((a) => Math.round(((a.effect?.getTiming?.().delay) || 0) / 10) / 100))].sort((x, y) => x - y);
    starts = ds.length === N ? ds : [];
  }
  end = Math.max(end, 1);
  if (!rising(starts)) {
    starts = [];
    for (let k = 0; k < N; k++) starts.push((end * k) / N);
  }
  for (const a of anims) a.pause();
  return { anims, starts, end: Math.max(end, starts[N - 1] + 2.5) };
}



export function animPlayer(host, url, getState, { autoplay = false, from = 0, onStep = null, onPlay = null } = {}) {
  host.classList.add("cp", "ap");
  host.innerHTML = `<div class="cp-stage ap-stage" title="Next step"><object type="image/svg+xml" aria-label="The animation"></object><span class="ap-load">Loading the animation…</span></div><p class="cp-cap"></p>
    <div class="cp-bar">
      <button type="button" class="cp-btn cp-prev" aria-label="Previous step">${ICON.prev}</button>
      <button type="button" class="cp-btn cp-play" aria-label="Play">${ICON.play}</button>
      <button type="button" class="cp-btn cp-next" aria-label="Next step">${ICON.next}</button>
      <div class="cp-steps" role="slider" aria-label="Steps" tabindex="0"></div>
      <button type="button" class="cp-btn cp-rate" title="Speed">1×</button>
      <button type="button" class="cp-btn cp-cc on" title="Captions" aria-pressed="true">${ICON.cc}</button>
      <button type="button" class="cp-btn cp-fs" title="Full screen">${ICON.fs}</button>
    </div>`;
  const stage = host.querySelector(".cp-stage"), obj = stage.querySelector("object"), cap = host.querySelector(".cp-cap");
  const bar = host.querySelector(".cp-steps");
  const c = { t: 0, k: 0, playing: false, rate: 1, starts: [0], end: 1, anims: [], ready: false };
  let raf = 0, last = 0, gone = false, lastK = -1;
  const n = () => Math.max(1, (getState().steps || []).length);

  const measure = (doc) => measureTimeline(doc, n());
  function stepAt(t) { let k = 0; for (let i = 0; i < c.starts.length; i++) if (t >= c.starts[i] - 1e-3) k = i; return k; }
  function seek(t) {
    c.t = Math.max(0, Math.min(c.end, t));
    for (const a of c.anims) { try { a.currentTime = c.t * 1000; } catch {  } }
    const k = stepAt(c.t);
    if (k !== c.k || lastK < 0) { c.k = k; draw(); if (k !== lastK) { lastK = k; onStep?.(k, c.playing); } }
  }
  function draw() {
    const s = (getState().steps || [])[c.k], text = s?.narrative?.trim();
    cap.textContent = text || "";
    cap.classList.toggle("empty", !text);
    bar.querySelectorAll("button").forEach((b, k) => { b.classList.toggle("on", k <= c.k); b.classList.toggle("cur", k === c.k); });
    bar.setAttribute("aria-valuetext", `Step ${c.k + 1}`);
    const p = host.querySelector(".cp-play");
    p.innerHTML = c.playing ? ICON.pause : ICON.play;
    p.setAttribute("aria-label", c.playing ? "Pause" : "Play");
  }

  const readFor = (k) => { const w = ((getState().steps || [])[k]?.narrative || "").split(/\s+/).filter(Boolean).length; return Math.max(2, w / 2.6 + 0.6); };
  let hold = 0, held = -1;
  function tick(now) {
    if (gone) return;
    const dt = ((now - last) / 1000) * c.rate; last = now;
    const k = c.k, edge = settle(k);
    if (held !== k && c.t + dt >= edge && k < n() - 1) { seek(edge); held = k; hold = holdFor(k); }
    if (held === k && hold > 0) { hold -= dt; raf = requestAnimationFrame(tick); return; }
    seek(c.t + dt);
    if (c.t >= c.end) { c.playing = false; draw(); onPlay?.(false); return; }
    if (c.playing) raf = requestAnimationFrame(tick);
  }
  let holdFor = readFor;

  const settle = (k) => Math.min(c.end, (c.starts[k + 1] ?? c.end) - 0.05);
  function play() {
    if (!c.ready || c.playing) return;
    if (c.t >= c.end - 0.05) seek(0);
    c.playing = true; last = performance.now(); lastK = -1; held = -1; seek(c.t); draw();
    raf = requestAnimationFrame(tick);
  }
  function pause() { const was = c.playing; c.playing = false; cancelAnimationFrame(raf); draw(); if (was) onPlay?.(false); }
  function step(k) {
    if (!c.ready) return;
    k = Math.max(0, Math.min(n() - 1, k));
    pause(); lastK = -1; seek(settle(k));
  }

  host.querySelector(".cp-play").onclick = () => (c.playing ? pause() : play());
  host.querySelector(".cp-prev").onclick = () => step(c.k - 1);
  host.querySelector(".cp-next").onclick = () => step(c.k + 1);
  stage.onclick = () => step(c.k >= n() - 1 ? 0 : c.k + 1);
  bar.onclick = (e) => { const b = e.target.closest("[data-k]"); if (b) step(+b.dataset.k); };
  bar.onkeydown = (e) => {
    if (e.key === "ArrowRight") { e.preventDefault(); step(c.k + 1); }
    if (e.key === "ArrowLeft") { e.preventDefault(); step(c.k - 1); }
  };
  host.querySelector(".cp-rate").onclick = (e) => { c.rate = RATES[(RATES.indexOf(c.rate) + 1) % RATES.length]; e.currentTarget.textContent = `${c.rate}×`; };
  host.querySelector(".cp-cc").onclick = (e) => { const on = !host.classList.toggle("nocc"); e.currentTarget.classList.toggle("on", on); e.currentTarget.setAttribute("aria-pressed", String(on)); };
  host.querySelector(".cp-fs").onclick = () => (document.fullscreenElement ? document.exitFullscreen() : host.requestFullscreen?.());

  bar.innerHTML = Array.from({ length: n() }, (_, k) => `<button type="button" data-k="${k}" aria-label="Step ${k + 1}"></button>`).join("");
  draw();
  obj.addEventListener("load", () => {
    const doc = obj.contentDocument;
    if (!doc || gone) return;
    const svg = doc.documentElement;
    svg.setAttribute("width", "100%"); svg.setAttribute("height", "100%");
    if (!svg.getAttribute("preserveAspectRatio")) svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    const st = doc.createElementNS("http://www.w3.org/2000/svg", "style");
    st.textContent = HIDE;
    svg.appendChild(st);
    requestAnimationFrame(() => {
      Object.assign(c, measure(doc), { ready: true });
      stage.querySelector(".ap-load")?.remove();
      host.classList.add("ready");
      const k = Math.max(0, Math.min(from, n() - 1));
      lastK = -1;
      seek(autoplay ? c.starts[k] : settle(k));
      if (autoplay) play();
    });
  });
  obj.addEventListener("error", () => { stage.querySelector(".ap-load").textContent = "The animation couldn't be loaded."; });
  obj.data = url;
  return {
    play, pause, toStep: step, get step() { return c.k }, get playing() { return c.playing },
    refresh: () => draw(),
    
    setHold: (fn) => { holdFor = (k) => { const t = fn(k); return t == null ? readFor(k) : Math.max(0.4, t - (settle(k) - (c.starts[k] || 0))); }; },
    destroy: () => { gone = true; c.playing = false; cancelAnimationFrame(raf); },
  };
}
