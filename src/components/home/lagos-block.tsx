import type { SVGProps } from "react";

/**
 * A drawn Lagos walk-up: louvre windows, breeze-block stair screen, balconies and a roof tank.
 * It is an illustration and is never used in place of a photo of a real home.
 *
 * Class hooks for the scene (see hero-scene.tsx and globals.css): .lb-night, .lb-lamp, .lb-far, .lb-palm,
 * .lb-win (tap to switch a light on), .lb-warm (homes matching the search), .lb-leaf (front door), .lb-van.
 * Yellow marks a home about to be free.
 */
const FLOORS = [0, 1, 2, 3];
const BAYS = [0, 1, 2];
const FLOOR_H = 128;
const TOP = 170;
const X0 = 214;
const BAY_W = 148;
export const VACANT = { floor: 1, bay: 1 };

const WALL = "#f8faf8";
const SHADE = "#c8dad4";
const SLAB = "#0c443c";
const GLASS = "#1d3a4a";

function Louvre({ x, y, w, h, bay, lampDelay }: { x: number; y: number; w: number; h: number; bay?: number; lampDelay: number }) {
  const slats = Math.floor(h / 9);
  const vacant = bay === VACANT.bay;
  return (
    <g className="lb-win">
      <rect x={x - 4} y={y - 4} width={w + 8} height={h + 8} fill={SLAB} />
      <rect x={x} y={y} width={w} height={h} fill={GLASS} />
      {bay === undefined ? null : <rect className="lb-warm" data-bay={bay} x={x} y={y} width={w} height={h} fill="#f4bc2c" />}
      <rect className="lb-tap" x={x} y={y} width={w} height={h} fill="#fdeec3" />
      {vacant ? null : <rect className="lb-lamp" data-order={lampDelay} x={x} y={y} width={w} height={h} fill="#e9f3ef" opacity={lampDelay % 4 === 0 ? 0.9 : 0} />}
      {Array.from({ length: slats }, (_, i) => (
        <line key={i} className={vacant ? "lb-slat" : undefined} x1={x} x2={x + w} y1={y + 6 + i * 9} y2={y + 6 + i * 9} stroke={vacant ? "#6b4a00" : "#08332d"} strokeOpacity={vacant ? 0.4 : 0.45} strokeWidth={1.6} />
      ))}
      <line x1={x + w / 2} x2={x + w / 2} y1={y} y2={y + h} stroke={SLAB} strokeWidth={3} />
    </g>
  );
}

function BreezeBlocks({ x, y, cols, rows, size = 26 }: { x: number; y: number; cols: number; rows: number; size?: number }) {
  return (
    <g>
      <rect x={x} y={y} width={cols * size} height={rows * size} fill={SLAB} />
      {Array.from({ length: cols * rows }, (_, i) => {
        const cx = x + (i % cols) * size;
        const cy = y + Math.floor(i / cols) * size;
        const s = size - 3;
        return <path key={i} d={`M${cx + 1.5} ${cy + 1.5}h${s}v${s}h${-s}z M${cx + size / 2} ${cy + 5}a${size / 2 - 5} ${size / 2 - 5} 0 1 0 0.01 0z`} fill={WALL} fillRule="evenodd" />;
      })}
    </g>
  );
}

