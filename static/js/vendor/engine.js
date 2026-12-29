

import { Diagram, svgEl } from "./diagram.js";

export const STYLES = {
  progressive_reveal: { name: "Progressive reveal", short: "Reveal", loop: false,
    desc: "The diagram is presented incrementally and cumulatively over a sequence of steps." },
  alpha_masking: { name: "Alpha masking", short: "Alpha mask", loop: true,
    desc: "The whole diagram is masked at the beginning. Its elements are unmasked one after another, then masked back, in their presentation order." },
  colour_pop: { name: "Colour pop", short: "Colour pop", loop: false,
    desc: "The whole diagram starts in greyscale, and its colour is restored incrementally and cumulatively in the presentation order of its elements." },
  hopping_bounding_box: { name: "Hopping bounding box", short: "Hopping box", loop: true,
    desc: "A coloured bounding box hops from one diagram element to the next, following the presentation order." },
  sliding_bounding_box: { name: "Sliding bounding box", short: "Sliding box", loop: true,
    desc: "A coloured bounding box slides across the canvas from one diagram element to the next, following the presentation order." },
};
export const TRANSITIONS = { fade: "Fade", blur: "Blur in", instant: "Cut" };
export const EMPHASIS = { none: "None", glow: "Glow", pulse: "Pulse" };

const GHOST = 0.3;
const GREY = "grayscale(1) opacity(0.4)";
const SKIP = new Set(["defs", "style", "title", "desc", "metadata", "marker", "script"]);
const ease = (p) => (p <= 0 ? 0 : p >= 1 ? 1 : p * p * (3 - 2 * p));
const clamp01 = (p) => Math.max(0, Math.min(1, p));

export function stepDur(state, s) { return Math.max(0.25, +(s.duration ?? state.step_duration ?? 2)); }
export function stepTrans(state, s) { return s.transition || state.transition || "fade"; }

export function timeline(state) {
  let t = 0;
  const steps = state.steps.map((s) => {
    const d = stepDur(state, s);
    const kind = stepTrans(state, s);
    const tr = kind === "instant" ? 0 : Math.min(0.6, d * 0.5);
    const out = { uid: s.uid, start: t, dur: d, end: t + d, tr, kind };
    t += d;
    return out;
  });
  return { steps, total: t };
}

export function stepAt(tl, t) {
  if (!tl.steps.length) return -1;
  if (t >= tl.total) return tl.steps.length - 1;
  for (let k = 0; k < tl.steps.length; k++) if (t < tl.steps[k].end) return k;
  return tl.steps.length - 1;
}

export class Renderer {
  constructor(svg, diagram) {
    this.svg = svg;
    this.d = diagram;
    this.els = Diagram.elementsById(svg);
    this.boxEl = null;
    this.hiEls = [];
  }

