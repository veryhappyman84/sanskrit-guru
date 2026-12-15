/**
 * Quiet sacred-geometry frame: concentric circles, two interlaced triangles and a
 * square with four gates. Purely decorative (aria-hidden). The single entrance
 * animation draws the lines once and is disabled for reduced motion (globals.css).
 */
export function Yantra({ className = "", animate = false }: { className?: string; animate?: boolean }) {
  const cls = animate ? "yantra-draw" : "";
  return (
    <svg viewBox="0 0 200 200" aria-hidden="true" className={className} fill="none" stroke="currentColor">
      <g strokeWidth="0.6" className={cls}>
        <path d="M30 30h50v-6h40v6h50v50h6v40h-6v50h-50v6h-40v-6h-50v-50h-6v-40h6z" pathLength={1} />
        <circle cx="100" cy="100" r="66" pathLength={1} />
        <circle cx="100" cy="100" r="58" pathLength={1} />
        <path d="M100 48 L145 126 H55 Z" pathLength={1} />
        <path d="M100 152 L55 74 H145 Z" pathLength={1} />
        <circle cx="100" cy="100" r="2" fill="currentColor" stroke="none" />
      </g>
    </svg>
  );
}
