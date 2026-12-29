
const SVGNS = "http://www.w3.org/2000/svg";

export const KINDS = ["blocks", "nodes", "text", "arrows"];
const KIND_OF = {
  block: "blocks", edge: "arrows", text_node: "text",
  child_node: "nodes", standalone_node: "nodes", raster_node: "nodes", composite_whole: "nodes",
};
export const KIND_LABEL = { blocks: "Blocks", nodes: "Nodes", text: "Labels", arrows: "Arrows" };

export const CLASS_LABEL = {
  block: "Block", child_node: "Box", standalone_node: "Box", raster_node: "Picture",
  composite_whole: "Shape", composite_part: "Shape", edge: "Arrow", text_node: "Label",
};

export const isMain = (kind) => kind === "blocks" || kind === "nodes";

export class Diagram {
  constructor(svgText) {
    const doc = new DOMParser().parseFromString(svgText, "image/svg+xml");
    const err = doc.querySelector("parsererror");
    if (err) throw new Error("The diagram's SVG does not parse: " + err.textContent.slice(0, 200));
    this.root = doc.documentElement;
    const vb = (this.root.getAttribute("viewBox") || "").split(/[\s,]+/).map(Number);
    this.viewBox = vb.length === 4 && vb.every(isFinite) ? vb
      : [0, 0, parseFloat(this.root.getAttribute("width")) || 1000, parseFloat(this.root.getAttribute("height")) || 600];
    this.index = new Map();
    for (const el of this.root.querySelectorAll("[data-id]")) {
      const id = el.getAttribute("data-id");
      if (this.index.has(id)) continue;
      const cls = el.getAttribute("data-class") || "";
      this.index.set(id, {
        id, cls, kind: KIND_OF[cls] || null,
        parent: el.getAttribute("data-parent") || "root",
        source: el.getAttribute("data-source"), target: el.getAttribute("data-target"),
        text: cls === "text_node" ? (el.textContent || "").replace(/\s+/g, " ").trim() : "",

        inner: cls !== "text_node" && cls !== "block"
          ? (el.localName === "text" ? [el] : [...el.querySelectorAll("text")])
            .filter((t) => t.getAttribute("data-class") !== "text_node").map((t) => t.textContent).join(" ").replace(/\s+/g, " ").trim()
          : "",
      });
    }

    this.labelsOf = new Map();
    for (const e of this.index.values()) {
      if (e.cls === "text_node" && e.parent !== "root") {
        if (!this.labelsOf.has(e.parent)) this.labelsOf.set(e.parent, []);
        this.labelsOf.get(e.parent).push(e.id);
      }
    }
    this.bbox = new Map();
  }

  get(id) { return this.index.get(id); }
  addressable(id) { const e = this.index.get(id); return !!(e && e.kind); }
  kindOf(id) { return this.index.get(id)?.kind || null; }

  
  mount(container, cls = "") {
    const svg = document.importNode(this.root, true);
    svg.removeAttribute("width"); svg.removeAttribute("height");
    svg.setAttribute("preserveAspectRatio", "xMidYMid meet");
    if (cls) svg.setAttribute("class", cls);
    container.appendChild(svg);
    return svg;
  }

  
  measureOffscreen() {
    const host = document.createElement("div");
    host.style.cssText = "position:fixed;left:-20000px;top:0;width:1200px;height:800px;visibility:hidden;pointer-events:none";
    document.body.appendChild(host);
    const svg = this.mount(host);
    svg.style.width = "1200px"; svg.style.height = "800px";
    this.bbox.clear(); this._owner = null;
    this.measure(svg);
    host.remove();
    return this;
  }



  installMaster() {
    document.getElementById("ab-master-svg")?.remove();
    const holder = document.createElementNS(SVGNS, "svg");
    holder.id = "ab-master-svg";
    holder.setAttribute("aria-hidden", "true");
    holder.style.cssText = "position:absolute;width:0;height:0;overflow:hidden";
    const defs = document.createElementNS(SVGNS, "defs");
    const g = document.createElementNS(SVGNS, "g");
    g.id = "ab-master";
    for (const c of this.root.children) g.appendChild(document.importNode(c, true));
    defs.appendChild(g);
    holder.appendChild(defs);
    document.body.appendChild(holder);
  }

  
  tile(ids, aspect = 1.6, cls = "tile") {
    const vb = this.crop(ids, aspect, { minFrac: 0, pad: 0.12 }) || this.viewBox;
    return `<svg class="${cls}" viewBox="${vb.map((v) => +v.toFixed(1)).join(" ")}" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><use href="#ab-master"/></svg>`;
  }



