"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, useRef, type ReactNode } from "react";
import { MOTION_OK } from "@/lib/motion";

/** How much of the floor each kind of home takes up in the drawing. */
const SIZE: Record<string, "2" | "3"> = {
  two_bedroom: "2", semi_detached_house: "2", terraced_house: "2", shared_apartment: "2", co_living: "2",
  three_bedroom: "3", four_bedroom: "3", duplex: "3", detached_house: "3", commercial: "3",
};

/**
 * The building answers the search beside it: a bigger home lights more of the floor, "Free soon" brings the
 * removal van, "Available now" opens the door. Any window can be tapped to switch its light on.
 * As the hero scrolls away evening falls and the lights come on home by home.
 *
 * It's decoration for a plain form, so nothing here is needed to search. State changes are CSS (globals.css);
 * reduced motion keeps them but makes them instant.
 */
export function HeroScene({ children, className }: { children: ReactNode; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const read = () => {
      const f = el.querySelector("form");
      if (!f) return;
      const v = (n: string) => (f.elements.namedItem(n) as HTMLSelectElement | null)?.value ?? "";
      el.dataset.size = SIZE[v("category")] ?? "1";
      el.dataset.when = v("when");
    };
    const tap = (e: MouseEvent) => (e.target as Element).closest?.(".lb-win")?.toggleAttribute("data-lit");
    read();
    el.addEventListener("change", read);
    el.addEventListener("click", tap);
    // Browsers restore form values when you come back with the Back button.
    window.addEventListener("pageshow", read);
    return () => {
      el.removeEventListener("change", read);
      el.removeEventListener("click", tap);
      window.removeEventListener("pageshow", read);
    };
  }, []);
  useEffect(() => {
    if (!root.current) return;
    gsap.registerPlugin(ScrollTrigger);
    const mm = gsap.matchMedia(root);
    mm.add(MOTION_OK, () => {
      const lamps = gsap.utils.toArray<SVGRectElement>(".lb-lamp").sort((a, b) => Number(a.dataset.order) - Number(b.dataset.order));
      gsap
        .timeline({ defaults: { ease: "none" }, scrollTrigger: { trigger: root.current, start: "top 64px", end: "bottom 20%", scrub: 0.4 } })
        .to(".lb-far", { y: 26, duration: 1 }, 0)
        .to(".lb-night", { opacity: 0.32, duration: 1 }, 0)
        .to(lamps, { opacity: 0.95, duration: 0.2, stagger: 0.07 }, 0.05);
    });
    // Depth follows the pointer, only where there is one.
    mm.add(`${MOTION_OK} and (hover: hover) and (pointer: fine)`, () => {
      const el = root.current!;
      const layers = [[".lb-far", 14], [".lb-palm", -12]] as const;
      const move = layers.map(([sel, by]) => [gsap.quickTo(sel, "x", { duration: 0.9, ease: "power3.out" }), by] as const);
      const onMove = (e: PointerEvent) => { const at = e.clientX / window.innerWidth - 0.5; move.forEach(([to, by]) => to(at * by)); };
      el.addEventListener("pointermove", onMove, { passive: true });
      return () => el.removeEventListener("pointermove", onMove);
    });
    return () => mm.revert();
  }, []);
  return <div ref={root} className={className}>{children}</div>;
}
