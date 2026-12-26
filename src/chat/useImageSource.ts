import { useEffect, useRef, useState } from "react";

import { useChatContent } from "./state";
import type { ImageView } from "./content";

/**
 * The `src` to show for an image part.
 *
 * When the URL changes under a mounted image — a local preview replaced by
 * the uploaded file — the old one stays up until the new one has loaded, so
 * the image does not blink. When an image fails, `resolveUrl` gets one chance
 * to supply a fresh URL before the image counts as failed.
 */
export function useImageSource(part: ImageView) {
  const { checkUrl, resolveUrl: resolve } = useChatContent();
  const { link } = part;
  const resolveUrl = resolve && link ? () => resolve(link) : null;
  const url = checkUrl(part.url, "image");
  const unloadable = url === null && resolveUrl !== null;
  const [shown, setShown] = useState({
    src: url,
    failed: url === null && !unloadable,
    attempt: 0,
  });
  const askedForFresh = useRef(false);
  /** Ignores answers that arrive for an image that has moved on. */
  const request = useRef(0);
  const firstUrl = useRef(url);

  useEffect(() => {
    if (firstUrl.current === url) return;
    firstUrl.current = url;
    askedForFresh.current = false;
    request.current += 1;

    const show = () =>
      setShown((previous) => ({
        src: url,
        failed: url === null,
        attempt: previous.attempt + 1,
      }));

    if (url === null) {
      show();

      return;
    }

    const next = new Image();
    // On failure too: the visible image then reports it the usual way.
    next.onload = show;
    next.onerror = show;
    next.src = url;

    return () => {
      next.onload = null;
      next.onerror = null;
    };
  }, [url]);

  useEffect(
    () => () => {
      request.current += 1;
    },
    [],
  );

  const load = async () => {
    request.current += 1;
    const current = request.current;
    let src = url;

    if (resolveUrl) {
      askedForFresh.current = true;
      try {
        src = checkUrl(await resolveUrl(), "image");
      } catch {
        src = null;
      }
      if (request.current !== current) return;
    }

    setShown((previous) => ({
      src,
      failed: src === null,
      attempt: previous.attempt + 1,
    }));
  };

  // `file:` and the schemes of MCP servers mean nothing to a browser.
  useEffect(() => {
    if (unloadable) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unloadable, part.url]);

  return {
    src: shown.src,
    failed: shown.failed,
    /** Changes with every new try, to make the browser load again. */
    attempt: shown.attempt,
    onError: () => {
      if (resolveUrl && !askedForFresh.current) void load();
      else setShown((previous) => ({ ...previous, failed: true }));
    },
    retry: () => void load(),
  };
}
