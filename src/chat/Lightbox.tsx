import { useEffect, useRef, useState } from "react";
import type React from "react";

import { useChatContent } from "./state";
import type { GalleryImage } from "./state";
import type { ImageView } from "./content";
import { useImageSource } from "./useImageSource";

function LightboxImage({ part }: { part: ImageView }) {
  const { labels } = useChatContent();
  const { src, failed, attempt, onError, retry } = useImageSource(part);
  const name = part.name || part.alt || labels.image;

  if (failed || src === null) {
    return (
      <button type="button" className="svl-lightbox-button" onClick={retry}>
        {failed ? labels.imageFailed : labels.loading}
      </button>
    );
  }

  return (
    <>
      <img
        key={attempt}
        className="svl-lightbox-image"
        src={src}
        alt={part.alt || name}
        onError={onError}
      />
      <a
        className="svl-lightbox-button svl-lightbox-download"
        href={src}
        download={part.name || true}
        target="_blank"
        rel="noopener noreferrer"
      >
        {labels.download}
      </a>
    </>
  );
}

/**
 * Full-size view of a message's images. A modal `<dialog>` brings the focus
 * trap, Escape and the top layer with it. It lives in the provider, not in a
 * row, so it stays open when the list scrolls or streams behind it.
 */
export function Lightbox({
  images,
  initialIndex,
  onClose,
}: {
  images: GalleryImage[];
  initialIndex: number;
  onClose: () => void;
}) {
  const { labels } = useChatContent();
  const [index, setIndex] = useState(initialIndex);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const { part, partId } = images[index] as GalleryImage;
  const several = images.length > 1;

  const step = (by: number) =>
    setIndex((current) => (current + by + images.length) % images.length);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || dialog.open) return;

    const opener = document.activeElement;
    // jsdom has <dialog> but not its methods.
    if (typeof dialog.showModal === "function") dialog.showModal();
    else dialog.setAttribute("open", "");
    // Otherwise the first control would start out focused, ring and all.
    dialog.focus();

    return () => {
      if (typeof dialog.close === "function") dialog.close();
      else dialog.removeAttribute("open");
      // The browser restores focus on close() only while the dialog is still
      // in the page, and React has removed it by now.
      if (opener instanceof HTMLElement) opener.focus({ preventScroll: true });
    };
  }, []);

  // Paging replaces the download link. If that had the focus, it would be lost
  // to the page, and with it the arrow keys.
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.contains(document.activeElement)) dialog.focus();
  }, [index]);

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "Escape") onClose();
    if (!several) return;
    if (event.key === "ArrowLeft") step(-1);
    if (event.key === "ArrowRight") step(1);
  };

  return (
    <dialog
      ref={dialogRef}
      className="svl-lightbox"
      tabIndex={-1}
      aria-label={part.alt || part.name || labels.image}
      // Escape and the Android back gesture arrive as `cancel`.
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onKeyDown={onKeyDown}
      onClick={(event) => {
        // The backdrop, i.e. anything but the image and the controls.
        if (!(event.target as Element).closest("img, button, a")) onClose();
      }}
    >
      <LightboxImage key={partId} part={part} />
      <button type="button" className="svl-lightbox-button svl-lightbox-close" onClick={onClose}>
        {labels.close}
      </button>
      {several ? (
        <div className="svl-lightbox-nav">
          <button
            type="button"
            className="svl-lightbox-button"
            aria-label={labels.previous}
            onClick={() => step(-1)}
          >
            ‹
          </button>
          <span aria-live="polite">
            {index + 1} / {images.length}
          </span>
          <button
            type="button"
            className="svl-lightbox-button"
            aria-label={labels.next}
            onClick={() => step(1)}
          >
            ›
          </button>
        </div>
      ) : null}
    </dialog>
  );
}
