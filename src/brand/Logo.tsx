// The mark: an isometric cube (the "level" block) with a pixel H set into its gold top face.
// The pixel H is drawn on an 8x8 grid and mapped onto the top rhombus with one matrix.

const H_PIXELS: [number, number][] = [
  [1, 1], [1, 2], [1, 3], [1, 4], [1, 5], [1, 6],
  [2, 1], [2, 2], [2, 3], [2, 4], [2, 5], [2, 6],
  [5, 1], [5, 2], [5, 3], [5, 4], [5, 5], [5, 6],
  [6, 1], [6, 2], [6, 3], [6, 4], [6, 5], [6, 6],
  [3, 3], [4, 3], [3, 4], [4, 4],
];

export function Mark({ size = 32, title = 'Hackathon Finder' }: { size?: number; title?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={title}>
      <polygon points="32,4 60,20 32,36 4,20" fill="var(--brand-top, #e8b04b)" />
      <polygon points="4,20 32,36 32,60 4,44" fill="var(--brand-left, #f2efe6)" />
      <polygon points="32,36 60,20 60,44 32,60" fill="var(--brand-right, #3a3f4b)" />
      {/* top face basis: origin (4,20), u -> (32,4), v -> (32,36), 8 cells each */}
      <g transform="matrix(3.5,-2,3.5,2,4,20)" fill="var(--brand-ink, #121419)">
        {H_PIXELS.map(([u, v]) => (
          <rect key={`${u}-${v}`} x={u} y={v} width="1.02" height="1.02" />
        ))}
      </g>
    </svg>
  );
}

export function Wordmark({ size = 20 }: { size?: number }) {
  return (
    <span className="wordmark" style={{ fontSize: size }}>
      Hackathon<span className="wordmark-b">Finder</span>
    </span>
  );
}

export function Lockup({ size = 32 }: { size?: number }) {
  return (
    <span className="lockup">
      <Mark size={size} />
      <Wordmark size={size * 0.62} />
    </span>
  );
}
