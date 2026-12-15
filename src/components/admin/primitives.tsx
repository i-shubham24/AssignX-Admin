import { useMemo } from "react";

export function AdminXMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true" className="shrink-0">
      <rect width="36" height="36" rx="10" fill="#141416" />
      <rect x="7" y="19" width="11" height="10" rx="2.5" fill="#52B0F8" />
      <rect x="18" y="7" width="11" height="12" rx="2.5" fill="#5FE88A" />
      <rect x="14" y="15" width="8" height="8" rx="2" fill="#FFFFFF" />
    </svg>
  );
}

export function StepMark({ tone = "sky" }: { tone?: "mint" | "sky" }) {
  const a = tone === "mint" ? "#5fe88a" : "#52b0f8";
  const b = tone === "mint" ? "#a8f2c0" : "#a9d6fb";
  return (
    <svg width="20" height="9" viewBox="0 0 20 9" aria-hidden="true" className="shrink-0">
      <rect x="0" y="4" width="9" height="5" fill={a} />
      <rect x="9" y="0" width="11" height="5" fill={b} />
      <rect x="9" y="4" width="4" height="5" fill={a} />
    </svg>
  );
}

function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function PixelField({
  seed = 1,
  count = 30,
  cell = 14,
  cols = 18,
  rows = 9,
  color = "#ffffff",
  maxOpacity = 0.28,
  anchor = "right",
}: {
  seed?: number;
  count?: number;
  cell?: number;
  cols?: number;
  rows?: number;
  color?: string;
  maxOpacity?: number;
  anchor?: "right" | "left" | "full";
}) {
  const items = useMemo(() => {
    const rand = mulberry32(seed);
    const used = new Set<string>();
    const out: Array<{ x: number; y: number; o: number }> = [];
    for (let i = 0; i < count * 3 && out.length < count; i++) {
      const bias = anchor === "full" ? rand() : Math.pow(rand(), 0.55);
      const cx = anchor === "left" ? Math.floor((1 - bias) * cols * 0.999) : Math.floor(bias * cols * 0.999);
      const cy = Math.floor(rand() * rows);
      const key = `${cx}:${cy}`;
      if (used.has(key)) continue;
      used.add(key);
      const o = (0.25 + rand() * 0.75) * maxOpacity * (anchor === "full" ? 1 : 0.35 + bias * 0.65);
      rand();
      out.push({ x: cx, y: cy, o: Number(o.toFixed(3)) });
    }
    return out;
  }, [seed, count, cols, rows, maxOpacity, anchor]);

  const w = cols * cell;
  const h = rows * cell;
  return (
    <svg
      className="pixel-field"
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      style={{
        position: "absolute",
        top: 0,
        left: anchor === "left" ? 0 : "auto",
        right: anchor === "left" ? "auto" : 0,
        width: w,
        height: h,
        maxWidth: "100%",
      }}
      aria-hidden="true"
    >
      {items.map((p, i) => (
        <rect key={i} x={p.x * cell} y={p.y * cell} width={cell - 2} height={cell - 2} fill={color} fillOpacity={p.o} />
      ))}
    </svg>
  );
}

export type TileTone = "ink" | "sky" | "mint" | "muted" | "plain";

const PIXELS: Record<TileTone, { color: string; max: number }> = {
  ink: { color: "currentColor", max: 0.14 },
  sky: { color: "#ffffff", max: 0.32 },
  mint: { color: "#c9f9d8", max: 0.8 },
  muted: { color: "currentColor", max: 0.08 },
  plain: { color: "#52b0f8", max: 0.16 },
};

const seedOf = (text: string) => [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 9973;

export function TilePixels({ tone, seed }: { tone: TileTone; seed: string }) {
  const p = PIXELS[tone];
  return <PixelField seed={seedOf(seed)} count={26} cell={13} cols={18} rows={9} color={p.color} maxOpacity={p.max} />;
}
