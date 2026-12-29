

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

export const FILMS = {
  ppt: {
    slug: "powerpoint", name: "PowerPoint slide",
    steps: [
      { s: "Download", t: "Download the slide", p: "Pick PowerPoint in the export bar and choose whether each step waits for a click or plays on its own. Download PPTX gives you one slide with the whole animation on it." },
      { s: "Present", t: "Present it", p: "Open the file and start the slide show. Each click brings in the next part of the figure. The narration for every step is in the speaker notes, so you can read from them while you talk." },
      { s: "Edit", t: "Change the timing", p: "The steps are ordinary PowerPoint animations. Here one part gets a short delay, a slower entrance and some transparency in the Animation Pane, and Preview shows the result." },
    ],
  },
  mp4: {
    slug: "mp4-video", name: "MP4 video",
    steps: [
      { s: "Download", t: "Download the video", p: "Pick MP4 video and leave captions on if you want the narration written on screen. The video renders in your browser and saves as a 1080p file." },
      { s: "Play", t: "Play it", p: "It opens in any video player. The narration is spoken over the animation, and the captions follow along at the bottom." },
      { s: "Trim", t: "Trim it", p: "It's a regular MP4, so any editor can cut it. Here one ffmpeg command keeps the first 20 seconds without re-encoding, and the shorter clip plays right away." },
    ],
  },
  html: {
    slug: "svg-player", name: "HTML player",
    steps: [
      { s: "Download", t: "Download the player", p: "Pick HTML player and click Download HTML. You get one .html file with the figure, the steps and the narration inside it." },
      { s: "Add", t: "Add it to your site", p: "Put the file in your website's folder next to index.html, then add one iframe that points to it where the figure should go." },
      { s: "Your page", t: "See it on your page", p: "Open the page and the figure plays in place, with its own controls and captions. Visitors can pause it or step through it." },
    ],
  },
  svg: {
    slug: "embed-svg", name: "SVG snippet",
    steps: [
      { s: "Copy", t: "Copy the SVG code", p: "Pick SVG snippet, choose how long each step holds (here 1.5 s), and click Copy code, or Download .svg for a file. The preview shows exactly what you are copying." },
      { s: "Read", t: "Read the code in VS Code", p: "It is plain SVG with CSS keyframes. Every part keeps a readable id, such as text_input_image, so you can find any step and change its timing or look." },
      { s: "Paste", t: "Paste it into your website", p: "Paste the snippet into your page's HTML where the figure should go and save. The figure animates on its own: no script and no extra files." },
    ],
  },
};
const ORDER = ["ppt", "mp4", "html"];
const src = (x, ext) => `static/media/films/${x}.${ext}?v=14`;
const PLAY = '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z"/></svg>', PAUSE = '<svg viewBox="0 0 24 24"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>';

const box = $("#xs");
if (box) start();

