

import { measureTimeline, HIDE } from "./vendor/animplayer.js";
import * as X from "./vendor/exporter.js";
import { designerVideo } from "./vendor/designer-video.js";
import { Diagram } from "./vendor/diagram.js";

const SVGNS = "http://www.w3.org/2000/svg";
const kebab = (k) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const SKIP = new Set(["offset", "computedOffset", "easing", "composite"]);
export const readFor = (text) => { const w = String(text || "").split(/\s+/).filter(Boolean).length; return Math.max(2, w / 2.6 + 0.6); };
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
export const fileBase = (name) => String(name || "animation").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "animation";


function loadSvg(svgText, w = 1200, h = 800) {
  return new Promise((res, rej) => {
    const url = URL.createObjectURL(new Blob([svgText], { type: "image/svg+xml" }));
    const host = document.createElement("div");
    host.style.cssText = `position:fixed;left:-30000px;top:0;width:${w}px;height:${h}px;opacity:0;pointer-events:none`;
    const obj = document.createElement("object");
    obj.type = "image/svg+xml";
    obj.style.cssText = `width:${w}px;height:${h}px`;
    const done = (fn, v) => { clearTimeout(t); fn(v); };
    const svgDoc = () => (obj.contentDocument?.documentElement?.localName === "svg" ? obj.contentDocument : null);
    const t = setTimeout(() => { host.remove(); URL.revokeObjectURL(url); rej(new Error("the animation didn't load")); }, 30000);
    obj.addEventListener("load", () => { const d = svgDoc(); if (d) done(res, { doc: d, close: () => { host.remove(); URL.revokeObjectURL(url); } }); });
    obj.onerror = () => { host.remove(); URL.revokeObjectURL(url); done(rej, new Error("the animation didn't load")); };
    obj.data = url;
    host.appendChild(obj);
    document.body.appendChild(host);
  });
}
const frame2 = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));



function plan(T, state, pace = "read", tail = 0.8) {
  const N = state.steps.length;
  const settle = (k) => Math.min(T.end, k < N - 1 ? T.starts[k + 1] - 0.05 : T.end);
  const segs = [];
  let at = 0;
  for (let k = 0; k < N; k++) {
    const a = k ? settle(k - 1) : 0, b = settle(k), play = Math.max(0, b - a);
    const want = pace === "read" ? readFor(state.steps[k]?.narrative) : +pace;
    const hold = Math.max(0.4, want - play) + (k === N - 1 ? tail : 0);
    segs.push({ k, a, b, at, play, hold });
    at += play + hold;
  }
  return { segs, total: at, settle };
}