  ownParts(id) {
    const out = [id], seen = new Set(out);
    for (let i = 0; i < out.length; i++) for (const e of this.index.values()) if (e.parent === out[i] && !seen.has(e.id)) { seen.add(e.id); out.push(e.id); }
    for (const x of [...out]) for (const t of this.labelsFor(x)) if (!seen.has(t)) { seen.add(t); out.push(t); }
    return out;
  }





  codeFor(ids) {
    const set = new Set(ids), ser = new XMLSerializer();
    let body = "";
    for (const i of ids) {
      const el = this.root.querySelector(`[data-id="${CSS.escape(i)}"]`);
      if (!el) continue;
      let inside = false;
      for (let p = el.parentElement; p && p !== this.root; p = p.parentElement) if (set.has(p.getAttribute("data-id"))) { inside = true; break; }
      if (!inside) body += this.wrapCode(i, ser.serializeToString(el).replace(/\sxmlns(:\w+)?="[^"]*"/g, "").replace(/\sdata-id="[^"]*"/g, ""));
    }
    return body;
  }

  isoTile(id, cls = "tile iso") {
    this._iso ??= new Map();
    if (this._iso.has(id)) return this._iso.get(id);
    const ids = this.ownParts(id), set = new Set(ids);
    const ser = new XMLSerializer();
    const src = (i) => this.root.querySelector(`[data-id="${CSS.escape(i)}"]`);
    let body = "";
    for (const i of ids) {
      const el = src(i);
      if (!el) continue;
      let inside = false;
      for (let p = el.parentElement; p && p !== this.root; p = p.parentElement) if (set.has(p.getAttribute("data-id"))) { inside = true; break; }
      if (inside) continue;
      let s = ser.serializeToString(el).replace(/\sxmlns(:\w+)?="[^"]*"/g, "");
      for (let p = el.parentElement; p && p !== this.root; p = p.parentElement) {
        const attrs = [...p.attributes].filter((a) => !/^(id|data-)/.test(a.name)).map((a) => `${a.name}="${a.value.replace(/"/g, "&quot;")}"`).join(" ");
        s = `<g ${attrs}>${s}</g>`;
      }
      body += s;
    }
    const b = this.union(ids.filter((i) => this.bbox.has(i)));
    const p = b ? Math.max(b.w, b.h) * 0.08 + 2 : 0;
    const vb = b ? [b.x - p, b.y - p, b.w + 2 * p, b.h + 2 * p] : this.viewBox;
    const html = `<svg class="${cls}" viewBox="${vb.map((v) => +v.toFixed(1)).join(" ")}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${body}</svg>`;
    this._iso.set(id, html);
    return html;
  }



