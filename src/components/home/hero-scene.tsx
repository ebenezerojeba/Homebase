"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, useRef, type ReactNode } from "react";
import { MOTION_OK } from "@/lib/motion";

/**
 * Evening falls over the street as the hero scrolls away, and the lights come on home by home.
 * The scene is complete without JavaScript; with reduced motion nothing is animated.
 */
export function HeroScene({ children, className }: { children: ReactNode; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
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
    return () => mm.revert();
  }, []);
  return <div ref={root} className={className}>{children}</div>;
}