export async function mp4(svgUrl, state, { captions = true, onProgress = null } = {}) {
  const probe = await fetch("api/mp4", { method: "POST" }).catch(() => null);
  if (!probe || !probe.ok) {
    const r = await designerVideo(svgUrl, state, { onProgress: (p) => onProgress?.(p.phase === "record" ? { line: `Recording in real time: ${Math.floor(p.t)} of ${Math.round(p.total)} s`, f: p.t / p.total } : { line: `Drawing frame ${p.k} of ${p.n}`, f: 0 }) });
    return r;
  }
  const { token } = await probe.json();

  const W = 1920, H = 1080, M = 48, CAP = captions ? 210 : 0;
  const boxW = W - 2 * M, boxH = H - CAP - (captions ? M : 2 * M);
  const src = await (await fetch(svgUrl)).text();
  const vb = (src.match(/viewBox="([^"]+)"/) || [])[1]?.split(/[\s,]+/).map(Number);
  const [vw, vh] = vb && vb.length === 4 ? [vb[2], vb[3]] : [1600, 900];
  const sc = Math.min(boxW / vw, boxH / vh), fw = Math.round(vw * sc), fh = Math.round(vh * sc);
  const { doc, close } = await loadSvg(src, fw, fh);
  try {
    const root = doc.documentElement;
    root.setAttribute("width", fw); root.setAttribute("height", fh);
    const hide = doc.createElementNS(SVGNS, "style");
    hide.textContent = HIDE;
    root.appendChild(hide);
    await frame2();
    const N = state.steps.length;
    const T = measureTimeline(doc, N);
    const { segs } = plan(T, state, "read", 0.8);
    const FPS = 24;


    const shots = [];
    for (const s of segs) {
      const n = Math.max(1, Math.ceil(s.play * FPS));
      for (let i = 0; i < n; i++) shots.push({ k: s.k, t: s.a + (s.play * i) / n, dur: 1 / FPS });
      shots.push({ k: s.k, t: s.b, dur: s.hold });
    }

    const copy = root.cloneNode(true);
    const still = doc.createElementNS(SVGNS, "style");
    still.textContent = "*{animation:none !important;transition:none !important}";
    copy.appendChild(still);
    const all = [...root.querySelectorAll("*")], allC = [...copy.querySelectorAll("*")];
    const targets = new Map();
    for (const a of T.anims) {
      const el = a.effect?.target;
      if (!el || el === hide) continue;
      const props = targets.get(el) || new Set();
      try { for (const kf of a.effect.getKeyframes()) for (const p of Object.keys(kf)) if (!SKIP.has(p)) props.add(kebab(p)); } catch {  }
      targets.set(el, props);
    }
    const pairs = [...targets].map(([el, props]) => ({ el, props: [...props], twin: el === root ? copy : allC[all.indexOf(el)] })).filter((x) => x.twin);

    const cv = Object.assign(document.createElement("canvas"), { width: W, height: H }), g = cv.getContext("2d");
    const C = X.captionCard(g, W, H, M);
    const caps = state.steps.map((s) => C.wrap(s.narrative || ""));
    const fx = Math.round((W - fw) / 2), fy = captions ? Math.round(M * 0.75 + (boxH - fh) / 2) : Math.round((H - fh) / 2);
    const ser = new XMLSerializer();
    const durations = [];
    let pending = [];
    for (let i = 0; i < shots.length; i++) {
      const s = shots[i];
      for (const a of T.anims) { try { a.currentTime = s.t * 1000; } catch {  } }
      for (const { el, props, twin } of pairs) {
        const cs = doc.defaultView.getComputedStyle(el);
        for (const p of props) { const v = cs.getPropertyValue(p); if (v) twin.style.setProperty(p, v, "important"); }
      }
      const im = await image(new Blob([ser.serializeToString(copy)], { type: "image/svg+xml" }));
      g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
      g.drawImage(im, fx, fy, fw, fh);
      if (captions) C.card(caps[s.k] || [], s.k, 1);
      const jpg = await new Promise((r) => cv.toBlob(r, "image/jpeg", 0.92));
      pending.push(fetch(`api/mp4/${token}/${i}`, { method: "POST", body: jpg }).then((r) => { if (!r.ok) throw new Error("a frame couldn't be sent"); }));
      if (pending.length >= 6) { await Promise.all(pending); pending = []; }
      durations.push(+s.dur.toFixed(4));
      onProgress?.({ line: `Drawing frame ${i + 1} of ${shots.length}`, f: 0.85 * (i + 1) / shots.length });
    }
    await Promise.all(pending);
    onProgress?.({ line: "Encoding the MP4 on the server…", f: 0.9 });
    const r = await fetch(`api/mp4/${token}/finish`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ durations, fps: FPS }) });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "the video couldn't be encoded");
    return { blob: await r.blob(), ext: "mp4" };
  } finally { close(); }
}
const image = (blob) => new Promise((res, rej) => {
  const u = URL.createObjectURL(blob), im = new Image();
  im.onload = () => { URL.revokeObjectURL(u); res(im); };
  im.onerror = () => { URL.revokeObjectURL(u); rej(new Error("a frame couldn't be drawn")); };
  im.src = u;
});


const PLAYER_CSS = `
:root{--ink:#1A1815;--paper:#FFFEF9;--banana:#FFD43B;--line:#E8E0CB}
*{box-sizing:border-box}html,body{margin:0;height:100%}
body{display:flex;align-items:center;justify-content:center;background:var(--paper);font:16px/1.5 Inter,system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink)}
.ab{width:min(100%,1100px);padding:14px}
.ab-stage{position:relative;background:#fff;border:1.5px solid var(--line);border-radius:14px;overflow:hidden;cursor:pointer}
.ab-stage svg{display:block;width:100%;height:auto;max-height:76vh}
.ab-cap{min-height:3.2em;margin:12px 4px 4px;font-size:1.02rem;text-align:center;transition:opacity .25s}
.ab.nocc .ab-cap{visibility:hidden}
.ab-bar{display:flex;align-items:center;gap:6px;margin-top:6px}
.ab-bar button{display:grid;place-items:center;min-width:36px;height:36px;padding:0 8px;border:1.5px solid var(--ink);border-radius:999px;background:#fff;color:var(--ink);font:600 .82rem/1 inherit;cursor:pointer}
.ab-bar button:hover{background:#FFF5CC}.ab-bar button.on{background:var(--banana)}
.ab-bar svg{width:16px;height:16px}
.ab-steps{flex:1;display:flex;gap:4px;padding:0 6px}
.ab-steps i{flex:1;height:8px;border-radius:99px;background:#EFE8D6;cursor:pointer}
.ab-steps i.on{background:var(--banana)}.ab-steps i.cur{background:var(--ink)}
:focus-visible{outline:3px solid #F2B200;outline-offset:2px}
${HIDE}`;

