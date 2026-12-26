import { useEffect, useMemo, useRef } from "react";

import { frameDocument } from "../appFrame";
import type { AppDomains, SavedFields } from "../appFrame";
import { resourceText } from "../content";
import { useChatContent, useKeepInPlace, usePartState } from "../state";
import type { PartRendererProps, ResourceContents, ResourcePart } from "../types";

/** Reserved until the app has reported its height. */
const DEFAULT_HEIGHT = 240;
/** Taller content scrolls inside its frame. */
const MAX_HEIGHT = 4000;
/** Of the state saved through `ui/set-view-state`; the standard's minimum. */
const MAX_STATE_BYTES = 65_536;
const PROTOCOL_VERSION = "2026-01-26";

/** What an app loses when its row is unmounted, and gets back afterwards. */
interface Memory {
  /** It belongs to this markup only. */
  html: string;
  height?: number;
  fields?: SavedFields;
  viewState?: Record<string, unknown> | null;
}

type Params = Record<string, unknown>;

interface Message {
  id?: string | number;
  method: string;
  params: Params;
}

class RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
  ) {
    super(message);
  }
}

const isObject = (value: unknown): value is Params =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Focus inside a frame counts as focus on the frame. */
const hasFocus = (frame: HTMLIFrameElement) =>
  (frame.getRootNode() as Document | ShadowRoot).activeElement === frame;

/** Origins from `_meta.ui.csp` that pass the checks. */
function allowedDomains(
  resource: ResourceContents,
  checkUrl: (url: unknown, use: "app") => string | null,
): AppDomains {
  const ui = resource._meta?.ui;
  const csp = isObject(ui) && isObject(ui.csp) ? ui.csp : {};
  const names = ["connectDomains", "resourceDomains", "frameDomains", "baseUriDomains"] as const;

  return Object.fromEntries(
    names.map((name) => {
      const declared = csp[name];

      return [
        name,
        Array.isArray(declared)
          ? declared.filter((origin) => checkUrl(origin, "app") !== null)
          : [],
      ];
    }),
  );
}

/**
 * Host for an MCP App, following the MCP Apps specification (2026-01-26, and
 * `ui/set-view-state` from its draft).
 */
