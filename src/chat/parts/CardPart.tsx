import { useChatContent, usePartState } from "../state";
import type { CardButton, CardPart, PartRendererProps } from "../types";
import { useImageSource } from "../useImageSource";

function CardImage({ image }: { image: NonNullable<CardPart["image"]> }) {
  const { src, failed, attempt, onError } = useImageSource(image);

  // The box stays when the image fails, so the card keeps its height.
  return (
    <div className="svl-card-image">
      {failed || src === null ? null : (
        <img key={attempt} src={src} alt={image.alt ?? ""} decoding="async" onError={onError} />
      )}
    </div>
  );
}

export function CardPartView({ part, messageId, partId }: PartRendererProps<CardPart>) {
  const { checkUrl, emit, labels } = useChatContent();
  // Stored outside the row: the reader may scroll away before the handler
  // is done, and must not find a fresh button when they come back.
  const [busy, setBusy] = usePartState<string | null>("busy", null);
  const [failed, setFailed] = usePartState("failed", false);
  const [picked, setPicked] = usePartState<string | null>("chosen", null);
  const chosen = part.chosen ?? picked;
  const locked = Boolean(part.once) && chosen !== null;

  const press = async (button: CardButton) => {
    if (busy !== null || locked) return;

    setFailed(false);
    setBusy(button.id);
    try {
      await emit({
        type: "button",
        messageId,
        partId,
        buttonId: button.id,
        value: button.value,
      });
      if (part.once) setPicked(button.id);
    } catch {
      setFailed(true);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="svl-box svl-card">
      {part.image ? <CardImage image={part.image} /> : null}
      <div className="svl-card-body">
        <div className="svl-title">{part.title}</div>
        {part.description ? <div className="svl-description">{part.description}</div> : null}
        {part.fields?.length ? (
          <dl className="svl-fields">
            {part.fields.map((field, index) => (
              <div key={index}>
                <dt>{field.label}</dt>
                <dd>{field.value}</dd>
              </div>
            ))}
          </dl>
        ) : null}
        {part.buttons?.length ? (
          <div className="svl-buttons">
            {part.buttons.map((button) => {
              const className = button.primary ? "svl-button svl-primary" : "svl-button";

              if (button.url !== undefined && button.url !== null) {
                const href = checkUrl(button.url, "link");

                // A link that failed the check is not offered at all.
                return href === null ? null : (
                  <a
                    key={button.id}
                    className={className}
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    {button.label}
                  </a>
                );
              }

              return (
                <button
                  key={button.id}
                  type="button"
                  className={className}
                  aria-busy={busy === button.id}
                  aria-pressed={part.once ? chosen === button.id : undefined}
                  disabled={busy !== null || locked}
                  onClick={() => void press(button)}
                >
                  {chosen === button.id && locked ? "✓ " : ""}
                  {button.label}
                </button>
              );
            })}
            <span className="svl-error" role="status">
              {failed ? labels.actionFailed : null}
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
}
