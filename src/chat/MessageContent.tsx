import { Component, memo, useMemo } from "react";
import type React from "react";

import { imageView, isApp } from "./content";
import { AppPartView } from "./parts/AppPart";
import { AudioPartView } from "./parts/AudioPart";
import { CardPartView } from "./parts/CardPart";
import { ElicitationPartView } from "./parts/ElicitationPart";
import { FilePartView } from "./parts/FilePart";
import { ImageGroup } from "./parts/ImageGroup";
import { TablePartView } from "./parts/TablePart";
import { PartContext, useChatContent } from "./state";
import type { GalleryImage } from "./state";
import type {
  ChatPart,
  ChatPartBase,
  ImagePart,
  PartRendererProps,
  PartRenderers,
  ResourceLinkPart,
  ResourcePart,
  TextPart,
} from "./types";
import {
  isCard,
  isElicitation,
  isMedia,
  isResource,
  isResourceLink,
  isTable,
} from "./validate";

export interface MessageContentProps {
  /** Unique across everything shown under one `ChatContentProvider`. */
  messageId: string;
  /** MCP content blocks, other built-in parts, or your own with a renderer. */
  parts: readonly (ChatPart | ChatPartBase)[];
  className?: string;
}

interface BoundaryProps {
  part: unknown;
  fallback: React.ReactNode;
  children: React.ReactNode;
}

/** Keeps one broken part from taking the message, or the list, down. */
class PartBoundary extends Component<
  BoundaryProps,
  { failed: boolean; part: unknown }
> {
  state = { failed: false, part: this.props.part };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  static getDerivedStateFromProps(
    props: BoundaryProps,
    state: { part: unknown },
  ) {
    // A streamed part is replaced as it grows; the next version may be fine.
    return props.part === state.part ? null : { failed: false, part: props.part };
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** A component of its own, so that a throwing `renderText` is caught too. */
function TextPartView({ part, messageId, partId }: PartRendererProps) {
  const { renderText } = useChatContent();
  const text = String((part as Partial<TextPart>).text ?? "");

  return renderText ? (
    <>{renderText(text, { messageId, partId })}</>
  ) : (
    <div className="svl-text">{text}</div>
  );
}

function ResourceView(props: PartRendererProps<ResourcePart>) {
  return isApp(props.part) ? <AppPartView {...props} /> : <FilePartView {...props} />;
}

/** The part as an image, or null when it is something else. */
function asImage(part: ChatPartBase, renderers: PartRenderers) {
  // The app may have its own renderer for the type.
  if (Object.hasOwn(renderers, part.type)) return null;

  if (part.type === "image" && part.pending) return { ...part, url: "" };

  const accepted =
    (part.type === "image" && isMedia(part)) ||
    (part.type === "resource_link" && isResourceLink(part)) ||
    (part.type === "resource" && isResource(part));

  return accepted ? imageView(part as ImagePart | ResourceLinkPart | ResourcePart) : null;
}

/** MCP marks blocks that are only meant for the model. */
const isForUser = (part: ChatPartBase & { annotations?: unknown }) => {
  const audience = (part.annotations as { audience?: unknown } | undefined)?.audience;

  return !Array.isArray(audience) || audience.length === 0 || audience.includes("user");
};

/** Built-in structured parts, each with the check its data has to pass. */
const STRUCTURED: Record<
  string,
  { accepts: (part: ChatPartBase) => boolean; View: PartRenderers[string] }
> = {
  audio: { accepts: isMedia, View: AudioPartView },
  resource_link: { accepts: isResourceLink, View: FilePartView },
  resource: { accepts: isResource, View: ResourceView },
  elicitation: { accepts: isElicitation, View: ElicitationPartView },
  table: { accepts: isTable, View: TablePartView },
  card: { accepts: isCard, View: CardPartView },
};

const PartView = memo(function PartView({
  part,
  messageId,
  partId,
}: {
  part: ChatPartBase;
  messageId: string;
  partId: string;
}) {
  const { labels, renderers } = useChatContent();
  const identity = useMemo(() => ({ messageId, partId }), [messageId, partId]);

  let content: React.ReactNode;
  const Custom = Object.hasOwn(renderers, part.type)
    ? renderers[part.type]
    : undefined;
  const builtIn = Object.hasOwn(STRUCTURED, part.type)
    ? STRUCTURED[part.type]
    : undefined;

  if (Custom) {
    content = <Custom part={part} messageId={messageId} partId={partId} />;
  } else if (part.type === "text") {
    content = <TextPartView part={part} messageId={messageId} partId={partId} />;
  } else if (builtIn && part.pending) {
    content = <div className="svl-box svl-pending">{labels.loading}</div>;
  } else if (builtIn?.accepts(part)) {
    content = <builtIn.View part={part} messageId={messageId} partId={partId} />;
  } else {
    content = <div className="svl-box svl-note">{labels.unsupported}</div>;
  }

  return (
    <PartContext.Provider value={identity}>
      <PartBoundary
        part={part}
        fallback={<div className="svl-box svl-note">{labels.failed}</div>}
      >
        {content}
      </PartBoundary>
    </PartContext.Provider>
  );
});

/** Renders the parts of one message, in order. Use it in `ItemContent`. */
export function MessageContent({ messageId, parts, className }: MessageContentProps) {
  const { renderers } = useChatContent();
  const images: GalleryImage[] = [];
  // One block per part, except that neighbouring images share one: `from` and
  // `to` are their range in `images`.
  const blocks: (
    | { part: ChatPartBase; partId: string }
    | { from: number; to: number; partId: string }
  )[] = [];
  const seen = new Set<string>();

  parts.forEach((part, index) => {
    // Model output: an entry may not be an object at all.
    if (typeof part !== "object" || part === null || !isForUser(part)) return;
    let partId = String(part.id ?? index);
    // Models repeat ids; a shared one would also share drafts.
    if (seen.has(partId)) partId = `${partId}#${index}`;
    seen.add(partId);

    const image = asImage(part, renderers);
    if (image === null) {
      blocks.push({ part, partId });

      return;
    }

    images.push({ part: image, partId });
    const last = blocks[blocks.length - 1];
    if (last && "to" in last) {
      last.to = images.length;
    } else {
      blocks.push({ from: images.length - 1, to: images.length, partId });
    }
  });

  return (
    <div className={className ? `svl-message ${className}` : "svl-message"}>
      {blocks.map((block) =>
        "part" in block ? (
          <PartView
            key={block.partId}
            part={block.part}
            messageId={messageId}
            partId={block.partId}
          />
        ) : (
          <ImageGroup
            key={block.partId}
            messageId={messageId}
            images={images}
            from={block.from}
            to={block.to}
          />
        ),
      )}
    </div>
  );
}
