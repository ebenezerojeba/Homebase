/** Shared motion values, so every animated part of the interface moves the same way. */
export const EASE_OUT = [0.2, 0.8, 0.2, 1] as const;

export const DURATION = { fast: 0.14, base: 0.22, slow: 0.38 } as const;

/** Panels that open in place (menus, filter rows, wizard steps). */
export const reveal = {
  initial: { opacity: 0, y: -6 },
  animate: { opacity: 1, y: 0 },
  exit: { opacity: 0, y: -4 },
  transition: { duration: DURATION.base, ease: EASE_OUT },
} as const;

/** GSAP uses its own easing names. Keep these in step with EASE_OUT. */
export const GSAP_EASE = "power3.out";

/** Media query GSAP timelines run under. Outside it, content is simply shown in its final state. */
export const MOTION_OK = "(prefers-reduced-motion: no-preference)";
