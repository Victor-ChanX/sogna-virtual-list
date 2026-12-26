/**
 * URLs in a message can come from a model, and through it from any page or
 * document the model read. They are only used after passing these checks.
 */
export type UrlUse = "image" | "link" | "app";

const PROTOCOLS: Record<Exclude<UrlUse, "app">, ReadonlySet<string>> = {
  image: new Set(["http:", "https:", "blob:"]),
  link: new Set(["http:", "https:", "blob:", "mailto:", "tel:"]),
};

/** The URL as given when it is safe to use, otherwise null. */
export function safeUrl(url: unknown, use: UrlUse): string | null {
  if (typeof url !== "string" || url.trim() === "") return null;

  // An origin that ends up in a Content Security Policy, where a space, comma
  // or semicolon would add to the policy. "https://*" would allow every host.
  if (use === "app") {
    return /^(https?|wss?):\/\/(\*\.)?[\w-]+(\.[\w-]+)*(:\d+)?(\/[\w./~%-]*)?$/i.test(url)
      ? url
      : null;
  }

  let protocol: string;
  try {
    // The parser drops the control characters and spaces that a check on the
    // raw string would miss ("java\nscript:"). Relative URLs take the base's
    // protocol.
    protocol = new URL(url, "https://relative.invalid").protocol;
  } catch {
    return null;
  }

  if (PROTOCOLS[use].has(protocol)) return url;

  // Inline images are common in model output; other data: URLs are not images.
  return use === "image" && /^\s*data:image\//i.test(url) ? url : null;
}

const EXTENSION_TYPES: Record<string, string> = {
  pdf: "application/pdf",
  txt: "text/plain",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  gif: "image/gif",
  webp: "image/webp",
  avif: "image/avif",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  wav: "audio/wav",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
};

export const extensionOf = (name: string) =>
  /\.([a-z0-9]{1,8})$/i.exec(name)?.[1]?.toLowerCase() ?? "";

/** The type a file most likely has, or an empty string. */
export const mimeTypeOf = (name: string) => EXTENSION_TYPES[extensionOf(name)] ?? "";

/**
 * Whether a browser shows this file itself, safely. HTML and SVG are left out
 * on purpose: opened from your own origin they could run scripts there.
 */
export function opensInTab(file: { name: string; mimeType?: string }): boolean {
  const type =
    file.mimeType?.split(";")[0]?.trim().toLowerCase() || mimeTypeOf(file.name);

  return (
    type === "application/pdf" ||
    type === "text/plain" ||
    /^image\/(png|jpeg|gif|webp|avif)$/.test(type) ||
    /^(audio|video)\//.test(type)
  );
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return "";

  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = 0;
  while (value >= 1000 && unit < units.length - 1) {
    value /= 1000;
    unit += 1;
  }

  return `${unit === 0 || value >= 100 ? Math.round(value) : Number(value.toFixed(1))} ${units[unit]}`;
}