const PLAYER_JS = (data) => `
const D = ${JSON.stringify(data).replace(/</g, "\\u003c")};
${measureTimeline.toString()}
(() => {
  const host = document.querySelector(".ab"), cap = host.querySelector(".ab-cap"), bar = host.querySelector(".ab-steps");
  const N = D.caps.length, rates = [0.5, 1, 1.5, 2];
  const readFor = (k) => Math.max(2, (D.caps[k] || "").split(/\\s+/).filter(Boolean).length / 2.6 + 0.6);
  bar.innerHTML = D.caps.map((_, k) => '<i data-k="' + k + '" title="Step ' + (k + 1) + '"></i>').join("");
  const ICON = { play: '<svg viewBox="0 0 24 24"><path d="M7 4.5l13 7.5-13 7.5z" fill="currentColor"/></svg>', pause: '<svg viewBox="0 0 24 24"><path d="M6.5 4.5h4v15h-4zM13.5 4.5h4v15h-4z" fill="currentColor"/></svg>' };
  let T, t = 0, k = -1, playing = false, rate = 1, last = 0, held = -1, hold = 0;
  const settle = (j) => Math.min(T.end, (T.starts[j + 1] ?? T.end) - 0.05);
  const stepAt = (x) => { let j = 0; T.starts.forEach((s, i) => { if (x >= s - 1e-3) j = i; }); return j; };
  function seek(x) {
    t = Math.max(0, Math.min(T.end, x));
    for (const a of T.anims) { try { a.currentTime = t * 1000; } catch (e) {} }
    const j = stepAt(t);
    if (j !== k) { k = j; cap.textContent = D.caps[k] || ""; }
    bar.querySelectorAll("i").forEach((b, i) => { b.classList.toggle("on", i <= k); b.classList.toggle("cur", i === k); });
  }
  const play = () => { if (playing) return; if (t >= T.end - 0.05) seek(0); playing = true; held = -1; last = performance.now(); draw(); requestAnimationFrame(tick); };
  const pause = () => { playing = false; draw(); };
  const step = (j) => { pause(); seek(settle(Math.max(0, Math.min(N - 1, j)))); };
  function tick(now) {
    if (!playing) return;
    const dt = (now - last) / 1000 * rate; last = now;
    const edge = settle(k);
    if (held !== k && t + dt >= edge && k < N - 1) { seek(edge); held = k; hold = Math.max(0.4, readFor(k) - (edge - T.starts[k])); }
    if (held === k && hold > 0) { hold -= dt; requestAnimationFrame(tick); return; }
    seek(t + dt);
    if (t >= T.end) { playing = D.loop; if (D.loop) { seek(0); held = -1; } draw(); }
    if (playing) requestAnimationFrame(tick);
  }
  const btn = (s) => host.querySelector(s);
  function draw() { btn(".ab-play").innerHTML = playing ? ICON.pause : ICON.play; btn(".ab-play").setAttribute("aria-label", playing ? "Pause" : "Play"); }
  btn(".ab-play").onclick = () => (playing ? pause() : play());
  btn(".ab-prev").onclick = () => step(k - 1);
  btn(".ab-next").onclick = () => step(k + 1);
  btn(".ab-stage").onclick = () => step(k >= N - 1 ? 0 : k + 1);
  btn(".ab-rate").onclick = (e) => { rate = rates[(rates.indexOf(rate) + 1) % rates.length]; e.currentTarget.textContent = rate + "×"; };
  btn(".ab-cc").onclick = (e) => { e.currentTarget.classList.toggle("on", !host.classList.toggle("nocc")); };
  btn(".ab-fs").onclick = () => (document.fullscreenElement ? document.exitFullscreen() : host.requestFullscreen && host.requestFullscreen());
  bar.onclick = (e) => { const b = e.target.closest("[data-k]"); if (b) step(+b.dataset.k); };
  document.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight") step(k + 1); else if (e.key === "ArrowLeft") step(k - 1);
    else if (e.key === " ") { e.preventDefault(); playing ? pause() : play(); }
  });
  requestAnimationFrame(() => { T = measureTimeline(document, N); seek(D.autoplay ? 0 : settle(0)); draw(); if (D.autoplay) play(); });
})();`;