  setState(state) {
    this.state = state;
    this.tl = timeline(state);
    const first = new Map(), stepsOf = new Map();
    state.steps.forEach((s, k) => s.focus.forEach((id) => {
      if (!this.els.has(id)) return;
      if (!first.has(id)) first.set(id, k);
      if (!stepsOf.has(id)) stepsOf.set(id, []);
      stepsOf.get(id).push(k);
    }));
    this.first = first; this.stepsOf = stepsOf;
    const animated = new Set(first.keys());

    const holders = new Set();
    for (const id of animated) {
      let p = this.els.get(id).parentElement;
      while (p && p !== this.svg) { holders.add(p); p = p.parentElement; }
    }
    const carriers = (el) => {
      if (!holders.has(el)) return [el];
      const out = [];
      for (const c of el.children) {
        if (SKIP.has(c.localName)) continue;
        const cid = c.getAttribute("data-id");
        if (cid && animated.has(cid)) continue;
        out.push(...carriers(c));
      }
      return out;
    };
    this.carriers = new Map();
    for (const id of animated) this.carriers.set(id, carriers(this.els.get(id)));

    this.rest = [];
    const walk = (el) => {
      for (const c of el.children) {
        if (SKIP.has(c.localName) || c.classList?.contains("ab-ui")) continue;
        const cid = c.getAttribute("data-id");
        if (cid && animated.has(cid)) continue;
        if (holders.has(c)) walk(c); else this.rest.push(c);
      }
    };
    walk(this.svg);

    this.lit = state.steps.map(() => new Set());
    const descSteps = new Map();
    for (const [id, ks] of stepsOf) {
      let p = this.d.get(id)?.parent;
      const seen = new Set();
      while (p && p !== "root" && !seen.has(p)) {
        seen.add(p);
        if (!descSteps.has(p)) descSteps.set(p, []);
        descSteps.get(p).push(...ks);
        p = this.d.get(p)?.parent;
      }
    }
    for (const [id, ks] of stepsOf) {
      const e = this.d.get(id);
      let span = ks;
      if (e && (e.cls === "block" || e.cls === "composite_whole") && descSteps.has(id)) {
        const all = [...ks, ...descSteps.get(id)];
        const a = Math.min(...ks), b = Math.max(...all);
        span = [];
        for (let k = a; k <= b; k++) span.push(k);
      } else if (e && e.cls === "text_node" && stepsOf.has(e.parent) && descSteps.has(e.parent)) {
        const pk = stepsOf.get(e.parent), all = [...pk, ...descSteps.get(e.parent)];
        span = [];
        for (let k = Math.min(...ks, ...pk); k <= Math.max(...all, ...ks); k++) span.push(k);
      }
      for (const k of span) this.lit[k]?.add(id);
    }
    this.clearDecor();
  }

  clearDecor() {
    this.boxEl?.remove(); this.boxEl = null;
    this.hiEls.forEach((e) => e.remove()); this.hiEls = [];
  }



  props(id) { return this.state.props?.[id] || {}; }

  
  look(id, t, k) {
    const st = this.state.style, tl = this.tl, P = this.props(id);
    const on = P.opacity ?? 1;
    const ez = P.ease === "linear" ? clamp01 : ease;
    const f = this.first.get(id), S = tl.steps[f];
    if (st === "progressive_reveal" || st === "colour_pop") {
      const start = S.start + (P.entry ?? 0), tr = P.dur ?? S.tr;
      if (t < start) return st === "colour_pop" ? { o: on, f: GREY } : { o: 0, f: "" };
      const p = tr ? ez((t - start) / tr) : 1;
      if (st === "colour_pop") return { o: on, f: p >= 1 ? "" : `grayscale(${1 - p}) opacity(${0.4 + 0.6 * p})` };
      return { o: p * on, f: S.kind === "blur" && p < 1 ? `blur(${(1 - p) * 5}px)` : "" };
    }
    if (st === "alpha_masking") {
      const litNow = !!this.lit[k]?.has(id), litPrev = k > 0 && !!this.lit[k - 1]?.has(id);
      const cur = litNow ? on : GHOST;
      const C = tl.steps[k];
      const entry = litNow && !litPrev ? (P.entry ?? 0) : 0;
      const prev = k > 0 ? (litPrev ? on : GHOST) : (entry ? GHOST : cur);
      const tr = P.dur ?? C?.tr ?? 0;
      if (!C) return { o: cur, f: "" };
      const start = C.start + entry;
      if (t < start) return { o: prev, f: "" };
      const p = tr ? ez((t - start) / tr) : 1;
      const o = prev + (cur - prev) * p;
      return { o, f: C.kind === "blur" && cur > prev && p < 1 ? `blur(${(1 - p) * 4}px)` : "" };
    }
    return { o: 1, f: "" };
  }

  
  keyTimes(id) {
    const P = this.props(id), out = new Set([0, this.tl.total]);
    for (const S of this.tl.steps) {
      const st = S.start + (P.entry ?? 0), tr = P.dur ?? S.tr;
      [S.start - 0.001, S.start, st - 0.001, st].forEach((x) => out.add(x));
      if (tr) for (let i = 1; i <= 4; i++) out.add(st + (tr * i) / 4);
    }
    return [...out].filter((x) => x >= 0 && x <= this.tl.total).sort((a, b) => a - b);
  }

