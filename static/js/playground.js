

import { animPlayer } from "./vendor/animplayer.js";
import * as EX from "./exports.js?v=4";
import { ORDER as STYLE_ORDER, STYLE_INFO, styleDemo, cropBanner } from "./styledemo.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const api = async (url, opts) => { const r = await fetch(url, opts); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `${r.status}`); return j; };
const ORDER = STYLE_ORDER;
const DATA = "static/data";

let examples = [], cur = null, player = null, busy = false;

function toast(msg, ms = 3200) {
  const t = $(".toast");
  t.textContent = msg; t.classList.add("on");
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("on"), ms);
}

function figures() {
  const by = new Map();
  for (const e of examples) {
    const k = e.figure || e.id;
    if (!by.has(k)) by.set(k, { key: k, name: e.name, items: [] });
    by.get(k).items.push(e);
  }
  for (const f of by.values()) f.items.sort((a, b) => ORDER.indexOf(a.style) - ORDER.indexOf(b.style));
  return [...by.values()];
}

function renderExamples() {
  $(".ex-list").innerHTML = figures().map((f) => `<li><button type="button" class="ex" data-fig="${esc(f.key)}" aria-pressed="false">
      <span class="ex-pic"><img src="${DATA}/p/${esc(f.items[0].id)}/figure.png" alt="" loading="lazy"></span>
      <span class="ex-name">${esc(f.name)}</span>
      <span class="ex-tags">${f.items.map((e) => `<i class="st st-${e.style}" title="${esc(STYLE_INFO[e.style]?.name || e.style)}"></i>`).join("")}<small>${f.items.length > 1 ? `${f.items.length} animation styles` : esc(STYLE_INFO[f.items[0].style]?.name || "")}</small></span>
    </button></li>`).join("");
  $(".ex-list").onclick = (e) => {
    const b = e.target.closest(".ex");
    if (b) openFigure(figures().find((f) => f.key === b.dataset.fig));
  };
}

function openFigure(f) {
  if (!f) return;
  runId++;
  player?.destroy(); player = null; cur = null;
  document.body.classList.remove("has-anim");
  $$(".ex").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.fig === f.key)));
  $(".style-pick").innerHTML = "";
  $(".meta").innerHTML = `<b>${esc(f.name)}</b><span>Choose an animation style</span>`;
  const by = Object.fromEntries(f.items.map((x) => [x.style, x]));
  const host = $(".player-host");
  host.innerHTML = `<div class="choose">
      <div class="ch-fig"><img src="${DATA}/p/${esc(f.items[0].id)}/figure.png" alt="${esc(f.name)}"></div>
      <div class="ch-side">
        <p class="ch-h"><b>Animation style</b><button type="button" class="btn btn-dark ch-go" disabled>Animate</button></p>
        <ul class="ch-list" role="radiogroup" aria-label="Animation style">${ORDER.map((k) => `<li><button type="button" role="radio" class="ch-st" data-style="${k}" aria-checked="false"${by[k] ? "" : ' aria-disabled="true" tabindex="-1"'}>${styleDemo(k)}<b>${esc(STYLE_INFO[k].name)}</b></button></li>`).join("")}</ul>
      </div></div>`;
  let pick = null;
  const go = $(".ch-go", host);
  $(".ch-list", host).addEventListener("click", (e) => {
    const b = e.target.closest(".ch-st");
    if (!b || b.getAttribute("aria-disabled") === "true") return;
    pick = by[b.dataset.style];
    $$(".ch-st", host).forEach((x) => x.setAttribute("aria-checked", String(x === b)));
    go.disabled = false;
    go.classList.add("ready");
  });
  go.addEventListener("click", () => { if (pick) load({ id: pick.id, name: pick.name, style: pick.style, fig: f.key }); });
}

const STAGES = [
  { k: "code", label: "Code", head: "Converting to code", ms: 2600 },
  { k: "plan", label: "Plan", head: "Planning the sequence", ms: 2600 },
  { k: "render", label: "Render", head: "Rendering the animation", ms: 2400 },
];
let runId = 0;

