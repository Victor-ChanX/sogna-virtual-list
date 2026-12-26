# sogna-virtual-list

[English](./README.md) | **简体中文**

[![CI](https://github.com/Victor-ChanX/sogna-virtual-list/actions/workflows/ci.yml/badge.svg)](https://github.com/Victor-ChanX/sogna-virtual-list/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/sogna-virtual-list.svg)](https://www.npmjs.com/package/sogna-virtual-list)
[![license](https://img.shields.io/npm/l/sogna-virtual-list.svg)](./LICENSE)

**文档与在线示例：[sogna.dev/zh](https://sogna.dev/zh/)**

一个轻量的 React 虚拟列表，面向聊天、信息流、日志以及高度不固定的消息类界面。

`sogna-virtual-list` 让数据量大、变化频繁的列表保持流畅，并在常见的消息场景中
保住滚动位置：追加新条目、向上加载历史、向已有的行流式写入内容、裁剪旧条目，
以及跳转到指定条目。

## 特性

- 动态测量条目高度：所有行共用一个 `ResizeObserver`，尺寸缓存按条目身份
  （identity）建立，prepend / insert / delete 之后依然有效。
- 在 prepend、append、裁剪、替换和流式更新后修复滚动位置——锚点根据测量完成后的
  几何信息计算，加载历史时视口不会跳动。
- O(log n) 的滚动计算（Fenwick 偏移树），滚动事件按 rAF 合并。
- 基于时间的平滑滚动：内容流式增长时会追踪实时目标，可被用户输入打断，并遵循
  `prefers-reduced-motion`。
- `onStartReached` / `onEndReached` 边沿触发回调，专为无限加载历史设计
  （prepend 补偿期间不会重复触发）。
- 通过转发的 ref 或 hook 使用命令式的数据方法与滚动方法。
- 可以在自己的容器里滚动，也可以跟随窗口滚动，或放在任意可滚动的祖先元素里。
- 分组标题（日期分隔条）：每组开头内联显示，并把当前阅读的那一组吸附在顶部。
- 支持 header、footer、吸顶 header、吸底 footer、空状态以及自定义滚动容器插槽。
- 可选的富内容消息渲染：图片、文件、表格、卡片、表单和 MCP Apps，采用 Model
  Context Protocol 的格式，放在单独的入口里。
- 兼容 SSR 与 React `StrictMode`。
- 在真实浏览器中测试：Playwright 测试套件在 Chromium、Firefox 和 WebKit 中逐帧
  检查内容没有跳动。
- TypeScript 类型声明由源码生成。
- 除 React 和 React DOM 之外没有任何运行时依赖。

## 与其他方案的对比

在 React 中做聊天类列表、并且需要 MIT 许可时，选这个库。如果你需要网格、表格、横向
列表、其他框架、最小的打包体积，或者十万条且按 token 频率变化的列表，其他库会是
更好的选择——[与其他方案的对比](https://github.com/Victor-ChanX/sogna-virtual-list/blob/main/docs/comparison.zh-CN.md)
说明了该选哪个，附有实测体积以及本库的取舍。

## 安装

```bash
npm install sogna-virtual-list
```

React 和 React DOM 是 peer 依赖：

```bash
npm install react react-dom
```

## 环境要求

- React 18 或 React 19。
- 安装和构建本包需要 Node.js 18 或更高版本。
- 运行测试套件需要 Node.js 20.19 或更高版本（`jsdom` 需要 `require(ESM)`
  支持）。已发布的包本身除了 `engines` 之外对 Node 没有额外要求——它除 React
  以外没有运行时依赖。
- 支持 `ResizeObserver` 的浏览器环境。

## 基本用法

默认的消息流向是 `top-down`：第一条消息从顶部开始，新消息向下增长。

```tsx
import { SognaVirtualList } from "sogna-virtual-list";

type Message = {
  id: string;
  author: "user" | "assistant";
  text: string;
};

function MessageRow({ data }: { data: Message }) {
  return (
    <div style={{ padding: "6px 12px" }}>
      <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
        {data.text}
      </div>
    </div>
  );
}

export function ChatList({ messages }: { messages: Message[] }) {
  return (
    <SognaVirtualList<Message, null>
      data={{
        data: messages,
      }}
      context={null}
      computeItemKey={({ data }) => data.id}
      ItemContent={MessageRow}
      style={{ height: 480, width: "100%" }}
    />
  );
}
```

`ItemContent` 是组件，请像上面这样定义在渲染列表的组件外面。如果在 JSX 里写成行内
函数，每次渲染都会得到一个新组件，所有行都会重新挂载：表单输入框会失去焦点，内嵌的应用会
重新加载。`Footer` 等其他插槽也一样。回调等会变化的值请通过 `context` 传入。

如果需要经典的聊天窗口效果——对话较短时内容贴在底部，初始视图停在最新一条——
请使用 `messageFlow="bottom-up"`。

```tsx
<SognaVirtualList<Message, null>
  data={{ data: messages }}
  messageFlow="bottom-up"
  context={null}
  computeItemKey={({ data }) => data.id}
  ItemContent={MessageRow}
  style={{ height: 480 }}
/>
```

## 流式更新

对于流式文本，保持条目 id 不变，并在更新该条目时使用
`scrollModifier: { type: "items-change", behavior: "auto" }`。如果用户本来就在
底部，列表会跟随不断增长的条目；如果用户已经向上滚动，则保持其阅读位置不变。

```tsx
import { SognaVirtualList } from "sogna-virtual-list";
import type { DataWithScrollModifier } from "sogna-virtual-list";

type Message = {
  id: string;
  role: "user" | "assistant";
  content: string;
};

function MessageRow({ data }: { data: Message }) {
  return <div>{data.content}</div>;
}

function StreamingChat({ messages }: { messages: Message[] }) {
  const data: DataWithScrollModifier<Message> = {
    data: messages,
    scrollModifier: {
      type: "items-change",
      behavior: "auto",
    },
  };

  return (
    <SognaVirtualList<Message, null>
      data={data}
      context={null}
      computeItemKey={({ data }) => data.id}
      ItemContent={MessageRow}
      style={{ height: "100%" }}
    />
  );
}
```

每个 token 到来时，流式消息都是一个新对象。列表能识别“原位替换”的条目并保留它
已测量的高度，所以无需额外配置即可工作。如果你的更新还会重排或重建数组，请传入
`itemIdentity={(message) => message.id}`，让高度按 id 跟随条目。

## 加载更早的条目

当更早的条目被插入到现有数据之前时，使用 `prepend` 滚动修饰符。可见视口会保持
锚定，不会跳动。

```tsx
const data = {
  data: [...olderMessages, ...messages],
  scrollModifier: "prepend" as const,
};
```

`onStartReached` 是最自然的触发点：视口到达列表顶部时触发一次，只有离开顶部区域
之后才会重新就绪。由于 prepend 补偿会把视口移出该区域，应用加载到的那一页数据
不会再次触发回调——经典的“无限加载历史”死循环不会发生。

```tsx
<SognaVirtualList<Message, null>
  data={data}
  onStartReached={() => loadOlderMessages()}
  // ...
/>
```

### 受控数据的语义

滚动指令由**数据数组的引用身份**加上修饰符的语义共同决定。父组件重新渲染时，
如果只是围绕同一个数组重新创建了 `{ data }` 包装对象，修饰符不会被再次应用；
传入新数组才会。你不需要对包装对象做 memo——对数组本身做 memo 即可，聊天状态
通常天然如此。

## 跟随窗口或父容器滚动

默认情况下列表就是自己的滚动容器，因此需要一个高度。有两个 prop 可以把滚动交给
别的元素；两种情况下，列表的上方和下方都可以有其他内容。

`useWindowScroll` 让列表成为页面中的一个普通块，由文档来滚动：

```tsx
<main>
  <PageHeader />
  <SognaVirtualList<Message, null>
    useWindowScroll
    data={{ data: messages }}
    context={null}
    computeItemKey={({ data }) => data.id}
    ItemContent={MessageRow}
  />
</main>
```

`customScrollParent` 使用一个可滚动的祖先元素（它需要 `overflow-y: auto` 或
`scroll`，并且高度有上限）。请把该元素保存在 state 中，这样元素就绪后列表会重新
渲染；在它为 `null` 期间，列表会退回使用自己的滚动容器。

```tsx
function Panel({ messages }: { messages: Message[] }) {
  const [parent, setParent] = useState<HTMLElement | null>(null);

  return (
    <div ref={setParent} style={{ height: 480, overflowY: "auto" }}>
      <PanelHeader />
      {parent ? (
        <SognaVirtualList<Message, null>
          customScrollParent={parent}
          data={{ data: messages }}
          context={null}
          computeItemKey={({ data }) => data.id}
          ItemContent={MessageRow}
        />
      ) : null}
    </div>
  );
}
```

其余行为——跟随流式输出、prepend 时的锚定、`scrollToItem`、触顶 / 触底回调——
在三种模式下完全一致。`scrollerElement()` 返回实际发生滚动的那个元素。有一个
限制：如果列表上方的内容在没有滚动或缩放事件的情况下改变了高度，列表要到下一次
这类事件时才会更新自己的位置。

## 分组标题

用 `computeItemGroup` 给连续的条目分组（典型用法是聊天消息按天分组），并用
`GroupHeader` 渲染标题。相邻且返回值相同的条目属于同一组。

```tsx
function DayHeader({ group, sticky }: { group: React.Key; sticky: boolean }) {
  return <div className={sticky ? "day day-pinned" : "day"}>{group}</div>;
}

<SognaVirtualList<Message, null>
  data={{ data: messages }}
  context={null}
  computeItemKey={({ data }) => data.id}
  computeItemGroup={({ data }) => data.sentAt.slice(0, 10)} // "2026-05-06"
  GroupHeader={DayHeader}
  ItemContent={MessageRow}
  style={{ height: 480 }}
/>
```

标题会出现在两个位置：每组第一个条目的上方（`sticky` 为 `false`），以及吸附在
视口顶部、对应当前正在阅读的那一组（`sticky` 为 `true`）。当本组自己的标题还在
屏幕上时，吸顶的那一份会隐藏；下一组的标题到来时会把它顶出去。请给它一个不透明
的背景，以免下方的行透出来；或者传入 `stickyGroupHeader={false}`，只保留内联
标题。

这个功能是为分隔条设计的，并不是分组列表模式：没有折叠，也没有组级别的滚动方法。

## 富内容消息

AI 聊天里的消息往往不只是文字。可选入口 `sogna-virtual-list/chat` 能在列表里渲染这些
内容。它没有任何依赖，不引入就不会进入你的包。它只负责展示消息，选择和上传文件由你的
应用处理。

已有公开标准的内容，这里不另外发明格式。一条消息就是一组
[Model Context Protocol](https://modelcontextprotocol.io)（MCP）内容块，工具返回的
`content` 可以原样传入：

| 内容 | `type` | 标准 |
| --- | --- | --- |
| 文字 | `text` | MCP `TextContent` |
| 图片 | `image`，或带网址的 `resource_link` | MCP `ImageContent`、`ResourceLink` |
| 文件 | `resource_link`、`resource` | MCP `ResourceLink`、`EmbeddedResource` |
| 音频 | `audio` | MCP `AudioContent` |
| 表单和提问 | `elicitation` | MCP elicitation |
| 任意 HTML 界面 | `resource` | [MCP Apps](https://github.com/modelcontextprotocol/ext-apps) |
| 表格、卡片 | `table`、`card` | 没有标准，由库提供现成组件 |

```ts
const parts: ChatPart[] = [
  { type: "text", text: "那天晚上有两处可以住：" },
  {
    type: "resource_link",
    uri: "/hut.jpg",
    name: "hut.jpg",
    mimeType: "image/jpeg",
    description: "绿湖山屋",
    width: 1600,
    height: 1000,
  },
  { type: "resource_link", uri: "/route.pdf", name: "route.pdf", size: 2_400_000 },
  {
    type: "elicitation",
    message: "谁来入住？",
    requestedSchema: {
      type: "object",
      properties: {
        guest: { type: "string", title: "入住人" },
        people: { type: "integer", title: "人数", minimum: 1, maximum: 6 },
      },
      required: ["guest"],
    },
  },
];
```

把 `ChatContentProvider` 包在列表外层，用 `MessageContent` 渲染每条消息：

```tsx
import { SognaVirtualList } from "sogna-virtual-list";
import {
  ChatContentProvider,
  MessageContent,
  type ChatPart,
} from "sogna-virtual-list/chat";
import "sogna-virtual-list/chat.css";

type Message = { id: string; role: "user" | "assistant"; parts: ChatPart[] };

function MessageRow({ data }: { data: Message }) {
  return <MessageContent messageId={data.id} parts={data.parts} />;
}

export function Chat({ messages }: { messages: Message[] }) {
  return (
    <ChatContentProvider
      onAction={async (action) => {
        if (action.type === "elicitation") await sendAnswer(action.partId, action.result);
        if (action.type === "button") await sendChoice(action.buttonId, action.value);
      }}
    >
      <SognaVirtualList<Message, null>
        data={{ data: messages }}
        messageFlow="bottom-up"
        context={null}
        computeItemKey={({ data }) => data.id}
        itemIdentity={(message) => message.id}
        ItemContent={MessageRow}
        style={{ height: 480 }}
      />
    </ChatContentProvider>
  );
}
```

- **图片**点击后打开预览，可以在这条消息的图片之间切换。请传入 `width` 和 `height`
  （MCP 没有这两个字段）：空间会提前留好，图片加载出来时内容不会移动。没有尺寸时按
  4:3 预留。
- **文件**：浏览器能安全显示的类型（PDF、纯文本、常见图片、音频、视频）在新标签页
  打开，其余一律下载。HTML 和 SVG 也会下载，因为它们可能在你的域名下运行脚本。
- **上传**：`resource_link` 或 `image` 带有 `upload: { status, progress }` 时，显示
  进度，或显示重试和移除。
- **提问**使用 MCP `elicitation/create` 请求的参数。`onAction` 会收到
  `{ type: "elicitation", result: { action, content } }`，其中的 `result` 可以原样
  通过 MCP 返回。一个问题只回答一次；显示历史消息时，把答案放在内容块的 `result` 上。
  `mode: "url"` 会先征得读者同意，再打开网页。
- **表格**默认显示 8 行（`previewRows`），可展开、可横向滚动，也可以复制到电子表格。
- **卡片**的按钮会通知 `onAction`，设置 `once: true` 后选一次就锁定。历史消息请设置
  `chosen`。
- **流式输出**：结构化内容块的数据还不完整时，设置 `pending: true`。

`onAction` 返回 promise 可以让控件在完成前保持忙碌状态；如果 reject，读者可以重试，
填写的内容会保留。`annotations.audience` 不包含用户的内容块不会显示。

列表会卸载滚出视口的行，所以草稿和展开状态保存在 provider 里。也因此，同一个
provider 下的消息 id 必须唯一。输入框滚出视口后内容会保留，但会失去焦点。

### MCP Apps 与 AI 写的 HTML

类型为 `text/html;profile=mcp-app` 的 `resource` 会作为
[MCP App](https://github.com/modelcontextprotocol/ext-apps) 运行，包括其中的样式和
脚本。图表、投票、计算器等都不需要你写组件。为其他支持该标准的软件开发的应用可以直接
使用，AI 临时写出来的 HTML 也可以：

```tsx
const part: ChatPart = {
  type: "resource",
  resource: {
    uri: "ui://chat/poll",
    mimeType: "text/html;profile=mcp-app",
    text: html,
  },
  // 可选：预估高度，以及这个应用对应的工具调用。
  height: 260,
  toolInput: { city: "京都" },
  toolResult: { content: [] },
};
```

AI 需要知道怎样把操作告诉你的应用，请把下面这段写进提示词。它就是标准里的
`ui/message`，不依赖 SDK：

```html
<button onclick="say('山脊')">山脊</button>
<script>
  function say(text) {
    parent.postMessage({
      jsonrpc: "2.0", id: 1, method: "ui/message",
      params: { role: "user", content: [{ type: "text", text }] },
    }, "*");
  }
</script>
```

应用发出的请求会进入 `onAction`，你返回的值就是它得到的结果：

```tsx
<ChatContentProvider
  appHost={{ hostCapabilities: { serverTools: {} }, hostContext: { theme: "light" } }}
  onAction={async (action) => {
    if (action.type !== "app") return;
    if (action.method === "ui/message") await sendMessage(action.params);
    if (action.method === "tools/call") {
      return client.callTool(action.params as { name: string });
    }
  }}
>
```

- `ui/initialize`、`ui/open-link`、`ui/request-display-mode`（固定为 `inline`）、
  `ui/set-view-state` 和 `ping` 由库直接处理，应用上报的尺寸也会自动跟随。
  `ui/message`、`tools/call`、`resources/read`、`ui/update-model-context` 等由你处理，
  请在 `appHost.hostCapabilities` 里声明你支持哪些。
- 应用滚出视口再回来会重新加载。它用 `ui/set-view-state` 保存的状态会交还给它，表单
  控件里的文字和选项也会恢复。标准要求状态在刷新页面后仍然保留：请在 `onAction` 收到
  `ui/set-view-state` 时存下来，之后通过 `viewState` 传回。
- `height` 是预估高度，单位为像素，默认 240。显示区域会自动适应内容，但估得准可以避免
  加载时移动。

应用运行在沙箱 iframe 里，读不到你的页面、cookie 和存储，也只能从资源的
`_meta.ui.csp` 声明的来源加载内容；没有声明就都不允许。比如要用 CDN 上的图表库，需要
`_meta: { ui: { csp: { resourceDomains: ["https://cdn.jsdelivr.net"] } } }`。
用 `allowUrl(origin, "app")` 可以拒绝它声明的来源。

- **重要操作请在你的应用里再确认一次。**`ui/message` 只有在读者正在使用这个应用时才会
  被接受，但 `tools/call` 随时可能发出，可以用 `userActive` 区分。按钮写什么、实际发送
  什么，都由应用的作者决定。付款、删除之前请再次询问。
- 无论页面是什么主题，应用背景都是白色，因为 AI 写的 HTML 往往只设置文字颜色。支持
  主题的应用会跟随 `hostContext.theme`；它们背后的颜色由 `--svl-app-surface` 控制。
- 如果你的页面设置了内容安全策略（CSP），它对应用同样生效。`script-src` 不含
  `'unsafe-inline'` 时，应用按预估高度显示，但脚本不会运行。
- iframe 没有自己的来源（origin），这比标准更严格：应用不能使用 `localStorage`、
  cookie、摄像头、麦克风和全屏。
- 有些浏览器把 iframe 和页面放在同一个进程里，这时死循环的脚本会卡住整个页面。

### 自定义内容类型

这一步是可选的，只在你想用自己的组件时才需要。通过 `renderers` 可以增加内容类型，或替换内置类型。用 `usePartState` 保存的状态在
滚动后仍然保留；用 `useKeepInPlace` 展开内容时，被点击的控件会留在原位：

```tsx
import {
  useChatAction,
  useKeepInPlace,
  usePartState,
  type PartRendererProps,
} from "sogna-virtual-list/chat";

type PollPart = { type: "poll"; id: string; question: string; details: string };

function Poll({ part }: PartRendererProps<PollPart>) {
  const [open, setOpen] = usePartState("open", false);
  const keepInPlace = useKeepInPlace();
  const send = useChatAction();

  return (
    <div>
      <p>{part.question}</p>
      <button onClick={() => void send("vote", "yes")}>Yes</button>
      <button
        onClick={(event) => keepInPlace(event.currentTarget, () => setOpen(!open))}
      >
        Details
      </button>
      {open ? <p>{part.details}</p> : null}
    </div>
  );
}

const renderers = { poll: Poll };
// <ChatContentProvider renderers={renderers}>
```

### 不信任模型输出

文字不会作为 HTML 插入，除非你自己的 `renderText` 这样做；MCP Apps 与你的页面隔离。
URL 只允许 `http(s)`、
`blob:` 和相对地址（图片还允许 `data:image/`，链接还允许 `mailto:` 和 `tel:`）。
格式错误的内容块、未知类型，以及抛出异常的渲染组件，都只会显示一条简短提示，不影响
整条消息。图片一渲染就会加载，被操纵的模型可能借图片地址泄露数据；请用 `allowUrl`
只放行你信任的域名。

### Provider 的 props

- `onAction(action)`：按钮、回答、上传重试和移除、MCP Apps 的请求，以及自定义组件
  发出的操作。
- `renderers`：按内容类型指定组件。
- `renderText(text, info)`：渲染文字内容块，例如渲染成 Markdown。默认是纯文本。
- `resolveUrl(part)`：为 `resource_link` 提供地址，用于链接会过期，或 `uri` 只有 MCP
  服务器认识的情况。打开文件时调用；图片加载失败或无法加载时调用一次。
- `onOpenFile(part)`：用你自己的查看器打开文件。
- `allowUrl(url, use)`：拒绝某些 URL；`use` 为 `"image"`、`"link"` 或 `"app"`。
- `appHost`：告诉 MCP Apps 的宿主信息，即标准里的 `hostInfo`、`hostCapabilities` 和
  `hostContext`。
- `labels`：界面文字，默认英文。已内置中文 `zhLabels`。

颜色和圆角由 CSS 变量控制，可以在任意祖先元素上设置：`--svl-accent`、
`--svl-on-accent`、`--svl-border`、`--svl-surface`、`--svl-error`、
`--svl-radius` 和 `--svl-app-surface`。文字颜色和字体继承自你的页面。

## 命令式 API

当外层组件需要控制列表时，使用 ref：

```tsx
import { createRef } from "react";
import {
  SognaVirtualList,
  type SognaVirtualListMethods,
} from "sogna-virtual-list";

const ref = createRef<SognaVirtualListMethods<Message, null>>();

<SognaVirtualList<Message, null>
  ref={ref}
  data={{ data: messages }}
  context={null}
  ItemContent={MessageRow}
/>;

ref.current?.scrollToItem({ index: "LAST", align: "end", behavior: "smooth" });
```

条目位置接受 `"LAST"` 和负索引，语义与 `Array.prototype.at` 一致（`-1` 是最后
一项）。对于平滑滚动，可选的 `done` 回调会在动画真正完成时触发；如果用户打断了
滚动，或被更新的一次滚动取代，则不会触发。

`behavior` 可以是 `"smooth"`、`"auto"`、`"instant"`，也可以是一个函数，返回你自己
指定的时长（毫秒）和缓动曲线：

```tsx
ref.current?.scrollToItem({
  index: "LAST",
  behavior: () => ({ duration: 300, easing: (t) => 1 - (1 - t) ** 3 }),
});
```

在列表内部的组件树中，使用 `useSognaVirtualListMethods`：

```tsx
import { useSognaVirtualListMethods } from "sogna-virtual-list";

function AddMessageButton() {
  const methods = useSognaVirtualListMethods<Message, null>();

  return (
    <button
      type="button"
      onClick={() => {
        methods.data.append(
          [{ id: crypto.randomUUID(), role: "assistant", content: "New item" }],
          "smooth",
        );
      }}
    >
      Add
    </button>
  );
}
```

数据方法：

- `append(data, autoscrollToBottom?)`
- `prepend(data)`
- `insert(data, offset, autoscrollToBottom?)`
- `deleteRange(offset, count)`
- `find(predicate)`
- `findIndex(predicate)`
- `findAndDelete(predicate)`
- `map(callback, autoscrollToBottomBehavior?)`
- `mapWithAnchor(callback, anchorItemIndex)`
- `replace(data, options?)`
- `batch(callback, autoscrollToBottom?)`
- `removeFromStart(count)`
- `get()`
- `getCurrentlyRendered()`

滚动方法：

- `scrollToItem(location)`
- `scrollIntoView(location)`
- `getScrollLocation()`
- `scrollerElement()`
- `cancelSmoothScroll()`
- `height(item)`
- `keepInPlace(element, change)`：执行一个会改变行高的操作（例如展开卡片），并让
  `element` 留在屏幕上的原位。请在事件处理函数里调用。

## 滚动修饰符

`scrollModifier` 告诉列表在数据变化后如何修复滚动位置。

```ts
type ScrollModifier =
  | "prepend"
  | "remove-from-start"
  | "remove-from-end"
  | {
      type: "item-location";
      location: ItemLocation;
      purgeItemSizes?: boolean;
    }
  | {
      type: "auto-scroll-to-bottom";
      autoScroll: AutoscrollToBottom;
    }
  | {
      type: "items-change";
      behavior: ScrollBehavior | { location: () => ItemLocation | null };
    };
```

常见选择：

- `"prepend"`：在视口上方加载更早的条目。
- `"remove-from-start"`：从开头裁剪旧条目。
- `{ type: "items-change", behavior: "auto" }`：流式更新。
- `{ type: "item-location", location: { index: "LAST", align: "end" } }`：
  替换数据并跳到最新一条。
- `{ type: "auto-scroll-to-bottom", autoScroll: true }`：仅当用户已在底部时，
  追加后才跟随滚动。

## Props

主组件是泛型组件：

```tsx
<SognaVirtualList<Data, Context> />
```

核心 props：

- `data`：受控数据，可附带 `scrollModifier`。
- `initialData`：非受控的初始数据。
- `context`：传给各渲染插槽的任意值。
- `messageFlow`：默认 `"top-down"`。经典的贴底聊天行为请使用 `"bottom-up"`。
- `computeItemKey`：稳定的 key 解析函数。
- `ItemContent`：条目渲染组件，请定义在你的组件外面。
- `Header`、`StickyHeader`、`Footer`、`StickyFooter`、`EmptyPlaceholder`：
  可选的插槽组件。
- `ScrollElement`：自定义滚动元素组件，或 `"div"`。
- `onScroll`：接收当前的 `ListScrollLocation`（包含 `isAtTop`、`isAtBottom`、
  `firstVisibleItemIndex` 和 `lastVisibleItemIndex`）。
- `onRenderedDataChange`：接收当前已渲染的数据范围。
- `onStartReached` / `onEndReached`：视口到达列表顶部 / 底部时边沿触发；离开该
  区域后重新就绪。
- `atTopThreshold` / `atBottomThreshold`：距离边缘多少像素以内算作“到达边缘”
  （默认 4）。
- `shortSizeAlign`：`"top"`、`"bottom"` 或 `"bottom-smooth"`。会覆盖
  `messageFlow` 隐含的对齐方式。
- `increaseViewportBy`：在视口上下额外渲染的像素数。
- `itemIdentity`：在数据变化前后，如何判断“是同一个条目”；已测量的高度按它
  缓存。默认是对象本身——当条目会被重新创建时，请传入 `(item) => item.id`。
- `enforceStickyFooterAtBottom`：尽可能让吸底 footer 保持固定在底部。
- `useWindowScroll`：跟随窗口滚动，而不使用自己的滚动容器。
- `customScrollParent`：在给定的祖先元素内滚动。
- `computeItemGroup` / `GroupHeader`：给连续的条目分组，并为每组渲染标题。
- `stickyGroupHeader`：把当前组的标题吸附在顶部（默认 `true`）。

## 测试

测试工具放在单独的入口 `sogna-virtual-list/testing` 里，不会被打进应用的包中。

`SognaVirtualListTestingContext` 让测试可以提供确定的视口尺寸和条目尺寸。
`getItemHeight`（可选）用于为每个条目解析各不相同的高度；它的优先级高于统一的
`itemHeight`。

```tsx
import { SognaVirtualList } from "sogna-virtual-list";
import { SognaVirtualListTestingContext } from "sogna-virtual-list/testing";

render(
  <SognaVirtualListTestingContext.Provider
    value={{
      viewportHeight: 400,
      itemHeight: 40,
      getItemHeight: (data) => heights.get((data as Message).id) ?? 40,
    }}
  >
    <SognaVirtualList
      data={{ data: messages }}
      context={null}
      ItemContent={MessageRow}
    />
  </SognaVirtualListTestingContext.Provider>,
);
```

在 jsdom 环境下，`installTestHarness` 会安装一个可控的 `ResizeObserver` mock 和
一个 `Element.scrollTo` 桩，并让测试可以模拟流式增长：

```ts
import { installTestHarness } from "sogna-virtual-list/testing";

const harness = installTestHarness();
// ...渲染、交互...
harness.resize(rowElement, 120); // 这一行长到了 120px
harness.restore();
```

## 版本策略

从 1.0 开始，本包遵循[语义化版本](https://semver.org/lang/zh-CN/)：
`sogna-virtual-list`、`sogna-virtual-list/chat` 和 `sogna-virtual-list/testing`
导出的一切都是公开 API，只有在新的主版本中才会出现不兼容的改动。`svl-` 开头的类名
不属于公开 API，请使用 CSS 变量。从 0.x 升级？请看
[1.0.0 的更新日志](./CHANGELOG.md#100)，需要改的只有三处。

## 开发

```bash
npm install
npm run typecheck
npm run test
npm run build
npm run pack:dry-run
```

单元测试运行在 jsdom 中。另有一套用 Playwright 在真实浏览器里驱动列表的测试——
真实的文本排版、真实的 `ResizeObserver`、真实的滚轮输入——并逐帧检查内容没有
跳动：

```bash
npx playwright install chromium firefox webkit
npm run test:e2e
```

测试用例位于 `e2e/`，与它们驱动的测试页面放在一起。

带有流式更新 / prepend 在线演示的文档站点位于独立的仓库：
[`sogna-virtual-list-site`](https://github.com/Victor-ChanX/sogna-virtual-list-site)。

发布前请先跑一遍完整的本地校验：

```bash
npm run validate
```

## 发布

本包已配置为公开发布到 npm。

```bash
npm login
npm version patch
npm publish --access public
```

仓库地址：

```text
git@github.com:Victor-ChanX/sogna-virtual-list.git
```

## 许可证与声明

MIT。见 `LICENSE`。

`src/engine` 下的部分内部引擎基础实现复制或改编自 MIT 许可的
`react-virtuoso`。见 `NOTICE.md` 和 `THIRD_PARTY_LICENSES.md`。
