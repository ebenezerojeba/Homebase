"use client";

import { Camera, ChevronLeft, ChevronRight, Expand, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PHOTO_TAG_LABELS, type PhotoTag } from "@/lib/marketplace";

export interface GalleryImage {
  id: string;
  url: string;
  caption: string | null;
  tag: string;
}

/**
 * Listing gallery: hero + grid, filter by what the photo shows, and a full-screen viewer with keyboard
 * (←/→/Esc) and swipe-free button navigation. No photos → an honest "awaiting photographs" panel.
 */
export function PhotoGallery({ images, title, demo = false }: { images: GalleryImage[]; title: string; demo?: boolean }) {
  const [filter, setFilter] = useState<string>("all");
  const [open, setOpen] = useState<number | null>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const shown = useMemo(() => (filter === "all" ? images : images.filter((i) => i.tag === filter)), [images, filter]);
  const tags = useMemo(() => [...new Set(images.map((i) => i.tag))].filter((t) => t !== "other"), [images]);

  const step = useCallback((d: number) => setOpen((i) => (i == null ? i : (i + d + shown.length) % shown.length)), [shown.length]);
  useEffect(() => {
    if (open == null) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(null);
      if (e.key === "ArrowRight") step(1);
      if (e.key === "ArrowLeft") step(-1);
    };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, step]);

  if (!images.length) {
    return (
      <div className="grid aspect-[16/7] place-items-center rounded-3xl bg-gradient-to-br from-cream-100 to-cream-300 text-center">
        <div className="space-y-1 px-6">
          <Camera className="mx-auto size-8 text-ink-400" aria-hidden />
          <p className="font-bold text-ink-800">Awaiting photographs</p>
          <p className="text-sm text-ink-600">{demo ? "Demo listings don't use photos." : "The landlord hasn't added genuine photos of this property yet. Ask to inspect before deciding."}</p>
        </div>
      </div>
    );
  }
  const [first, ...rest] = shown.length ? shown : images;
  const current = open != null ? shown[open] : null;

  return (
    <div className="space-y-2">
      {tags.length > 1 ? (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Filter photos">
          {["all", ...tags].map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={filter === t}
              onClick={() => setFilter(t)}
              className="rounded-full border border-cream-300 bg-white px-3 py-1 text-xs font-semibold text-ink-700 aria-pressed:border-emerald-600 aria-pressed:bg-emerald-50 aria-pressed:text-emerald-800"
            >
              {t === "all" ? `All (${images.length})` : `${PHOTO_TAG_LABELS[t as PhotoTag] ?? t} (${images.filter((i) => i.tag === t).length})`}
            </button>
          ))}
        </div>
      ) : null}
      <div className="grid gap-2 overflow-hidden rounded-3xl lg:grid-cols-[2fr_1fr]">
        <button type="button" onClick={() => setOpen(0)} className="relative block aspect-[4/3] bg-cream-200 lg:aspect-auto lg:h-[460px]" aria-label={`Open photo 1 of ${shown.length} full screen`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={first!.url} alt={first!.caption ?? title} fetchPriority="high" className="size-full object-cover text-transparent" />
          <span className="absolute bottom-3 right-3 inline-flex items-center gap-1.5 rounded-lg bg-ink-900/75 px-2.5 py-1.5 text-xs font-semibold text-white"><Expand className="size-3.5" aria-hidden /> View {shown.length} photo{shown.length === 1 ? "" : "s"}</span>
        </button>
        <div className="hidden grid-rows-2 gap-2 lg:grid">
          {rest.slice(0, 2).map((img, i) => (
            <button key={img.id} type="button" onClick={() => setOpen(i + 1)} className="block h-[226px] bg-cream-200" aria-label={`Open photo ${i + 2} full screen`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.url} alt={img.caption ?? title} loading="lazy" className="size-full object-cover text-transparent" />
            </button>
          ))}
        </div>
      </div>
      {shown.length > 1 ? (
        <div className="flex snap-x gap-2 overflow-x-auto pb-1" aria-label="All photos">
          {shown.map((img, i) => (
            <button key={img.id} type="button" onClick={() => setOpen(i)} className="block h-20 w-28 shrink-0 snap-start overflow-hidden rounded-xl bg-cream-200" aria-label={`Open photo ${i + 1}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={img.url} alt={img.caption ?? `Photo ${i + 1} of ${title}`} loading="lazy" className="size-full object-cover text-transparent" />
            </button>
          ))}
        </div>
      ) : null}

      {current ? (
        <div role="dialog" aria-modal="true" aria-label={`Photos of ${title}`} className="fixed inset-0 z-50 flex flex-col bg-ink-900/95 text-white">
          <div className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
            <span className="tabular">{open! + 1} / {shown.length}{current.tag !== "other" ? ` · ${PHOTO_TAG_LABELS[current.tag as PhotoTag] ?? current.tag}` : ""}{current.caption ? ` · ${current.caption}` : ""}</span>
            <button ref={closeRef} type="button" onClick={() => setOpen(null)} className="grid size-10 place-items-center rounded-full hover:bg-white/10" aria-label="Close"><X className="size-5" /></button>
          </div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-4 sm:px-16">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={current.url} alt={current.caption ?? title} className="max-h-full max-w-full object-contain" />
            {shown.length > 1 ? (
              <>
                <button type="button" onClick={() => step(-1)} className="absolute left-2 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 hover:bg-white/20" aria-label="Previous photo"><ChevronLeft className="size-6" /></button>
                <button type="button" onClick={() => step(1)} className="absolute right-2 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 hover:bg-white/20" aria-label="Next photo"><ChevronRight className="size-6" /></button>
              </>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