function pipeline(host) {
  const id = ++runId;
  host.innerHTML = `<div class="prog" aria-live="polite">
      <div class="solo-label">${STAGES[0].head}</div>
      <div class="pbar" data-stage="code" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
        <div class="pbar-track"><div class="pbar-fill"></div><div class="pbar-rider"><img src="static/img/rider-code.png" alt=""></div></div>
        <ol class="pbar-steps" aria-hidden="true">${STAGES.map((x) => `<li data-k="${x.k}">${x.label}</li>`).join("")}</ol>
      </div>
      <div class="solo-eta">Step 1 of ${STAGES.length}</div>
    </div>`;
  const pbar = $(".pbar", host), fill = $(".pbar-fill", host), rider = $(".pbar-rider", host), img = $("img", rider);
  const label = $(".solo-label", host), eta = $(".solo-eta", host), lis = $$(".pbar-steps li", host);
  const n = STAGES.length, total = STAGES.reduce((a, x) => a + x.ms, 0);
  const ease = (x) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);
  return new Promise((resolve) => {
    const t0 = performance.now();
    let shown = -1;
    const tick = (now) => {
      if (id !== runId) return resolve(false);
      const t = Math.min(total, now - t0);
      let at = 0, k = n, inner = 1;
      for (let i = 0; i < n; i++) { if (t < at + STAGES[i].ms) { k = i; inner = (t - at) / STAGES[i].ms; break; } at += STAGES[i].ms; }
      const cur = Math.min(k, n - 1);
      if (cur !== shown) {
        shown = cur;
        const st = STAGES[cur];
        pbar.dataset.stage = st.k; img.src = `static/img/rider-${st.k}.png`;
        label.textContent = st.head; eta.textContent = `Step ${cur + 1} of ${n}`;
      }
      lis.forEach((li, i) => { li.className = i < k ? "done" : i === k ? "run" : ""; });
      const f = k >= n ? 1 : (k + ease(inner)) / n, full = f >= 0.999;
      const slant = full ? 0 : STAGES[cur].k === "render" ? 8 : 30;
      pbar.style.setProperty("--slant", `${slant}px`);
      fill.style.width = full ? "100%" : `calc(${(f * 100).toFixed(2)}% + ${slant / 2}px)`;
      const rw = rider.offsetWidth || 30;
      rider.style.left = `clamp(${rw / 2 + 10}px, ${(f * 100).toFixed(2)}%, calc(100% - ${rw / 2 + 14}px))`;
      pbar.setAttribute("aria-valuenow", String(Math.round(f * 100)));
      if (t < total) requestAnimationFrame(tick); else setTimeout(() => resolve(id === runId), 500);
    };
    requestAnimationFrame(tick);
  });
}

async function load(p) {
  $$(".cur-name").forEach((b) => (b.textContent = p.name));
  player?.destroy();
  player = null; cur = null;
  const host = $(".player-host");
  const dir = `${DATA}/p/${encodeURIComponent(p.id)}`;
  $(".meta").innerHTML = `<b>${esc(p.name)}</b><span>${esc(STYLE_INFO[p.style]?.name || p.style)} · animating</span>`;
  try {
    const got = api(`${dir}/state.json`);
    got.catch(() => {});
    if (!(await pipeline(host))) return;
    const state = await got;
    cur = { ...p, state, svg: `${dir}/animation.svg`, diagram: `${dir}/diagram.svg` };
    host.innerHTML = "";
    player = animPlayer(host, cur.svg, () => cur.state, { autoplay: true });
    const obj = host.querySelector("object");
    obj?.addEventListener("load", () => cropBanner(obj.contentDocument));
    $(".meta").innerHTML = `<b>${esc(p.name)}</b><span>${esc(STYLE_INFO[p.style]?.name || p.style)} · ${state.steps.length} steps</span>`;
    document.body.classList.add("has-anim");
  } catch (e) {
    host.innerHTML = `<div class="player-empty">This animation couldn't be loaded (${esc(e.message)}).</div>`;
    cur = null;
  }
}

function exportBar() {
  const fs = $$(".xf").filter((b) => !b.hidden);
  const pick = (x) => {
    fs.forEach((f) => f.setAttribute("aria-checked", String(f.dataset.x === x)));
    $$(".xo").forEach((o) => { o.hidden = o.dataset.x !== x; });
  };
  fs.forEach((f) => { f.onclick = () => pick(f.dataset.x); });
  window.__pickExport = pick;
}