async function start() {
  let marks = {};
  try { marks = await (await fetch("static/media/films/films.json?v=14")).json(); } catch {  }
  const v = $("video", box), bar = $(".xs-bar", box), list = $(".xs-steps", box), pp = $(".xs-pp", box);
  const tabs = $$(".xt [role=tab]");
  let x = null, user = false, inView = false;

  const starts = () => {
    const m = marks[x];
    if (m && m.length === 3) return m;
    const d = v.duration || 30;
    return [0, d / 3, (2 * d) / 3];
  };
  const clock = (t) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  const part = (t) => { const s = starts(); return t >= s[2] ? 2 : t >= s[1] ? 1 : 0; };

  function show(nx, { focus = false } = {}) {
    if (nx === x) return;
    x = nx;
    const F = FILMS[x];
    box.dataset.x = x;
    tabs.forEach((t) => { const on = t.dataset.x === x; t.setAttribute("aria-selected", String(on)); t.tabIndex = on ? 0 : -1; if (on && focus) t.focus(); });
    $(".xs-h", box).textContent = F.name;
    const at = starts();
    list.innerHTML = F.steps.map((S, k) => `<li data-k="${k}"><button type="button" aria-label="Jump to step ${k + 1}: ${S.t}"><span class="xs-n">${k + 1}</span><b>${S.t}</b><em class="xs-at">${clock(at[k])}</em></button><p>${S.p}</p></li>`).join("");
    bar.innerHTML = F.steps.map((S, k) => `<li data-k="${k}" title="Jump to: ${S.t}"><i></i><span>${k + 1} · ${S.s}</span></li>`).join("");
    v.setAttribute("aria-label", `${F.name}: ${F.steps.map((S) => S.t.toLowerCase()).join(", then ")}`);
    v.poster = src(x, "jpg");
    v.src = src(x, "mp4");
    sync(0);
    if (inView && !calm && !user) v.play().catch(() => {});
  }

  function sync(t) {
    const s = starts(), k = part(t), d = v.duration || 0;
    $$("li", list).forEach((li, j) => li.classList.toggle("on", j === k));
    $$("li", bar).forEach((li, j) => {
      const a = s[j], b = j < 2 ? s[j + 1] : d || a + 1;
      li.style.flexGrow = String(Math.max(0.1, b - a));
      li.classList.toggle("on", j === k);
      $("i", li).style.width = `${j < k ? 100 : j > k ? 0 : Math.min(100, ((t - a) / Math.max(0.01, b - a)) * 100)}%`;
    });
  }
  const seekTo = (k) => { v.currentTime = starts()[k] + 0.01; sync(v.currentTime); if (!user) v.play().catch(() => {}); };
  const drawPP = () => { pp.innerHTML = v.paused ? PLAY : PAUSE; box.classList.toggle("paused", v.paused); };

  v.addEventListener("timeupdate", () => sync(v.currentTime));
  v.addEventListener("loadedmetadata", () => { const at = starts(); $$(".xs-at", list).forEach((e, k) => { e.textContent = clock(at[k]); }); sync(v.currentTime); });
  v.addEventListener("ended", () => { v.currentTime = 0; if (!user) v.play().catch(() => {}); });
  v.addEventListener("play", drawPP); v.addEventListener("pause", drawPP);
  const toggle = () => { if (v.paused) { user = false; v.play().catch(() => {}); } else { user = true; v.pause(); } };
  pp.onclick = toggle; v.onclick = toggle;
  list.addEventListener("click", (e) => { const li = e.target.closest("li[data-k]"); if (li) seekTo(+li.dataset.k); });
  bar.addEventListener("click", (e) => { const li = e.target.closest("li[data-k]"); if (li) seekTo(+li.dataset.k); });
  tabs.forEach((t, i) => {
    t.onclick = () => show(t.dataset.x);
    t.onkeydown = (e) => {
      const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (d) { e.preventDefault(); show(tabs[(i + d + tabs.length) % tabs.length].dataset.x, { focus: true }); }
    };
  });
  new IntersectionObserver((es) => es.forEach((e) => {
    inView = e.isIntersecting;
    if (inView && !user && !calm) v.play().catch(() => {}); else if (!inView) v.pause();
  }), { threshold: 0.4 }).observe(v);

  $("[data-export]", box).addEventListener("click", (e) => {
    e.preventDefault();
    window.__pickExport?.(x);
    $(".xbar")?.scrollIntoView({ behavior: calm ? "auto" : "smooth", block: "center" });
  });

  const fromPath = () => {
    const m = location.pathname.match(/^\/cookbooks(?:\/([a-z0-9-]+))?/);
    if (!m) return null;
    return ORDER.find((k) => FILMS[k].slug === m[1]) || "ppt";
  };
  const first = fromPath();
  show(first || "ppt");
  drawPP();
  if (first) requestAnimationFrame(() => $("#exports").scrollIntoView({ block: "start" }));
  window.addEventListener("popstate", () => { const k = fromPath(); if (k) show(k); });
}
