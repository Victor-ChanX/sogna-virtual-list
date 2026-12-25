import { useId, useMemo } from "react";
import type React from "react";

import type { ChatLabels } from "../labels";
import { fieldsOf } from "../schema";
import type { FormField } from "../schema";
import { useChatContent, useKeepInPlace, usePartState } from "../state";
import type {
  ElicitationPart,
  ElicitationResult,
  PartRendererProps,
} from "../types";

/** What the inputs hold while editing: a number is still text here. */
type Draft = Record<string, string | boolean | string[]>;
type Errors = Record<string, string>;
type Content = NonNullable<ElicitationResult["content"]>;

/** `datetime-local` has no time zone; a `date-time` has to have one. */
function toLocalTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";

  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

function draftOf(fields: FormField[], content?: Content): Draft {
  return Object.fromEntries(
    fields.map(({ initial, kind, name }) => {
      const value = content ? content[name] : initial;

      if (kind === "checkbox") return [name, value === true];
      if (kind === "checkboxes") {
        return [name, Array.isArray(value) ? value.map(String) : []];
      }
      const text = value === undefined || value === null ? "" : String(value);

      return [name, kind === "date-time" ? toLocalTime(text) : text];
    }),
  );
}

function isUrl(value: string): boolean {
  try {
    return Boolean(new URL(value));
  } catch {
    return false;
  }
}

/** Check a draft and convert it into the content to answer with. */
export function readForm(
  fields: FormField[],
  draft: Draft,
  labels: ChatLabels,
): { content: Content; errors: Errors } {
  const content: [string, Content[string]][] = [];
  const errors: [string, string][] = [];

  for (const { kind, max = Infinity, min = -Infinity, name, required } of fields) {
    const raw = draft[name] ?? "";

    if (typeof raw === "boolean") {
      // "Not ticked" is an answer, too.
      content.push([name, raw]);
      continue;
    }

    const value = typeof raw === "string" ? raw.trim() : raw;
    if (value.length === 0) {
      if (required) errors.push([name, labels.required]);
      continue;
    }

    let error: string | undefined;
    let answer: Content[string] = value;

    if (typeof value !== "string") {
      if (value.length < min) error = labels.minItems(min);
      if (value.length > max) error = labels.maxItems(max);
    } else if (kind === "number" || kind === "integer") {
      const number = Number(value);
      answer = number;
      if (!Number.isFinite(number)) error = labels.invalidNumber;
      else if (kind === "integer" && !Number.isInteger(number)) error = labels.wholeNumber;
      else if (number < min) error = labels.min(min);
      else if (number > max) error = labels.max(max);
    } else if (kind === "email" && !/^[^\s@]+@[^\s@]+$/.test(value)) {
      error = labels.invalidEmail;
    } else if (kind === "uri" && !isUrl(value)) {
      error = labels.invalidUrl;
    } else if (kind === "date-time") {
      answer = new Date(value).toISOString();
    } else if (kind !== "select" && kind !== "radio") {
      if (value.length < min) error = labels.minLength(min);
      else if (value.length > max) error = labels.maxLength(max);
    }

    if (error === undefined) content.push([name, answer]);
    else errors.push([name, error]);
  }

  return { content: Object.fromEntries(content), errors: Object.fromEntries(errors) };
}

const INPUT_TYPES: Partial<Record<FormField["kind"], string>> = {
  email: "email",
  uri: "url",
  date: "date",
  "date-time": "datetime-local",
};

