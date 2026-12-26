import type React from "react";

/**
 * What every part has. Parts follow the content blocks of the Model Context
 * Protocol (MCP), so `content` from a tool result can be passed as it is. Any
 * other `type` can be handled by your own renderer.
 */
export interface ChatPartBase {
  type: string;
  /**
   * Stable id within the message. Drafts and expanded states are stored under
   * it; without one the part's position in the message is used.
   */
  id?: string;
  /**
   * The part is still being generated. Built-in structured parts show a
   * placeholder instead of half-finished data.
   */
  pending?: boolean;
}

/** An upload that has not finished. Leave it out once the file is stored. */
export interface UploadState {
  status: "uploading" | "failed";
  /** From 0 to 1. */
  progress?: number;
}

/** Optional annotations on MCP content. */
export interface Annotations {
  /** Blocks that are not meant for the user are not shown. */
  audience?: ("user" | "assistant")[];
  priority?: number;
  lastModified?: string;
}

interface ContentBase extends ChatPartBase {
  annotations?: Annotations;
  _meta?: Record<string, unknown>;
}

/** Fields this library adds to images, because MCP has none for them. */
interface ImageDisplay {
  /**
   * Natural size in pixels. The space is reserved before the image loads, so
   * nothing moves when it arrives. Without a size a 4:3 box is reserved and
   * the image is fitted inside it.
   */
  width?: number;
  height?: number;
  upload?: UploadState;
}

/** MCP `TextContent`. */
export interface TextPart extends ContentBase {
  type: "text";
  text: string;
}

/** MCP `ImageContent`. For an image with a URL use a `resource_link`. */
export interface ImagePart extends ContentBase, ImageDisplay {
  type: "image";
  /** Base64. */
  data: string;
  mimeType: string;
  alt?: string;
}

/** MCP `AudioContent`. */
export interface AudioPart extends ContentBase {
  type: "audio";
  /** Base64. */
  data: string;
  mimeType: string;
}

/** MCP `ResourceLink`: a file, or an image when its `mimeType` says so. */
export interface ResourceLinkPart extends ContentBase, ImageDisplay {
  type: "resource_link";
  uri: string;
  name: string;
  title?: string;
  /** Also the alternative text of an image. */
  description?: string;
  mimeType?: string;
  /** In bytes. */
  size?: number;
}

/** MCP `TextResourceContents` or `BlobResourceContents`. */
export interface ResourceContents {
  uri: string;
  mimeType?: string;
  text?: string;
  /** Base64. */
  blob?: string;
  _meta?: Record<string, unknown>;
}

/**
 * MCP `EmbeddedResource`. One of type `text/html;profile=mcp-app` is an MCP
 * App and runs in a sandboxed frame; any other is a file.
 */
export interface ResourcePart extends ContentBase {
  type: "resource";
  resource: ResourceContents;
  /** For apps: arguments of the tool call the app belongs to. */
  toolInput?: Record<string, unknown>;
  /** For apps: MCP `CallToolResult` of that call. It may be added later. */
  toolResult?: Record<string, unknown>;
  /** For apps: the call was cancelled, for this reason. */
  toolCancelled?: string;
  /** For apps: state saved earlier through `ui/set-view-state`. */
  viewState?: Record<string, unknown> | null;
  /**
   * For apps: expected height in pixels. The space is reserved until the app
   * has reported its real height. Default 240.
   */
  height?: number;
  /** Names the content for screen readers. */
  title?: string;
}

export interface TableColumn {
  key: string;
  label: string;
  align?: "start" | "center" | "end";
}

export interface TablePart extends ChatPartBase {
  type: "table";
  columns: TableColumn[];
  rows: Record<string, unknown>[];
  caption?: string;
  /** Rows shown before the reader expands the table. Default 8. */
  previewRows?: number;
}

export interface CardButton {
  id: string;
  label: string;
  /** Opens a link. A button without one is reported through `onAction`. */
  url?: string;
  /** Passed back with the action, untouched. */
  value?: unknown;
  primary?: boolean;
}

