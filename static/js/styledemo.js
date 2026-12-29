

export const ORDER = ["progressive_reveal", "colour_pop", "alpha_masking", "hopping_bounding_box", "sliding_bounding_box"];

export const STYLE_INFO = {
  progressive_reveal: { name: "Progressive Reveal", cap: "The figure builds itself up, one element at a time.", player: "progressive-reveal" },
  colour_pop: { name: "Colour Pop", cap: "The figure waits in grey; each element pops into colour as it is narrated.", player: "colour-pop" },
  alpha_masking: { name: "Alpha Masking", cap: "Everything but the narrated element waits behind a translucent mask.", player: "alpha-masking" },
  hopping_bounding_box: { name: "Hopping Bounding Box", cap: "A highlight box hops from element to element.", player: "hopping-bbox" },
  sliding_bounding_box: { name: "Sliding Bounding Box", cap: "A highlight box glides from one element to the next.", player: "sliding-bbox" },
};

export function styleDemo(key) {
  const box = (cls, x, fill) => `<rect class="${cls}" x="${x}" y="22" width="26" height="22" rx="5" fill="${fill}" stroke="#1A1815" stroke-width="1.6"/>`;
  const arrow = (cls, x1, x2) => `<g class="${cls}"><line x1="${x1}" y1="33" x2="${x2 - 4}" y2="33" stroke="#1A1815" stroke-width="1.6"/><path d="M${x2 - 5} 29.5 L${x2} 33 L${x2 - 5} 36.5 z" fill="#1A1815"/></g>`;
  const focus = /bounding_box/.test(key) ? `<rect class="fb" x="7" y="18" width="32" height="30" rx="6" fill="none" stroke="#E23B3B" stroke-width="2" stroke-dasharray="4 3"/>` : "";
  return `<svg class="sd sd-${key}" viewBox="0 0 120 66" aria-hidden="true">${box("a", 10, "#BBDCEB")}${arrow("ab", 36, 48)}${box("b", 48, "#F4CBD7")}${arrow("bc", 74, 86)}${box("c", 86, "#C2E8D5")}${focus}</svg>`;
}

export function cropBanner(doc) {
  const svg = doc?.documentElement, b = doc?.getElementById("narration_banner");
  if (!svg || !b || !svg.viewBox?.baseVal?.height) return null;
  const vb = svg.viewBox.baseVal, bb = b.getBBox();
  if (bb.y < vb.y + vb.height * 0.55) return null;
  const h = Math.round(bb.y - vb.y + 6);
  svg.setAttribute("viewBox", `${vb.x} ${vb.y} ${vb.width} ${h}`);
  svg.setAttribute("width", "100%"); svg.setAttribute("height", "100%");
  return { w: vb.width, h };
}