function page() {
  const em = $(".rot em"), words = em.dataset.words.split("|");
  let w = 0;
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) setInterval(() => {
    em.classList.add("out");
    setTimeout(() => { w = (w + 1) % words.length; em.textContent = words[w]; em.classList.remove("out"); }, 350);
  }, 2600);
  const bar = $(".topbar");
  const onScroll = () => bar.classList.toggle("scrolled", scrollY > 8);
  addEventListener("scroll", onScroll, { passive: true }); onScroll();
  const toExamples = (e) => {
    e.preventDefault();
    $("#playground").scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" });
    const l = $(".ex-list"); l.classList.remove("hi"); void l.offsetWidth; l.classList.add("hi");
  };
  $$("[data-start], [data-examples]").forEach((a) => a.addEventListener("click", toExamples));
  const links = $$(".nav a"), secs = links.map((a) => $(a.getAttribute("href")));

  let spyQueued = false;
  const spy = () => {
    spyQueued = false;
    const line = innerHeight * 0.4;
    let on = -1;
    secs.forEach((sec, i) => { if (sec && sec.getBoundingClientRect().top <= line) on = i; });
    if (on >= 0 && secs[on].getBoundingClientRect().bottom < line) on = -1;
    links.forEach((a, i) => a.classList.toggle("on", i === on));
  };
  const queueSpy = () => { if (!spyQueued) { spyQueued = true; requestAnimationFrame(spy); } };
  addEventListener("scroll", queueSpy, { passive: true });
  addEventListener("resize", queueSpy);
  new ResizeObserver(queueSpy).observe(document.body);
  spy();
}

function progress(card) {
  const p = $(".xprog", card);
  p.hidden = false;
  return {
    set: (line, f) => { $(".xl", p).textContent = line; $(".meter i", p).style.width = `${Math.round(Math.max(0, Math.min(1, f)) * 100)}%`; },
    done: () => { p.hidden = true; },
  };
}