  wrapCode(id, code) {
    let s = code;
    const el = this.root.querySelector(`[data-id="${CSS.escape(id)}"]`);
    for (let p = el?.parentElement; p && p !== this.root; p = p.parentElement) {
      const attrs = [...p.attributes].filter((a) => !/^(id|data-)/.test(a.name)).map((a) => `${a.name}="${a.value.replace(/"/g, "&quot;")}}"`).join(" ");
      s = `<g ${attrs}>${s}</g>`;
    }
    return s;
  }

  
  codeOf(id) {
    const el = this.root.querySelector(`[data-id="${CSS.escape(id)}"]`);
    return el ? new XMLSerializer().serializeToString(el).replace(/\sxmlns(:\w+)?="[^"]*"/g, "") : "";
  }

  
  measure(svg) {
    const inv = svg.getScreenCTM()?.inverse();
    if (!inv) return;
    for (const el of svg.querySelectorAll("[data-id]")) {
      const id = el.getAttribute("data-id");
      if (this.bbox.has(id)) continue;
      try {
        const b0 = el.getBBox();
        if (!b0.width && !b0.height) continue;

        const wrap = parseFloat(el.getAttribute("data-wrap")), x0 = parseFloat(el.getAttribute("x"));
        const b = wrap > 0 && isFinite(x0) && getComputedStyle(el).textAnchor === "start"
          ? { x: x0, y: b0.y, width: Math.max(wrap, b0.x + b0.width - x0), height: b0.height } : b0;
        const m = inv.multiply(el.getScreenCTM());
        const pts = [[b.x, b.y], [b.x + b.width, b.y], [b.x, b.y + b.height], [b.x + b.width, b.y + b.height]]
          .map(([x, y]) => new DOMPoint(x, y).matrixTransform(m));
        const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
        this.bbox.set(id, { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) });
      } catch {  }
    }
  }

  union(ids, pad = 0) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const id of ids) {
      const b = this.bbox.get(id);
      if (!b) continue;
      x0 = Math.min(x0, b.x); y0 = Math.min(y0, b.y); x1 = Math.max(x1, b.x + b.w); y1 = Math.max(y1, b.y + b.h);
    }
    return isFinite(x0) ? { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad } : null;
  }



  crop(ids, aspect, { minFrac = 0.36, pad = 0.22 } = {}) {
    const [vx, vy, vw, vh] = this.viewBox;
    const b = this.union(ids.filter((i) => this.bbox.has(i)));
    if (!b) return null;
    let w = Math.max(b.w * (1 + 2 * pad), vw * minFrac), hh = Math.max(b.h * (1 + 2 * pad), vh * minFrac);
    if (w / hh > aspect) hh = w / aspect; else w = hh * aspect;
    let x = b.x + b.w / 2 - w / 2, y = b.y + b.h / 2 - hh / 2;
    x = w <= vw ? Math.min(Math.max(x, vx), vx + vw - w) : vx + (vw - w) / 2;
    y = hh <= vh ? Math.min(Math.max(y, vy), vy + vh - hh) : vy + (vh - hh) / 2;
    return [x, y, w, hh];
  }

  
  hit(target) {
    const wide = target?.closest?.("[data-hit]");
    if (wide) return wide.getAttribute("data-hit");
    let el = target?.closest?.("[data-id]");
    while (el) {
      const id = el.getAttribute("data-id");
      const e = this.index.get(id);
      if (e && e.kind) return id;
      el = el.parentElement?.closest("[data-id]");
    }
    return null;
  }

  
  primary(ids) {
    const by = (k) => ids.filter((i) => this.kindOf(i) === k);
    return by("blocks")[0] || by("nodes")[0] || ids.find((i) => this.kindOf(i) !== "text") || ids[0] || null;
  }

  name(id) {
    const e = this.index.get(id);
    if (!e) return id;
    if (e.text) return e.text;
    const own = this.bbox.size && e.kind === "nodes" ? this.labelsFor(id) : this.labelsOf.get(id) || [];
    let lab = own.map((t) => this.index.get(t)?.text).filter(Boolean);
    if (e.kind === "blocks" && lab.length) {

      const top = own.filter((t) => this.bbox.get(t)).sort((a, b) => this.bbox.get(a).y - this.bbox.get(b).y)[0];
      lab = [this.index.get(top || own[0])?.text].filter(Boolean);
    }
    if (lab.length) return clip(lab.join(" "));
    if (e.inner) return clip(e.inner);
    if (e.cls === "edge") {
      const a = e.source && this.name(e.source), b = e.target && this.name(e.target);
      if (a && b) return `${short(a)} → ${short(b)}`;
    }

    const base = pretty(id);
    const up = e.kind === "nodes" && this.get(e.parent)?.kind === "blocks" ? this.name(e.parent) : "";
    return up && !base.toLowerCase().includes(up.toLowerCase()) ? `${base} (${short(up)})` : base;
  }



  pick(target) {
    const id = this.hit(target);
    if (!id) return null;
    const k = this.kindOf(id);
    if (isMain(k)) return this.partOf(id);
    if (k === "text") {
      const own = this.ownerOf(id);
      if (own && isMain(this.kindOf(own))) return own;
      const p = this.get(id)?.parent;
      return p && isMain(this.kindOf(p)) ? p : null;
    }
    return null;
  }

  
  pickAny(target) { const id = this.hit(target); return id && this.kindOf(id) ? id : null; }

  
  arrows() { return [...this.index.values()].filter((e) => e.kind === "arrows").map((e) => e.id); }

  
  mains() { return [...this.index.values()].filter((e) => isMain(e.kind) && !this.internal(e.id)).map((e) => e.id); }



  internal(id) {
    const p = this.get(this.get(id)?.parent);
    return !!p && (p.cls === "composite_whole" || (p.kind === "nodes" && p.cls !== "block"));
  }

  
  partOf(id) { let x = id; for (let n = 0; n < 20 && this.internal(x); n++) x = this.get(x).parent; return x; }

  
  fullName(id) {
    const e = this.get(id);
    if (!e) return "";
    if (e.cls === "edge") {
      const a = e.source && this.get(e.source) ? this.fullName(this.partOf(e.source)) : "", b = e.target && this.get(e.target) ? this.fullName(this.partOf(e.target)) : "";
      return a && b ? `the connection from ${a} to ${b}` : "a connection";
    }
    if (e.text) return e.text;
    let own = (this.bbox.size && e.kind === "nodes" ? this.labelsFor(id) : this.labelsOf.get(id) || []).map((t) => this.get(t)?.text).filter(Boolean);
    if (e.kind === "blocks" && own.length) own = [this.name(id)];
    const inner = [...this.index.values()].filter((x) => x.parent === id && this.internal(x.id) && (x.text || x.inner)).map((x) => x.text || x.inner);
    return (own.length ? own.join(" ") : e.inner || inner.join(" ") || pretty(id)).replace(/\s+/g, " ").trim();
  }

  
  what(id) { return CLASS_LABEL[this.get(id)?.cls] || "Part"; }

  
  labelFor(ids) {
    const blocks = ids.filter((i) => this.kindOf(i) === "blocks");
    if (blocks.length) return clip(this.name(blocks[0]));
    const main = this.primary(ids.filter((i) => this.kindOf(i) !== "arrows")) || this.primary(ids);
    return main ? clip(this.name(main)) : "New step";
  }

  classify(ids) {
    const out = { blocks: [], nodes: [], text: [], arrows: [] };
    for (const i of ids) { const k = this.kindOf(i); if (k && !out[k].includes(i)) out[k].push(i); }
    return out;
  }



  ownerOf(textId) {
    if (this._owner?.has(textId)) return this._owner.get(textId);
    this._owner ??= new Map();
    const e = this.get(textId);
    let own = null;
    if (e && e.kind === "text") {
      if (e.parent !== "root" && ["blocks", "nodes"].includes(this.kindOf(e.parent))) own = e.parent;
      const t = this.bbox.get(textId);
      if (!own && t) {
        const near = Math.max(18, Math.hypot(this.viewBox[2], this.viewBox[3]) * 0.018);

        let best = null, bd = Infinity;
        const cx = t.x + t.w / 2, cy = t.y + t.h / 2;
        for (const x of this.index.values()) {
          if (x.kind !== "nodes") continue;
          const b = this.bbox.get(x.id);
          if (!b) continue;
          const inside = cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h;
          const dx = Math.max(b.x - (t.x + t.w), t.x - (b.x + b.w), 0), dy = Math.max(b.y - (t.y + t.h), t.y - (b.y + b.h), 0);
          const d = inside ? -1 / (1 + b.w * b.h) : Math.hypot(dx, dy);
          if (d < bd) { bd = d; best = x.id; }
        }
        if (best && bd <= near) own = best;
        if (!own && !this._inLine) {

          this._inLine = true;
          try {
            let lb = null, ld = Infinity;
            for (const x of this.index.values()) {
              if (x.kind !== "text" || x.id === textId) continue;
              const b = this.bbox.get(x.id);
              if (!b) continue;
              const dx = Math.max(b.x - (t.x + t.w), t.x - (b.x + b.w), 0), dy = Math.max(b.y - (t.y + t.h), t.y - (b.y + b.h), 0);
              const d = Math.hypot(dx, dy);
              if (d < ld && dx <= 2) { ld = d; lb = x.id; }
            }
            if (lb && ld <= Math.max(6, t.h * 0.6)) {
              const o = this.ownerOf(lb);
              if (o && this.kindOf(o) === "nodes") own = o;
            }
          } finally { this._inLine = false; }
        }
        if (!own) {
          const cx = t.x + t.w / 2, cy = t.y + t.h / 2;
          let area = Infinity;
          for (const x of this.index.values()) {
            const b = x.kind === "blocks" && this.bbox.get(x.id);
            if (b && cx >= b.x && cx <= b.x + b.w && cy >= b.y && cy <= b.y + b.h && b.w * b.h < area) { area = b.w * b.h; own = x.id; }
          }
        }
      }
    }
    if (this.bbox.size) this._owner.set(textId, own);
    return own;
  }

  labelsFor(id) {
    const out = [];
    for (const e of this.index.values()) if (e.kind === "text" && this.ownerOf(e.id) === id) out.push(e.id);
    return out;
  }

  
  withLabels(ids) {
    const out = [...ids];
    for (const i of ids) {
      if (this.kindOf(i) === "text") continue;
      for (const t of this.labelsFor(i)) if (!out.includes(t)) out.push(t);
    }
    return out;
  }

  
  static elementsById(svg) {
    const m = new Map();
    for (const el of svg.querySelectorAll("[data-id]")) { const id = el.getAttribute("data-id"); if (!m.has(id)) m.set(id, el); }
    return m;
  }
}


const ACRONYMS = new Set("mlp cnn rnn gan vae vit fc ffn gt rgb lstm gru sam clip bert gpt nerf mse sdf cls ln bn relu gelu api ui io 3d 2d sc sr pi cp roi fpn rpn cot llm vlm mae ce kl".split(" "));



export function pretty(id) {
  let t = String(id).replace(/^(node|block|bg|title|label|raster|edge|grp|group|comp|box|arrow|txt|text|img|image|icon|shape|el)[-_]+/i, "")
    .split(/[-_\s.]+/).filter(Boolean);
  while (t.length > 1 && t[0].length === 1 && isNaN(+t[0])) t.shift();
  t = t.map((w, i) => ACRONYMS.has(w.toLowerCase()) ? w.toUpperCase() : i === 0 ? w[0].toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase());
  return t.join(" ") || "Part";
}
const short = (s) => (s.length > 22 ? s.slice(0, 21) + "…" : s);
const clip = (s) => (s.length > 40 ? s.slice(0, 39) + "…" : s);

export function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVGNS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}