export interface CardPart extends ChatPartBase {
  type: "card";
  title: string;
  description?: string;
  image?: { url: string; width?: number; height?: number; alt?: string };
  fields?: { label: string; value: string | number }[];
  buttons?: CardButton[];
  /** Lock the buttons after one of them has succeeded. */
  once?: boolean;
  /** Id of the button chosen earlier, for cards restored from history. */
  chosen?: string;
}

interface PropertyBase {
  title?: string;
  description?: string;
}

export interface EnumOption {
  const: string;
  title: string;
}

/** MCP `PrimitiveSchemaDefinition`: what one field of a form may be. */
export type ElicitationProperty =
  | (PropertyBase & {
      type: "string";
      minLength?: number;
      maxLength?: number;
      format?: "email" | "uri" | "date" | "date-time";
      enum?: string[];
      /** Older way to give titles to `enum`. */
      enumNames?: string[];
      oneOf?: EnumOption[];
      default?: string;
    })
  | (PropertyBase & {
      type: "number" | "integer";
      minimum?: number;
      maximum?: number;
      default?: number;
    })
  | (PropertyBase & { type: "boolean"; default?: boolean })
  | (PropertyBase & {
      type: "array";
      items: { type?: "string"; enum?: string[]; anyOf?: EnumOption[] };
      minItems?: number;
      maxItems?: number;
      default?: string[];
    });

/** MCP `ElicitResult`: the reader's answer. */
export interface ElicitationResult {
  action: "accept" | "decline" | "cancel";
  content?: Record<string, string | number | boolean | string[]>;
}

/**
 * A question to the reader, with the parameters of an MCP
 * `elicitation/create` request.
 */
export interface ElicitationPart extends ChatPartBase {
  type: "elicitation";
  mode?: "form" | "url";
  message: string;
  /** For forms: a flat JSON Schema. */
  requestedSchema?: {
    type: "object";
    properties: Record<string, ElicitationProperty>;
    required?: string[];
  };
  /** For `mode: "url"`: the page to open. */
  url?: string;
  /** Heading, e.g. who is asking. */
  title?: string;
  /** The answer given earlier. A question that has one is read-only. */
  result?: ElicitationResult;
}

export type ChatPart =
  | TextPart
  | ImagePart
  | AudioPart
  | ResourceLinkPart
  | ResourcePart
  | ElicitationPart
  | TablePart
  | CardPart;

interface ChatActionTarget {
  messageId: string;
  /** The part's `id`, or its position in the message. */
  partId: string;
}

/** Something that happened inside a message, usually done by the reader. */
export type ChatAction = ChatActionTarget &
  (
    | { type: "button"; buttonId: string; value?: unknown }
    /** The reader answered; `result` is ready to be returned over MCP. */
    | { type: "elicitation"; result: ElicitationResult }
    /**
     * A request from an MCP App, such as `ui/message` or `tools/call`. What
     * the handler returns is the result the app gets.
     */
    | {
        type: "app";
        method: string;
        params: Record<string, unknown>;
        /** Whether the reader is using the app right now. */
        userActive: boolean;
      }
    | { type: "retry-upload" }
    | { type: "remove-upload" }
    /** Sent by your own renderers through `useChatAction`. */
    | { type: "custom"; name: string; value?: unknown }
  );

/**
 * What MCP Apps are told about your app: the fields of an MCP Apps
 * `ui/initialize` result, added to the ones the library fills in.
 */
export interface AppHost {
  hostInfo?: { name: string; version: string };
  /** E.g. `{ serverTools: {} }` when `onAction` handles `tools/call`. */
  hostCapabilities?: Record<string, unknown>;
  /** E.g. `{ theme: "dark", locale: "zh-CN" }`. Apps are told when it changes. */
  hostContext?: Record<string, unknown>;
}

export interface PartRendererProps<Part extends ChatPartBase = ChatPartBase> {
  part: Part;
  messageId: string;
  partId: string;
}

/** Renderers by part type. They add new types and replace built-in ones. */
export type PartRenderers = Record<
  string,
  // Each renderer declares the part it expects; the registry cannot know.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  React.ComponentType<PartRendererProps<any>>
>;
