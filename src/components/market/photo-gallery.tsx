"use client";

import * as D from "@radix-ui/react-dialog";
import { Camera, ChevronLeft, ChevronRight, Images, X } from "lucide-react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { ViewTransition, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import { PHOTO_TAG_LABELS, type PhotoTag } from "@/lib/marketplace";
import { DURATION } from "@/lib/motion";

export interface GalleryImage {
  id: string;
  url: string;
  caption: string | null;
  tag: string;
}

/**
 * Listing gallery. Phones get a strip to swipe through; larger screens get a mosaic. Either opens a
 * full-screen viewer (arrow keys, Esc, swipe). With no photos it says so plainly.
 * `morphName` matches the photo on the card that led here, so it grows into place.
 */
export function PhotoGallery({ images, title, morphName }: { images: GalleryImage[]; title: string; morphName?: string }) {
  const [filter, setFilter] = useState<string>("all");
  const [open, setOpen] = useState<number | null>(null);
  const [slide, setSlide] = useState(0);
  const touch = useRef<number | null>(null);
  const tags = useMemo(() => [...new Set(images.map((i) => i.tag))].filter((t) => t !== "other"), [images]);
  const shown = useMemo(() => (filter === "all" ? images : images.filter((i) => i.tag === filter)), [images, filter]);
  const step = useCallback((d: number) => setOpen((i) => (i == null ? i : (i + d + shown.length) % shown.length)), [shown.length]);
  const isOpen = open != null;

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [isOpen, step]);

  if (!images.length) {
    return (
      <div className="grid aspect-[16/9] place-items-center rounded-2xl bg-cream-200 px-6 text-center sm:aspect-[16/6]">
        <div>
          <Camera className="mx-auto size-8 text-ink-500" aria-hidden />
          <p className="mt-2 font-bold text-ink-800">Awaiting photographs</p>
          <p className="text-sm text-ink-600">No genuine photos of this property have been added yet. Ask to inspect before deciding.</p>
        </div>
      </div>
    );
  }
  const current = open != null ? shown[open] : null;
  const mosaic = images.slice(0, 5);
  const hero = (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={images[0]!.url} alt={images[0]!.caption ?? title} fetchPriority="high" className="size-full object-cover text-transparent" />
  );
  const openAt = (i: number) => {
    setFilter("all");
    setOpen(i);
  };

  return (
    <div>
      {/* Phone: swipe */}
      <div className="relative -mx-4 sm:hidden">
        <div
          className="no-scrollbar flex snap-x snap-mandatory overflow-x-auto"
          onScroll={(e) => setSlide(Math.round(e.currentTarget.scrollLeft / e.currentTarget.clientWidth))}
          tabIndex={0}
          role="group"
          aria-label={`Photos of ${title}, scrolls sideways`}
        >
          {images.map((img, i) => (
            <button key={img.id} type="button" onClick={() => openAt(i)} className="aspect-[4/3] w-full shrink-0 snap-center bg-cream-200 focus-visible:outline-offset-[-3px]" aria-label={`Open photo ${i + 1} of ${images.length} full screen`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.url} alt={img.caption ?? (i === 0 ? title : "")} loading={i === 0 ? "eager" : "lazy"} fetchPriority={i === 0 ? "high" : "auto"} className="size-full object-cover text-transparent" />
            </button>
          ))}
        </div>
        <span className="tabular pointer-events-none absolute bottom-3 right-3 rounded-lg bg-ink-900/80 px-2 py-1 text-xs font-semibold text-white">{slide + 1} of {images.length}</span>
      </div>

      {/* Larger screens: mosaic */}
      <div className={cn("relative hidden h-[clamp(320px,46vw,540px)] gap-2 overflow-hidden rounded-2xl sm:grid", mosaic.length >= 5 ? "grid-cols-4 grid-rows-2" : mosaic.length >= 3 ? "grid-cols-3 grid-rows-2" : mosaic.length === 2 ? "grid-cols-2" : "grid-cols-1")}>
        {mosaic.slice(0, mosaic.length >= 5 ? 5 : mosaic.length >= 3 ? 3 : mosaic.length).map((img, i) => (
          <button key={img.id} type="button" onClick={() => openAt(i)} className={cn("group overflow-hidden bg-cream-200 focus-visible:outline-offset-[-3px]", i === 0 && mosaic.length >= 3 && "col-span-2 row-span-2")} aria-label={`Open photo ${i + 1} of ${images.length} full screen`}>
            {i === 0 && morphName ? (
              <ViewTransition name={morphName} share="photo" default="none">{hero}</ViewTransition>
            ) : i === 0 ? hero : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={img.url} alt={img.caption ?? ""} loading="lazy" className="size-full object-cover text-transparent" />
            )}
          </button>
        ))}
        <button type="button" onClick={() => openAt(0)} className="absolute bottom-4 right-4 inline-flex h-10 items-center gap-2 rounded-xl bg-white px-4 text-sm font-bold text-ink-900 shadow-pop hover:bg-cream-100">
          <Images className="size-4" aria-hidden /> See all {images.length} photo{images.length === 1 ? "" : "s"}
        </button>
      </div>

      <D.Root open={isOpen} onOpenChange={(o) => !o && setOpen(null)}>
        <D.Portal>
          <D.Overlay className="fixed inset-0 z-50 animate-fade-in bg-lagoon-950" />
          <D.Content className="fixed inset-0 z-50 flex animate-fade-in flex-col text-white focus:outline-none" aria-describedby={undefined}>
            <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <D.Title className="font-sans text-sm font-semibold" aria-live="polite">
                Photo {(open ?? 0) + 1} of {shown.length}
                {current && current.tag !== "other" ? `, ${(PHOTO_TAG_LABELS[current.tag as PhotoTag] ?? current.tag).toLowerCase()}` : ""}
                <span className="sr-only"> of {title}</span>
              </D.Title>
              <D.Close className="grid size-11 place-items-center rounded-xl hover:bg-white/10 focus-visible:outline-white" aria-label="Close photos"><X className="size-6" /></D.Close>
            </div>
            <div
              className="relative flex min-h-0 flex-1 items-center justify-center px-2 sm:px-20"
              onTouchStart={(e) => (touch.current = e.touches[0]?.clientX ?? null)}
              onTouchEnd={(e) => {
                const dx = (e.changedTouches[0]?.clientX ?? 0) - (touch.current ?? 0);
                if (touch.current != null && Math.abs(dx) > 48) step(dx < 0 ? 1 : -1);
                touch.current = null;
              }}
            >
              <AnimatePresence mode="popLayout" initial={false}>
                {current ? (
                  <m.img key={current.id} src={current.url} alt={current.caption ?? title} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: DURATION.fast }} className="max-h-full max-w-full object-contain" />
                ) : null}
              </AnimatePresence>
              {shown.length > 1 ? (
                <>
                  <button type="button" onClick={() => step(-1)} className="absolute left-3 top-1/2 grid size-12 -translate-y-1/2 place-items-center rounded-xl bg-lagoon-950/70 hover:bg-white/15 focus-visible:outline-white" aria-label="Previous photo"><ChevronLeft className="size-6" /></button>
                  <button type="button" onClick={() => step(1)} className="absolute right-3 top-1/2 grid size-12 -translate-y-1/2 place-items-center rounded-xl bg-lagoon-950/70 hover:bg-white/15 focus-visible:outline-white" aria-label="Next photo"><ChevronRight className="size-6" /></button>
                </>
              ) : null}
            </div>
            <div className="space-y-3 px-4 py-4">
              {current?.caption ? <p className="text-center text-sm">{current.caption}</p> : null}
              {tags.length > 1 ? (
                <div className="no-scrollbar flex gap-2 overflow-x-auto sm:justify-center" role="group" aria-label="Filter photos">
                  {["all", ...tags].map((t) => (
                    <button key={t} type="button" aria-pressed={filter === t} onClick={() => { setFilter(t); setOpen(0); }} className="shrink-0 rounded-xl border border-white/30 px-3 py-1.5 text-sm font-semibold aria-pressed:border-white aria-pressed:bg-white aria-pressed:text-ink-900">
                      {t === "all" ? `All (${images.length})` : `${PHOTO_TAG_LABELS[t as PhotoTag] ?? t} (${images.filter((i) => i.tag === t).length})`}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </D.Content>
        </D.Portal>
      </D.Root>
    </div>
  );
}
