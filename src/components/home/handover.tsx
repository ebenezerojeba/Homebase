"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, useRef } from "react";
import { MOTION_OK } from "@/lib/motion";

export const HANDOVER = [
  { t: "A tenant gives notice", b: "They tell Homebase the day they'll leave, up to a year ahead." },
  { t: "The landlord approves", b: "A private link goes to the landlord. Until they agree, the listing says so." },
  { t: "You come and see it", b: "The person living there shows you round and tells you what it's really like." },
  { t: "They move out", b: "By now the landlord has chosen the next tenant." },
  { t: "You move in", b: "No rushing, and no weeks standing empty while someone hunts for a tenant." },
] as const;

/**
 * One flat changes hands as you scroll. The page scrolls normally (the scene is position: sticky, not pinned by script).
 * With reduced motion there is no long scroll: the steps are a plain list beside the finished picture.
 */
export function Handover() {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    gsap.registerPlugin(ScrollTrigger);
    const mm = gsap.matchMedia(el);
    mm.add(MOTION_OK, () => {
      const steps = gsap.utils.toArray<HTMLElement>(".ho-step", el);
      const show = (n: number) => steps.forEach((s, i) => { s.dataset.state = i < n ? "past" : i === n ? "now" : "next"; });
      show(0);
      const last = steps.length - 1;
      const tl = gsap.timeline({
        defaults: { ease: "power1.inOut", duration: 0.7 },
        scrollTrigger: { trigger: el, start: "top 64px", end: "bottom bottom", scrub: 0.5, onUpdate: (s) => show(Math.min(last, Math.floor(s.progress * steps.length))) },
      });
      // One unit of timeline per step.
      tl.set({}, {}, 5)
        .fromTo(".ho-progress", { scaleX: 0 }, { scaleX: 1, ease: "none", duration: 5 }, 0)
        .fromTo(".ho-notice", { autoAlpha: 0, y: -40, rotation: -8 }, { autoAlpha: 1, y: 0, rotation: 0, duration: 0.5 }, 0.1)
        .fromTo(".ho-stamp", { autoAlpha: 0, scale: 2.4, rotation: 14 }, { autoAlpha: 1, scale: 1, rotation: -9, ease: "back.out(2)", duration: 0.45 }, 1.2)
        .fromTo(".ho-you", { x: 250, autoAlpha: 0 }, { x: 0, autoAlpha: 1 }, 2)
        .to(".ho-you", { x: 250, autoAlpha: 0, duration: 0.45 }, 2.85)
        .fromTo(".ho-old", { x: 0, y: 0, autoAlpha: 1 }, { x: 420, autoAlpha: 0, stagger: 0.11 }, 3.05)
        .to(".ho-notice, .ho-stamp", { autoAlpha: 0, duration: 0.2 }, 3.8)
        .fromTo(".ho-new", { x: 420, autoAlpha: 0 }, { x: 0, autoAlpha: 1, stagger: 0.09, ease: "power2.out", duration: 0.5 }, 3.95)
        .fromTo(".ho-lamp", { opacity: 0 }, { opacity: 1, duration: 0.3 }, 4.6);
      return () => steps.forEach((s) => delete s.dataset.state);
    });
    return () => mm.revert();
  }, []);

  return (
    <div ref={root} className="ho">
      <div className="ho-stage">
        <div className="mx-auto grid w-full max-w-7xl gap-6 px-4 sm:px-6 lg:grid-cols-[1fr_1.5fr] lg:items-center lg:gap-14">
          <Room />
          <ol className="ho-steps lg:order-first">
            {HANDOVER.map((s) => (
              <li key={s.t} className="ho-step">
                <h3 className="display text-2xl font-bold text-white sm:text-3xl">{s.t}</h3>
                <p className="mt-1 max-w-prose text-lagoon-200">{s.b}</p>
              </li>
            ))}
          </ol>
        </div>
        <div className="ho-rail mx-auto mt-6 w-full max-w-7xl px-4 sm:px-6" aria-hidden><span className="block h-0.5 bg-white/20"><span className="ho-progress block h-full origin-left bg-danfo-500" /></span></div>
      </div>
    </div>
  );
}

