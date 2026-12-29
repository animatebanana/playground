
import { ORDER, STYLE_INFO, styleDemo } from "./styledemo.js";

const $ = (s, r = document) => r.querySelector(s);
const sec = $("#styles");
if (sec) {
  const list = $(".sg-list", sec), frame = $("iframe", sec), line = $(".sg-line", sec), cam = $(".sg-cam", sec);
  let cur = ORDER[0], pz = false, started = false;
  list.innerHTML = ORDER.map((k, i) => `<button type="button" role="tab" data-k="${k}" aria-selected="${!i}" tabindex="${i ? -1 : 0}">
      <span class="sg-tile">${styleDemo(k)}</span><span class="sg-txt"><em>${String(i + 1).padStart(2, "0")}</em><b>${STYLE_INFO[k].name}</b><small>${STYLE_INFO[k].cap}</small></span></button>`).join("");
  const name = $(".sg-name", sec), stage = $(".sg-stage", sec);
  const AB = () => frame.contentWindow?.AB;
  const pick = (k, focus) => {
    cur = k;
    list.querySelectorAll("[data-k]").forEach((b) => { const on = b.dataset.k === k; b.setAttribute("aria-selected", String(on)); b.tabIndex = on ? 0 : -1; if (on && focus) b.focus(); });
    name.textContent = STYLE_INFO[k].name; stage.dataset.k = k;
    AB()?.load(STYLE_INFO[k].player, pz);
  };
  name.textContent = STYLE_INFO[cur].name; stage.dataset.k = cur;
  list.addEventListener("click", (e) => { const b = e.target.closest("[data-k]"); if (b) pick(b.dataset.k); });
  list.addEventListener("keydown", (e) => {
    const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!d) return;
    e.preventDefault();
    pick(ORDER[(ORDER.indexOf(cur) + d + ORDER.length) % ORDER.length], true);
  });
  cam.addEventListener("click", () => {
    pz = !pz; cam.setAttribute("aria-checked", String(pz));
    AB()?.setPz(pz);
  });
  frame.addEventListener("load", () => AB()?.load(STYLE_INFO[cur].player, pz));

  setInterval(() => {
    const ab = AB(); if (!ab) return;
    const t = ab.time(); let text = "";
    for (const c of ab.cues()) if (t >= c.start) text = c.text;
    if (line.textContent !== text) line.textContent = text;
  }, 250);

  new IntersectionObserver((es, io) => {
    if (started || !es.some((e) => e.isIntersecting)) return;
    started = true; io.disconnect();
    frame.src = `static/styles/player.html?s=${STYLE_INFO[cur].player}`;
  }, { rootMargin: "300px" }).observe(sec);
}
