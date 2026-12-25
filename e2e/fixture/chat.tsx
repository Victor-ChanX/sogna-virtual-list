/**
 * Test page for `sogna-virtual-list/chat`: a bottom-up conversation of plain
 * messages with one rich message in it.
 *
 * - `kind`      what the rich message holds, a key of `RICH` below
 * - `at`        its index among the 60 messages (default 59, the last)
 * - `scroller`  `own` (default) | `window` | `parent`
 *
 * MCP Apps come from the spec, through `window.__app`.
 */
import { StrictMode, useRef, useState } from "react";
import { createRoot } from "react-dom/client";

import { SognaVirtualList } from "../../src";
import type { SognaVirtualListMethods } from "../../src";
import { ChatContentProvider, MessageContent } from "../../src/chat";
import type { ChatAction, ChatPart, ResourcePart } from "../../src/chat";
import "../../src/chat/chat.css";

interface Message {
  id: string;
  parts: ChatPart[];
}

declare global {
  interface Window {
    /** Set before the page loads. */
    __app?: { html: string; csp?: object } & Partial<ResourcePart>;
    __chat?: {
      list: SognaVirtualListMethods<Message, null>;
      actions: ChatAction[];
      /** Grow the last message by some text, as a stream would. */
      stream(): void;
    };
  }
}

const params = new URLSearchParams(window.location.search);
const at = Number(params.get("at") ?? 59);
const scroller = params.get("scroller") ?? "own";

const table: ChatPart = {
  type: "table",
  id: "table",
  caption: "Places to stay",
  columns: [
    { key: "name", label: "Name" },
    { key: "place", label: "Where it is on the route" },
    { key: "beds", label: "Beds", align: "end" },
    { key: "price", label: "Per night", align: "end" },
    { key: "open", label: "Season" },
  ],
  rows: Array.from({ length: 20 }, (_, i) => ({
    name: `Hut ${i + 1}`,
    place: `Kilometre ${i * 3} of the ridge loop`,
    beds: 8 + i,
    price: `€${30 + i}`,
    open: "May to October",
  })),
};
const image = (n: number, sized = true): ChatPart => ({
  type: "resource_link",
  id: `image${n}`,
  name: `photo ${n}`,
  uri: `/slow/${n}.svg`,
  mimeType: "image/svg+xml",
  ...(sized ? { width: 800, height: 500 } : {}),
});
const file: ChatPart = {
  type: "resource_link",
  id: "file",
  name: "route.pdf",
  uri: "/route.pdf",
  size: 2_400_000,
};
const card: ChatPart = {
  type: "card",
  id: "card",
  title: "Lake hut",
  description: "End of the first day, staffed",
  image: { url: "/slow/9.svg" },
  fields: [{ label: "Beds", value: 24 }],
  buttons: [{ id: "pick", label: "Choose this one", primary: true }],
  once: true,
};
const form: ChatPart = {
  type: "elicitation",
  id: "form",
  title: "Booking details",
  message: "Who is coming?",
  requestedSchema: {
    type: "object",
    properties: {
      guest: { type: "string", title: "Guest" },
      mail: { type: "string", title: "Email", format: "email" },
      count: {
        type: "string",
        title: "People",
        oneOf: Array.from({ length: 6 }, (_, i) => ({ const: `${i + 1}`, title: `${i + 1} people` })),
      },
      meals: {
        type: "array",
        title: "Meals",
        items: { anyOf: [{ const: "b", title: "Breakfast" }, { const: "d", title: "Dinner" }] },
      },
      note: { type: "string", title: "Note", maxLength: 500 },
    },
    required: ["guest", "mail"],
  },
};
const { html = "", csp, ...app } = window.__app ?? {};

const RICH: Record<string, ChatPart[]> = {
  table: [{ type: "text", text: "Here are the huts:" }, table],
  image: [image(1)],
  unsized: [image(1, false)],
  images: [image(1), image(2), image(3)],
  form: [form],
  card: [card],
  app: [
    {
      type: "resource",
      id: "app",
      title: "Widget",
      resource: {
        uri: "ui://test/widget",
        mimeType: "text/html;profile=mcp-app",
        text: html,
        _meta: { ui: { csp } },
      },
      ...app,
    },
  ],
  all: [
    { type: "text", text: "Everything at once:" },
    image(1),
    image(2),
    file,
    table,
    card,
    form,
  ],
};

const initial: Message[] = Array.from({ length: 60 }, (_, n) => ({
  id: `m${n}`,
  parts:
    n === at
      ? (RICH[params.get("kind") ?? "table"] as ChatPart[])
      : [{ type: "text", text: `Message ${n} ${"some more words ".repeat((n * 7) % 23)}` }],
}));

function App() {
  const listRef = useRef<SognaVirtualListMethods<Message, null>>(null);
  const [actions] = useState<ChatAction[]>([]);
  const [parent, setParent] = useState<HTMLElement | null>(null);

  window.__chat = {
    get list() {
      return listRef.current!;
    },
    actions,
    stream: () =>
      listRef.current!.data.map(
        (message, index) =>
          index === 59
            ? { ...message, parts: [...message.parts, { type: "text", text: "one more line" }] }
            : message,
        "auto",
      ),
  };

  const list = (
    <SognaVirtualList<Message, null>
      ref={listRef}
      initialData={initial}
      context={null}
      messageFlow="bottom-up"
      computeItemKey={({ data }) => data.id}
      itemIdentity={(message) => message.id}
      useWindowScroll={scroller === "window"}
      customScrollParent={scroller === "parent" ? parent : null}
      ItemContent={({ data }) => (
        <div className="row" data-id={data.id}>
          <MessageContent messageId={data.id} parts={data.parts} />
        </div>
      )}
      style={scroller === "own" ? { height: "100%" } : {}}
    />
  );

  return (
    <ChatContentProvider
      // An inline object on purpose: a new one must not reload the frames.
      appHost={{ hostCapabilities: { serverTools: {} }, hostContext: { locale: "en" } }}
      onAction={async (action) => {
        await new Promise((resolve) => setTimeout(resolve, 50));
        if (action.type !== "app") {
          actions.push(action);

          return undefined;
        }
        if (JSON.stringify(action.params).includes("fail")) throw new Error("refused");
        actions.push(action);

        return action.method === "tools/call"
          ? { content: [{ type: "text", text: `ran ${String(action.params.name)}` }] }
          : undefined;
      }}
    >
      <input aria-label="Composer" className="composer" />
      {scroller === "own" ? (
        <div id="frame">{list}</div>
      ) : scroller === "parent" ? (
        <div id="parent" ref={setParent}>
          <div className="banner" />
          {parent ? list : null}
        </div>
      ) : (
        <>
          <div className="banner" />
          {list}
        </>
      )}
    </ChatContentProvider>
  );
}

createRoot(document.getElementById("root") as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