function Field({
  field,
  id,
  value,
  error,
  onChange,
}: {
  field: FormField;
  id: string;
  value: Draft[string] | undefined;
  error: string | undefined;
  onChange: (value: Draft[string]) => void;
}) {
  const { labels } = useChatContent();
  const { kind } = field;
  const describedBy =
    [field.help ? `${id}-help` : "", error ? `${id}-error` : ""]
      .filter(Boolean)
      .join(" ") || undefined;
  const common = {
    id,
    name: field.name,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy,
    "aria-required": field.required ? true : undefined,
  };
  const text = typeof value === "string" ? value : "";
  const isGroup = kind === "radio" || kind === "checkboxes";
  const label = (
    <>
      {field.label}
      {field.required && kind !== "checkbox" ? <span aria-hidden="true"> *</span> : null}
    </>
  );

  let control: React.ReactNode;
  if (kind === "textarea") {
    control = (
      <textarea
        {...common}
        rows={3}
        value={text}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  } else if (kind === "select") {
    control = (
      <select {...common} value={text} onChange={(event) => onChange(event.target.value)}>
        <option value="">{labels.choose}</option>
        {field.options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    );
  } else if (isGroup) {
    const chosen = Array.isArray(value) ? value : [];
    const single = kind === "radio";

    control = (
      <div className="svl-options">
        {field.options.map((option, index) => (
          <label key={option.value} className="svl-option">
            <input
              // Focusing the group's id lands on its first option.
              id={index === 0 ? id : undefined}
              type={single ? "radio" : "checkbox"}
              // Unique per form, or two forms would share one radio group.
              name={id}
              value={option.value}
              checked={single ? text === option.value : chosen.includes(option.value)}
              onChange={(event) =>
                onChange(
                  single
                    ? option.value
                    : event.target.checked
                      ? [...chosen, option.value]
                      : chosen.filter((item) => item !== option.value),
                )
              }
            />
            {option.label}
          </label>
        ))}
      </div>
    );
  } else if (kind === "checkbox") {
    control = (
      <label className="svl-option">
        <input
          {...common}
          type="checkbox"
          checked={value === true}
          onChange={(event) => onChange(event.target.checked)}
        />
        <span>{label}</span>
      </label>
    );
  } else {
    control = (
      <input
        {...common}
        // A number stays a text input: `type="number"` reports half-typed
        // values as empty and changes on scroll, which happens a lot here.
        type={INPUT_TYPES[kind] ?? "text"}
        inputMode={kind === "number" ? "decimal" : kind === "integer" ? "numeric" : undefined}
        value={text}
        onChange={(event) => onChange(event.target.value)}
      />
    );
  }

  return (
    <div
      className="svl-field"
      {...(isGroup
        ? {
            role: kind === "radio" ? "radiogroup" : "group",
            "aria-labelledby": `${id}-label`,
            "aria-describedby": describedBy,
          }
        : {})}
    >
      {isGroup ? (
        <span id={`${id}-label`} className="svl-label">{label}</span>
      ) : kind === "checkbox" ? null : (
        <label htmlFor={id} className="svl-label">{label}</label>
      )}
      {control}
      {field.help ? <span id={`${id}-help`} className="svl-help">{field.help}</span> : null}
      {error ? <span id={`${id}-error`} className="svl-error">{error}</span> : null}
    </div>
  );
}

/** Sends the answer, once, and remembers it while the row is unmounted. */
function useAnswer({ part, messageId, partId }: PartRendererProps<ElicitationPart>) {
  const { emit } = useChatContent();
  const [given, setGiven] = usePartState<ElicitationResult | null>("result", null);
  const [status, setStatus] = usePartState<"open" | "sending" | "failed">("status", "open");
  const result = part.result ?? given;

  const answer = async (next: ElicitationResult) => {
    if (result || status === "sending") return;

    setStatus("sending");
    try {
      await emit({ type: "elicitation", messageId, partId, result: next });
      setGiven(next);
      setStatus("open");
    } catch {
      setStatus("failed");
    }
  };

  return { answer, result, sending: status === "sending", failed: status === "failed" };
}

function Outcome({ result, failed }: { result: ElicitationResult | null; failed: boolean }) {
  const { labels } = useChatContent();

  return (
    <span role="status" className={failed ? "svl-error" : "svl-done"}>
      {result
        ? { accept: `✓ ${labels.submitted}`, decline: labels.declined, cancel: labels.cancelled }[
            result.action
          ]
        : failed
          ? labels.submitFailed
          : null}
    </span>
  );
}

function FormView(props: PartRendererProps<ElicitationPart> & { fields: FormField[] }) {
  const { fields, part } = props;
  const { labels } = useChatContent();
  const { answer, result, sending, failed } = useAnswer(props);
  const keepInPlace = useKeepInPlace();
  const formId = useId();
  // Everything lives outside the row: half-filled answers have to survive
  // scrolling away, and the answer may arrive while the form is not mounted.
  const [edited, setEdited] = usePartState<Draft>("draft", {});
  const [errors, setErrors] = usePartState<Errors>("errors", {});
  // What was edited is kept apart from what the form started with.
  const draft = result?.content
    ? draftOf(fields, result.content)
    : { ...draftOf(fields), ...edited };

  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (result || sending) return;

    const form = event.currentTarget;
    const button = form.querySelector("button[type=submit]") ?? form;
    const read = readForm(fields, draft, labels);
    const firstWrong = fields.findIndex((field) => field.name in read.errors);

    // Error texts make the form taller; the button stays under the pointer.
    keepInPlace(button, () => setErrors(read.errors));

    if (firstWrong === -1) void answer({ action: "accept", content: read.content });
    else document.getElementById(`${formId}-${firstWrong}`)?.focus();
  };

  return (
    // The checks above replace the browser's, whose bubbles cannot be styled
    // or translated.
    <form className="svl-box svl-form" noValidate onSubmit={onSubmit}>
      {part.title ? <div className="svl-title">{part.title}</div> : null}
      <div>{part.message}</div>
      {/* Answers stay in the disabled inputs: the form keeps its height, so
          nothing below it moves. */}
      <fieldset disabled={result !== null || sending}>
        {fields.map((field, index) => (
          <Field
            key={field.name}
            field={field}
            id={`${formId}-${index}`}
            value={draft[field.name]}
            error={result ? undefined : errors[field.name]}
            onChange={(value) => {
              setEdited((previous) => ({ ...previous, [field.name]: value }));
              if (errors[field.name]) {
                setErrors(({ [field.name]: _fixed, ...rest }) => rest);
              }
            }}
          />
        ))}
      </fieldset>
      <div className="svl-form-footer">
        {result ? null : (
          <>
            <button
              type="submit"
              className="svl-button svl-primary"
              aria-busy={sending}
              disabled={sending}
            >
              {sending ? labels.submitting : labels.submit}
            </button>
            <button
              type="button"
              className="svl-button"
              disabled={sending}
              onClick={() => void answer({ action: "decline" })}
            >
              {labels.decline}
            </button>
          </>
        )}
        <Outcome result={result} failed={failed} />
      </div>
    </form>
  );
}

function LinkView(props: PartRendererProps<ElicitationPart> & { url: string }) {
  const { part, url } = props;
  const { labels } = useChatContent();
  const { answer, result, sending, failed } = useAnswer(props);

  return (
    <div className="svl-box svl-form">
      {part.title ? <div className="svl-title">{part.title}</div> : null}
      <div>{part.message}</div>
      {/* In full: the reader decides whether to trust the address. */}
      <div className="svl-help">{url}</div>
      <div className="svl-form-footer">
        {result ? null : (
          <>
            <a
              className="svl-button svl-primary"
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => void answer({ action: "accept" })}
            >
              {labels.openSite(new URL(url).host)}
            </a>
            <button
              type="button"
              className="svl-button"
              disabled={sending}
              onClick={() => void answer({ action: "decline" })}
            >
              {labels.decline}
            </button>
          </>
        )}
        <Outcome result={result} failed={failed} />
      </div>
    </div>
  );
}

export function ElicitationPartView(props: PartRendererProps<ElicitationPart>) {
  const { part } = props;
  const { checkUrl, labels } = useChatContent();
  const fields = useMemo(() => fieldsOf(part.requestedSchema), [part.requestedSchema]);

  if (part.mode === "url") {
    const url = checkUrl(part.url, "link");
    if (url !== null && /^https?:/i.test(url)) return <LinkView {...props} url={url} />;
  } else if (fields) {
    return <FormView {...props} fields={fields} />;
  }

  return <div className="svl-box svl-note">{labels.unsupported}</div>;
}