export function AppPartView({ part, messageId, partId }: PartRendererProps<ResourcePart>) {
  const { appHost, checkUrl, emit, labels } = useChatContent();
  const keepInPlace = useKeepInPlace();
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [stored, setStored] = usePartState<Memory | null>("app", null);
  const [failed, setFailed] = usePartState("failed", false);

  const ui = part.resource._meta?.ui;
  const { html, domains, source } = useMemo(() => {
    const text = resourceText(part.resource);
    const allowed = allowedDomains(part.resource, checkUrl);

    // `source` changes when the frame has to start over.
    return { html: text, domains: allowed, source: JSON.stringify([text, allowed]) };
  }, [checkUrl, part.resource]);
  const memory: Memory = stored?.html === html ? stored : { html };
  const planned = Number(part.height);
  const height =
    memory.height ?? (planned > 0 ? Math.min(planned, MAX_HEIGHT) : DEFAULT_HEIGHT);
  const title = part.title ?? labels.app;

  const save = (change: Partial<Memory>) =>
    setStored((previous) => ({
      ...(previous?.html === html ? previous : { html }),
      ...change,
    }));

  /** State of the connection to the frame that is mounted now. */
  const connection = useRef({
    ready: false,
    sizesItself: false,
    sentInput: false,
    sentResult: undefined as unknown,
    sentContext: "",
  });

  const send = (message: object, frame = frameRef.current) =>
    frame?.contentWindow?.postMessage({ jsonrpc: "2.0", ...message }, "*");

  /** Tell the app what it has not been told yet. */
  const update = () => {
    const state = connection.current;
    if (!state.ready) return;

    const context = JSON.stringify(appHost.hostContext ?? {});
    if (context !== state.sentContext) {
      state.sentContext = context;
      send({ method: "ui/notifications/host-context-changed", params: appHost.hostContext });
    }
    if (!state.sentInput) {
      state.sentInput = true;
      send({ method: "ui/notifications/tool-input", params: { arguments: part.toolInput ?? {} } });
    }
    const result = part.toolResult ?? part.toolCancelled;
    if (result !== undefined && result !== state.sentResult) {
      state.sentResult = result;
      send(
        part.toolResult
          ? { method: "ui/notifications/tool-result", params: part.toolResult }
          : { method: "ui/notifications/tool-cancelled", params: { reason: part.toolCancelled } },
      );
    }
  };

  const resize = (value: unknown, frame: HTMLIFrameElement) => {
    const next = Math.min(Math.max(Math.ceil(Number(value)) || 0, 1), MAX_HEIGHT);
    const change = () => save({ height: next });

    // A reader at work in the app must not see it move when it grows;
    // otherwise the list decides, and stays at the bottom if it was there.
    if (next === height) return;
    if (hasFocus(frame)) keepInPlace(frame, change);
    else change();
  };

  const openLink = (value: unknown, frame: HTMLIFrameElement) => {
    const url = checkUrl(value, "link");
    if (url === null || !hasFocus(frame)) throw new RpcError(-32000, "Link not opened");

    window.open(url, "_blank", "noopener,noreferrer");
  };

  const forward = async ({ method, params }: Message, frame: HTMLIFrameElement) =>
    emit({ type: "app", messageId, partId, method, params, userActive: hasFocus(frame) });

  /** Answer a request. What is thrown becomes the error the app gets. */
  const answer = async (message: Message, frame: HTMLIFrameElement): Promise<unknown> => {
    const { method, params } = message;

    switch (method) {
      case "ping":
        return {};

      case "ui/initialize": {
        const { hostCapabilities, hostContext, hostInfo } = appHost;
        connection.current.sentContext = JSON.stringify(hostContext ?? {});

        return {
          protocolVersion: PROTOCOL_VERSION,
          hostInfo: hostInfo ?? { name: "sogna-virtual-list", version: "1" },
          hostCapabilities: {
            openLinks: {},
            message: { text: {} },
            viewState: { maxBytes: MAX_STATE_BYTES },
            sandbox: { csp: domains },
            ...hostCapabilities,
          },
          hostContext: {
            displayMode: "inline",
            availableDisplayModes: ["inline"],
            containerDimensions: { width: frame.clientWidth, maxHeight: MAX_HEIGHT },
            ...hostContext,
            viewState: memory.viewState ?? part.viewState ?? null,
          },
        };
      }

      case "ui/open-link":
        openLink(params.url, frame);

        return {};

      case "ui/request-display-mode":
        return { mode: "inline" };

      case "ui/set-view-state": {
        const { state } = params;
        const size = new TextEncoder().encode(JSON.stringify(state)).length;
        if ((state !== null && !isObject(state)) || size > MAX_STATE_BYTES) {
          throw new RpcError(-32602, "View state not accepted");
        }
        const before = memory.viewState;
        save({ viewState: state });
        try {
          await forward(message, frame);
        } catch (error) {
          save({ viewState: before });
          throw error;
        }

        return {};
      }

      case "ui/message": {
        // It speaks for the reader, so it takes the reader: without this, an
        // app could answer for them as soon as it is shown.
        if (!hasFocus(frame)) throw new RpcError(-32000, "The reader has not used the app");

        const show = (next: boolean) => keepInPlace(frame, () => setFailed(next));
        try {
          const result = await forward(message, frame);
          show(false);

          return result ?? {};
        } catch (error) {
          show(true);
          throw error;
        }
      }

      default: {
        const result = await forward(message, frame);
        if (result === undefined && method !== "ui/update-model-context") {
          throw new RpcError(-32601, `${method} is not supported`);
        }

        return result ?? {};
      }
    }
  };

  const receive = async (message: Message, frame: HTMLIFrameElement) => {
    const { id, method, params } = message;

    if (id !== undefined) {
      // To the frame that asked. There may be a new one by now, with a request
      // of the same id.
      try {
        const result = await answer(message, frame);
        send({ id, result }, frame);
      } catch (error) {
        const code = error instanceof RpcError ? error.code : -32000;
        const text = error instanceof Error ? error.message : "Failed";
        send({ id, error: { code, message: text } }, frame);
      }

      return;
    }

    switch (method) {
      case "ui/notifications/initialized":
        connection.current.ready = true;
        update();
        break;
      case "ui/notifications/size-changed":
        connection.current.sizesItself = true;
        if (params.height !== undefined) resize(params.height, frame);
        break;
      // From the helper in the frame.
      case "sogna/size":
        if (!connection.current.sizesItself) resize(params.height, frame);
        break;
      case "sogna/fields":
        if (Array.isArray(params.fields)) save({ fields: params.fields });
        break;
      case "sogna/link":
        try {
          openLink(params.url, frame);
        } catch {
          // A link that is not allowed does nothing.
        }
    }
  };

  const latest = useRef({ domains, html, memory, receive, title });
  latest.current = { domains, html, memory, receive, title };

  useEffect(() => {
    const frame = frameRef.current;
    if (!frame) return;

    connection.current = {
      ready: false,
      sizesItself: false,
      sentInput: false,
      sentResult: undefined,
      sentContext: "",
    };

    const onMessage = ({ data, source: from }: MessageEvent) => {
      if (from === null || from !== frame.contentWindow) return;
      if (!isObject(data) || data.jsonrpc !== "2.0" || typeof data.method !== "string") return;

      const params = isObject(data.params) ? data.params : {};
      void latest.current.receive({ ...data, params } as unknown as Message, frame);
    };

    window.addEventListener("message", onMessage);
    const start = latest.current;
    frame.srcdoc = frameDocument(
      start.html,
      start.title,
      start.domains,
      start.memory.fields ?? [],
    );

    return () => window.removeEventListener("message", onMessage);
  }, [source]);

  // After every render: it sends only what has changed.
  useEffect(update);

  return (
    <div className="svl-app">
      <div
        className={
          isObject(ui) && ui.prefersBorder === false ? "svl-app-frame" : "svl-box svl-app-frame"
        }
      >
        {/* A new element for new markup: navigating the old one would add an
            entry to the reader's history. */}
        <iframe
          key={source}
          ref={frameRef}
          title={title}
          sandbox="allow-scripts allow-forms"
          style={{ height }}
        />
      </div>
      <div role="status" className="svl-error">
        {failed ? labels.actionFailed : null}
      </div>
    </div>
  );
}
