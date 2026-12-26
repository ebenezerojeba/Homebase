"use client";

import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useEffect, useRef } from "react";
import { MOTION_OK } from "@/lib/motion";
import { cn } from "@/lib/cn";

/** The availability rail draws itself as it scrolls into view. Without motion it is simply there. */
export function DrawLine({ className }: { className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    gsap.registerPlugin(ScrollTrigger);
    const mm = gsap.matchMedia(ref);
    mm.add(MOTION_OK, () => {
      gsap.fromTo(ref.current, { scaleX: 0 }, { scaleX: 1, ease: "none", scrollTrigger: { trigger: ref.current, start: "top 92%", end: "top 45%", scrub: 0.3 } });
    });
    return () => mm.revert();
  }, []);
  return <span ref={ref} aria-hidden className={cn("block h-0.5 origin-left bg-danfo-500", className)} />;
}