async function run(kind) {
  if (!cur) return toast(runId ? "One moment: the animation is still being made." : "Pick an example first.");
  if (busy) return toast("One moment: something else is being made.");
  const card = $(`.xo[data-x="${kind.split("-")[0]}"]`);
  const base = EX.fileBase(cur.name);
  busy = true;
  const pr = card ? progress(card) : null;
  try {
    if (kind === "mp4") {
      pr.set("Getting ready…", 0.02);
      const r = await EX.mp4(cur.svg, cur.state, { captions: $('[name="mp4-cc"]').checked, onProgress: (p) => pr.set(p.line, p.f) });
      EX.save(`${base}.${r.ext}`, r.blob);
      toast(r.ext === "mp4" ? `Saved ${base}.mp4 (${mb(r.blob.size)}).` : `Saved ${base}.${r.ext}: this browser recorded WebM.`);
    } else if (kind === "html" || kind === "html-preview") {
      pr.set("Wrapping the SVG in a player…", 0.4);
      const blob = EX.htmlPlayer(await svgText(), cur.state, { name: cur.name, loop: $('[name="html-loop"]').checked });
      if (kind === "html") { EX.save(`${base}.html`, blob); toast(`Saved ${base}.html (${mb(blob.size)}).`); }
      else preview(blob);
    } else if (kind === "ppt") {
      pr.set("Cutting the figure into its parts…", 0.05);
      const blob = await EX.pptx(await (await fetch(cur.diagram)).text(), cur.state, { name: cur.name, advance: $('[name="ppt-advance"]').value,
        onProgress: (k, n) => pr.set(`Cutting the figure into its parts: ${k} of ${n}`, 0.05 + 0.9 * k / n) });
      EX.save(`${base}.pptx`, blob);
      toast(`Saved ${base}.pptx (${mb(blob.size)}).`);
    }
  } catch (e) {
    console.error(e);
    toast(`Couldn't make it: ${e.message}`, 5000);
  } finally { busy = false; pr?.done(); }
}
const mb = (n) => (n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1e3))} KB`);
let svgCache = { url: null, text: "" };
async function svgText() {
  if (svgCache.url !== cur.svg) svgCache = { url: cur.svg, text: await (await fetch(cur.svg)).text() };
  return svgCache.text;
}

function preview(blob) {
  const d = $("dialog.preview"), f = $("iframe", d);
  f.src = URL.createObjectURL(blob);
  d.showModal();
  $(".x-close", d).onclick = () => d.close();
  d.onclose = () => { if (f.src.startsWith("blob:")) URL.revokeObjectURL(f.src); f.src = "about:blank"; };
}

function wire() {
  document.addEventListener("click", (e) => {
    const g = e.target.closest("[data-go]");
    if (!g) return;
    const k = g.dataset.go;
    run(k);
  });
}

function uploadSwitch() {
  const sw = $(".own-sw");
  if (!sw) return;
  const opts = $$("[data-up]", sw), btn = $(".own-btn"), label = $(".own-l");
  const set = (v, focus = false) => {
    sw.dataset.v = v;
    opts.forEach((o) => { const on = o.dataset.up === v; o.setAttribute("aria-checked", String(on)); o.tabIndex = on ? 0 : -1; if (on && focus) o.focus(); });
    btn.dataset.kind = v;
    label.textContent = v === "paper" ? "Upload your paper" : "Upload your figure";
  };
  opts.forEach((o) => {
    o.addEventListener("click", () => set(o.dataset.up));
    o.addEventListener("keydown", (e) => { if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(e.key)) { e.preventDefault(); set(sw.dataset.v === "figure" ? "paper" : "figure", true); } });
  });
  let drag = null;
  sw.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, moved: false }; sw.setPointerCapture(e.pointerId); });
  sw.addEventListener("pointermove", (e) => {
    if (!drag) return;
    const r = sw.getBoundingClientRect(), f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    if (Math.abs(e.clientX - drag.x) > 4) { drag.moved = true; sw.classList.add("drag"); sw.style.setProperty("--f", f.toFixed(3)); }
  });
  const end = (e) => {
    if (!drag) return;
    const r = sw.getBoundingClientRect(); set((e.clientX - r.left) / r.width > 0.5 ? "paper" : "figure");
    sw.classList.remove("drag"); sw.style.removeProperty("--f"); drag = null;
  };
  sw.addEventListener("pointerup", end); sw.addEventListener("pointercancel", end);
}

(async () => {
  uploadSwitch(); exportBar(); dropdowns(); page(); wire();
  try { examples = await api(`${DATA}/examples.json`); } catch { examples = []; }
  renderExamples();
  if (location.search) history.replaceState(null, "", location.pathname + location.hash);
})();

function dropdowns() {
  const HINT = { click: "The next step on each click", auto: "Steps follow the narration's timing" };
  for (const sel of document.querySelectorAll(".xbar select")) {
    const opts = [...sel.options];
    const dd = document.createElement("div");
    dd.className = "dd";
    dd.innerHTML = `<button type="button" class="dd-btn" aria-haspopup="listbox" aria-expanded="false" aria-label="${esc(sel.getAttribute("aria-label") || "")}"><span></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6.5 9.5 5.5 5.5 5.5-5.5"/></svg></button>
      <ul class="dd-list" role="listbox" hidden>${opts.map((o) => `<li role="option" data-v="${esc(o.value)}" tabindex="-1"><b>${esc(o.textContent)}</b>${HINT[o.value] ? `<small>${esc(HINT[o.value])}</small>` : ""}</li>`).join("")}</ul>`;
    sel.classList.add("dd-native"); sel.tabIndex = -1; sel.setAttribute("aria-hidden", "true");
    sel.after(dd);
    const btn = dd.querySelector(".dd-btn"), list = dd.querySelector(".dd-list"), items = [...list.children];
    const sync = () => { btn.querySelector("span").textContent = sel.selectedOptions[0]?.textContent || ""; items.forEach((li) => li.setAttribute("aria-selected", String(li.dataset.v === sel.value))); };
    const open = (on) => {
      list.hidden = !on; btn.setAttribute("aria-expanded", String(on)); dd.classList.toggle("open", on);
      if (on) (items.find((li) => li.dataset.v === sel.value) || items[0]).focus();
    };
    const choose = (v) => { if (sel.value !== v) { sel.value = v; sel.dispatchEvent(new Event("change", { bubbles: true })); } sync(); open(false); btn.focus(); };
    btn.addEventListener("click", () => open(list.hidden));
    list.addEventListener("click", (e) => { const li = e.target.closest("li"); if (li) choose(li.dataset.v); });
    list.addEventListener("keydown", (e) => {
      const i = items.indexOf(document.activeElement);
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus(); }
      else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (i >= 0) choose(items[i].dataset.v); }
      else if (e.key === "Escape" || e.key === "Tab") { open(false); btn.focus(); }
    });
    document.addEventListener("click", (e) => { if (!dd.contains(e.target)) open(false); });
    sel.addEventListener("change", sync);
    sync();
  }
}