  paint(el, o, f) {
    const os = o >= 0.999 ? "" : String(+o.toFixed(3));
    if (el.style.opacity !== os) el.style.opacity = os;
    if (el.style.filter !== f) el.style.filter = f;
  }

  
  renderAt(t) {
    if (!this.state) return -1;
    const k = stepAt(this.tl, t);
    for (const [id, cs] of this.carriers) {
      const { o, f } = this.look(id, t, k);
      let ff = f;
      const s = this.state.steps[k];
      if (s && s.emphasis && s.emphasis !== "none" && this.stepsOf.get(id)?.includes(k)) {
        const C = this.tl.steps[k];
        const amt = s.emphasis === "pulse" ? 0.45 + 0.55 * Math.abs(Math.sin(((t - C.start) / 1.1) * Math.PI)) : 1;
        ff = (ff ? ff + " " : "") + `drop-shadow(0 0 ${(3 + 5 * amt).toFixed(1)}px rgba(242,178,0,${(0.55 + 0.4 * amt).toFixed(2)}))`;
      }
      for (const el of cs) this.paint(el, o, ff);
    }
    for (const el of this.rest) this.paint(el, 1, "");
    this.renderBox(t, k);
    return k;
  }

  boxFor(k) {
    const s = this.state.steps[k];
    if (!s) return null;
    const ids = s.focus.filter((i) => this.els.has(i));
    const main = this.d.primary(ids);
    return main ? this.d.union([main], 4) : this.d.union(ids, 4);
  }

  renderBox(t, k) {
    const st = this.state.style;
    if (st !== "hopping_bounding_box" && st !== "sliding_bounding_box") { this.boxEl?.remove(); this.boxEl = null; return; }
    if (!this.boxEl) {
      this.boxEl = svgEl("rect", { class: "ab-ui ab-focusbox", fill: "none", stroke: "#FF0000", "stroke-width": "4",
        "stroke-dasharray": "8,4", rx: "6", "pointer-events": "none" });
      this.svg.appendChild(this.boxEl);
    }
    let b = this.boxFor(k);
    const C = this.tl.steps[k];
    if (st === "sliding_bounding_box" && k > 0 && C?.tr) {
      const a = this.boxFor(k - 1), p = ease(clamp01((t - C.start) / Math.max(C.tr, 0.5)));
      if (a && b) b = { x: a.x + (b.x - a.x) * p, y: a.y + (b.y - a.y) * p, w: a.w + (b.w - a.w) * p, h: a.h + (b.h - a.h) * p };
    }
    if (!b) { this.boxEl.setAttribute("visibility", "hidden"); return; }
    this.boxEl.removeAttribute("visibility");
    this.boxEl.setAttribute("x", b.x); this.boxEl.setAttribute("y", b.y);
    this.boxEl.setAttribute("width", Math.max(1, b.w)); this.boxEl.setAttribute("height", Math.max(1, b.h));
  }



  renderStoryboard(k, { outline = true } = {}) {
    this.clearDecor();
    if (k < 0 || !this.state) {
      for (const cs of this.carriers.values()) for (const el of cs) this.paint(el, 1, "");
      for (const el of this.rest) this.paint(el, 1, "");
      return;
    }
    const on = new Set(this.state.steps[k]?.focus || []);
    for (const [id, cs] of this.carriers) {
      const f = this.first.get(id);
      const look = on.has(id) ? [1, ""] : f < k ? [0.42, "grayscale(0.85)"] : [0.12, "grayscale(1)"];
      for (const el of cs) this.paint(el, look[0], look[1]);
    }
    for (const el of this.rest) this.paint(el, 0.42, "grayscale(0.85)");
    if (!outline) return;
    const ids = [...on].filter((i) => this.els.has(i) && ["blocks", "nodes"].includes(this.d.kindOf(i)));
    const targets = ids.length ? ids : [...on].filter((i) => this.els.has(i));
    const box = this.d.union(targets, 6);
    if (box) {
      const r = svgEl("rect", { class: "ab-ui ab-stepbox", x: box.x, y: box.y, width: box.w, height: box.h, rx: 10,
        fill: "rgba(255,212,59,0.10)", stroke: "#F2B200", "stroke-width": Math.max(3, this.d.viewBox[2] / 260), "pointer-events": "none" });
      this.svg.insertBefore(r, this.svg.firstChild?.nextSibling || null);
      this.hiEls.push(r);
    }
  }
}


