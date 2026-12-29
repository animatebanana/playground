

import { measureTimeline, HIDE } from "./animplayer.js";
import { captionCard, recorder } from "./exporter.js";

const FPS = 24;
const kebab = (k) => k.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`);
const SKIP = new Set(["offset", "computedOffset", "easing", "composite"]);
const readFor = (text) => { const w = String(text || "").split(/\s+/).filter(Boolean).length; return Math.max(2, w / 2.6 + 0.6); };

function loadObject(url, w, h) {
  return new Promise((res, rej) => {
    const host = document.createElement("div");
    host.style.cssText = `position:fixed;left:-30000px;top:0;width:${w}px;height:${h}px;opacity:0;pointer-events:none`;
    const obj = document.createElement("object");
    obj.type = "image/svg+xml";
    obj.style.cssText = `width:${w}px;height:${h}px`;

    const svgDoc = () => (obj.contentDocument?.documentElement?.localName === "svg" ? obj.contentDocument : null);
    const t = setTimeout(() => { host.remove(); rej(new Error("the animation didn't load")); }, 30000);
    obj.addEventListener("load", () => { const d = svgDoc(); if (d) { clearTimeout(t); res({ host, doc: d }); } });
    obj.onerror = () => { clearTimeout(t); host.remove(); rej(new Error("the animation didn't load")); };
    obj.data = url;
    host.appendChild(obj);
    document.body.appendChild(host);
  });
}
const img = (blob) => new Promise((res, rej) => {
  const u = URL.createObjectURL(blob), im = new Image();
  im.onload = () => { URL.revokeObjectURL(u); res(im); };
  im.onerror = () => { URL.revokeObjectURL(u); rej(new Error("a frame couldn't be drawn")); };
  im.src = u;
});



export async function designerVideo(url, state, { voice = null, clipUrl = (f) => f, onProgress = null, signal = null } = {}) {
  const W = 1920, H = 1080, CAP = 210, M = 48;
  const boxW = W - 2 * M, boxH = H - CAP - M;
  const N = state.steps.length;
  const texts = state.steps.map((s, i) => (voice?.texts?.[i] || s.narrative || ""));


  const src = await (await fetch(url)).text();
  const vb = (src.match(/viewBox="([^"]+)"/) || [])[1]?.split(/[\s,]+/).map(Number);
  const [vw, vh] = vb && vb.length === 4 ? [vb[2], vb[3]] : [1600, 900];
  const sc = Math.min(boxW / vw, boxH / vh), fw = Math.round(vw * sc), fh = Math.round(vh * sc);
  const { host, doc } = await loadObject(url, fw, fh);
  try {
    const root = doc.documentElement;
    const hide = doc.createElementNS("http://www.w3.org/2000/svg", "style");
    hide.textContent = HIDE;
    root.appendChild(hide);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const T = measureTimeline(doc, N);
    const settle = (k) => Math.min(T.end, k < N - 1 ? T.starts[k + 1] - 0.05 : T.end);


    let actx = null, dest = null, bufs = [];
    if (voice?.clips?.some(Boolean)) {
      actx = new AudioContext();
      dest = actx.createMediaStreamDestination();
      bufs = await Promise.all(voice.clips.map(async (c) => {
        if (!c) return null;
        const ab = await (await fetch(clipUrl(c.file))).arrayBuffer();
        return actx.decodeAudioData(ab);
      }));
    }


    const segs = [];
    let at = 0;
    for (let k = 0; k < N; k++) {
      const a = k ? settle(k - 1) : 0, b = settle(k), play = Math.max(0, b - a);
      const say = bufs[k] ? bufs[k].duration + 0.35 : null;
      const hold = Math.max(0.4, (say ?? readFor(texts[k])) - play) + (k === N - 1 ? 0.8 : 0);
      segs.push({ k, a, b, at, play, hold });
      at += play + hold;
    }
    const total = at;


    const times = [];
    for (const s of segs) {
      const n = Math.max(1, Math.ceil(s.play * FPS));
      for (let i = 0; i <= n; i++) times.push(Math.round((s.a + (s.play * i) / n) * 1000) / 1000);
    }
    const uniq = [...new Set(times)].sort((x, y) => x - y);
    const copy = root.cloneNode(true);
    copy.setAttribute("width", fw); copy.setAttribute("height", fh);
    const still = doc.createElementNS("http://www.w3.org/2000/svg", "style");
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
    const pairs = [...targets].map(([el, props]) => {
      const twin = el === root ? copy : allC[all.indexOf(el)];
      return { el, props: [...props], twin };
    }).filter((x) => x.twin);
    const work = document.createElement("canvas");
    work.width = fw; work.height = fh;
    const wg = work.getContext("2d");
    const ser = new XMLSerializer(), frames = new Map();
    for (let i = 0; i < uniq.length; i++) {
      if (signal?.aborted) throw new DOMException("cancelled", "AbortError");
      const t = uniq[i];
      for (const a of T.anims) { try { a.currentTime = t * 1000; } catch {  } }
      for (const { el, props, twin } of pairs) {
        const cs = doc.defaultView.getComputedStyle(el);
        for (const p of props) { const v = cs.getPropertyValue(p); if (v) twin.style.setProperty(p, v, "important"); }
      }
      const im = await img(new Blob([ser.serializeToString(copy)], { type: "image/svg+xml" }));
      wg.fillStyle = "#fff"; wg.fillRect(0, 0, fw, fh);
      wg.drawImage(im, 0, 0, fw, fh);
      frames.set(t, await new Promise((r) => work.toBlob(r, "image/jpeg", 0.92)));
      onProgress?.({ phase: "frames", k: i + 1, n: uniq.length });
    }
    const near = (t) => { let best = uniq[0]; for (const u of uniq) { if (u <= t + 1e-4) best = u; else break; } return best; };


    const cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const g = cv.getContext("2d");
    const C = captionCard(g, W, H, M);
    const caps = texts.map((t) => C.wrap(t));
    const R = recorder(cv, dest?.stream || null);
    const fx = Math.round((W - fw) / 2), fy = Math.round(M * 0.75 + (boxH - fh) / 2);
    const bitmaps = new Map();
    const want = async (t) => { if (!bitmaps.has(t)) bitmaps.set(t, createImageBitmap(frames.get(t))); return bitmaps.get(t); };
    for (const t of uniq.slice(0, 12)) want(t);
    let shown = null;
    const draw = async (vt) => {
      const s = segs.find((x) => vt < x.at + x.play + x.hold) || segs[N - 1];
      const dt = s.a + Math.min(s.play, Math.max(0, vt - s.at));
      const ft = near(dt);
      const bm = await want(ft);

      const j = uniq.indexOf(ft);
      for (const u of uniq.slice(j + 1, j + 12)) want(u);
      for (const [u, p] of bitmaps) if (u < ft - 1e-4) { bitmaps.delete(u); p.then((b) => b.close?.()); }
      g.globalAlpha = 1; g.fillStyle = "#fff"; g.fillRect(0, 0, W, H);
      g.drawImage(bm, fx, fy);
      C.card(caps[s.k] || [], s.k, Math.min(1, Math.max(0, (vt - s.at) / 0.35)));
      g.fillStyle = "#F6F1E1"; g.fillRect(0, H - 6, W, 6);
      g.fillStyle = "#FFD43B"; g.fillRect(0, H - 6, W * Math.min(1, vt / total), 6);
      shown = s.k;
    };
    await draw(0);
    if (actx) await actx.resume();
    R.rec.start(250);
    const t0 = performance.now();
    if (actx) {
      const base = actx.currentTime + 0.05;
      segs.forEach((s) => { const b = bufs[s.k]; if (!b) return; const n = actx.createBufferSource(); n.buffer = b; n.connect(dest); n.start(base + s.at); });
    }
    await new Promise((res, rej) => {
      let busy = false;
      const step = async () => {
        if (signal?.aborted) { rej(new DOMException("cancelled", "AbortError")); return; }
        const vt = (performance.now() - t0) / 1000;
        if (!busy) { busy = true; try { await draw(Math.min(vt, total - 0.001)); } finally { busy = false; } }
        onProgress?.({ phase: "record", t: Math.min(vt, total), total });
        if (vt >= total + 0.3) res(); else requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    }).finally(() => { if (R.rec.state !== "inactive") R.rec.stop(); });
    const out = await R.done();
    actx?.close();
    return { ...out, sound: !!actx, shownLast: shown };
  } finally {
    host.remove();
  }
}
