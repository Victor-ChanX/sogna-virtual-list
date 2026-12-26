/** Turns MCP content blocks into what the views need. */
import type {
  ImagePart,
  ResourceContents,
  ResourceLinkPart,
  ResourcePart,
  UploadState,
} from "./types";
import { extensionOf, mimeTypeOf } from "./url";

export interface ImageView {
  url: string;
  width?: number;
  height?: number;
  alt?: string;
  name?: string;
  pending?: boolean;
  upload?: UploadState;
  /** Set when the URL can be renewed through `resolveUrl`. */
  link?: ResourceLinkPart;
}

export interface FileView {
  /** Shown to the reader. */
  name: string;
  /** Used when it is saved, and to tell its type. */
  fileName: string;
  mimeType?: string;
  size?: number;
  upload?: UploadState;
  part: ResourceLinkPart | ResourcePart;
}

const fileNameOf = (uri: string) => {
  const last = uri.split(/[?#]/)[0]?.split("/").filter(Boolean).pop() ?? "";

  try {
    return decodeURIComponent(last);
  } catch {
    return last;
  }
};

const isImage = (mimeType: string | undefined, name: string) =>
  /^image\//i.test(mimeType || mimeTypeOf(name));

const dataUrl = (mimeType: string, base64: string) =>
  `data:${mimeType};base64,${base64}`;

export function imageView(
  part: ImagePart | ResourceLinkPart | ResourcePart,
): ImageView | null {
  if (part.type === "image") {
    return typeof part.data === "string" && /^image\//i.test(part.mimeType)
      ? { ...part, url: dataUrl(part.mimeType, part.data) }
      : null;
  }

  if (part.type === "resource_link") {
    const file = fileView(part);
    if (!isImage(part.mimeType, file.fileName)) return null;

    const { uri, width, height, pending, upload } = part;

    return {
      url: uri,
      width,
      height,
      pending,
      upload,
      name: file.name,
      alt: part.description,
      link: part,
    };
  }

  const { blob, mimeType, uri } = part.resource;

  return typeof blob === "string" && isImage(mimeType, "")
    ? { url: dataUrl(mimeType as string, blob), name: fileNameOf(uri) }
    : null;
}

export function fileView(part: ResourceLinkPart | ResourcePart): FileView {
  if (part.type === "resource_link") {
    const fromUri = fileNameOf(part.uri);

    return {
      name: part.title || part.name,
      // `name` identifies the resource and need not look like a file name.
      fileName: extensionOf(part.name) || !extensionOf(fromUri) ? part.name : fromUri,
      mimeType: part.mimeType,
      size: part.size,
      upload: part.upload,
      part,
    };
  }

  const { uri, mimeType } = part.resource;
  const name = fileNameOf(uri) || uri;

  return {
    name: part.title || name,
    fileName: name,
    mimeType,
    size: sizeOf(part.resource),
    part,
  };
}

/** Without decoding: this runs whenever the file is rendered. */
const sizeOf = ({ text, blob }: ResourceContents) =>
  blob === undefined
    ? new TextEncoder().encode(text ?? "").byteLength
    : Math.floor((blob.replace(/=+$/, "").length * 3) / 4);

/** The content of an embedded resource. Throws on malformed base64. */
export function resourceBytes({ text, blob }: ResourceContents): Uint8Array<ArrayBuffer> {
  return blob === undefined
    ? new TextEncoder().encode(text ?? "")
    : Uint8Array.from(atob(blob), (character) => character.charCodeAt(0));
}

export const resourceText = (contents: ResourceContents) =>
  contents.text ?? new TextDecoder().decode(resourceBytes(contents));

/**
 * `text/html;profile=mcp-app` is the type MCP Apps have. Servers from before
 * the standard send plain `text/html` with a `ui://` address.
 */
export const isApp = ({ resource: { uri, mimeType = "" } }: ResourcePart) => {
  const type = mimeType.toLowerCase().replace(/\s/g, "");

  return (
    /^text\/html;(.*;)?profile="?mcp-app"?(;|$)/.test(type) ||
    (uri.startsWith("ui://") && /^text\/html(;|$)/.test(type))
  );
};
