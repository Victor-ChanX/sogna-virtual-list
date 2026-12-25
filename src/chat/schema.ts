/** Turns the schema of an MCP elicitation into form fields. */
import type { ElicitationProperty } from "./types";

export interface FieldOption {
  value: string;
  label: string;
}

export interface FormField {
  name: string;
  label: string;
  help?: string;
  required: boolean;
  kind:
    | "text"
    | "textarea"
    | "email"
    | "uri"
    | "date"
    | "date-time"
    | "number"
    | "integer"
    | "select"
    | "radio"
    | "checkboxes"
    | "checkbox";
  options: FieldOption[];
  /** Smallest and largest value, length, or number of choices. */
  min?: number;
  max?: number;
  initial: unknown;
}

/** Longer lists fold into a menu. */
const MAX_RADIOS = 5;
/** Texts that may be longer than this get several lines. */
const MAX_LINE = 120;
const FORMATS = ["email", "uri", "date", "date-time"] as const;

type Loose = Record<string, unknown>;

const isObject = (value: unknown): value is Loose =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const textOf = (value: unknown) => (typeof value === "string" ? value : undefined);
const numberOf = (value: unknown) =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

/** The choices of an enum in any of its forms, or null when it is not one. */
function optionsOf(schema: Loose): FieldOption[] | null {
  const titled = schema.oneOf ?? schema.anyOf;
  if (Array.isArray(titled)) {
    return titled.every((item) => isObject(item) && typeof item.const === "string")
      ? titled.map((item: Loose) => ({
          value: item.const as string,
          label: textOf(item.title) ?? (item.const as string),
        }))
      : null;
  }
  if (!Array.isArray(schema.enum)) return null;

  const names = Array.isArray(schema.enumNames) ? schema.enumNames : [];

  return schema.enum.every((value) => typeof value === "string")
    ? schema.enum.map((value: string, index) => ({
        value,
        label: textOf(names[index]) ?? value,
      }))
    : null;
}

function kindOf(schema: Loose, options: FieldOption[] | null): FormField["kind"] | null {
  switch (schema.type) {
    case "boolean":
      return "checkbox";
    case "number":
    case "integer":
      return schema.type;
    case "array":
      return options && "checkboxes";
    case "string":
      if (options) return options.length > MAX_RADIOS ? "select" : "radio";
      // Something that looks like a list of choices but is none.
      if (schema.enum !== undefined || schema.oneOf !== undefined) return null;

      return (
        FORMATS.find((format) => format === schema.format) ??
        ((numberOf(schema.maxLength) ?? 0) > MAX_LINE ? "textarea" : "text")
      );
    default:
      return null;
  }
}

/**
 * The fields of a form, or null when the schema is malformed or uses more than
 * the flat subset of JSON Schema that MCP allows.
 */
export function fieldsOf(schema: unknown): FormField[] | null {
  if (!isObject(schema) || !isObject(schema.properties)) return null;

  const required = Array.isArray(schema.required) ? schema.required : [];
  const fields: FormField[] = [];

  for (const [name, property] of Object.entries(
    schema.properties as Record<string, ElicitationProperty>,
  )) {
    if (!isObject(property)) return null;

    const list = property.type === "array" ? property.items : property;
    const options = isObject(list) ? optionsOf(list) : null;
    const kind = kindOf(property, options);
    if (kind === null) return null;

    fields.push({
      name,
      label: textOf(property.title) || name,
      help: textOf(property.description),
      required: required.includes(name),
      kind,
      options: options ?? [],
      min: numberOf(property.minimum ?? property.minLength ?? property.minItems),
      max: numberOf(property.maximum ?? property.maxLength ?? property.maxItems),
      initial: property.default,
    });
  }

  return fields;
}
