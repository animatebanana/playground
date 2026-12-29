

import { measureTimeline, HIDE } from "./vendor/animplayer.js";
import { ORDER, STYLE_INFO, styleDemo, cropBanner } from "./styledemo.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const NS = "http://www.w3.org/2000/svg";
const root = $("#tour");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

const SCENES = {
  figure: { key: "evenodd", file: "even-odd.png", meta: "PNG · 141 KB", export: "mp4", saved: "even-odd.mp4 saved",
    chip: "<i>PNG</i>even-odd.png" },
  pdf: { key: "watermark", paper: "1908.03651", file: "1908.03651.pdf", meta: "PDF · 9.3 MB", export: "pptx", saved: "watermarks.pptx saved",
    chip: `<i class="pdf">PDF</i>Watermarks · Fig. 1<em>· with paper context</em>` },
  arxiv: { key: "adda", paper: "1908.01447", link: "arxiv.org/abs/1908.01447", export: "ipdf", saved: "adda.pdf saved, interactive",
    chip: `<i class="arx">arXiv</i>1908.01447 · Fig. 2<em>· with paper context</em>` },
};
const HUES = 6;
const ORDER_S = ["figure", "pdf", "arxiv"];

if (root) start();

async function start() {
  const get = (u) => fetch(u).then((r) => r.json());
  const [figs, papers] = await Promise.all([
    Promise.all(ORDER_S.map((s) => get(`static/hero/${SCENES[s].key}.json`))),
    Promise.all(["1908.03651", "1908.01447"].map((a) => get(`static/hero/papers/${a}/paper.json`))),
  ]);
  ORDER_S.forEach((s, i) => { SCENES[s].D = figs[i]; });
  SCENES.pdf.P = papers[0]; SCENES.arxiv.P = papers[1];

  for (const s of ORDER_S) new Image().src = `static/hero/${SCENES[s].key}.png`;
  for (const P of papers) for (const f of [...P.pages, ...P.figures.map((x) => x.src)]) new Image().src = `static/hero/papers/${P.arxiv}/${f}`;

  const el = {
    stage: $(".t-stage", root), status: $(".t-status", root), replay: $(".t-replay", root),
    intake: $(".t-in", root), drop: $(".t-drop", root), dropImg: $(".t-drop-img", root),
    field: $(".t-field", root), typed: $(".t-typed", root), fetch: $(".t-fetch", root), bar: $(".t-bar", root),
    file: $(".t-file", root), fileIc: $(".t-file-ic", root), fileName: $(".t-file b", root), fileMeta: $(".t-file small", root),
    paper: $(".t-paper", root), ptitle: $(".t-ptitle b", root), pmeta: $(".t-ptitle small", root), pages: $(".t-pages", root), tray: $(".t-tray", root),
    ctx: $(".t-ctx", root), checks: $(".t-checks", root),
    studio: $(".t-studio", root), chip: $(".t-srcchip", root), fig: $(".t-fig", root), png: $(".t-png", root), vec: $(".t-vec", root),
    anim: $(".t-anim", root), over: $(".t-over", root), panel: $(".t-panel", root),
    style: $(".t-style", root), styles: $(".t-styles", root), go: $(".t-go", root),
    code: $(".t-code:not(.t-acode)", root), codeTxt: $(".t-code:not(.t-acode) code", root), count: $(".t-count", root),
    acode: $(".t-acode", root), acodeTxt: $(".t-acode code", root), acount: $(".t-acount", root),
    capt: $(".t-capt", root), captN: $(".t-capt-n", root), captT: $(".t-capt-t", root),
    plan: $(".t-plan", root), planList: $(".t-plan ol", root), stepsN: $(".t-stepsn", root),
    exports: $(".t-exports", root), exp: $(".t-exp", root), toast: $(".t-toast", root), cur: $(".t-cur", root),
  };
  el.styles.innerHTML = ORDER.map((k) => `<span class="t-st" data-k="${k}">${styleDemo(k)}<b>${STYLE_INFO[k].name}</b></span>`).join("");
  const srcBtns = $$(".t-src button", root);
  const abcs = $$(".t-abc li", root);

  let run = 0;
  const live = (id) => { if (id !== run) throw new Error("stop"); };
  const wait = (ms, id) => new Promise((ok, no) => setTimeout(() => (id === run ? ok() : no(new Error("stop"))), ms));
  const frame = () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));

  const S = () => el.stage.getBoundingClientRect();
  const rel = (node) => { const s = S(), r = node.getBoundingClientRect(); return { x: r.left - s.left, y: r.top - s.top, w: r.width, h: r.height }; };
  const fit = (box, a) => { const w = Math.min(box.w, box.h * a), h = w / a; return { x: box.x + (box.w - w) / 2, y: box.y + (box.h - h) / 2, w, h }; };

  const flipFrom = (node, from) => {
    node.style.transition = "none";
    node.style.transform = "none";
    const to = rel(node);
    node.style.transform = `translate(${from.x - to.x}px, ${from.y - to.y}px) scale(${from.w / to.w}, ${from.h / to.h})`;
    void node.offsetWidth;
    node.style.transition = "";
  };

  let cx = 0, cy = 0;
  const cur = {
    show(x, y, hand = false) { cur.jump(x, y); el.cur.classList.toggle("hand", hand); el.cur.classList.add("on"); },
    hide() { el.cur.classList.remove("on"); },
    jump(x, y) { cx = x; cy = y; el.cur.style.transition = "opacity .25s"; el.cur.style.transform = `translate(${x}px, ${y}px)`; },
    hand(on) { el.cur.classList.toggle("hand", on); },
    async move(x, y, ms, id) {
      const d = Math.hypot(x - cx, y - cy);
      ms = ms ?? Math.min(1100, Math.max(420, d * 2.1));
      el.cur.style.transition = `transform ${ms}ms cubic-bezier(.45,.05,.25,1), opacity .25s`;
      el.cur.style.transform = `translate(${x}px, ${y}px)`;
      cx = x; cy = y;
      await wait(ms, id);
    },
    async to(node, id, fx = 0.5, fy = 0.55, ms) { const r = rel(node); await cur.move(r.x + r.w * fx, r.y + r.h * fy, ms, id); },
    async click(id) {
      el.cur.classList.add("down"); await wait(110, id);
      el.cur.classList.remove("down", "click"); void el.cur.offsetWidth; el.cur.classList.add("click");
    },
  };

  const setScene = (s) => { root.dataset.scene = s; srcBtns.forEach((b) => { b.classList.toggle("on", b.dataset.scene === s); b.style.setProperty("--p", 0); }); };
  const prog = (s, p) => { const b = srcBtns.find((x) => x.dataset.scene === s); if (b) b.style.setProperty("--p", p); };
  const abc = (k) => { const i = "abc".indexOf(k); abcs.forEach((li, j) => { li.classList.toggle("on", j === i); li.classList.toggle("done", j < i); }); };
  const status = (t) => { el.status.textContent = t; };
  const toast = async (t, id) => { el.toast.textContent = t; el.toast.classList.add("on"); await wait(1500, id); el.toast.classList.remove("on"); };

  const tl = { key: null, ready: false, anims: [], starts: [], end: 0, head: [], rules: [] };
  const seek = (t) => { for (const a of tl.anims) { try { a.currentTime = t * 1000; } catch {  } } };
  function loadAnim(sc) {
    if (tl.key === sc.key) { if (tl.ready) seek(0); return; }
    tl.key = sc.key; tl.ready = false;
    el.anim.classList.remove("on");
    const fresh = el.anim.cloneNode(false);
    el.anim.replaceWith(fresh); el.anim = fresh;
    fresh.addEventListener("load", () => {
      const doc = fresh.contentDocument;
      if (!doc || tl.key !== sc.key) return;
      const st = doc.createElementNS(NS, "style"); st.textContent = HIDE; doc.documentElement.appendChild(st);
      cropBanner(doc);
      Object.assign(tl, measureTimeline(doc, sc.D.steps.length), animCode(doc), { ready: true });
      seek(0);
    });
    fresh.data = `static/data/p/${sc.D.example}/animation.svg`;
  }
  const tween = (t0, t1, ms, id) => new Promise((ok, no) => {
    const a = performance.now();
    const f = (now) => {
      if (id !== run) return no(new Error("stop"));
      const p = Math.min(1, (now - a) / ms);
      seek(t0 + (t1 - t0) * p);
      p < 1 ? requestAnimationFrame(f) : ok();
    };
    requestAnimationFrame(f);
  });

  function layoutStudio(D) {
    const s = S(), [, , vw, vh] = D.viewBox, wide = s.width >= 620, pad = 14, top = 48;
    root.classList.toggle("wide", wide);
    let area;
    if (wide) {
      const rail = Math.round(Math.min(270, Math.max(220, s.width * 0.3)));
      area = { x: pad, y: top, w: s.width - rail - pad * 3, h: s.height - top - pad - CAP };
      Object.assign(el.panel.style, { top: `${top}px`, width: `${rail}px` });
    } else {
      const bottom = Math.round(s.height * 0.6);
      area = { x: pad, y: top, w: s.width - pad * 2, h: bottom - top - CAP };
      Object.assign(el.panel.style, { top: `${bottom + 10}px`, width: "" });
    }
    Object.assign(el.capt.style, { left: `${area.x}px`, top: `${area.y + area.h + 8}px`, width: `${area.w}px`, height: `${CAP - 10}px` });
    const inner = fit({ x: area.x + 6, y: area.y + 6, w: area.w - 12, h: area.h - 12 }, vw / vh);
    Object.assign(el.fig.style, { left: `${inner.x - 6}px`, top: `${inner.y - 6}px`, width: `${inner.w + 12}px`, height: `${inner.h + 12}px` });
    el.over.setAttribute("viewBox", D.viewBox.join(" "));
  }
  const rect = (D, b, cls, pad = 3, rx = 4) => {
    const r = document.createElementNS(NS, "rect");
    Object.entries({ x: b[0] - pad, y: b[1] - pad, width: b[2] + 2 * pad, height: b[3] + 2 * pad, rx, class: cls }).forEach(([k, v]) => r.setAttribute(k, v));
    el.over.appendChild(r);
  };
  const badge = (D, b, n) => {
    const [vx, vy] = D.viewBox, g = document.createElementNS(NS, "g");
    const x = Math.max(vx + 12, b[0] - 2), y = Math.max(vy + 12, b[1] - 2);
    g.setAttribute("class", `t-badge c${(n - 1) % HUES}`);
    g.innerHTML = `<circle cx="${x}" cy="${y}" r="11"/><text x="${x}" y="${y + 4}" text-anchor="middle">${n}</text>`;
    g.style.transformOrigin = `${x}px ${y}px`;
    el.over.appendChild(g);
  };
  const clearOver = async (id) => { el.over.classList.add("fade"); await wait(300, id); el.over.innerHTML = ""; el.over.classList.remove("fade"); };
  const card = (on) => [el.style, el.code, el.plan, el.acode, el.exp].forEach((c) => {
    if (c === on) { c.classList.remove("out"); c.classList.add("on"); } else if (c.classList.contains("on")) { c.classList.remove("on"); c.classList.add("out"); }
  });

  function reset() {
    root.classList.remove("done");
    el.intake.classList.remove("away");
    el.drop.classList.remove("over", "has", "busy"); el.dropImg.removeAttribute("src");
    el.field.classList.remove("focus", "typed"); el.typed.textContent = ""; el.field.scrollLeft = 0;
    el.fetch.classList.remove("press", "busy"); el.bar.classList.remove("go");
    el.file.style.transition = "none"; el.file.style.opacity = 0; el.file.classList.remove("pdf");
    el.paper.classList.remove("on"); el.pages.classList.remove("out"); el.pages.innerHTML = ""; el.tray.innerHTML = ""; el.tray.className = "t-tray";
    el.ctx.classList.remove("on"); el.checks.innerHTML = "";
    el.studio.classList.remove("on"); el.fig.classList.remove("fly"); el.fig.style.transform = "none";
    el.png.style.opacity = 1; el.vec.style.opacity = 0; el.anim.classList.remove("on"); el.over.innerHTML = "";
    [el.style, el.code, el.plan, el.acode, el.exp].forEach((c) => c.classList.remove("on", "out"));
    el.capt.classList.remove("on"); el.captN.textContent = ""; el.captT.textContent = ""; el.acodeTxt.textContent = ""; el.acount.textContent = "";
    $$(".t-st", el.styles).forEach((x) => x.classList.remove("on")); el.go.classList.remove("press");
    el.exports.classList.remove("on"); $$("li", el.exports).forEach((x) => x.classList.remove("press"));
    el.toast.classList.remove("on"); cur.hide(); el.cur.classList.remove("hand", "down", "click");
    el.codeTxt.textContent = ""; el.count.textContent = ""; el.planList.innerHTML = ""; el.planList.classList.remove("play");
  }

  async function dragIn(sc, id) {
    const s = S();
    el.fileName.textContent = sc.file; el.fileMeta.textContent = sc.meta;
    el.file.classList.toggle("pdf", !!sc.paper);
    el.fileIc.textContent = sc.paper ? "PDF" : "";
    el.fileIc.style.backgroundImage = sc.paper ? "" : `url(static/hero/${sc.key}.png)`;
    const fw = el.file.offsetWidth, fh = el.file.offsetHeight;
    let fx = s.width - fw - 22, fy = s.height - fh - 20;
    el.file.style.transition = "none";
    el.file.style.transform = `translate(${fx}px, ${fy + 16}px)`;
    void el.file.offsetWidth;
    el.file.style.transition = "opacity .3s, transform .45s cubic-bezier(.22,1,.36,1)";
    el.file.style.opacity = 1; el.file.style.transform = `translate(${fx}px, ${fy}px)`;
    cur.show(fx + 30, fy + 30);
    await wait(650, id);

    await cur.click(id);
    const z = rel(el.drop);
    const tx = z.x + z.w / 2 - fw / 2, ty = z.y + z.h / 2 - fh / 2, ms = 1050;
    el.file.style.transition = `transform ${ms}ms cubic-bezier(.45,.05,.25,1)`;
    el.file.style.transform = `translate(${tx}px, ${ty}px) rotate(-2deg)`;
    setTimeout(() => id === run && el.drop.classList.add("over"), ms * 0.62);
    await cur.move(tx + 30, ty + 30, ms, id);

    el.file.style.transition = "opacity .25s, transform .3s ease";
    el.file.style.opacity = 0; el.file.style.transform = `translate(${tx}px, ${ty + 6}px) scale(.85)`;
    el.drop.classList.remove("over");
  }

  function pageGrid(P) {
    const W = el.pages.clientWidth - 2, H = el.pages.clientHeight - 2, n = P.pages.length, gap = 12;
    const cols = W < 480 ? Math.min(n, 3) : Math.min(n, 4), rows = Math.ceil(n / cols);
    const h = Math.min((H - gap * (rows - 1)) / rows, (W - gap * (cols - 1)) / cols / P.pageAspect);
    return { w: Math.floor(h * P.pageAspect), h: Math.floor(h) };
  }
  async function readPaper(sc, id) {
    const P = sc.P, base = `static/hero/papers/${P.arxiv}/`;
    el.ptitle.textContent = P.title;
    el.pmeta.textContent = sc.link ? `arXiv:${P.arxiv}` : `${P.totalPages} pages`;
    const g = pageGrid(P);
    el.pages.innerHTML = P.pages.map((src, i) => `<div class="t-pg" data-i="${i}" style="width:${g.w}px;height:${g.h}px"><img src="${base}${src}" alt=""><i class="beam"></i>${
      P.figures.filter((f) => f.page === i).map((f) => `<b class="t-box" data-n="${f.num}" style="left:${f.box[0] * 100}%;top:${f.box[1] * 100}%;width:${f.box[2] * 100}%;height:${f.box[3] * 100}%"><span>Fig. ${f.num}</span></b>`).join("")}</div>`).join("");
    el.intake.classList.add("away");
    el.paper.classList.add("on");
    const pgs = $$(".t-pg", el.pages);
    status(sc.link ? `Fetched ${P.title}` : `Reading ${P.title}`);
    for (const p of pgs) { p.classList.add("in"); await wait(sc.link ? 110 : 85, id); }
    await wait(350, id);

    status("Finding the figures on each page");
    for (const p of pgs) {
      p.classList.add("scan");
      for (const b of $$(".t-box", p)) {
        const f = P.figures.find((x) => x.num === +b.dataset.n);
        setTimeout(() => id === run && b.classList.add("in"), 750 * (f.box[1] + f.box[3] * 0.6));
      }
      await wait(170, id);
    }
    await wait(900, id);
    status(`Found ${P.figures.length} figures`);
    await wait(700, id);
  }
  async function splitFigures(sc, id) {
    const P = sc.P, base = `static/hero/papers/${P.arxiv}/`;
    status("Cutting the figures out of the pages");
    const n = P.figures.length;
    el.tray.style.gridTemplateColumns = `repeat(${S().width < 520 || n <= 4 ? 2 : 3}, minmax(0, 1fr))`;
    el.tray.innerHTML = P.figures.map((f) => `<div class="t-fc" data-n="${f.num}"><div class="im"><img src="${base}${f.src}" alt=""></div><p>Fig. ${f.num}<small>p. ${f.page + 1}</small></p></div>`).join("");
    const cards = $$(".t-fc", el.tray);

    for (const c of cards) {
      const f = P.figures.find((x) => x.num === +c.dataset.n), img = $("img", c), im = $(".im", c);
      const box = { x: 0, y: 0, w: im.clientWidth, h: im.clientHeight };
      const at = fit(box, f.aspect);
      Object.assign(img.style, { left: `${at.x}px`, top: `${at.y}px`, width: `${at.w}px`, height: `${at.h}px` });
      const src = rel($(`.t-box[data-n="${f.num}"]`, el.pages));
      flipFrom(img, src);
    }
    await frame();
    el.pages.classList.add("out");
    cards.forEach((c, i) => { const img = $("img", c); img.style.transitionDelay = `${i * 60}ms`; img.style.transform = "none"; });
    await wait(820 + n * 60, id);
    cards.forEach((c) => { $("img", c).style.transitionDelay = ""; c.classList.add("chrome"); });
    status(`${n} figures. Pick the one to animate`);
    await wait(700, id);
    return cards;
  }
  async function pickFigure(sc, cards, id) {
    const c = cards.find((x) => +x.dataset.n === sc.P.pick);
    const r = rel(c);
    cur.show(r.x + r.w * 1.35, r.y + r.h * 1.25, true);
    await wait(250, id);
    await cur.to($(".im", c), id, 0.55, 0.6, 900);
    c.classList.add("hover");
    await wait(380, id);
    await cur.click(id);
    c.classList.remove("hover"); c.classList.add("sel");
    el.tray.classList.add("picked");
    status(`Fig. ${sc.P.pick} selected`);
    await wait(520, id);
    cur.hide();
    return c;
  }
  async function takeContext(sc, id) {
    const P = sc.P, f = P.figures.find((x) => x.num === P.pick);
    status("Taking the caption, the method and the abstract as context");
    el.checks.innerHTML = [
      [`Fig. ${P.pick} caption`, `p. ${f.page + 1}`],
      ["Method section", `~${(Math.round(P.methodWords / 100) * 100).toLocaleString()} words`],
      ["Abstract", ""],
    ].map(([a, b]) => `<li>${esc(a)}<small>${esc(b)}</small></li>`).join("");
    el.ctx.classList.add("on");
    await wait(350, id);
    for (const li of $$("li", el.checks)) { li.classList.add("in"); await wait(380, id); }
    await wait(1300, id);
  }

  async function toStudio(sc, from, chip, id) {
    const D = sc.D;
    layoutStudio(D);
    el.png.src = `static/hero/${sc.key}.png`;
    el.vec.src = `static/data/p/${D.example}/diagram.svg`;
    el.chip.innerHTML = chip;
    el.stepsN.textContent = `${D.steps.length} steps`;
    el.studio.classList.add("on");
    el.fig.classList.remove("fly");
    flipFrom(el.fig, { x: from.x - 6, y: from.y - 6, w: from.w + 12, h: from.h + 12 });
    await frame();
    el.fig.classList.add("fly");
    el.fig.style.transform = "none";
    el.intake.classList.add("away");
    el.ctx.classList.remove("on");
    el.tray.classList.add("gone");
    el.paper.classList.remove("on");
    await wait(900, id);
  }
  async function pickStyle(id) {
    abc("b");
    status("2 · Choose an animation style");
    card(el.style);
    await wait(500, id);
    const chip = $(`.t-st[data-k="progressive_reveal"]`, el.styles);
    const r = rel(chip);
    cur.show(r.x + r.w * 0.8, r.y + r.h + 40, true);
    await wait(200, id);
    await cur.to(chip, id, 0.5, 0.45, 650);
    await cur.click(id);
    chip.classList.add("on");
    await wait(450, id);
    await cur.to(el.go, id, 0.5, 0.6, 700);
    await cur.click(id);
    el.go.classList.add("press");
    await wait(260, id);
    cur.hide();
  }
  async function convert(sc, id) {
    const D = sc.D;

    status("Reconstructing the figure as SVG code");
    card(null);
    await wait(280, id);
    card(el.code);
    const byId = new Map(D.parts.map((p) => [p.id, p.b]));
    const lh = parseFloat(getComputedStyle($("pre", el.code)).lineHeight) || 17;
    let parts = 0;
    const lines = [];
    for (const [i, ln] of D.code.entries()) {
      const rows = Math.max(3, Math.floor(($("pre", el.code).clientHeight - 14) / lh));
      if (i === 2) { el.png.style.opacity = 0; el.vec.style.opacity = 1; }
      lines.push(ln);
      el.codeTxt.innerHTML = lines.slice(-rows).map((l, j, a) => `<span class="${j === a.length - 1 ? "new" : ""}">${hl(l)}</span>`).join("\n");
      const m = ln.match(/id="([^"]+)"/);
      if (m && byId.has(m[1])) { rect(D, byId.get(m[1]), `t-ol c${parts % HUES}`); parts++; el.count.textContent = `${parts} parts`; }
      await wait(Math.max(55, Math.min(110, 2600 / D.code.length)), id);
    }
    await wait(500, id);
    await clearOver(id);

    status(`Parsing the structure and planning ${D.steps.length} steps`);
    card(el.plan);
    for (const [k, s] of D.steps.entries()) {
      if (s.box) { rect(D, s.box, `t-grp c${k % HUES}`, 5, 7); badge(D, s.box, k + 1); }
      const li = document.createElement("li");
      li.className = `c${k % HUES}`;
      li.innerHTML = `<span>${k + 1}</span><em>${esc(label(s.narrative))}</em>`;
      el.planList.appendChild(li);
      el.planList.scrollTop = el.planList.scrollHeight;
      await wait(Math.max(200, Math.min(330, 2600 / D.steps.length)), id);
    }
    await wait(600, id);
    await clearOver(id);

    for (let t = 0; !tl.ready && t < 30; t++) await wait(100, id);
    status("Writing each step's timing into the animation");
    card(el.acode);
    const rows = () => Math.max(3, Math.floor(($("pre", el.acode).clientHeight - 14) / lh));
    const code = [...tl.head];
    const show = (fresh) => { el.acodeTxt.innerHTML = code.slice(-rows()).map((l, j, a) => `<span class="${j >= a.length - fresh ? "new" : ""}">${hlCss(l)}</span>`).join("\n"); };
    show(0);
    await wait(500, id);
    el.vec.style.opacity = 0; el.anim.classList.add("on");
    el.capt.classList.add("on");
    const speed = tl.ready ? Math.max(1.4, tl.end / 8) : 1;
    for (let k = 0; k < D.steps.length; k++) {
      const add = tl.rules[k] || [`/* step ${k + 1} */`];
      code.push(...add); show(add.length);
      el.acount.textContent = `step ${k + 1} of ${D.steps.length}`;
      el.captN.textContent = k + 1; el.captT.textContent = D.steps[k].narrative;
      el.capt.classList.remove("swap"); void el.capt.offsetWidth; el.capt.classList.add("swap");
      status(`Animating, step ${k + 1} of ${D.steps.length}`);
      prog(root.dataset.scene, 0.6 + (0.3 * (k + 1)) / D.steps.length);
      if (tl.ready) {
        const a = tl.starts[k], b = Math.min(tl.end, (tl.starts[k + 1] ?? tl.end) - 0.05);
        await tween(a, b, Math.max(300, ((b - a) * 1000) / speed), id);
      }
      await wait(Math.max(650, Math.min(1100, 9000 / D.steps.length)), id);
    }
    code.push("</style>"); show(1);
    await wait(500, id);
  }
  async function exportIt(sc, id) {
    abc("c");
    el.capt.classList.remove("on");
    status("3 · Export it");
    card(el.exp);
    await wait(750, id);
    const li = $(`li[data-x="${sc.export}"]`, el.exports);
    const r = rel(li);
    cur.show(r.x + r.w / 2 + 50, r.y - 30, true);
    await wait(150, id);
    await cur.to(li, id, 0.5, 0.5, 650);
    await cur.click(id);
    li.classList.add("press");
    await wait(250, id);
    cur.hide();
    await toast(sc.saved, id);
    root.classList.add("done");
  }

  async function scene(name, id) {
    const sc = SCENES[name];
    reset();
    srcBtns.forEach((b) => b.style.setProperty("--p", 0));
    setScene(name);
    abc("a");
    loadAnim(sc);
    await frame();
    if (name === "figure") {
      status("1 · Upload a figure");
      await wait(400, id);
      await dragIn(sc, id); prog(name, 0.2);
      el.dropImg.src = `static/hero/${sc.key}.png`;
      el.drop.classList.add("has");
      status(`${sc.file} added`);
      await wait(900, id);
      const box = rel(el.dropImg), [, , vw, vh] = sc.D.viewBox;
      await toStudio(sc, fit(box, vw / vh), sc.chip, id);
    } else {
      if (name === "pdf") {
        status("1 · Upload the paper PDF");
        await wait(400, id);
        await dragIn(sc, id);
        el.drop.classList.add("busy");
        await wait(1100, id);
      } else {
        status("1 · Paste an arXiv link");
        await wait(400, id);
        const s = S();
        cur.show(s.width * 0.5, s.height * 0.92);
        await wait(250, id);
        await cur.to(el.field, id, 0.3, 0.55, 800);
        await cur.click(id);
        el.field.classList.add("focus");
        await wait(250, id);
        for (const ch of sc.link) { el.typed.textContent += ch; el.field.classList.add("typed"); el.field.scrollLeft = 1e4; await wait(42, id); }
        await wait(300, id);
        cur.hand(true);
        await cur.to(el.fetch, id, 0.5, 0.55, 600);
        await cur.click(id);
        el.fetch.classList.add("press", "busy");
        el.field.classList.remove("focus");
        status(`Fetching arXiv:${sc.P.arxiv}`);
        await wait(150, id);
        cur.hide();
        el.bar.classList.add("go");
        await wait(1450, id);
      }
      prog(name, 0.12);
      await readPaper(sc, id); prog(name, 0.3);
      const cards = await splitFigures(sc, id);
      const c = await pickFigure(sc, cards, id); prog(name, 0.42);
      await takeContext(sc, id);
      const from = rel($("img", c));
      await toStudio(sc, from, sc.chip, id);
    }
    prog(name, 0.5);
    await pickStyle(id); prog(name, 0.58);
    await convert(sc, id); prog(name, 0.9);
    await exportIt(sc, id); prog(name, 1);
    await wait(1800, id);
  }

  let at = 0;
  async function loop(from) {
    const id = ++run;
    at = from;
    try {
      for (;;) {
        await scene(ORDER_S[at], id);
        at = (at + 1) % ORDER_S.length;
      }
    } catch {  }
  }

  async function still(name) {
    run++;
    const sc = SCENES[name];
    reset(); setScene(name); abc("c");
    loadAnim(sc);
    layoutStudio(sc.D);
    el.png.src = `static/hero/${sc.key}.png`;
    el.studio.classList.add("on"); el.intake.classList.add("away");
    el.chip.innerHTML = sc.chip;
    card(el.exp);
    const end = () => { if (tl.ready && tl.key === sc.key) { seek(tl.end); el.anim.classList.add("on"); el.png.style.opacity = 0; } else setTimeout(end, 150); };
    end();
    status("Ready to export");
    root.classList.add("done");
  }

  let paused = false;
  const setPaused = (p) => {
    paused = p;
    el.replay.setAttribute("aria-pressed", String(p));
    $("span", el.replay).textContent = p ? "Play" : "Pause";
    root.classList.toggle("paused", p);
  };
  el.replay.addEventListener("click", () => {
    if (reduce) return still(ORDER_S[(at + 1) % ORDER_S.length]), (at = (at + 1) % ORDER_S.length);
    if (paused) { setPaused(false); loop(at); } else { setPaused(true); run++; cur.hide(); }
  });
  srcBtns.forEach((b, i) => b.addEventListener("click", () => { setPaused(false); if (reduce) still(b.dataset.scene); else loop(i); }));

  addEventListener("resize", () => { if (el.studio.classList.contains("on")) layoutStudio(SCENES[root.dataset.scene || "figure"].D); });
  if (reduce) { still("figure"); return; }

  let seen = false;
  new IntersectionObserver((es) => {
    const vis = es.some((e) => e.isIntersecting);
    if (vis && !seen) { seen = true; if (!paused) loop(at); } else if (!vis && seen) { seen = false; run++; }
  }, { threshold: 0.3 }).observe(root);
}

