// Original inline SVG for the Advent Calendar. Static strings built from numbers only (no user text).
// Animation (twinkle) lives in styles.css and is skipped under prefers-reduced-motion.

const f = (n) => Math.round(n * 10) / 10;

/** A string of lights hung in swags across the top. Each swag is 80 units wide, so more swags make a wider, same-proportioned string. Scales with its container (viewBox + width 100%). */
export function garlandSVG({ swags = 4 } = {}) {
  const W = swags * 80, top = 6, sag = 46, seg = W / swags;
  let d = `M0 ${top}`;
  const bulbs = [];
  for (let i = 0; i < swags; i++) {
    const x0 = i * seg, x1 = x0 + seg, cx = x0 + seg / 2, cy = top + sag * 2 - top; // control point below
    d += ` Q${f(cx)} ${f(cy)} ${f(x1)} ${top}`;
    for (const t of [0.18, 0.38, 0.62, 0.82]) {
      const u = 1 - t;
      const x = u * u * x0 + 2 * u * t * cx + t * t * x1;
      const y = u * u * top + 2 * u * t * cy + t * t * top;
      bulbs.push({ x, y, k: (bulbs.length % 4) });
    }
  }
  const lights = bulbs
    .map((b, i) => `<g class="bulb bulb-${b.k}" style="--i:${i}"><rect x="${f(b.x - 1.5)}" y="${f(b.y)}" width="3" height="4" rx="1" fill="var(--text)" opacity="0.55"/><ellipse cx="${f(b.x)}" cy="${f(b.y + 9)}" rx="4.4" ry="5.6"/></g>`)
    .join("");
  return `<svg class="garland-svg" viewBox="0 0 ${W} 64" preserveAspectRatio="xMidYMid meet" aria-hidden="true" focusable="false"><path d="${d}" fill="none" stroke="var(--text)" stroke-width="1.6" opacity="0.5"/>${lights}</svg>`;
}

/** Five-point star, drawn behind an opened door. */
export function starSVG({ size = 28 } = {}) {
  const pts = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 11 : 4.6, a = (Math.PI / 5) * i - Math.PI / 2;
    pts.push(`${f(12 + r * Math.cos(a))} ${f(12.5 + r * Math.sin(a))}`);
  }
  return `<svg class="star-svg" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><polygon points="${pts.join(" ")}" fill="currentColor" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
}

/** Small padlock for locked doors. */
export function lockSVG({ size = 14 } = {}) {
  return `<svg class="lock-svg" width="${size}" height="${size}" viewBox="0 0 16 16" aria-hidden="true" focusable="false"><rect x="3" y="7" width="10" height="7.5" rx="1.8" fill="currentColor"/><path d="M5.2 7V5.2a2.8 2.8 0 0 1 5.6 0V7" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`;
}