export class Player {
  constructor(renderer, { onTick } = {}) {
    this.r = renderer; this.t = 0; this.playing = false; this.rate = 1; this.loop = false;
    this.onTick = onTick || (() => {});
    this._raf = null; this._last = 0;
  }
  get total() { return this.r.tl?.total || 0; }
  setState(state) { this.r.setState(state); this.t = Math.min(this.t, this.total); this.draw(); }
  draw() { const k = this.r.renderAt(this.t); this.onTick(this.t, k); }
  seek(t) { this.t = Math.max(0, Math.min(this.total, t)); this.draw(); }
  seekStep(k) { const s = this.r.tl.steps[k]; if (s) this.seek(s.start + Math.min(s.dur - 0.05, s.tr + 0.05)); }
  play() {
    if (this.playing) return;
    if (this.t >= this.total - 0.01) this.t = 0;
    this.playing = true; this._last = performance.now();
    const step = (now) => {
      if (!this.playing) return;
      this.t += ((now - this._last) / 1000) * this.rate; this._last = now;
      if (this.t >= this.total) {
        if (this.loop) this.t = 0; else { this.t = this.total; this.playing = false; this.draw(); return; }
      }
      this.draw();
      this._raf = requestAnimationFrame(step);
    };
    this._raf = requestAnimationFrame(step);
    this.onTick(this.t, stepAt(this.r.tl, this.t));
  }
  pause() { this.playing = false; cancelAnimationFrame(this._raf); this.onTick(this.t, stepAt(this.r.tl, this.t)); }
  toggle() { this.playing ? this.pause() : this.play(); }
}



