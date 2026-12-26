import { useState } from "react";

import { fileView, resourceBytes } from "../content";
import { useChatContent } from "../state";
import type { PartRendererProps, ResourceLinkPart, ResourcePart } from "../types";
import { extensionOf, formatBytes, opensInTab } from "../url";

import { UploadControls } from "./UploadControls";

function download(url: string, name: string) {
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.rel = "noopener noreferrer";
  // Browsers ignore `download` for other origins and follow the link; that
  // must not replace the conversation.
  link.target = "_blank";
  link.click();
}

/** An address for embedded content that lasts long enough to be opened. */
function temporaryUrl({ resource }: ResourcePart): string {
  const url = URL.createObjectURL(
    new Blob([resourceBytes(resource)], { type: resource.mimeType }),
  );
  setTimeout(() => URL.revokeObjectURL(url), 60_000);

  return url;
}

export function FilePartView({
  part,
  messageId,
  partId,
}: PartRendererProps<ResourceLinkPart | ResourcePart>) {
  const { checkUrl, labels, openFile, resolveUrl } = useChatContent();
  const [failed, setFailed] = useState(false);
  const [opening, setOpening] = useState(false);
  const file = fileView(part);
  const inTab = opensInTab({ name: file.fileName, mimeType: file.mimeType });
  const url = part.type === "resource_link" ? checkUrl(part.uri, "link") : null;
  const findUrl =
    part.type === "resource"
      ? () => temporaryUrl(part)
      : resolveUrl && (() => resolveUrl(part));

  const openFresh = async () => {
    if (!findUrl || opening) return;

    setFailed(false);
    setOpening(true);
    // Opened before the wait: afterwards the browser no longer connects the
    // tab with the click and blocks it as a pop-up.
    const tab = inTab ? window.open("", "_blank") : null;
    if (tab) tab.opener = null;

    try {
      const fresh = checkUrl(await findUrl(), "link");
      if (fresh === null) throw new Error("No usable URL for the file.");

      if (tab) tab.location.replace(new URL(fresh, document.baseURI).href);
      else download(fresh, file.fileName);
    } catch {
      tab?.close();
      setFailed(true);
    } finally {
      setOpening(false);
    }
  };

  const detail = [
    extensionOf(file.fileName).toUpperCase(),
    typeof file.size === "number" ? formatBytes(file.size) : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const body = (
    <>
      <svg className="svl-file-icon" viewBox="0 0 24 24" aria-hidden="true">
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zm0 0v5h5" />
      </svg>
      <span className="svl-file-text">
        <span className="svl-file-name">{file.name}</span>
        {file.upload ? (
          <UploadControls upload={file.upload} messageId={messageId} partId={partId} />
        ) : (
          <span className={failed ? "svl-file-detail svl-error" : "svl-file-detail"} aria-live="polite">
            {failed ? labels.fileFailed : detail}
          </span>
        )}
      </span>
    </>
  );

  const label = inTab ? labels.openFile(file.name) : labels.downloadFile(file.name);

  if (file.upload || !(openFile || findUrl || url)) {
    return <div className="svl-box svl-file">{body}</div>;
  }

  if (openFile || findUrl) {
    return (
      <button
        type="button"
        className="svl-box svl-file"
        aria-label={label}
        aria-busy={opening}
        onClick={() => (openFile ? openFile(part) : void openFresh())}
      >
        {body}
      </button>
    );
  }

  return (
    <a
      className="svl-box svl-file"
      aria-label={label}
      href={url as string}
      target="_blank"
      rel="noopener noreferrer"
      download={inTab ? undefined : file.fileName}
    >
      {body}
    </a>
  );
}
