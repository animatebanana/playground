

import { animPlayer } from "./vendor/animplayer.js";
import * as EX from "./exports.js?v=4";
import { ORDER as STYLE_ORDER, STYLE_INFO, cropBanner } from "./styledemo.js";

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

function openFigure(f, style = null) {
  if (!f) return;
  const e = f.items.find((x) => x.style === style) || f.items[0];
  $$(".ex").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.fig === f.key)));
  $(".style-pick").innerHTML = f.items.length > 1 ? f.items.map((x) => `<button type="button" role="radio" aria-checked="${x.id === e.id}" data-id="${esc(x.id)}"><i class="st st-${x.style}"></i>${esc(STYLE_INFO[x.style]?.name || x.style)}</button>`).join("") : "";
  $(".style-pick").onclick = (ev) => { const b = ev.target.closest("[data-id]"); if (b) openFigure(f, f.items.find((x) => x.id === b.dataset.id).style); };
  load({ id: e.id, name: e.name, style: e.style });
}

async function load(p) {
  $$(".cur-name").forEach((b) => (b.textContent = p.name));
  player?.destroy();
  const host = $(".player-host");
  host.innerHTML = `<div class="player-empty">Loading…</div>`;
  try {
    const dir = `${DATA}/p/${encodeURIComponent(p.id)}`;
    const state = await api(`${dir}/state.json`);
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
  if (!cur) return toast("Pick an example first.");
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

(async () => {
  exportBar(); dropdowns(); page(); wire();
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
