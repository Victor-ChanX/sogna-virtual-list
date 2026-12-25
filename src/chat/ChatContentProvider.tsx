import { useCallback, useMemo, useRef, useState } from "react";
import type React from "react";

import { enLabels } from "./labels";
import type { ChatLabels } from "./labels";
import { Lightbox } from "./Lightbox";
import { ChatContentContext, createPartStateStore } from "./state";
import type { ChatContentContextValue, GalleryImage } from "./state";
import type {
  AppHost,
  ChatAction,
  PartRenderers,
  ResourceLinkPart,
  ResourcePart,
} from "./types";
import { safeUrl } from "./url";
import type { UrlUse } from "./url";

export interface ChatContentProviderProps {
  children: React.ReactNode;
  /**
   * Called for buttons, answered questions, upload controls and requests from
   * MCP Apps. Return a promise to keep the control busy until it settles; a
   * rejection shows an error and lets the reader try again. An app's request
   * is answered with what you return.
   */
  onAction?: (action: ChatAction) => unknown;
  /** Components for your own part types, or replacements for built-in ones. */
  renderers?: PartRenderers;
  /** Render text parts, e.g. as Markdown. Plain text by default. */
  renderText?: ChatContentContextValue["renderText"];
  /** Overrides for the built-in English texts. See also `zhLabels`. */
  labels?: Partial<ChatLabels>;
  /**
   * Get a fresh URL for a file, for links that expire. Called when a file is
   * opened, once for an image that failed to load, and for images whose
   * address a browser cannot load, such as `file:` or a server's own scheme.
   */
  resolveUrl?: (part: ResourceLinkPart) => string | Promise<string>;
  /** Take over opening files, e.g. to show them in your own viewer. */
  onOpenFile?: (part: ResourceLinkPart | ResourcePart) => void;
  /**
   * Reject URLs that passed the built-in protocol check, e.g. to allow images
   * from your own hosts only. `use` is `"app"` for origins an MCP App declares
   * in its `_meta.ui.csp`.
   */
  allowUrl?: (url: string, use: UrlUse) => boolean;
  /** What MCP Apps are told about your app. */
  appHost?: AppHost;
}

const NO_RENDERERS: PartRenderers = {};
const NO_HOST: AppHost = {};

/**
 * Holds what must outlive a row — drafts, expanded states, the image viewer —
 * and the settings `MessageContent` reads. Put it around the list.
 */
export function ChatContentProvider(props: ChatContentProviderProps) {
  const {
    appHost = NO_HOST,
    children,
    labels,
    renderers = NO_RENDERERS,
    renderText,
  } = props;
  const [store] = useState(createPartStateStore);
  const [gallery, setGallery] = useState<{
    images: GalleryImage[];
    index: number;
  } | null>(null);

  // Callbacks are read when they are needed, so passing inline functions
  // does not re-render every visible message.
  const latest = useRef(props);
  latest.current = props;
  const resolvesUrls = props.resolveUrl !== undefined;
  const opensFiles = props.onOpenFile !== undefined;

  // Apart from the rest, so that it stays the same: a new one would make apps
  // work out their policy again.
  const checkUrl = useCallback((url: unknown, use: UrlUse) => {
    const safe = safeUrl(url, use);

    return safe !== null && latest.current.allowUrl?.(safe, use) !== false ? safe : null;
  }, []);

  const value = useMemo<ChatContentContextValue>(
    () => ({
      appHost,
      store,
      labels: { ...enLabels, ...labels },
      renderers,
      renderText,
      checkUrl,
      emit: async (action) => latest.current.onAction?.(action),
      openImages: (images, index) => setGallery({ images, index }),
      resolveUrl: resolvesUrls
        ? async (part) => (await latest.current.resolveUrl?.(part)) ?? ""
        : null,
      openFile: opensFiles ? (part) => latest.current.onOpenFile?.(part) : null,
    }),
    [appHost, checkUrl, labels, opensFiles, renderText, renderers, resolvesUrls, store],
  );

  return (
    <ChatContentContext.Provider value={value}>
      {children}
      {gallery ? (
        <Lightbox
          images={gallery.images}
          initialIndex={gallery.index}
          onClose={() => setGallery(null)}
        />
      ) : null}
    </ChatContentContext.Provider>
  );
}
