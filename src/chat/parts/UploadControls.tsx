import { useChatContent } from "../state";
import type { UploadState } from "../types";

/** Progress, or what to do about a failed upload. */
export function UploadControls({
  upload,
  messageId,
  partId,
}: {
  upload: UploadState;
  messageId: string;
  partId: string;
}) {
  const { emit, labels } = useChatContent();

  if (upload.status === "failed") {
    // Failures here surface through `upload` itself, which the app owns.
    const send = (type: "retry-upload" | "remove-upload") =>
      void emit({ type, messageId, partId }).catch(() => undefined);

    return (
      <span className="svl-upload">
        <span className="svl-error">{labels.uploadFailed}</span>
        <button type="button" className="svl-link" onClick={() => send("retry-upload")}>
          {labels.retry}
        </button>
        <button type="button" className="svl-link" onClick={() => send("remove-upload")}>
          {labels.remove}
        </button>
      </span>
    );
  }

  return (
    <span className="svl-upload">
      {/* Without a value the bar is indeterminate. */}
      <progress
        className="svl-progress"
        aria-label={labels.uploading}
        max={1}
        value={upload.progress}
      />
    </span>
  );
}
