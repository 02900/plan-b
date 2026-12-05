/**
 * An image full size, over the page: a report's or a document's figure, or an image in a
 * comment thread. A click on the image shows it at its real size (drag to move); a click
 * outside it, the ×, or Escape closes it.
 *
 * A modal dialog: on open, focus goes to the ×; Tab stays inside; on close, focus goes back
 * to what had it (the thumbnail that opened it), as the plan-delete dialog does
 * (plan/PlanStatus.tsx).
 */
import { t } from "../i18n";
import { X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

export type Zoom = { src: string; alt: string } | null;

export function Lightbox({ zoom, onClose }: { zoom: Zoom; onClose: () => void }) {
  // One view per image: another image opens fitted, not at the last one's real size.
  return zoom ? <LightboxView key={zoom.src} zoom={zoom} onClose={onClose} /> : null;
}

function LightboxView({ zoom, onClose }: { zoom: NonNullable<Zoom>; onClose: () => void }) {
  const [natural, setNatural] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const close = useRef<HTMLButtonElement>(null);
  // The callers pass a new function on every render; the listeners read the latest one.
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    close.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
        return;
      }
      if (e.key !== "Tab" || !box.current) return;
      const items = [...box.current.querySelectorAll<HTMLElement>("button:not([disabled])")];
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (!box.current.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  return (
    <div ref={box} className="fixed inset-0 z-50 flex flex-col bg-black/90" onClick={onClose} role="dialog" aria-modal="true" aria-label={zoom.alt || t.image}>
      <div className="flex items-center gap-3 px-4 py-2 text-sm text-zinc-200">
        <span className="min-w-0 flex-1 truncate">{zoom.alt}</span>
        <span className="hidden text-xs text-zinc-400 sm:inline">{natural ? t.realSizeHint : t.fitSizeHint}</span>
        <button ref={close} type="button" onClick={onClose} aria-label={t.close} className="rounded p-1 hover:bg-white/10">
          <X className="size-5" />
        </button>
      </div>
      <div className={`flex-1 ${natural ? "overflow-auto" : "flex items-center justify-center overflow-hidden p-4"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- static report files */}
        <img
          src={zoom.src}
          alt={zoom.alt}
          onClick={(e) => {
            e.stopPropagation();
            setNatural((n) => !n);
          }}
          className={natural ? "max-w-none cursor-zoom-out" : "max-h-full max-w-full cursor-zoom-in object-contain"}
        />
      </div>
    </div>
  );
}