export function LagosBlock(props: SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 760 760" overflow="visible" aria-hidden="true" focusable="false" {...props}>
      {/* The street behind */}
      <g className="lb-far" fill="#c4ddd7">
        <path d="M0 470h96v-92h70v-56h84v438H0z" />
        <path d="M612 420h54v-70h94v410H612z" />
        <path d="M30 470v-60h14v60zM690 350v-64h3v64z" />
      </g>
      <g className="lb-far" fill="#a9cbc3" opacity="0.7">
        {Array.from({ length: 14 }, (_, i) => <rect key={i} x={14 + (i % 4) * 22} y={492 + Math.floor(i / 4) * 34} width="12" height="18" />)}
        {Array.from({ length: 10 }, (_, i) => <rect key={i} x={690 + (i % 2) * 30} y={380 + Math.floor(i / 2) * 40} width="16" height="20" />)}
      </g>

      {/* Roof tank */}
      <g className="lb-rise" style={{ animationDelay: "420ms" }}>
        <path d="M540 168v-34M604 168v-34M540 151h64" stroke={SLAB} strokeWidth="6" />
        <path d="M530 72q42-18 84 0v62h-84z" fill="#155a50" />
        <path d="M530 92h84M530 112h84" stroke="#0c443c" strokeWidth="3" />
        <path d="M232 168v-52M232 124h26M222 134h30" stroke={SLAB} strokeWidth="3" fill="none" />
      </g>

      {/* Stair tower with a breeze-block screen */}
      <g className="lb-rise">
        <rect x="118" y="132" width="96" height="628" fill={WALL} />
        <rect x="196" y="132" width="18" height="628" fill={SHADE} />
        <BreezeBlocks x={127} y={166} cols={3} rows={16} size={23} />
        <rect x="110" y="124" width="112" height="12" fill={SLAB} />
        <path d="M134 760v-136q30-26 60 0v136z" fill={SLAB} />
      </g>

      {/* Four floors, three homes on each */}
      {FLOORS.map((f) => {
        const y = TOP + f * FLOOR_H;
        return (
          <g key={f} className="lb-rise" style={{ animationDelay: `${120 + (3 - f) * 70}ms` }}>
            <rect x={X0} y={y} width={BAY_W * 3} height={FLOOR_H} fill={WALL} />
            <path d={`M${X0} ${y}h${BAY_W * 3}v22l-${BAY_W * 3} 16z`} fill={SHADE} />
            {BAYS.map((b) => {
              const x = X0 + b * BAY_W;
              const free = f === VACANT.floor;
              return (
                <g key={b}>
                  <Louvre x={x + 20} y={y + 38} w={52} h={56} bay={free ? b : undefined} lampDelay={(f * 5 + b * 3) % 11} />
                  {/* Balcony door and rail */}
                  <rect x={x + 88} y={y + 36} width={36} height={FLOOR_H - 44} fill="#285a55" />
                  {free ? <rect className="lb-warm" data-bay={b} x={x + 88} y={y + 36} width={36} height={FLOOR_H - 44} fill="#f4bc2c" /> : null}
                  {free && b === VACANT.bay ? <g className="lb-leaf"><rect x={x + 88} y={y + 36} width={36} height={FLOOR_H - 44} fill="#155a50" /><circle cx={x + 117} cy={y + 80} r="2.6" fill="#f4bc2c" /></g> : null}
                  <rect x={x + 80} y={y + 84} width={56} height={32} fill="none" stroke={SLAB} strokeWidth="4" />
                  <path d={`M${x + 90} ${y + 84}v32M${x + 100} ${y + 84}v32M${x + 110} ${y + 84}v32M${x + 120} ${y + 84}v32`} stroke={SLAB} strokeWidth="2.5" />
                </g>
              );
            })}
            <rect x={X0 - 6} y={y + FLOOR_H - 9} width={BAY_W * 3 + 16} height={9} fill={SLAB} />
          </g>
        );
      })}
      <rect className="lb-rise" style={{ animationDelay: "340ms" }} x={X0 - 6} y={TOP - 12} width={BAY_W * 3 + 16} height={14} fill={SLAB} />

      {/* Compound wall and gate. The wall runs on past the drawing to both edges of the page. */}
      <rect x="-1600" y="690" width="4000" height="70" fill="#155a50" />
      <rect x="-1600" y="682" width="4000" height="10" fill={SLAB} />
      <rect x="430" y="668" width="124" height="92" fill="#08332d" />
      <path d="M446 668v92M462 668v92M478 668v92M508 668v92M524 668v92M540 668v92" stroke="#2f7a6e" strokeWidth="3" />
      <path d="M492 668v92" stroke="#c4ddd7" strokeWidth="3" />

      {/* A palm over the wall */}
      <g className="lb-palm">
        <path d="M676 690q-8-120 8-214" stroke="#0c443c" strokeWidth="11" fill="none" strokeLinecap="round" />
        <path d="M684 476q-54-44-106-8 54-8 106 8zM684 476q-20-66-82-70 54 24 82 70zM684 476q8-70 66-84-40 34-66 84zM684 476q50-40 76-14-40-4-76 14zM684 476q-46 0-70 46 34-32 70-46zM684 476q40 6 62 54-26-34-62-54z" fill="#0d7a66" />
      </g>
      {/* The removal van, for homes that are about to be free */}
      <g className="lb-van">
        <path d="M236 742v-62q0-6 6-6h96v68z" fill="#f4bc2c" />
        <path d="M338 742v-50h30q6 0 9 6l13 22v22z" fill="#0b1f3a" />
        <path d="M348 702h18l10 18h-28z" fill="#c4ddd7" />
        <path d="M258 700h58M258 712h40" stroke="#6b4a00" strokeWidth="4" />
        <circle cx="264" cy="742" r="13" fill="#04231f" /><circle cx="264" cy="742" r="5" fill="#c4ddd7" />
        <circle cx="360" cy="742" r="13" fill="#04231f" /><circle cx="360" cy="742" r="5" fill="#c4ddd7" />
      </g>
      {/* Evening: the whole street darkens as the page scrolls */}
      <rect className="lb-night" x="-1600" y="-2000" width="4000" height="2760" fill="#04231f" opacity="0" pointerEvents="none" style={{ mixBlendMode: "multiply" }} />
    </svg>
  );
}
