"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import { Button } from "@/components/ui/button";

const clampIndex = (index: number, length: number) =>
  Math.max(0, Math.min(length - 1, index));

export function ProjectPhotoLightbox({ photos }: { photos: string[] }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const openerRef = useRef<HTMLElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const scrollToIndex = (index: number) => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const nextIndex = clampIndex(index, photos.length);
    scroller.scrollTo({
      left: nextIndex * scroller.clientWidth,
      behavior: "smooth",
    });
    setActiveIndex(nextIndex);
  };

  const close = () => {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
  };

  useEffect(() => {
    if (photos.length === 0) return;
    const triggers = Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        "[data-project-photo-lightbox]",
      ),
    );

    const open = (trigger: HTMLButtonElement) => {
      const index = Number(trigger.dataset.projectPhotoLightbox);
      if (!Number.isFinite(index) || index < 0 || index >= photos.length) return;

      openerRef.current = trigger;
      setActiveIndex(index);

      const dialog = dialogRef.current;
      const scroller = scrollerRef.current;
      if (!dialog) return;

      document.documentElement.style.overflow = "hidden";
      if (!dialog.open) dialog.showModal();
      requestAnimationFrame(() => {
        if (scroller) {
          scroller.scrollTo({
            left: index * scroller.clientWidth,
            behavior: "auto",
          });
        }
      });
    };

    const listeners = triggers.map((trigger) => {
      const listener = () => open(trigger);
      trigger.addEventListener("click", listener);
      return { trigger, listener };
    });

    return () => {
      listeners.forEach(({ trigger, listener }) =>
        trigger.removeEventListener("click", listener),
      );
    };
  }, [photos]);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;

    const updateIndex = () => {
      const width = scroller.clientWidth;
      if (width > 0) setActiveIndex(clampIndex(Math.round(scroller.scrollLeft / width), photos.length));
    };

    scroller.addEventListener("scroll", updateIndex, { passive: true });
    return () => scroller.removeEventListener("scroll", updateIndex);
  }, [photos.length]);

  const restoreFocus = () => {
    document.documentElement.style.overflow = "";
    const opener = openerRef.current;
    openerRef.current = null;
    requestAnimationFrame(() => opener?.focus());
  };

  if (photos.length === 0) return null;

  return (
    <dialog
      ref={dialogRef}
      aria-label="Navigator de poze"
      className="fixed inset-0 m-0 h-dvh max-h-none w-dvw max-w-none border-0 bg-black p-0 text-white backdrop:bg-black/90"
      onClose={restoreFocus}
      onCancel={(event) => {
        event.preventDefault();
        close();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) close();
      }}
      onKeyDown={(event) => {
        if (event.key === "ArrowLeft") {
          event.preventDefault();
          scrollToIndex(activeIndex - 1);
        } else if (event.key === "ArrowRight") {
          event.preventDefault();
          scrollToIndex(activeIndex + 1);
        } else if (event.key === "Escape") {
          event.preventDefault();
          close();
        }
      }}
    >
      <div className="relative flex h-full w-full items-center justify-center">
        <div
          ref={scrollerRef}
          className="flex h-full w-full snap-x snap-mandatory overflow-x-auto overflow-y-hidden overscroll-contain"
          style={{ touchAction: "pan-x", scrollbarWidth: "none" }}
          aria-live="polite"
        >
          {photos.map((src, index) => (
            <div
              key={`${src}-${index}`}
              className="flex h-full w-full shrink-0 snap-center items-center justify-center p-4 pt-16 pb-16"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- signed Storage URL */}
              <img
                src={src}
                alt={`Poza ${index + 1} din ${photos.length}`}
                className="h-full w-full object-contain"
                draggable={false}
              />
            </div>
          ))}
        </div>

        {photos.length > 1 && (
          <>
            <Button
              type="button"
              size="icon"
              variant="secondary"
              className="absolute left-3 z-10 size-11 bg-black/70 text-white hover:bg-black/90"
              aria-label="Poza anterioară"
              disabled={activeIndex === 0}
              onClick={() => scrollToIndex(activeIndex - 1)}
            >
              <ChevronLeft />
            </Button>
            <Button
              type="button"
              size="icon"
              variant="secondary"
              className="absolute right-3 z-10 size-11 bg-black/70 text-white hover:bg-black/90"
              aria-label="Poza următoare"
              disabled={activeIndex === photos.length - 1}
              onClick={() => scrollToIndex(activeIndex + 1)}
            >
              <ChevronRight />
            </Button>
          </>
        )}

        <p className="absolute top-4 left-1/2 z-10 -translate-x-1/2 rounded-full bg-black/70 px-3 py-2 text-sm tabular-nums">
          {activeIndex + 1} / {photos.length}
        </p>
        <Button
          type="button"
          size="icon"
          variant="secondary"
          className="absolute top-3 right-3 z-20 size-11 bg-black/70 text-white hover:bg-black/90"
          aria-label="Închide navigatorul de poze"
          onClick={close}
        >
          <X />
        </Button>
      </div>
    </dialog>
  );
}