export function htmlPlayer(svgText, state, { name = "", autoplay = true, loop = false } = {}) {
  const svg = svgText.replace(/^\s*<\?xml[^>]*>\s*/i, "").replace(/<!DOCTYPE[^>]*>/i, "");
  const data = { caps: state.steps.map((s) => (s.narrative || "").trim()), autoplay, loop };
  const I = {
    prev: '<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    next: '<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    fs: '<svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  };
  const page = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(name || "Animated figure")}</title>
<style>${PLAYER_CSS}</style>
</head>
<body>
<figure class="ab" aria-label="${esc(name || "Animated figure")}" style="margin:0">
<div class="ab-stage" title="Next step">
${svg}
</div>
<p class="ab-cap" aria-live="polite"></p>
<div class="ab-bar">
<button type="button" class="ab-prev" aria-label="Previous step">${I.prev}</button>
<button type="button" class="ab-play" aria-label="Play"></button>
<button type="button" class="ab-next" aria-label="Next step">${I.next}</button>
<div class="ab-steps" aria-label="Steps"></div>
<button type="button" class="ab-rate" title="Speed">1×</button>
<button type="button" class="ab-cc on" title="Captions">CC</button>
<button type="button" class="ab-fs" aria-label="Full screen">${I.fs}</button>
</div>
</figure>
<script>${PLAYER_JS(data)}</script>
</body>
</html>
`;
  return new Blob([page], { type: "text/html" });
}



export async function embedSvg(svgText, state, { loop = true, captions = false, pace = "read", name = "", prefix = null } = {}) {
  const P = prefix || `ab${Math.random().toString(36).slice(2, 7)}`;
  const { doc, close } = await loadSvg(svgText);
  try {
    const root = doc.documentElement, view = doc.defaultView;
    await frame2();
    const N = state.steps.length;
    const T = measureTimeline(doc, N);
    const { segs, total, settle } = plan(T, state, pace, loop ? 2.2 : 0);
    const starts = T.starts, L = total;

    const win = (k) => (k ? starts[k] : 0);
    const kOf = (t, endSide) => { let j = 0; for (let i = 1; i < N; i++) if (endSide ? t > win(i) + 1e-4 : t >= win(i) - 1e-4) j = i; return j; };
    const warp = (t, endSide = false) => { const k = kOf(t, endSide), s = segs[k]; return s.at + Math.min(s.play + s.hold, Math.max(0, t - win(k))); };


    const anims = T.anims.filter((a) => a.effect?.target && a.effect.getTiming);
    const info = anims.map((a) => {
      const tm = a.effect.getTiming(), el = a.effect.target;
      let kfs = [];
      try { kfs = a.effect.getKeyframes(); } catch {  }
      const props = [...new Set(kfs.flatMap((k) => Object.keys(k).filter((p) => !SKIP.has(p))))];
      return { el, delay: (tm.delay || 0) / 1000, dur: (typeof tm.duration === "number" ? tm.duration : 0) / 1000,
        it: tm.iterations ?? 1, dir: tm.direction || "normal", fill: tm.fill || "none", kfs, props };
    }).filter((x) => x.props.length && x.dur > 0);
    for (const a of anims) a.cancel();
    const under = new Map();
    for (const x of info) {
      const cs = view.getComputedStyle(x.el), m = under.get(x.el) || {};
      for (const p of x.props) m[p] = cs.getPropertyValue(kebab(p));
      under.set(x.el, m);
    }


    const pct = (s) => `${(Math.max(0, Math.min(L, s)) / L * 100).toFixed(4)}%`;
    const decl = (vals) => Object.entries(vals).filter(([, v]) => v !== "" && v != null).map(([p, v]) => `${kebab(p)}:${v}`).join(";");
    const rules = [], calm = [];
    let n = 0;
    const tagged = new Map();
    for (const x of info) {

      const it = Number.isFinite(x.it) ? x.it : 1;
      const id = x.el.id || "";
      const a0 = x.delay, a1 = x.delay + x.dur * it;

      const k0 = starts.findIndex((s) => Math.abs(s - a0) < 0.02);
      const whole = (/^narr_ts/.test(id) || !!x.el.closest?.("#narration_banner")) && k0 >= 0;
      const o0 = whole ? segs[k0].at : 0, o1 = whole ? (k0 < N - 1 ? segs[k0 + 1].at : L) : 0;
      const at = (td, end) => (whole ? o0 + ((td - a0) / Math.max(1e-6, a1 - a0)) * (o1 - o0) : warp(td, end));
      const base = under.get(x.el) || {};
      const fillIn = (k) => { const v = {}; for (const p of x.props) v[p] = k[p] ?? base[p]; return v; };
      const frames = [];
      for (let i = 0; i < it && i < 60; i++) {
        const rev = x.dir === "reverse" || (x.dir === "alternate" && i % 2) || (x.dir === "alternate-reverse" && !(i % 2));
        const ks = rev ? [...x.kfs].reverse().map((k) => ({ ...k, computedOffset: 1 - (k.computedOffset ?? k.offset ?? 0) })) : x.kfs;
        for (const k of ks) {
          const off = k.computedOffset ?? k.offset ?? 0;
          frames.push({ t: at(a0 + x.dur * (i + off), off > 0.999), v: fillIn(k), e: k.easing || "linear" });
        }
      }
      if (!frames.length) continue;
      const forever = !Number.isFinite(x.it);
      const pre = forever || x.fill === "backwards" || x.fill === "both" ? frames[0].v : fillIn({});
      const post = forever || x.fill === "forwards" || x.fill === "both" ? frames[frames.length - 1].v : fillIn({});
      const name = `${P}k${n}`;
      let css = `@keyframes ${name}{0%{${decl(pre)};animation-timing-function:linear}`;
      if (frames[0].t > 0.002) css += `${pct(frames[0].t - 0.001)}{${decl(pre)};animation-timing-function:linear}`;
      for (const f of frames) css += `${pct(f.t)}{${decl(f.v)};animation-timing-function:${f.e}}`;
      if (frames[frames.length - 1].t < L - 0.002) css += `${pct(frames[frames.length - 1].t + 0.001)}{${decl(post)};animation-timing-function:linear}`;
      css += `100%{${decl(post)}}}`;
      rules.push(css);
      if (!tagged.has(x.el)) { tagged.set(x.el, { i: tagged.size, list: [] }); }
      tagged.get(x.el).list.push(name);
      n++;
    }
    const sel = (i) => `svg.${P} [data-abx="${i}"]`;
    const runs = [];
    for (const [el, { i, list }] of tagged) {
      el.setAttribute("data-abx", String(i));
      runs.push(`${sel(i)}{animation:${list.map((nm) => `${nm} ${L.toFixed(3)}s linear 0s ${loop ? "infinite" : "1"} normal both`).join(",")} !important}`);
    }

    if (tagged.size) calm.push(`svg.${P} [data-abx]{animation-delay:-${Math.max(0, L - (loop ? 2.2 : 0) - 0.01).toFixed(3)}s !important;animation-play-state:paused !important}`);


    if (!captions) root.querySelectorAll("#narration_banner, [id^='narr_ts'], .narr-text, .narr_text, .narration-text").forEach((e) => e.remove());


    const ids = new Set([...root.querySelectorAll("[id]")].map((e) => e.id));
    const re = ids.size ? new RegExp(`#(${[...ids].map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).sort((a, b) => b.length - a.length).join("|")})(?![\\w-])`, "g") : null;
    const fix = (s) => (re ? s.replace(re, (_, id) => `#${P}-${id}`) : s);
    for (const e of root.querySelectorAll("*")) {
      if (e.id) e.id = `${P}-${e.id}`;
      for (const at of [...e.attributes]) {
        if (at.name === "id") continue;
        if (/url\(#|^#/.test(at.value)) e.setAttribute(at.name, fix(at.value));
      }
      if (e.localName === "style") e.textContent = fix(e.textContent);
    }


    root.classList.add(P);
    root.removeAttribute("width"); root.removeAttribute("height");
    root.setAttribute("style", "max-width:100%;height:auto");
    root.setAttribute("role", "img");
    const label = name || "Animated figure";
    root.setAttribute("aria-label", label);
    const title = doc.createElementNS(SVGNS, "title");
    title.textContent = label;
    root.insertBefore(title, root.firstChild);
    const style = doc.createElementNS(SVGNS, "style");
    style.textContent = `\n${rules.join("\n")}\n${runs.join("\n")}\n@media (prefers-reduced-motion: reduce){${calm.join("")}}\n`;
    root.appendChild(style);
    let out = new XMLSerializer().serializeToString(root);
    out = out.replace(/\sxmlns:ns\d+="[^"]*"/g, "");
    return { svg: out, seconds: L, steps: N };
  } finally { close(); }
}


export async function pptx(diagramText, state, { name = "Animated figure", advance = "click", onProgress = null } = {}) {
  const D = new Diagram(diagramText);
  D.measureOffscreen();
  D.installMaster();
  try {
    return await X.pptx(name, D, JSON.parse(JSON.stringify(state)), { advance, onProgress });
  } finally {
    document.getElementById("ab-master-svg")?.remove();
  }
}


export function save(name, blob) {
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: name });
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
