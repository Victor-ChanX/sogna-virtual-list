import type React from "react";

import { useChatContent } from "../state";
import type { GalleryImage } from "../state";
import type { ImageView } from "../content";
import { useImageSource } from "../useImageSource";

import { UploadControls } from "./UploadControls";

/** Longest side of a single image, and the width of a grid, in pixels. */
const MAX_SIDE = 320;
/** Images shown in a grid before the rest are counted. */
const MAX_TILES = 4;

const isSize = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

/**
 * The box reserved for a single image. It depends on the part's data only,
 * never on the loaded file, so the row has its final height from the start.
 */
export function singleImageBox({ width, height }: Pick<ImageView, "width" | "height">): React.CSSProperties {
  if (!isSize(width) || !isSize(height)) {
    return { aspectRatio: "4 / 3", width: MAX_SIDE };
  }

  // Panoramas and long screenshots are cropped instead of becoming slivers.
  const ratio = Math.min(3, Math.max(0.4, width / height));

  return {
    aspectRatio: String(ratio),
    width: Math.round(Math.max(48, Math.min(width, MAX_SIDE, MAX_SIDE * ratio))),
  };
}

function ImageTile({
  images,
  index,
  messageId,
  more,
  single,
}: {
  images: GalleryImage[];
  index: number;
  messageId: string;
  /** Number of images behind this tile that have no tile of their own. */
  more: number;
  single: boolean;
}) {
  const { labels, openImages } = useChatContent();
  const { part, partId } = images[index] as GalleryImage;
  const { src, failed, attempt, onError, retry } = useImageSource(part);
  const name = part.alt || part.name || labels.image;
  const sized = isSize(part.width) && isSize(part.height);

  return (
    <div
      className="svl-image"
      style={single ? singleImageBox(part) : { aspectRatio: "1" }}
    >
      {part.pending ? (
        <span className="svl-image-note">{labels.loading}</span>
      ) : (
        <button
          type="button"
          className="svl-image-button"
          aria-label={
            failed
              ? `${name}: ${labels.imageFailed}`
              : labels.openImage(name, index + 1, images.length)
          }
          onClick={() => (failed ? retry() : openImages(images, index))}
        >
          {failed || src === null ? (
            <span className="svl-image-note">{failed ? labels.imageFailed : labels.loading}</span>
          ) : (
            <img
              key={attempt}
              src={src}
              alt=""
              decoding="async"
              style={{ objectFit: single && !sized ? "contain" : "cover" }}
              onError={onError}
            />
          )}
          {more > 0 ? <span className="svl-image-more">+{more}</span> : null}
        </button>
      )}
      {part.upload ? (
        <div className="svl-image-upload">
          <UploadControls upload={part.upload} messageId={messageId} partId={partId} />
        </div>
      ) : null}
    </div>
  );
}

/** Neighbouring images of a message: one large, or several in a grid. */
export function ImageGroup({
  images,
  from,
  to,
  messageId,
}: {
  /** All images of the message; the viewer pages through them. */
  images: GalleryImage[];
  from: number;
  to: number;
  messageId: string;
}) {
  const count = to - from;
  const shown = Math.min(count, MAX_TILES);
  const tiles = Array.from({ length: shown }, (_, offset) => (
    <ImageTile
      key={(images[from + offset] as GalleryImage).partId}
      images={images}
      index={from + offset}
      messageId={messageId}
      more={offset === shown - 1 ? count - shown : 0}
      single={count === 1}
    />
  ));

  return count === 1 ? (
    <>{tiles}</>
  ) : (
    <div
      className="svl-images"
      style={{
        gridTemplateColumns: `repeat(${count === 3 ? 3 : 2}, minmax(0, 1fr))`,
        maxWidth: MAX_SIDE,
      }}
    >
      {tiles}
    </div>
  );
}
