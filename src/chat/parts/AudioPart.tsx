import { useChatContent } from "../state";
import type { AudioPart, PartRendererProps } from "../types";

export function AudioPartView({ part }: PartRendererProps<AudioPart>) {
  const { labels } = useChatContent();

  return (
    <audio
      className="svl-audio"
      controls
      aria-label={labels.audio}
      src={`data:${part.mimeType};base64,${part.data}`}
    />
  );
}