export function exportSVG(diagram, state) {
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-99999px;top:0;width:800px;height:600px;visibility:hidden";
  document.body.appendChild(host);
  const svg = diagram.mount(host);
  const r = new Renderer(svg, diagram);
  r.setState(state);
  const tl = r.tl, T = Math.max(0.1, tl.total), loop = STYLES[state.style]?.loop;
  const pct = (t) => `${((t / T) * 100).toFixed(3)}%`;
  let css = "", n = 0;
  for (const [id, cs] of r.carriers) {
    const all = r.keyTimes(id).map((t) => { const k = stepAt(tl, Math.min(t, T - 1e-6)); const { o, f } = r.look(id, t, k); return { t, o: +o.toFixed(3), f: f || "none" }; });

    const same = (a, b) => a && b && a.o === b.o && a.f === b.f;
    const frames = all.filter((fr, i) => !(same(fr, all[i - 1]) && same(fr, all[i + 1])));
    const name = `ab${n}`;
    css += `@keyframes ${name}{${frames.map((fr) => `${pct(fr.t)}{opacity:${fr.o};filter:${fr.f}}`).join("")}}\n`;
    for (const el of cs) el.setAttribute("data-ab", name);
    css += `[data-ab="${name}"]{animation:${name} ${T.toFixed(2)}s linear ${loop ? "infinite" : "forwards"}}\n`;
    n++;
  }
  const [vx, vy, vw, vh] = diagram.viewBox;
  if (state.style === "hopping_bounding_box" || state.style === "sliding_bounding_box") {
    const boxes = tl.steps.map((_, k) => r.boxFor(k));
    const kf = [];
    tl.steps.forEach((s, k) => {
      const b = boxes[k]; if (!b) return;
      const a = state.style === "sliding_bounding_box" && k > 0 && boxes[k - 1] ? boxes[k - 1] : b;
      kf.push(`${pct(s.start)}{x:${a.x}px;y:${a.y}px;width:${a.w}px;height:${a.h}px}`);
      kf.push(`${pct(Math.min(T, s.start + (state.style === "sliding_bounding_box" ? Math.max(s.tr, 0.5) : 0.001)))}{x:${b.x}px;y:${b.y}px;width:${b.w}px;height:${b.h}px}`);
      kf.push(`${pct(Math.max(s.start, s.end - 0.002))}{x:${b.x}px;y:${b.y}px;width:${b.w}px;height:${b.h}px}`);
    });
    const rect = svgEl("rect", { id: "focus_box", fill: "none", stroke: "#FF0000", "stroke-width": "4", "stroke-dasharray": "8,4", rx: "6" });
    svg.appendChild(rect);
    css += `@keyframes abbox{${kf.join("")}}\n#focus_box{animation:abbox ${T.toFixed(2)}s ${state.style === "sliding_bounding_box" ? "ease-in-out" : "step-end"} infinite}\n`;
  }

  const fs = Math.max(14, Math.round(vw / 70)), lineH = fs * 1.35, perLine = Math.floor(vw / (fs * 0.52));
  const lines = state.steps.map((s) => wrap(s.narrative || "", perLine).slice(0, 3));
  const bandH = Math.max(...lines.map((l) => l.length), 1) * lineH + fs * 1.4;
  svg.setAttribute("viewBox", `${vx} ${vy} ${vw} ${vh + bandH}`);
  const band = svgEl("g", { id: "narration_banner" });
  band.appendChild(svgEl("rect", { x: vx, y: vy + vh, width: vw, height: bandH, fill: "#1A1815" }));
  state.steps.forEach((s, k) => {
    const S = tl.steps[k];
    const g = svgEl("g", { "data-sub": k });
    lines[k].forEach((ln, i) => {
      const tx = svgEl("text", { x: vx + vw / 2, y: vy + vh + fs * 0.9 + lineH * (i + 0.6), "text-anchor": "middle",
        "font-family": "Inter, Arial, sans-serif", "font-size": fs, fill: "#FFFEF9" });
      tx.textContent = ln; g.appendChild(tx);
    });
    band.appendChild(g);
    const a = pct(S.start), b = pct(Math.max(S.start, S.end - 0.001));
    css += `@keyframes absub${k}{0%{opacity:0}${a}{opacity:0}${pct(Math.min(T, S.start + 0.001))}{opacity:1}${b}{opacity:1}${pct(Math.min(T, S.end))}{opacity:${k === tl.steps.length - 1 && !loop ? 1 : 0}}100%{opacity:${k === tl.steps.length - 1 && !loop ? 1 : 0}}}\n`;
    css += `[data-sub="${k}"]{opacity:0;animation:absub${k} ${T.toFixed(2)}s linear ${loop ? "infinite" : "forwards"}}\n`;
  });
  svg.appendChild(band);
  const style = svgEl("style");
  style.textContent = `\n/* AnimateBanana Studio: ${STYLES[state.style]?.name || state.style}, ${tl.steps.length} steps, ${T.toFixed(1)}s */\n${css}`;
  svg.insertBefore(style, svg.firstChild);
  svg.querySelectorAll(".ab-ui").forEach((e) => e.remove());
  svg.setAttribute("width", vw); svg.setAttribute("height", vh + bandH);
  const out = new XMLSerializer().serializeToString(svg);
  host.remove();
  return out;
}

function wrap(text, n) {
  const words = String(text).split(/\s+/).filter(Boolean), lines = [];
  let cur = "";
  for (const w of words) {
    if ((cur + " " + w).trim().length > n && cur) { lines.push(cur); cur = w; } else cur = (cur + " " + w).trim();
  }
  if (cur) lines.push(cur);
  return lines;
}
