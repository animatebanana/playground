

import { Renderer, timeline, exportSVG, STYLES } from "./engine.js";

export async function renderFrames(D, state, { width = 1600, long = null, onProgress = null } = {}) {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-99999px;top:0;width:1200px;height:900px;visibility:hidden;pointer-events:none";
  document.body.appendChild(host);
  try {
    const svg = D.mount(host);
    svg.setAttribute("width", "1200"); svg.setAttribute("height", "900");
    const r = new Renderer(svg, D);
    r.setState(state);
    const [, , vw, vh] = D.viewBox;
    const sc = long ? long / Math.max(vw, vh) : width / vw;
    const W = Math.max(2, Math.round(vw * sc)), H = Math.max(2, Math.round(vh * sc));
    const out = [];
    for (let k = 0; k < r.tl.steps.length; k++) {
      const S = r.tl.steps[k];
      r.renderAt(S.start + Math.min(S.dur * 0.92, S.tr + 0.08));
      const clone = svg.cloneNode(true);
      clone.setAttribute("width", W); clone.setAttribute("height", H);
      clone.setAttribute("viewBox", D.viewBox.join(" "));
      out.push(await rasterize(new XMLSerializer().serializeToString(clone), W, H));
      onProgress?.(k + 1, r.tl.steps.length);
      await new Promise((res) => setTimeout(res, 0));
    }
    return out;
  } finally { host.remove(); }
}

async function rasterize(svgText, W, H, bg = "#FFFFFF") {
  const url = URL.createObjectURL(new Blob([svgText], { type: "image/svg+xml" }));
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const g = c.getContext("2d", { willReadFrequently: !bg });
    if (bg) { g.fillStyle = bg; g.fillRect(0, 0, W, H); }
    g.drawImage(img, 0, 0, W, H);
    return c;
  } finally { URL.revokeObjectURL(url); }
}

const toBlob = (c, type = "image/png", q) => new Promise((res) => c.toBlob(res, type, q));
const bytes = async (blob) => new Uint8Array(await blob.arrayBuffer());
const enc = (s) => new TextEncoder().encode(s);
const pad = (n) => String(n).padStart(2, "0");

export function scriptText(name, state) {
  const tl = timeline(state);
  const t = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
  return [`${name}`, `${state.steps.length} steps · ${t(tl.total)}`, ""]
    .concat(state.steps.map((s, k) => `Step ${k + 1} (${t(tl.steps[k].start)}–${t(tl.steps[k].end)}) · ${s.label || ""}\n${(s.narrative || "").trim()}\n`))
    .join("\n");
}

const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(u8) { let c = 0xFFFFFFFF; for (let i = 0; i < u8.length; i++) c = CRC[(c ^ u8[i]) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }

export function zip(files, type = "application/zip") {
  const parts = [], central = [];
  let offset = 0;
  const d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
    date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  for (const f of files) {
    const name = enc(f.name), data = f.data, crc = crc32(data);
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, time, true); h.setUint16(12, date, true); h.setUint32(14, crc, true);
    h.setUint32(18, data.length, true); h.setUint32(22, data.length, true); h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    parts.push(h, name, data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
    c.setUint16(12, time, true); c.setUint16(14, date, true); c.setUint32(16, crc, true); c.setUint32(20, data.length, true); c.setUint32(24, data.length, true);
    c.setUint16(28, name.length, true); c.setUint32(42, offset, true);
    central.push(c, name);
    offset += 30 + name.length + data.length;
  }
  const size = central.reduce((a, p) => a + p.byteLength, 0);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true);
  e.setUint32(12, size, true); e.setUint32(16, offset, true);
  return new Blob([...parts, ...central, e], { type });
}

export async function framesAndScript(name, D, state, opts = {}) {
  const frames = await renderFrames(D, state, { long: 2400, ...opts });
  const files = [];
  for (let k = 0; k < frames.length; k++) files.push({ name: `frames/step-${pad(k + 1)}.png`, data: await bytes(await toBlob(frames[k])) });
  files.push({ name: "script.txt", data: enc(scriptText(name, state)) });
  return zip(files);
}

export function svgBlob(D, state) { return new Blob([exportSVG(D, state)], { type: "image/svg+xml" }); }

