// WCAG 2.x contrast ratios for the Sacred Futurism palette (src/app/globals.css).
// Exit 1 if any pair used for text is below 4.5:1 (AA, normal text).
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const lum = (h) => { const [r, g, b] = hex(h).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const C = { night: "#0e1626", charcoal: "#161a22", panel: "#1a2232", ivory: "#efe7d6", parchment: "#b5ad9c", gold: "#b8955a", ok: "#8fb59a", err: "#d9a091" };
const pairs = [
  ["ivory", "night"], ["parchment", "night"], ["gold", "night"], ["night", "gold"],
  ["ivory", "panel"], ["parchment", "panel"], ["gold", "panel"], ["parchment", "charcoal"],
  ["ok", "panel"], ["err", "panel"], ["ok", "night"], ["err", "night"],
];
let fail = false;
for (const [fg, bg] of pairs) {
  const r = ratio(C[fg], C[bg]);
  const ok = r >= 4.5;
  fail ||= !ok;
  console.log(`${fg.padEnd(9)} on ${bg.padEnd(8)} ${r.toFixed(1)}:1 ${ok ? "AA" : "FAIL"}`);
}
process.exit(fail ? 1 : 0);