const OLD = "#6f948b";
const NEW = "#f4bc2c";
/** Without motion the picture shows the last step: the new tenant's things in place. */
function Room() {
  return (
    <svg viewBox="0 0 720 400" className="w-full" aria-hidden="true" focusable="false">
      <defs><clipPath id="ho-room"><rect x="0" y="0" width="720" height="400" rx="6" /></clipPath></defs>
      <g clipPath="url(#ho-room)">
        <rect width="720" height="400" fill="#f8faf8" />
        <rect y="326" width="720" height="74" fill="#c4ddd7" />
        <path d="M0 326h720" stroke="#0c443c" strokeWidth="6" />
        {/* Louvre window */}
        <rect x="250" y="66" width="150" height="120" fill="#9cc4bb" stroke="#0c443c" strokeWidth="8" />
        <path d="M250 86h150M250 106h150M250 126h150M250 146h150M250 166h150" stroke="#0c443c" strokeWidth="2.5" strokeOpacity=".5" /><path d="M325 66v120" stroke="#0c443c" strokeWidth="6" />
        {/* Door */}
        <rect x="560" y="96" width="112" height="230" fill="#155a50" stroke="#0c443c" strokeWidth="8" /><circle cx="578" cy="216" r="6" fill="#f4bc2c" />
        <g className="ho-end">
          <g className="ho-notice"><rect x="582" y="126" width="68" height="78" fill="#fff" /><path d="M592 142h48M592 154h48M592 166h30" stroke="#0b1f3a" strokeWidth="4" /></g>
          <g className="ho-stamp" style={{ transformOrigin: "628px 190px", transformBox: "view-box" }}><circle cx="628" cy="190" r="21" fill="#12a58b" /><path d="m618 190 8 8 14-16" stroke="#fff" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" /></g>
          {/* The person leaving: their things */}
          <g className="ho-old"><path d="M60 326v-70q0-16 16-16h120q16 0 16 16v70zM44 326v-46q0-12 12-12t12 12v46zM204 326v-46q0-12 12-12t12 12v46z" fill={OLD} /></g>
          <g className="ho-old"><path d="M262 326v-56h120v56h-10v-44H272v44z" fill="#4f736b" /><path d="M300 270v-26h44v26z" fill={OLD} /></g>
          <g className="ho-old"><rect x="430" y="176" width="86" height="150" fill="#4f736b" /><path d="M430 224h86M430 274h86" stroke="#f8faf8" strokeWidth="5" /></g>
          <g className="ho-old"><rect x="96" y="70" width="90" height="66" fill="none" stroke={OLD} strokeWidth="8" /></g>
        </g>
        {/* You, visiting */}
        <g className="ho-you ho-end"><circle cx="500" cy="176" r="20" fill="#0b1f3a" /><path d="M470 326v-82q0-36 30-36t30 36v82z" fill="#0b1f3a" /></g>
        {/* You, moved in */}
        <circle className="ho-lamp" cx="520" cy="150" r="92" fill="#fdeec3" />
        <g className="ho-new"><path d="M48 326v-34h212v34zM48 292v-62h22v62zM70 292v-22q0-10 10-10h170q10 0 10 10v22z" fill={NEW} /><rect x="80" y="246" width="52" height="24" rx="6" fill="#fff" stroke="#6b4a00" strokeWidth="3" /></g>
        <g className="ho-new"><path d="M300 326v-14l20-14h34l20 14v14z" fill="#0b1f3a" /><path d="M337 298q-34-40-14-76 18 30 14 76zM337 298q34-30 26-62-26 22-26 62zM337 298q-4-52 8-84 14 40-8 84z" fill="#0d7a66" /></g>
        <g className="ho-new"><path d="M516 326V176" stroke="#0b1f3a" strokeWidth="7" /><path d="M484 178l14-46h44l14 46z" fill={NEW} /><path d="M494 326h44" stroke="#0b1f3a" strokeWidth="9" strokeLinecap="round" /></g>
        <g className="ho-new"><circle cx="150" cy="118" r="38" fill="none" stroke="#0b1f3a" strokeWidth="8" /><path d="M150 96v22l16 10" stroke="#0b1f3a" strokeWidth="6" fill="none" strokeLinecap="round" /></g>
      </g>
    </svg>
  );
}