const HTML_TEMPLATE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{{TITLE}}</title>
<!-- Made with AnimateBanana. Self-contained: frames, captions and controls are all in this file. -->
<style>
  :root { --ink:#1A1815; --paper:#FFFEF9; --banana:#FFD43B; --banana-deep:#F2B200; --banana-soft:#FFF2B8; --mute:#6b6558; }
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; }
  body { background: #fff; color: var(--ink); font-family: ui-sans-serif, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
         padding: 10px; display: flex; overflow: hidden; }
  .ab { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 8px; }
  .ab-stage { position: relative; flex: 1 1 auto; min-height: 0; background: #fff; border: 2px solid var(--ink); border-radius: 14px; overflow: hidden; }
  .ab-stage img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: contain; padding: 8px; opacity: 0; transition: opacity .12s linear; }
  .ab-stage img.on { opacity: 1; }
  .ab-bar { flex: none; --h: 36px; display: flex; align-items: center; gap: 10px; padding: 6px 10px; background: var(--paper);
            border: 2px solid var(--ink); border-radius: 26px; }
  .ab-bar > * { flex: 0 0 auto; height: var(--h); }
  .ab-btn { display: inline-flex; align-items: center; justify-content: center; gap: 8px; padding: 0 14px; font: 700 .7rem ui-monospace, Menlo, monospace;
            letter-spacing: .07em; text-transform: uppercase; color: var(--ink); background: #fff; border: 2px solid var(--ink); border-radius: 999px; cursor: pointer; }
  .ab-btn:hover { background: var(--banana-soft); }
  .ab-play { width: var(--h); padding: 0; border-radius: 50%; background: var(--ink); color: var(--paper); }
  .ab-play:hover { background: var(--ink); }
  .ab-play svg { width: 13px; height: 13px; fill: currentColor; }
  .ab .ic-play { display: none; margin-left: 2px; } .ab.paused .ic-play { display: block; } .ab.paused .ic-pause { display: none; }
  .ab-scrub { position: relative; flex: 1 1 160px !important; min-width: 100px; display: flex; align-items: center; }
  .ab-rail { position: absolute; inset-inline: 0; height: 9px; background: #fff; border: 1.5px solid var(--ink); border-radius: 999px; overflow: hidden; pointer-events: none; }
  .ab-rail i { display: block; width: 0; height: 100%; background: var(--banana); }
  .ab-seek { position: relative; width: 100%; height: var(--h); margin: 0; background: none; -webkit-appearance: none; appearance: none; cursor: pointer; }
  .ab-seek::-webkit-slider-runnable-track { height: var(--h); background: transparent; }
  .ab-seek::-moz-range-track { height: var(--h); background: transparent; }
  .ab-seek::-webkit-slider-thumb { -webkit-appearance: none; width: 18px; height: 18px; border-radius: 50%; border: 2.5px solid var(--ink); background: var(--banana); margin-top: 9px; }
  .ab-seek::-moz-range-thumb { width: 16px; height: 16px; border-radius: 50%; border: 2.5px solid var(--ink); background: var(--banana); }
  .ab-time { display: inline-flex; align-items: center; font: .72rem ui-monospace, Menlo, monospace; font-variant-numeric: tabular-nums; color: var(--mute); white-space: nowrap; }
  .ab-time b { color: var(--ink); }
  .ab-speed { display: inline-flex; background: #fff; border: 2px solid var(--ink); border-radius: 999px; overflow: hidden; }
  .ab-speed button { width: 32px; border: 0; background: #fff; font-size: 1rem; font-weight: 700; cursor: pointer; }
  .ab-speed button:hover { background: var(--banana-soft); }
  .ab-rate { display: grid; place-items: center; min-width: 52px; font: 700 .72rem ui-monospace, Menlo, monospace; border-inline: 2px solid var(--ink); }
  .ab-led { width: 11px; height: 11px; border-radius: 50%; border: 2px solid var(--ink); background: var(--banana); }
  .ab-cc[aria-pressed="false"] { color: var(--mute); } .ab-cc[aria-pressed="false"] .ab-led { background: #fff; }
  .ab-cap { flex: none; display: flex; align-items: center; min-height: 2.9em; max-height: 6.2em; overflow: auto; margin: 0; padding: 9px 14px;
            font-size: clamp(.9rem, .85rem + .3vw, 1.08rem); font-weight: 600; font-style: italic; line-height: 1.45;
            background: var(--banana-soft); border: 1.5px solid var(--banana); border-left: 5px solid var(--banana-deep); border-radius: 10px; }
  .ab.nocc .ab-cap { display: none; }
  @media (max-width: 640px) { .ab-bar { flex-wrap: wrap; border-radius: 18px; } .ab-scrub { order: 3; flex-basis: 100% !important; } }
</style>
</head>
<body>
<figure class="ab" style="margin:0" aria-label="{{TITLE}}">
  <div class="ab-stage" style="aspect-ratio:auto" data-w="{{W}}" data-h="{{H}}"></div>
  <div class="ab-bar">
    <button type="button" class="ab-btn ab-play" aria-label="Pause">
      <svg class="ic-play" viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 5.5l11 6.5-11 6.5z"/></svg>
      <svg class="ic-pause" viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 5.5h3.6v13H7.5zM12.9 5.5h3.6v13h-3.6z"/></svg>
    </button>
    <div class="ab-scrub"><span class="ab-rail" aria-hidden="true"><i></i></span>
      <input type="range" class="ab-seek" min="0" max="1000" value="0" step="1" aria-label="Scrub through the animation"></div>
    <span class="ab-time"><b>0:00</b>&nbsp;/&nbsp;<span class="ab-total">0:00</span></span>
    <div class="ab-speed" role="group" aria-label="Playback speed">
      <button type="button" class="ab-slower" aria-label="Slower">&#8722;</button><span class="ab-rate">1&#215;</span><button type="button" class="ab-faster" aria-label="Faster">+</button>
    </div>
    <button type="button" class="ab-btn ab-cc" aria-pressed="true"><span class="ab-led" aria-hidden="true"></span><span class="ab-word">Captions</span></button>
  </div>
  <figcaption class="ab-cap" aria-live="polite"></figcaption>
</figure>
<script>
(function () {
  var D = {{DATA}};
  var RATES = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];
  var fig = document.querySelector('.ab'), stage = document.querySelector('.ab-stage');
  var cap = document.querySelector('.ab-cap'), seek = document.querySelector('.ab-seek');
  var rail = document.querySelector('.ab-rail i'), now = document.querySelector('.ab-time b');
  var play = document.querySelector('.ab-play'), cc = document.querySelector('.ab-cc');
  var rateEl = document.querySelector('.ab-rate');
  var starts = [], total = 0;
  D.holds.forEach(function (h, i) { starts.push(total); total += Math.max(0.2, h || 1.5); });
  for (var i = D.holds.length; i < D.frames.length; i++) { starts.push(total); total += 1.5; }
  var imgs = D.frames.map(function (src, i) { var im = new Image(); im.src = src; im.alt = 'Step ' + (i + 1); stage.appendChild(im); return im; });
  document.querySelector('.ab-total').textContent = clip(total);
  var t = 0, rate = 2, playing = true, last = performance.now(), shown = -1, said = null;
  function clip(s) { s = Math.max(0, s); return Math.floor(s / 60) + ':' + ('0' + Math.floor(s % 60)).slice(-2); }
  function frameAt(x) { var k = 0; while (k + 1 < starts.length && starts[k + 1] <= x) k++; return k; }
  function draw() {
    var k = frameAt(t);
    if (k !== shown) { if (imgs[shown]) imgs[shown].classList.remove('on'); imgs[k].classList.add('on'); shown = k; }
    var c = null;
    for (var j = 0; j < D.cues.length; j++) if (t >= D.cues[j].start && t < D.cues[j].end) { c = D.cues[j]; break; }
    var text = c ? c.text : '';
    if (text !== said) { cap.textContent = text; said = text; }
    seek.value = Math.round(1000 * t / total); rail.style.width = (100 * t / total) + '%'; now.textContent = clip(t);
  }
  function loop(ts) {
    var dt = Math.min(0.25, (ts - last) / 1000); last = ts;
    if (playing) { t += dt * RATES[rate]; if (t >= total) t = 0; }
    draw(); requestAnimationFrame(loop);
  }
  function setPlaying(p) { playing = p; fig.classList.toggle('paused', !p); play.setAttribute('aria-label', p ? 'Pause' : 'Play'); }
  play.onclick = function () { setPlaying(!playing); };
  seek.oninput = function () { t = total * seek.value / 1000; draw(); };
  function setRate(r) { rate = Math.max(0, Math.min(RATES.length - 1, r)); rateEl.textContent = RATES[rate] + '×'; }
  document.querySelector('.ab-slower').onclick = function () { setRate(rate - 1); };
  document.querySelector('.ab-faster').onclick = function () { setRate(rate + 1); };
  cc.onclick = function () { var on = cc.getAttribute('aria-pressed') !== 'true'; cc.setAttribute('aria-pressed', on); fig.classList.toggle('nocc', !on); };
  document.addEventListener('keydown', function (e) {
    if (e.key === ' ') { e.preventDefault(); setPlaying(!playing); }
    else if (e.key === 'ArrowRight') { var k = Math.min(starts.length - 1, frameAt(t) + 1); t = starts[k] + 0.001; draw(); }
    else if (e.key === 'ArrowLeft') { var k2 = Math.max(0, frameAt(t) - (t - starts[frameAt(t)] < 0.4 ? 1 : 0)); t = starts[k2] + 0.001; draw(); }
  });
  setRate(rate); draw(); requestAnimationFrame(loop);
})();
</script>
</body>
</html>
`;

export async function html(name, D, state, opts = {}) {
  const frames = await renderFrames(D, state, { long: 1600, ...opts });
  const tl = timeline(state);
  const data = {
    frames: frames.map((c) => c.toDataURL("image/jpeg", 0.88)),
    holds: tl.steps.map((s) => +s.dur.toFixed(3)),
    cues: tl.steps.map((s, k) => ({ start: +s.start.toFixed(3), end: +s.end.toFixed(3), text: (state.steps[k]?.narrative || "").trim() })),
  };
  const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const page = HTML_TEMPLATE.replaceAll("{{TITLE}}", esc(name || "AnimateBanana animation"))
    .replace("{{W}}", String(frames[0]?.width || 0)).replace("{{H}}", String(frames[0]?.height || 0))
    .replace("{{DATA}}", JSON.stringify(data).replace(/<\//g, "<\\/"));
  return new Blob([page], { type: "text/html" });
}

export function captionCard(g, W, H, M) {
  const FONT = "600 34px Inter, 'Segoe UI', Arial, sans-serif";
  const wrap = (text, max = W - 2 * M - 260) => {
    g.font = FONT;
    const words = String(text || "").split(/\s+/).filter(Boolean), lines = [];
    let line = "";
    for (const w of words) { const t = line ? `${line} ${w}` : w; if (g.measureText(t).width > max && line) { lines.push(line); line = w; } else line = t; }
    if (line) lines.push(line);
    if (lines.length > 3) { lines.length = 3; lines[2] = lines[2].replace(/\s*\S*$/, "") + " …"; }
    return lines;
  };
  const round = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
  const card = (lines, k, alpha = 1) => {
    if (!lines.length) return;
    g.font = FONT;
    const tw = Math.max(...lines.map((l) => g.measureText(l).width));
    const lh = 46, cw = Math.min(W - 2 * M, tw + 150), ch = lines.length * lh + 40;
    const cx = Math.round((W - cw) / 2), cy = Math.round(H - M * 0.7 - ch);
    g.globalAlpha = alpha;
    g.fillStyle = "rgba(26,24,21,0.18)"; round(cx + 6, cy + 6, cw, ch, 22); g.fill();
    g.fillStyle = "#FFF6CF"; round(cx, cy, cw, ch, 22); g.fill();
    g.lineWidth = 3; g.strokeStyle = "#1A1815"; round(cx, cy, cw, ch, 22); g.stroke();
    g.fillStyle = "#1A1815"; g.beginPath(); g.arc(cx + 46, cy + ch / 2, 24, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#FFD43B"; g.font = "700 22px 'JetBrains Mono', Consolas, monospace"; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(String(k + 1), cx + 46, cy + ch / 2 + 1);
    g.fillStyle = "#1A1815"; g.font = FONT; g.textAlign = "left";
    lines.forEach((l, i) => g.fillText(l, cx + 92, cy + 20 + lh / 2 + i * lh));
    g.globalAlpha = 1;
  };
  return { wrap, card };
}

export function recorder(cv, audio = null) {
  const withSound = !!audio;
  const types = withSound
    ? ["video/mp4;codecs=avc1,mp4a.40.2", "video/mp4", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm"]
    : ["video/mp4;codecs=avc1", "video/mp4", "video/webm;codecs=vp9", "video/webm"];
  const mime = types.find((t) => window.MediaRecorder?.isTypeSupported?.(t));
  if (!mime) throw new Error("this browser can't record video");
  const stream = cv.captureStream(30);
  if (audio) for (const tr of audio.getAudioTracks()) stream.addTrack(tr);
  const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000, ...(withSound ? { audioBitsPerSecond: 160_000 } : {}) });
  const chunks = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise((res) => { rec.onstop = res; });
  return { rec, mime, done: async () => { if (rec.state !== "inactive") rec.stop(); await stopped;
    return { blob: new Blob(chunks, { type: mime.split(";")[0] }), ext: mime.includes("mp4") ? "mp4" : "webm" }; } };
}

export async function video(D, state, { onProgress = null, signal = null } = {}) {
  const W = 1920, H = 1080, CAP = 210, M = 48;
  const boxW = W - 2 * M, boxH = H - CAP - M;
  const [, , vw, vh] = D.viewBox;
  const long = Math.round(Math.max(vw, vh) * Math.min(boxW / vw, boxH / vh));
  const frames = await renderFrames(D, state, { long, onProgress: (k, n) => onProgress?.({ phase: "frames", k, n }) });
  const tl = timeline(state), n = tl.steps.length;
  const cv = document.createElement("canvas");
  cv.width = W; cv.height = H;
  const g = cv.getContext("2d");
  const R = recorder(cv), rec = R.rec;
  const C = captionCard(g, W, H, M);
  const fw = frames[0]?.width || boxW, fh = frames[0]?.height || boxH;
  const fx = Math.round((W - fw) / 2), fy = Math.round(M * 0.75 + (boxH - fh) / 2);
  const caps = state.steps.map((s) => C.wrap(s.narrative));
  const draw = (t) => {
    let k = tl.steps.findIndex((s) => t < s.end); if (k < 0) k = n - 1;
    const S = tl.steps[k], a = S.tr ? Math.min(1, Math.max(0, (t - S.start) / S.tr)) : 1;
    g.globalAlpha = 1; g.fillStyle = "#FFFFFF"; g.fillRect(0, 0, W, H);
    if (k > 0) g.drawImage(frames[k - 1], fx, fy);
    g.globalAlpha = a; g.drawImage(frames[k], fx, fy); g.globalAlpha = 1;

    C.card(caps[k] || [], k, Math.min(1, Math.max(0, (t - S.start) / 0.35)));

    g.fillStyle = "#F6F1E1"; g.fillRect(0, H - 6, W, 6);
    g.fillStyle = "#FFD43B"; g.fillRect(0, H - 6, W * Math.min(1, t / tl.total), 6);
  };
  draw(0);
  rec.start(250);
  const t0 = performance.now();
  await new Promise((res, rej) => {
    const step = () => {
      if (signal?.aborted) { rej(new DOMException("cancelled", "AbortError")); return; }
      const t = (performance.now() - t0) / 1000;
      draw(Math.min(t, tl.total - 0.001));
      onProgress?.({ phase: "record", t: Math.min(t, tl.total), total: tl.total });
      if (t >= tl.total + 0.3) res(); else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }).finally(() => { if (rec.state !== "inactive") rec.stop(); });
  return R.done();
}

const X = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const NS = 'xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const GRP = '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
const REL = (items) => `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${items.map(([id, type, target]) =>
  `<Relationship Id="${id}" Type="${type.startsWith("http") ? type : `http://schemas.openxmlformats.org/officeDocument/2006/relationships/${type}`}" Target="${target}"/>`).join("")}</Relationships>`;
const MEDIA_REL = "http://schemas.microsoft.com/office/2007/relationships/media";
const THEME = `${HEAD}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="AnimateBanana"><a:themeElements>
<a:clrScheme name="AnimateBanana"><a:dk1><a:srgbClr val="1A1815"/></a:dk1><a:lt1><a:srgbClr val="FFFFFF"/></a:lt1><a:dk2><a:srgbClr val="3B3730"/></a:dk2><a:lt2><a:srgbClr val="FFFEF9"/></a:lt2>
<a:accent1><a:srgbClr val="FFD43B"/></a:accent1><a:accent2><a:srgbClr val="F2B200"/></a:accent2><a:accent3><a:srgbClr val="4A7FC1"/></a:accent3><a:accent4><a:srgbClr val="2F6B4E"/></a:accent4><a:accent5><a:srgbClr val="8A3F55"/></a:accent5><a:accent6><a:srgbClr val="E07A00"/></a:accent6>
<a:hlink><a:srgbClr val="2F5A70"/></a:hlink><a:folHlink><a:srgbClr val="8A3F55"/></a:folHlink></a:clrScheme>
<a:fontScheme name="AnimateBanana"><a:majorFont><a:latin typeface="Georgia"/><a:ea typeface=""/><a:cs typeface=""/></a:majorFont><a:minorFont><a:latin typeface="Calibri"/><a:ea typeface=""/><a:cs typeface=""/></a:minorFont></a:fontScheme>
<a:fmtScheme name="AnimateBanana"><a:fillStyleLst>${'<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'.repeat(3)}</a:fillStyleLst>
<a:lnStyleLst>${'<a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill></a:ln>'.repeat(3)}</a:lnStyleLst>
<a:effectStyleLst>${"<a:effectStyle><a:effectLst/></a:effectStyle>".repeat(3)}</a:effectStyleLst>
<a:bgFillStyleLst>${'<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>'.repeat(3)}</a:bgFillStyleLst></a:fmtScheme>
</a:themeElements><a:objectDefaults/><a:extraClrSchemeLst/></a:theme>`;

const pic = (id, name, descr, rid, [x, y, w, h], fx = "") => `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="${X(name)}" descr="${X(descr)}"/><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr/></p:nvPicPr>
<p:blipFill><a:blip r:embed="${rid}">${fx}</a:blip><a:stretch><a:fillRect/></a:stretch></p:blipFill>
<p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>\n`;

async function pptxPackage(name, SW, SH, slides) {
  const files = [], n = slides.length;
  const ct = [`<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>`,
    `<Default Extension="xml" ContentType="application/xml"/>`, `<Default Extension="png" ContentType="image/png"/>`, `<Default Extension="wav" ContentType="audio/wav"/>`,
    `<Override PartName="/ppt/presentation.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.presentation.main+xml"/>`,
    `<Override PartName="/ppt/slideMasters/slideMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideMaster+xml"/>`,
    `<Override PartName="/ppt/slideLayouts/slideLayout1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slideLayout+xml"/>`,
    `<Override PartName="/ppt/notesMasters/notesMaster1.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesMaster+xml"/>`,
    `<Override PartName="/ppt/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>`,
    `<Override PartName="/ppt/theme/theme2.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>`,
    `<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>`];
  for (let k = 1; k <= n; k++) ct.push(`<Override PartName="/ppt/slides/slide${k}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.slide+xml"/>`,
    `<Override PartName="/ppt/notesSlides/notesSlide${k}.xml" ContentType="application/vnd.openxmlformats-officedocument.presentationml.notesSlide+xml"/>`);
  files.push({ name: "[Content_Types].xml", data: enc(`${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">${ct.join("")}</Types>`) });
  files.push({ name: "_rels/.rels", data: enc(`${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="ppt/presentation.xml"/>
<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>`) });
  files.push({ name: "docProps/core.xml", data: enc(`${HEAD}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${X(name)}</dc:title><dc:creator>AnimateBanana Studio</dc:creator></cp:coreProperties>`) });
  files.push({ name: "ppt/presentation.xml", data: enc(`${HEAD}<p:presentation ${NS} saveSubsetFonts="1"><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rId1"/></p:sldMasterIdLst>
<p:notesMasterIdLst><p:notesMasterId r:id="rId2"/></p:notesMasterIdLst>
<p:sldIdLst>${slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 4}"/>`).join("")}</p:sldIdLst>
<p:sldSz cx="${SW}" cy="${SH}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`) });
  files.push({ name: "ppt/_rels/presentation.xml.rels", data: enc(REL([["rId1", "slideMaster", "slideMasters/slideMaster1.xml"], ["rId2", "notesMaster", "notesMasters/notesMaster1.xml"],
    ["rId3", "theme", "theme/theme1.xml"], ...slides.map((_, i) => [`rId${i + 4}`, "slide", `slides/slide${i + 1}.xml`])])) });
  files.push({ name: "ppt/theme/theme1.xml", data: enc(THEME) });
  files.push({ name: "ppt/theme/theme2.xml", data: enc(THEME) });
  const CLR = '<p:clrMap bg1="lt1" tx1="dk1" bg2="lt2" tx2="dk2" accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" hlink="hlink" folHlink="folHlink"/>';
  files.push({ name: "ppt/slideMasters/slideMaster1.xml", data: enc(`${HEAD}<p:sldMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${GRP}</p:spTree></p:cSld>${CLR}
<p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst>
<p:txStyles><p:titleStyle><a:lvl1pPr><a:defRPr sz="3200"/></a:lvl1pPr></p:titleStyle><p:bodyStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:bodyStyle><p:otherStyle><a:lvl1pPr><a:defRPr sz="1800"/></a:lvl1pPr></p:otherStyle></p:txStyles></p:sldMaster>`) });
  files.push({ name: "ppt/slideMasters/_rels/slideMaster1.xml.rels", data: enc(REL([["rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"], ["rId2", "theme", "../theme/theme1.xml"]])) });
  files.push({ name: "ppt/slideLayouts/slideLayout1.xml", data: enc(`${HEAD}<p:sldLayout ${NS} type="blank" preserve="1"><p:cSld name="Blank"><p:spTree>${GRP}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`) });
  files.push({ name: "ppt/slideLayouts/_rels/slideLayout1.xml.rels", data: enc(REL([["rId1", "slideMaster", "../slideMasters/slideMaster1.xml"]])) });

  files.push({ name: "ppt/notesMasters/notesMaster1.xml", data: enc(`${HEAD}<p:notesMaster ${NS}><p:cSld><p:bg><p:bgRef idx="1001"><a:schemeClr val="bg1"/></p:bgRef></p:bg><p:spTree>${GRP}
<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg" idx="2"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="1143000"/><a:ext cx="5486400" cy="3086100"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln w="12700"><a:solidFill><a:prstClr val="black"/></a:solidFill></a:ln></p:spPr></p:sp>
<p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" sz="quarter" idx="3"/></p:nvPr></p:nvSpPr><p:spPr><a:xfrm><a:off x="685800" y="4400550"/><a:ext cx="5486400" cy="3600450"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr><p:txBody><a:bodyPr vert="horz" lIns="91440" tIns="45720" rIns="91440" bIns="45720" rtlCol="0"/><a:lstStyle/><a:p><a:pPr lvl="0"/><a:r><a:rPr lang="en-US"/><a:t>Click to edit Master text styles</a:t></a:r></a:p></p:txBody></p:sp>
</p:spTree></p:cSld>${CLR}<p:notesStyle><a:lvl1pPr marL="0" algn="l" defTabSz="914400" rtl="0" eaLnBrk="1" latinLnBrk="0" hangingPunct="1"><a:defRPr sz="1200" kern="1200"><a:solidFill><a:schemeClr val="tx1"/></a:solidFill><a:latin typeface="+mn-lt"/><a:ea typeface="+mn-ea"/><a:cs typeface="+mn-cs"/></a:defRPr></a:lvl1pPr></p:notesStyle></p:notesMaster>`) });
  files.push({ name: "ppt/notesMasters/_rels/notesMaster1.xml.rels", data: enc(REL([["rId1", "theme", "../theme/theme2.xml"]])) });
  for (let i = 0; i < n; i++) {
    const s = slides[i], k = i + 1;
    files.push({ name: `ppt/slides/slide${k}.xml`, data: enc(`${HEAD}<p:sld ${NS}><p:cSld><p:spTree>${GRP}
${s.tree}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${s.transition || ""}${s.timing || ""}</p:sld>`) });
    files.push({ name: `ppt/slides/_rels/slide${k}.xml.rels`, data: enc(REL([["rId1", "slideLayout", "../slideLayouts/slideLayout1.xml"],
      ["rId2", "notesSlide", `../notesSlides/notesSlide${k}.xml`], ...s.media.flatMap((m) => (m.rels || [[m.rid, "image"]]).map(([rid, type]) => [rid, type, `../media/${m.file}`]))])) });
    const paras = (s.notes.length ? s.notes : [""]).map((t) => `<a:p><a:r><a:rPr lang="en-US" dirty="0"/><a:t>${X(t)}</a:t></a:r></a:p>`).join("");
    files.push({ name: `ppt/notesSlides/notesSlide${k}.xml`, data: enc(`${HEAD}<p:notes ${NS}><p:cSld><p:spTree>${GRP}
<p:sp><p:nvSpPr><p:cNvPr id="2" name="Slide Image Placeholder 1"/><p:cNvSpPr><a:spLocks noGrp="1" noRot="1" noChangeAspect="1"/></p:cNvSpPr><p:nvPr><p:ph type="sldImg"/></p:nvPr></p:nvSpPr><p:spPr/></p:sp>
<p:sp><p:nvSpPr><p:cNvPr id="3" name="Notes Placeholder 2"/><p:cNvSpPr><a:spLocks noGrp="1"/></p:cNvSpPr><p:nvPr><p:ph type="body" idx="1"/></p:nvPr></p:nvSpPr><p:spPr/>
<p:txBody><a:bodyPr/><a:lstStyle/>${paras}</p:txBody></p:sp>
</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:notes>`) });
    files.push({ name: `ppt/notesSlides/_rels/notesSlide${k}.xml.rels`, data: enc(REL([["rId1", "notesMaster", "../notesMasters/notesMaster1.xml"], ["rId2", "slide", `../slides/slide${k}.xml`]])) });
    for (const m of s.media) files.push({ name: `ppt/media/${m.file}`, data: m.data || await bytes(await toBlob(m.canvas)) });
  }
  return zip(files, "application/vnd.openxmlformats-officedocument.presentationml.presentation");
}

const clock = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;

export async function pptxSteps(name, D, state, opts = {}) {
  const frames = await renderFrames(D, state, { long: 2400, ...opts });
  const tl = timeline(state);
  const fw = frames[0]?.width || 16, fh = frames[0]?.height || 9;
  const SW = 12192000, SH = Math.max(914400, Math.round((SW * fh) / fw));
  const slides = frames.map((c, k) => ({
    tree: pic(2, `Step ${k + 1}`, "", "rId3", [0, 0, SW, SH]),
    transition: `<p:transition advTm="${Math.max(100, Math.round(tl.steps[k].dur * 1000))}"/>`,
    notes: [(state.steps[k]?.narrative || "").trim()],
    media: [{ rid: "rId3", file: `step${k + 1}.png`, canvas: c }],
  }));
  return pptxPackage(name, SW, SH, slides);
}

const PPT_GHOST = 0.3;

async function pptLayers(D, state, { long = 2400, onProgress = null } = {}) {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-99999px;top:0;width:1200px;height:900px;visibility:hidden;pointer-events:none";
  document.body.appendChild(host);
  try {
    const svg = D.mount(host);
    svg.setAttribute("width", "1200"); svg.setAttribute("height", "900");
    const r = new Renderer(svg, D);
    r.setState(state);
    r.renderStoryboard(-1);
    const [, , vw, vh] = D.viewBox;
    const sc = long / Math.max(vw, vh);
    const W = Math.max(2, Math.round(vw * sc)), H = Math.max(2, Math.round(vh * sc));

    const owner = new Map();
    for (const [id, cs] of r.carriers) for (const el of cs) owner.set(el, id);
    for (const el of r.rest) owner.set(el, null);
    const units = [...owner.keys()].sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    const runs = [];
    units.forEach((el, i) => {
      el.setAttribute("data-ab-u", String(i));
      const id = owner.get(el), last = runs[runs.length - 1];
      if (last && last.id === id) last.units.add(String(i)); else runs.push({ id, units: new Set([String(i)]) });
    });
    const layers = [];
    for (let i = 0; i < runs.length; i++) {
      const clone = svg.cloneNode(true);
      clone.querySelectorAll(".ab-ui").forEach((e) => e.remove());
      clone.querySelectorAll("[data-ab-u]").forEach((e) => { if (!runs[i].units.has(e.getAttribute("data-ab-u"))) e.remove(); });
      clone.setAttribute("width", W); clone.setAttribute("height", H);
      clone.setAttribute("viewBox", D.viewBox.join(" "));
      const c = await rasterize(new XMLSerializer().serializeToString(clone), W, H, null);
      const b = paintedBox(c);
      if (b) layers.push({ id: runs[i].id, canvas: cropCanvas(c, b), box: { x: b.x / W, y: b.y / H, w: b.w / W, h: b.h / H } });
      onProgress?.(i + 1, runs.length);
      await new Promise((res) => setTimeout(res, 0));
    }
    return { layers, r };
  } finally { host.remove(); }
}

function paintedBox(c) {
  const W = c.width, H = c.height, d = c.getContext("2d").getImageData(0, 0, W, H).data;
  let x0 = W, y0 = -1, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) {
    let i = y * W * 4 + 3, a = -1, b = -1;
    for (let x = 0; x < W; x++, i += 4) if (d[i] > 3) { if (a < 0) a = x; b = x; }
    if (a < 0) continue;
    if (y0 < 0) y0 = y;
    y1 = y; x0 = Math.min(x0, a); x1 = Math.max(x1, b);
  }
  if (y0 < 0) return null;
  x0 = Math.max(0, x0 - 2); y0 = Math.max(0, y0 - 2); x1 = Math.min(W - 1, x1 + 2); y1 = Math.min(H - 1, y1 + 2);
  return { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 };
}

function cropCanvas(c, b) {
  const o = Object.assign(document.createElement("canvas"), { width: b.w, height: b.h });
  o.getContext("2d").drawImage(c, b.x, b.y, b.w, b.h, 0, 0, b.w, b.h);
  return o;
}

function pptTiming(events, tl, advance, builds, audios = [], replays = []) {
  if (!events.length) return "";
  let id = 2;
  const nid = () => ++id;
  const ms = (s) => Math.max(0, Math.round(s * 1000));
  const num = (v) => (+v.toFixed(5)).toString();
  const tgt = (s) => `<p:tgtEl><p:spTgt spid="${s}"/></p:tgtEl>`;
  const vis = (s, delay, val) => `<p:set><p:cBhvr><p:cTn id="${nid()}" dur="1" fill="hold"><p:stCondLst><p:cond delay="${delay}"/></p:stCondLst></p:cTn>${tgt(s)}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="${val}"/></p:to></p:set>`;
  const effect = (e, delay, nodeType) => {
    const me = nid(), d = ms(e.dur);
    let preset, extra = "", body;
    if (e.cls === "entr") {
      preset = d ? 10 : 1;
      body = vis(e.spid, 0, "visible") + (d ? `<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="${nid()}" dur="${d}"/>${tgt(e.spid)}</p:cBhvr></p:animEffect>` : "");
    } else if (e.cls === "exit") {
      preset = d ? 10 : 1;
      body = d ? `<p:animEffect transition="out" filter="fade"><p:cBhvr><p:cTn id="${nid()}" dur="${d}"/>${tgt(e.spid)}</p:cBhvr></p:animEffect>${vis(e.spid, d - 1, "hidden")}`
        : vis(e.spid, 0, "hidden");
    } else if (e.cls === "path") {
      preset = 0; extra = ' accel="50000" decel="50000"';
      body = `<p:animMotion origin="layout" path="M ${num(e.dx)} ${num(e.dy)} L 0 0 E" pathEditMode="relative" ptsTypes="AA"><p:cBhvr><p:cTn id="${nid()}" dur="${d}" fill="hold"/>${tgt(e.spid)}<p:attrNameLst><p:attrName>ppt_x</p:attrName><p:attrName>ppt_y</p:attrName></p:attrNameLst></p:cBhvr></p:animMotion>`;
    } else if (e.cls === "mediacall") {
      const stop = e.cmd === "stop";
      preset = stop ? 3 : 1;
      body = `<p:cmd type="call" cmd="${stop ? "stop" : "playFrom(0.0)"}"><p:cBhvr><p:cTn id="${nid()}" dur="${stop ? 1 : Math.max(1, d)}" fill="hold"/>${tgt(e.spid)}</p:cBhvr></p:cmd>`;
    } else {
      preset = 6; extra = ' accel="50000" decel="50000"';
      body = `<p:animScale><p:cBhvr><p:cTn id="${nid()}" dur="${d}" fill="hold"/>${tgt(e.spid)}</p:cBhvr><p:from x="${Math.round(e.sx * 100000)}" y="${Math.round(e.sy * 100000)}"/><p:to x="100000" y="100000"/></p:animScale>`;
    }
    return `<p:par><p:cTn id="${me}" presetID="${preset}" presetClass="${e.cls}" presetSubtype="0"${extra} fill="hold" grpId="0" nodeType="${nodeType}"><p:stCondLst><p:cond delay="${delay}"/></p:stCondLst><p:childTnLst>${body}</p:childTnLst></p:cTn></p:par>`;
  };
  const sub = (delay, inner) => { const me = nid(); return `<p:par><p:cTn id="${me}" fill="hold"><p:stCondLst><p:cond delay="${delay}"/></p:stCondLst><p:childTnLst>${inner()}</p:childTnLst></p:cTn></p:par>`; };
  const click = (auto, inner) => {
    const me = nid();
    const cond = auto ? `<p:cond delay="indefinite"/><p:cond evt="onBegin" delay="0"><p:tn val="2"/></p:cond>` : `<p:cond delay="indefinite"/>`;
    return `<p:par><p:cTn id="${me}" fill="hold"><p:stCondLst>${cond}</p:stCondLst><p:childTnLst>${inner()}</p:childTnLst></p:cTn></p:par>`;
  };

  const byStep = new Map();
  for (const e of events) { if (!byStep.has(e.k)) byStep.set(e.k, []); byStep.get(e.k).push(e); }
  const ks = [...byStep.keys()].sort((a, b) => a - b);
  for (const k of ks) byStep.get(k).sort((a, b) => a.t - b.t);
  let clicks = "";
  if (advance === "click") {
    for (const [i, k] of ks.entries()) {
      const es = byStep.get(k), t0 = ms(tl.steps[k].start);
      const auto = i === 0 && Math.min(...es.map((e) => ms(e.t))) < 50;
      const first = auto ? "withEffect" : "clickEffect";
      clicks += click(auto, () => sub(0, () => es.map((e, j) => effect(e, Math.max(0, ms(e.t) - t0), j ? "withEffect" : first)).join("")));
    }
  } else {

    clicks = click(true, () => {
      let out = "", prevEnd = 0;
      for (const [i, k] of ks.entries()) {
        const es = byStep.get(k);
        const start = Math.min(prevEnd, ...es.map((e) => ms(e.t)));
        out += sub(start, () => es.map((e, j) => effect(e, ms(e.t) - start, j === 0 && i > 0 ? "afterEffect" : "withEffect")).join(""));
        prevEnd = Math.max(prevEnd, ...es.map((e) => ms(e.t) + ms(e.dur)));
      }
      return out;
    });
  }

  const trig = replays.map(({ btn, others, dur }) => {
    const effects = [{ spid: btn, cls: "mediacall", cmd: "play", dur }, ...others.map((o) => ({ spid: o, cls: "mediacall", cmd: "stop", dur: 0 }))];
    const on = `<p:cond evt="onClick" delay="0">${tgt(btn)}</p:cond>`;
    const me = nid();
    return `<p:seq concurrent="1" nextAc="seek"><p:cTn id="${me}" restart="whenNotActive" fill="hold" evtFilter="cancelBubble" nodeType="interactiveSeq"><p:stCondLst>${on}</p:stCondLst><p:endSync evt="end" delay="0"><p:rtn val="all"/></p:endSync><p:childTnLst>${click(false, () => sub(0, () => effects.map((e, j) => effect(e, 0, j ? "withEffect" : "clickEffect")).join("")))}</p:childTnLst></p:cTn><p:nextCondLst>${on}</p:nextCondLst></p:seq>`;
  }).join("");

  const media = audios.map((s) => `<p:audio><p:cMediaNode vol="80000"><p:cTn id="${nid()}" fill="hold"><p:stCondLst><p:cond delay="indefinite"/></p:stCondLst><p:endCondLst><p:cond evt="onStopAudio" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:endCondLst></p:cTn>${tgt(s)}</p:cMediaNode></p:audio>`).join("");
  return `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst><p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${clicks}</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq>${trig}${media}</p:childTnLst></p:cTn></p:par></p:tnLst>${builds.length ? `<p:bldLst>${builds.map((s) => `<p:bldP spid="${s}" grpId="0" animBg="1"/>`).join("")}</p:bldLst>` : ""}</p:timing>`;
}

export async function pptx(name, D, state, { advance = "click", onProgress = null, audio = null } = {}) {
  if (!D.bbox.size) D.measureOffscreen();
  const { layers, r } = await pptLayers(D, state, { onProgress });
  const tl = r.tl, style = state.style;
  const [vx, vy, vw, vh] = D.viewBox;
  const SW = 12192000, SH = Math.max(914400, Math.round((SW * vh) / vw));
  const emu = (b) => [Math.round(b.x * SW), Math.round(b.y * SH), Math.max(1, Math.round(b.w * SW)), Math.max(1, Math.round(b.h * SH))];
  const alpha = (a) => (a < 0.999 ? `<a:alphaModFix amt="${Math.round(a * 100000)}"/>` : "");
  const media = [], tree = [], events = [], builds = [], parts = new Map();
  let spid = 1, statics = 0;
  layers.forEach((L, i) => {
    const rid = `rId${i + 3}`, box = emu(L.box);
    media.push({ rid, file: `layer${i + 1}.png`, canvas: L.canvas });
    if (L.id == null) { tree.push(pic(++spid, `Static ${++statics}`, "Not animated", rid, box)); return; }
    const f = r.first.get(L.id), S = tl.steps[f], P = r.props(L.id), on = P.opacity ?? 1;
    const part = (parts.get(L.id) || 0) + 1;
    parts.set(L.id, part);

    const nm = `S${f + 1} · ${L.id}${part > 1 ? ` (part ${part})` : ""}`, descr = `${D.name(L.id)} (${L.id})`;
    if (style === "progressive_reveal" || style === "colour_pop") {
      const t = S.start + (P.entry ?? 0), dur = P.dur ?? S.tr;
      if (style === "colour_pop") {
        const g = ++spid;
        tree.push(pic(g, `${nm} · grey`, descr, rid, box, `<a:grayscl/>${alpha(0.4 * on)}`));
        events.push({ k: f, t, spid: g, cls: "exit", dur });
      }
      const c = ++spid;
      tree.push(pic(c, nm, descr, rid, box, alpha(on)));
      events.push({ k: f, t, spid: c, cls: "entr", dur });
    } else if (style === "alpha_masking") {
      tree.push(pic(++spid, `${nm} · masked`, descr, rid, box, alpha(PPT_GHOST)));
      const lit = (k) => !!r.lit[k]?.has(L.id), mine = [];
      const c = spid + 1;
      for (let k = 0; k < tl.steps.length; k++) {
        const C = tl.steps[k], dur = P.dur ?? C.tr;
        if (lit(k) && (k === 0 || !lit(k - 1))) mine.push({ k, t: C.start + (P.entry ?? 0), spid: c, cls: "entr", dur: k === 0 && !P.entry ? 0 : dur });
        else if (!lit(k) && k > 0 && lit(k - 1)) mine.push({ k, t: C.start, spid: c, cls: "exit", dur });
      }
      if (mine.length) { tree.push(pic(++spid, nm, descr, rid, box, alpha(on))); events.push(...mine); }
    } else tree.push(pic(++spid, nm, descr, rid, box));
  });
  if (style === "hopping_bounding_box" || style === "sliding_bounding_box") {
    const boxes = tl.steps.map((_, k) => r.boxFor(k));
    const lw = Math.max(9525, Math.round((4 * SW) / vw));
    tl.steps.forEach((C, k) => {
      const b = boxes[k];
      if (!b) return;
      const id = ++spid, [x, y, w, h] = emu({ x: (b.x - vx) / vw, y: (b.y - vy) / vh, w: b.w / vw, h: b.h / vh });
      const adj = Math.min(50000, Math.round((6 / Math.max(1, Math.min(b.w, b.h))) * 100000));
      tree.push(`<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Focus box · S${k + 1}"/><p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr><a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="roundRect"><a:avLst><a:gd name="adj" fmla="val ${adj}"/></a:avLst></a:prstGeom><a:noFill/><a:ln w="${lw}"><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill><a:prstDash val="dash"/></a:ln></p:spPr></p:sp>\n`);
      builds.push(id);
      events.push({ k, t: C.start, spid: id, cls: "entr", dur: 0 });
      const a = style === "sliding_bounding_box" && k > 0 ? boxes[k - 1] : null;
      if (a) {
        const dur = Math.max(C.tr, 0.5);
        events.push({ k, t: C.start, spid: id, cls: "path", dur, dx: (a.x + a.w / 2 - (b.x + b.w / 2)) / vw, dy: (a.y + a.h / 2 - (b.y + b.h / 2)) / vh });
        events.push({ k, t: C.start, spid: id, cls: "emph", dur, sx: a.w / Math.max(1e-6, b.w), sy: a.h / Math.max(1e-6, b.h) });
      }
      if (k + 1 < tl.steps.length) events.push({ k: k + 1, t: tl.steps[k + 1].start, spid: id, cls: "exit", dur: 0 });
    });
  }

  const audios = [], replays = [];
  if (audio?.some(Boolean)) {
    const icon = speakerIcon(), iconRid = `rId${media.length + 3}`;
    media.push({ rid: iconRid, file: "narration-icon.png", canvas: icon });
    let rid = media.length + 3;
    tl.steps.forEach((C, k) => {
      const a = audio[k];
      if (!a?.data?.length) return;
      const id = ++spid, rMedia = `rId${rid++}`, rAudio = `rId${rid++}`, size = Math.round(Math.min(SW, SH) * 0.06), pad = Math.round(size / 3);
      media.push({ file: `narration${k + 1}.wav`, data: a.data, rels: [[rMedia, MEDIA_REL], [rAudio, "audio"]] });
      tree.push(`<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Narration · S${k + 1}"><a:hlinkClick r:id="" action="ppaction://media"/></p:cNvPr><p:cNvPicPr><a:picLocks noChangeAspect="1"/></p:cNvPicPr><p:nvPr><a:audioFile r:link="${rAudio}"/><p:extLst><p:ext uri="{DAA4B4D4-6D71-4841-9C94-3DE7FCFB9230}"><p14:media xmlns:p14="http://schemas.microsoft.com/office/powerpoint/2010/main" r:embed="${rMedia}"/></p:ext></p:extLst></p:nvPr></p:nvPicPr><p:blipFill><a:blip r:embed="${iconRid}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr><a:xfrm><a:off x="${SW - size - pad}" y="${SH - size - pad}"/><a:ext cx="${size}" cy="${size}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>\n`);
      audios.push(id);
      replays.push({ btn: id, dur: a.seconds || 0 });
      events.push({ k, t: C.start, spid: id, cls: "entr", dur: 0 });
      events.push({ k, t: C.start, spid: id, cls: "mediacall", cmd: "play", dur: a.seconds || 0 });
      const next = tl.steps[k + 1];
      if (next) {
        events.push({ k: k + 1, t: next.start, spid: id, cls: "mediacall", cmd: "stop", dur: 0 });
        events.push({ k: k + 1, t: next.start, spid: id, cls: "exit", dur: 0 });
      }
    });
    for (const r of replays) r.others = audios.filter((o) => o !== r.btn);
    if (advance !== "click") {

      const at = [];
      tl.steps.reduce((t, C, k) => { at[k] = t; return t + Math.max(C.dur, (audio[k]?.seconds || 0) + 0.35); }, 0);
      for (const e of events) e.t += at[e.k] - tl.steps[e.k].start;
    }
  }
  const notes = [`${name} · ${STYLES[style]?.name || style} · ${state.steps.length} steps · ${clock(tl.total)}${audios.length ? ` · voiced (${audios.length} clips)` : ""}`, ""]
    .concat(state.steps.map((s, k) => `Step ${k + 1} (${clock(tl.steps[k].start)}) ${s.label ? `· ${s.label} ` : ""}— ${(s.narrative || "").trim()}`));
  return pptxPackage(name, SW, SH, [{ tree: tree.join(""), timing: pptTiming(events, tl, advance, builds, audios, replays), notes, media }]);
}

function speakerIcon() {
  const c = Object.assign(document.createElement("canvas"), { width: 96, height: 96 }), g = c.getContext("2d");
  g.fillStyle = "#1A1815";
  g.beginPath(); g.moveTo(14, 36); g.lineTo(32, 36); g.lineTo(54, 16); g.lineTo(54, 80); g.lineTo(32, 60); g.lineTo(14, 60); g.closePath(); g.fill();
  g.strokeStyle = "#F2B200"; g.lineWidth = 7; g.lineCap = "round";
  for (const r of [16, 30]) { g.beginPath(); g.arc(58, 48, r, -Math.PI / 4, Math.PI / 4); g.stroke(); }
  return c;
}

export function wavSeconds(buf) {
  const u = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const v = new DataView(u.buffer, u.byteOffset, u.byteLength);
  let p = 12, rate = 0;
  while (p + 8 <= v.byteLength) {
    const id = String.fromCharCode(u[p], u[p + 1], u[p + 2], u[p + 3]), n = v.getUint32(p + 4, true);
    if (id === "fmt ") rate = v.getUint32(p + 16, true);
    if (id === "data") return rate ? Math.min(n, v.byteLength - p - 8) / rate : 0;
    p += 8 + n + (n & 1);
  }
  return 0;
}

export async function pdf(name, D, state, { onProgress = null } = {}) {
  const frames = await renderFrames(D, state, { width: 1800, onProgress });
  const enc = new TextEncoder();
  const pages = [];
  for (let k = 0; k < frames.length; k++) {
    const f = frames[k], M = 70, W = f.width + 2 * M;
    const g0 = document.createElement("canvas").getContext("2d");
    g0.font = "500 40px Inter, 'Segoe UI', Arial, sans-serif";
    const words = String(state.steps[k]?.narrative || "").split(/\s+/).filter(Boolean), lines = [];
    let line = "";
    for (const w of words) { const t = line ? `${line} ${w}` : w; if (g0.measureText(t).width > W - 2 * M - 90 && line) { lines.push(line); line = w; } else line = t; }
    if (line) lines.push(line);
    const capH = lines.length ? lines.length * 56 + 70 : 0;
    const H = f.height + 2 * M + capH;
    const cv = Object.assign(document.createElement("canvas"), { width: W, height: H });
    const g = cv.getContext("2d");
    g.fillStyle = "#FFFFFF"; g.fillRect(0, 0, W, H);
    g.drawImage(f, M, M);
    if (lines.length) {
      const y0 = f.height + M + 40;
      g.fillStyle = "#FFF4C7"; g.fillRect(M, y0 - 10, W - 2 * M, capH - 20);
      g.fillStyle = "#1A1815"; g.beginPath(); g.arc(M + 44, y0 + 34, 22, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#FFD43B"; g.font = "700 22px Consolas, monospace"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(k + 1), M + 44, y0 + 35);
      g.fillStyle = "#1A1815"; g.font = "500 40px Inter, 'Segoe UI', Arial, sans-serif"; g.textAlign = "left"; g.textBaseline = "top";
      lines.forEach((l, i) => g.fillText(l, M + 90, y0 + 12 + i * 56));
    }
    const jpg = await new Promise((res) => cv.toBlob(res, "image/jpeg", 0.92));
    pages.push({ w: W, h: H, data: new Uint8Array(await jpg.arrayBuffer()) });
  }

  const chunks = [], offs = [];
  let pos = 0;
  const put = (x) => { const b = typeof x === "string" ? enc.encode(x) : x; chunks.push(b); pos += b.length; };
  const obj = (n, body) => { offs[n] = pos; put(`${n} 0 obj\n`); body(); put("\nendobj\n"); };
  put("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
  const n = pages.length, first = 3;
  obj(1, () => put(`<< /Type /Catalog /Pages 2 0 R >>`));
  obj(2, () => put(`<< /Type /Pages /Count ${n} /Kids [${pages.map((_, i) => `${first + 3 * i} 0 R`).join(" ")}] >>`));
  pages.forEach((p, i) => {
    const pw = 842, ph = +(842 * p.h / p.w).toFixed(2);
    const pg = first + 3 * i, ct = pg + 1, im = pg + 2;
    obj(pg, () => put(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pw} ${ph}] /Resources << /XObject << /Im0 ${im} 0 R >> >> /Contents ${ct} 0 R >>`));
    const cs = `q ${pw} 0 0 ${ph} 0 0 cm /Im0 Do Q`;
    obj(ct, () => put(`<< /Length ${cs.length} >>\nstream\n${cs}\nendstream`));
    obj(im, () => { put(`<< /Type /XObject /Subtype /Image /Width ${p.w} /Height ${p.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.data.length} >>\nstream\n`); put(p.data); put("\nendstream"); });
  });
  const total = first + 3 * n;
  const xref = pos;
  put(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let i = 1; i < total; i++) put(`${String(offs[i]).padStart(10, "0")} 00000 n \n`);
  put(`trailer\n<< /Size ${total} /Root 1 0 R /Info << /Title (${String(name).replace(/[()\\]/g, "")}) /Producer (AnimateBanana) >> >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(chunks, { type: "application/pdf" });
}