function label(t) {
  let x = String(t).trim()
    .replace(/^(Next|Then|Finally|First|Alternatively|After that|Afterwards|Meanwhile|In parallel|At the same time|Lastly)\b,?\s*/i, "")
    .replace(/^(the (pipeline|flowchart|process|diagram|figure|method) (begins|starts|opens) (with|at|from) )/i, "");
  x = x.split(/(?<=[.!?;:])\s+/)[0].replace(/[.,;:]$/, "");
  return x.charAt(0).toUpperCase() + x.slice(1);
}

const CAP = 52;
function animCode(doc) {
  const css = [...doc.querySelectorAll("style")].map((x) => x.textContent).join("\n");
  const rules = [...css.matchAll(/^[ \t]*(#[^{}]+?)\s*\{\s*animation-delay:\s*([\d.]+s);\s*\}/gm)].map((m) => {
    const sel = m[1].split(",").map((x) => x.trim());
    return [...sel.map((x, i) => `  ${x}${i < sel.length - 1 ? "," : " {"}`), `    animation-delay: ${m[2]}; }`];
  });
  const name = (css.match(/animation-name:\s*([\w-]+)/) || [])[1] || "fadeIn";
  const dur = (css.match(/animation-duration:\s*([\d.]+s)/) || [])[1] || "0.5s";
  const head = ["<style>", "  .part { opacity: 0;", `    animation: ${name} ${dur} forwards; }`, `  @keyframes ${name} {`, "    to { opacity: 1; } }"];
  return { head, rules };
}
function hlCss(line) {
  return esc(line)
    .replace(/(#[\w-]+|\.part)/g, '<b class="t">$1</b>')
    .replace(/(animation(?:-delay)?|opacity)(:)/g, '<i class="a">$1</i>$2')
    .replace(/(\d+(?:\.\d+)?s)\b/g, '<em class="v">$1</em>');
}
function esc(t) { return String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c])); }
function hl(line) {
  return esc(line)
    .replace(/(&lt;\/?)([a-z]+)/g, '$1<b class="t">$2</b>')
    .replace(/([a-z-]+)=(&quot;[^&]*?&quot;)/g, '<i class="a">$1</i>=<em class="v">$2</em>');
}
