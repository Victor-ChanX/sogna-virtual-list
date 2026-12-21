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

export function ChatList({ messages }: { messages: Message[] }) {
  return (
    <SognaVirtualList<Message, null>
      data={{
        data: messages,
      }}
      context={null}
      computeItemKey={({ data }) => data.id}
      ItemContent={({ data }) => (
        <div style={{ padding: "6px 12px" }}>
          <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>
            {data.text}
          </div>
        </div>
      )}
      style={{ height: 480, width: "100%" }}
    />
  );
}
```

如果需要经典的聊天窗口效果——对话较短时内容贴在底部，初始视图停在最新一条——
请使用 `messageFlow="bottom-up"`。

```tsx
<SognaVirtualList<Message, null>
  data={{ data: messages }}
  messageFlow="bottom-up"
  context={null}
  computeItemKey={({ data }) => data.id}
  ItemContent={({ data }) => <div>{data.text}</div>}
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
      ItemContent={({ data }) => <div>{data.content}</div>}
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
    ItemContent={({ data }) => <div>{data.text}</div>}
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
          ItemContent={({ data }) => <div>{data.text}</div>}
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
<SognaVirtualList<Message, null>
  data={{ data: messages }}
  context={null}
  computeItemKey={({ data }) => data.id}
  computeItemGroup={({ data }) => data.sentAt.slice(0, 10)} // "2026-05-06"
  GroupHeader={({ group, sticky }) => (
    <div className={sticky ? "day day-pinned" : "day"}>{group}</div>
  )}
  ItemContent={({ data }) => <div>{data.text}</div>}
  style={{ height: 480 }}
/>
```

标题会出现在两个位置：每组第一个条目的上方（`sticky` 为 `false`），以及吸附在
视口顶部、对应当前正在阅读的那一组（`sticky` 为 `true`）。当本组自己的标题还在
屏幕上时，吸顶的那一份会隐藏；下一组的标题到来时会把它顶出去。请给它一个不透明
的背景，以免下方的行透出来；或者传入 `stickyGroupHeader={false}`，只保留内联
标题。

这个功能是为分隔条设计的，并不是分组列表模式：没有折叠，也没有组级别的滚动方法。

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
  ItemContent={({ data }) => <div>{data.text}</div>}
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
- `ItemContent`：条目渲染组件。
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
      ItemContent={({ data }) => <div>{data.text}</div>}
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
`sogna-virtual-list` 和 `sogna-virtual-list/testing` 导出的一切都是公开 API，
只有在新的主版本中才会出现不兼容的改动。从 0.x 升级？请看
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
