/**
 * Shape checks for structured parts. The data usually comes from a model, so
 * the TypeScript types are a promise nobody has checked yet. Each function
 * covers what its view reads without a guard of its own.
 */
type Loose = Record<string, unknown>;

const isObject = (value: unknown): value is Loose =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isString = (value: unknown): value is string => typeof value === "string";
const isOptional = (value: unknown, check: (value: unknown) => boolean) =>
  value === undefined || value === null || check(value);
const isListOf = (value: unknown, check: (item: Loose) => boolean) =>
  Array.isArray(value) && value.every((item) => isObject(item) && check(item));

export const isMedia = (part: object) =>
  isString((part as Loose).data) && isString((part as Loose).mimeType);

export const isResourceLink = (part: object) => {
  const { uri, name, title, description, mimeType } = part as Loose;

  return (
    isString(uri) &&
    isString(name) &&
    isOptional(title, isString) &&
    isOptional(description, isString) &&
    isOptional(mimeType, isString)
  );
};

export const isResource = (part: object) => {
  const { resource, title } = part as Loose;

  return (
    isObject(resource) &&
    isString(resource.uri) &&
    isOptional(resource.mimeType, isString) &&
    (isString(resource.text) || isString(resource.blob)) &&
    isOptional(title, isString)
  );
};

/** The schema has a reader of its own, see `fieldsOf`. */
export const isElicitation = (part: object) => {
  const { message, title, result } = part as Loose;

  return (
    isString(message) &&
    isOptional(title, isString) &&
    isOptional(
      result,
      (value) =>
        isObject(value) &&
        ["accept", "decline", "cancel"].includes(value.action as string) &&
        isOptional(value.content, isObject),
    )
  );
};

export const isTable = (part: object) => {
  const { columns, rows } = part as Loose;

  return (
    isListOf(columns, (column) => isString(column.key) && isString(column.label)) &&
    (columns as unknown[]).length > 0 &&
    isListOf(rows, () => true)
  );
};

export const isCard = (part: object) => {
  const { title, description, image, fields, buttons } = part as Loose;
  const isLabel = (value: unknown) => isString(value) || typeof value === "number";

  return (
    isString(title) &&
    isOptional(description, isString) &&
    isOptional(image, isObject) &&
    isOptional(fields, (value) =>
      isListOf(value, (field) => isString(field.label) && isLabel(field.value)),
    ) &&
    isOptional(buttons, (value) =>
      isListOf(value, (button) => isString(button.id) && isString(button.label)),
    )
  );
};
