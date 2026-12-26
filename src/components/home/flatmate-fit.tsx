"use client";

import { useState } from "react";
import { cn } from "@/lib/cn";
import { matchRoommates, type MatchProfile } from "@/lib/roommate-match";

type Life = MatchProfile["lifestyle"];
const SAME = { budgetMinMonthlyKobo: 0, budgetMaxMonthlyKobo: 100_000_00, preferredAreas: ["same"], commuteZoneIds: [], moveInDate: new Date(0), arrangement: "any" as const };
/** An invented flatmate, described to the visitor in full. Not a real person or profile. */
const THEM: Life = { cleanliness: 5, smoking: "never", pets: "no_pets", sleep: "early", guests: "rarely", noise: "quiet", cooking: "sometimes" };
const START: Life = { ...THEM, sleep: "late", noise: "lively", guests: "often", cleanliness: 4 };

const QUESTIONS = [
  { key: "sleep", label: "Bedtime", options: [["early", "Early"], ["flexible", "It varies"], ["late", "Late"]] },
  { key: "noise", label: "Noise", options: [["quiet", "Quiet"], ["moderate", "Some music"], ["lively", "Loud"]] },
  { key: "guests", label: "Guests", options: [["rarely", "Rarely"], ["sometimes", "Sometimes"], ["often", "Often"]] },
  { key: "cleanliness", label: "Cleaning", options: [[5, "Spotless"], [4, "Tidy"], [2, "Eventually"]] },
] as const;

/** Set your habits and watch the flat respond. The score comes from the same code that ranks real matches. */
export function FlatmateFit() {
  const [me, setMe] = useState<Life>(START);
  const m = matchRoommates({ ...SAME, lifestyle: me }, { ...SAME, lifestyle: THEM });
  const clashes = QUESTIONS.filter((q) => me[q.key] !== THEM[q.key]).map((q) => q.label.toLowerCase());
  return (
    <div className="grid items-center gap-8 lg:grid-cols-[1fr_1.05fr] lg:gap-14">
      <Flat me={me} calm={m.score >= 90} />
      <div>
        <div className="grid gap-4 sm:grid-cols-2">
          {QUESTIONS.map((q) => (
            <fieldset key={q.key}>
              <legend className="mb-1.5 font-semibold text-ink-900">{q.label}</legend>
              <div className="grid grid-cols-3 overflow-hidden rounded-xl border border-ink-900/25">
                {q.options.map(([value, text]) => (
                  <label key={text} className="relative cursor-pointer border-r border-ink-900/15 last:border-r-0">
                    <input type="radio" name={`fit-${q.key}`} checked={me[q.key] === value} onChange={() => setMe((p) => ({ ...p, [q.key]: value }))} className="peer absolute inset-0 size-full cursor-pointer appearance-none" />
                    <span className="grid min-h-11 place-items-center px-1 text-center text-sm font-semibold leading-tight text-ink-700 transition-colors peer-checked:bg-ink-900 peer-checked:text-white peer-hover:bg-emerald-50 peer-checked:peer-hover:bg-ink-900 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-[-4px] peer-focus-visible:outline-emerald-500">{text}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
        </div>
        <div className="mt-6 flex items-center gap-5 border-t border-cream-300 pt-5" aria-live="polite">
          <p className={cn("tabular display text-6xl font-bold leading-none tracking-[-0.02em] transition-colors", m.score >= 90 ? "text-emerald-700" : "text-ink-900")}>{m.score}%</p>
          <p className="text-ink-700">{clashes.length ? <>You&apos;d need to talk about {clashes.length > 1 ? `${clashes.slice(0, -1).join(", ")} and ${clashes.at(-1)}` : clashes[0]}.</> : "You live the same way. You'd still want to meet first."}</p>
        </div>
        <p className="mt-4 text-sm text-ink-600">Your example flatmate sleeps early, likes quiet, rarely has guests and keeps the place spotless. We&apos;ve assumed you share a budget, area and moving date. Real matches are scored the same way.</p>
      </div>
    </div>
  );
}

function Flat({ me, calm }: { me: Life; calm: boolean }) {
  const waves = me.noise === "lively" ? 3 : me.noise === "moderate" ? 1 : 0;
  const guests = me.guests === "often" ? 4 : me.guests === "sometimes" ? 1 : 0;
  const mess = me.cleanliness <= 2 ? 5 : me.cleanliness === 4 ? 1 : 0;
  return (
    <svg viewBox="0 0 520 380" className="fit w-full" aria-hidden="true" focusable="false">
      <rect x="6" y="6" width="508" height="368" fill="#fff" />
      <rect x="6" y="6" width="180" height="178" fill="#fdeec3" className="fit-fade" opacity={me.sleep === "late" ? 1 : me.sleep === "flexible" ? 0.5 : 0} />
      <rect x="318" y="6" width="196" height="178" fill={calm ? "#cfeee6" : "#e9edeb"} className="fit-fade" />
      {/* Sound leaving your room */}
      {[0, 1, 2].map((i) => <path key={i} d={`M${206 + i * 26} ${58 - i * 14}q${22 + i * 4} ${37 + i * 14} 0 ${74 + i * 28}`} fill="none" stroke="#a33a2b" strokeWidth="4" strokeLinecap="round" className="fit-pop" data-on={i < waves} />)}
      {/* Guests in the living room */}
      {[[356, 300], [396, 326], [444, 296], [474, 336]].map(([x, y], i) => <g key={x} className="fit-pop" data-on={i < guests} style={{ transitionDelay: `${i * 50}ms` }}><circle cx={x} cy={y! - 12} r="9" fill="#0b1f3a" /><path d={`M${x! - 16} ${y! + 18}c0-14 7-19 16-19s16 5 16 19z`} fill="#0b1f3a" /></g>)}
      {/* Things left in the kitchen */}
      {[[30, 330, 12], [58, 346, -20], [150, 330, 30], [40, 312, 8], [104, 316, -12]].map(([x, y, r], i) => <rect key={i} x={x} y={y} width="20" height="13" fill="#8a5a07" transform={`rotate(${r} ${x} ${y})`} className="fit-pop" data-on={i < mess} style={{ transitionDelay: `${i * 40}ms` }} />)}
      <g stroke="#0b1f3a" strokeWidth="11" fill="none" strokeLinecap="square"><path d="M6 6h508v368H290M220 374H6V6M186 6v120M186 184H6M318 6v98M318 158v26h196M318 184v66M318 306v68M186 184v-8M186 250v124M6 250h60M122 250h64" /></g>
      <g stroke="#67788d" strokeWidth="2.5" fill="none">
        <path d="M186 126a56 56 0 0 0 56 50M318 104a54 54 0 0 1-54 54M318 306a56 56 0 0 1-56-56M220 374a70 70 0 0 1 70-70v70" />
        <path d="M28 30h92v66H28zM28 30h26v66H28zM404 30h86v110h-86zM404 30h86v32h-86zM20 266h146v30H20zM32 273h26v16H32zM338 200h54v30h-54z" />
      </g>
      <g fontFamily="var(--font-sans)" fontWeight="700" fontSize="20" fill="#0b1f3a"><text x="30" y="160">You</text><text x="338" y="160">Them</text></g>
    </svg>
  );
}
