"use client";

import { Link2, Share2 } from "lucide-react";
import { useState } from "react";

/** Native share sheet where available; otherwise copy the link or open WhatsApp. */
export function ShareButton({ title, path }: { title: string; path: string }) {
  const [copied, setCopied] = useState(false);
  const url = () => new URL(path, window.location.origin).toString();
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm font-semibold">
      <button
        type="button"
        className="inline-flex items-center gap-1.5 text-ink-600 hover:text-ink-900"
        onClick={async () => {
          if (navigator.share) {
            await navigator.share({ title, url: url() }).catch(() => undefined);
            return;
          }
          await navigator.clipboard?.writeText(url());
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        <Share2 className="size-4" aria-hidden /> Share
      </button>
      <button
        type="button"
        className="inline-flex items-center gap-1.5 text-ink-600 hover:text-ink-900"
        onClick={async () => {
          await navigator.clipboard?.writeText(url());
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        }}
      >
        <Link2 className="size-4" aria-hidden /> {copied ? "Copied" : "Copy link"}
      </button>
      <a href={`https://wa.me/?text=${encodeURIComponent(`${title}`)}`} onClick={(e) => (e.currentTarget.href = `https://wa.me/?text=${encodeURIComponent(`${title} ${url()}`)}`)} target="_blank" rel="noopener noreferrer" className="text-ink-600 hover:text-ink-900">
        WhatsApp
      </a>
    </div>
  );
}
