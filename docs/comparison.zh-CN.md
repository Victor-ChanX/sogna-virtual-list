# sogna-virtual-list 与其他方案的对比

[English](./comparison.md) | **简体中文**

这一页是为了帮你选库——包括在不该选这个库的时候直接告诉你。关于其他项目的说法都
来自它们自己的文档，核对日期是 2026-12-21，链接附在下方。体积和耗时是我们自己
测的，方法写在最后，你可以复现。如果这里有过时的内容，欢迎提 issue。

## 简短结论

| 如果你需要…… | 可以考虑 |
| --- | --- |
| 用 React 写聊天或 AI 对话列表——流式输出、加载历史、保持阅读位置——并且要 MIT 许可 | **sogna-virtual-list** |
| 功能最完整、有公司支持的聊天列表组件，并且有预算 | **Virtuoso Message List**（商业授权） |
| 网格、表格、分组列表或横向列表，并且看重多年的生产环境验证 | **react-virtuoso** |
| 完全掌控渲染的标记，或者使用 React 以外的框架 | **TanStack Virtual** 或 **virtua** |
| 尽可能小的打包体积 | **virtua** 或 **react-window** |

## 功能对比

“—” 表示我们查阅的文档里没有提到，不代表做不到。

| | sogna-virtual-list | react-virtuoso | Virtuoso Message List | TanStack Virtual | virtua | react-window |
| --- | --- | --- | --- | --- | --- | --- |
| 核对的版本 | 0.4.1 | 4.18.27 | 1.25.4 | 3.15.4 | 0.56.1 | 2.5.7 |
| 许可 | MIT | MIT | 商业授权 | MIT | MIT | MIT |
| 框架 | React | React | React | React、Vue、Svelte、Solid、Lit、Angular | React、Vue、Solid、Svelte、Angular | React |
| 形态 | 组件 | 组件 | 组件 | 无头（标记由你渲染） | 组件 | 组件 |
| 高度未知的条目 | 支持 | 支持 | 支持 | 支持（`measureElement`） | 支持 | 支持（`useDynamicRowHeight`） |
| 流式输出时跟随底部 | 支持（`scrollModifier`） | `followOutput` | 支持（`scrollModifier`） | 聊天指南（`anchorTo: 'end'`、`followOnAppend`） | 反向滚动；未提到跟随选项 | — |
| 前插不跳动 | 支持 | `firstItemIndex` | 支持 | 聊天指南 | `shift` | — |
| 跟随窗口 / 父容器滚动 | 两者都支持 | 两者都支持 | — | 窗口 | 窗口 | 窗口 |
| 吸顶分组标题 | 支持（仅分隔条） | `GroupedVirtuoso` | — | — | — | — |
| 网格 / 表格 / 横向 | 不支持 | 三者都支持 | — | 三者都支持 | 网格、横向 | 网格 |
| 打包体积，压缩 + gzip（实测） | 8.7 kB | 21.2 kB | 27.2 kB | 13.1 kB | 4.1 kB | 6.9 kB |

来源：
[react-virtuoso](https://github.com/petyosi/react-virtuoso) 及其
[API 文档](https://virtuoso.dev/react-virtuoso/api-reference/virtuoso/)；
[Virtuoso Message List](https://virtuoso.dev/message-list/) 及其
[授权说明](https://virtuoso.dev/message-list/licensing/)和
[价格](https://virtuoso.dev/pricing/)页面；
[TanStack Virtual](https://tanstack.com/virtual/latest/docs/introduction) 及其
[聊天指南](https://tanstack.com/virtual/latest/docs/chat)；
[virtua](https://github.com/inokawa/virtua)；
[react-window](https://github.com/bvaughn/react-window)。

## sogna-virtual-list 不如别人的地方

- **它还很年轻。** 1.0 刚发布不久，只有一位维护者。react-virtuoso 和 TanStack
  Virtual 经历了多年、大量应用反馈的问题，这个库没有。它在维护者自己的项目中用过
  很多次，但样本要小得多。
- **只做纵向列表，只支持 React。** 没有网格、表格或横向列表，也没有这方面的计划。
  分组标题只是分隔条：不能折叠，也没有组级别的 API。
- **移动端测试是模拟的，不是真机。** 除桌面测试外，还有一套手机测试运行在 Pixel 7
  和 iPhone 15 的设备配置下（触摸输入、手机视口、2.625 与 3 倍像素密度），并在
  Chromium 中用带惯性的真实触摸滑动做测试。iOS Safari 在拖动和随后的惯性滚动期间会
  自己控制滚动位置，列表对此做了处理，也有模拟这种行为的测试；但 Safari 真实的惯性、
  边缘橡皮筋回弹和会收起的工具栏，只在 iOS 模拟器里手动检查过。
- **超长列表每次更新的开销更大。** 滚动是 O(log n)，在任何规模下每次滚动更新都在
  1 µs 左右。但每一次*数据变化*——一个流式 token、一页前插的历史——都与列表长度
  成正比，是 O(n)：

  | 条目数 | 每个流式 token | 每次前插 50 条 |
  | ---: | ---: | ---: |
  | 1,000 | 0.1 ms | 0.2–0.4 ms |
  | 10,000 | 0.9–1.7 ms | 2 ms |
  | 100,000 | 11–20 ms | 22–25 ms |

  这只是引擎本身的耗时，不含 React 渲染。一万条以内可以忽略不计；到十万条时，一个
  流式 token 就可能用掉 60 fps 的一整帧（16.7 ms）。流式 token 一栏中较大的数字对应
  默认的 `itemIdentity`；传入 `(item) => item.id` 会更快。
- **它不是最小的。** virtua 和 react-window 更小。

## sogna-virtual-list 更有优势的地方

- **聊天行为是内置的，而且免费。** 只在读者位于底部时跟随流式输出；前插历史或裁剪
  旧消息时保持视口不动；每次到达顶部只触发一次 `onStartReached`（加载历史不会陷入
  死循环）——这些都只是一个 prop 或一个 `scrollModifier`，而不是需要你自己编写和
  调试的代码。
- **这些行为在真实浏览器中逐帧测试。** Playwright 测试套件在 Chromium、Firefox 和
  WebKit 中每一帧都采样行的位置，内容哪怕只移动了一帧也会失败。
- **适用于三种常见布局：** 自己的滚动容器、窗口，或父元素，列表上方可以有其他内容。
- **自带测试工具**（`SognaVirtualListTestingContext`、`installTestHarness`），
  方便你在 jsdom 中测试自己的列表。

## 关于 Virtuoso

部分内部引擎基础实现改编自 MIT 许可的 react-virtuoso，见
[NOTICE.md](../NOTICE.md)。如果你熟悉 Virtuoso Message List，会觉得
`data` + `scrollModifier` 的用法很眼熟。本库与 Virtuoso 没有任何关联，也未获其
认可；它也不是 Message List 的直接替代品：props 和行为都有差异，也没有按替代品
的标准测试过。如果你需要厂商支持或 Message List 的完整功能，购买它的授权是更好的
选择。

## 数据是怎么测的

**打包体积。** 每个库都从 npm 安装（版本见上表），单独用 esbuild 打包它的主入口——
压缩、ESM、不含 React——再以 9 级 gzip 压缩。入口分别是：`SognaVirtualList`、
`Virtuoso`、`VirtuosoMessageList` + `VirtuosoMessageListLicense`、
`useVirtualizer`、`VList`、`List` + `useDynamicRowHeight`。你的打包工具和实际导入
的部分会让数字有所不同，重要的是它们之间的比例。

**引擎耗时。** 直接驱动列表引擎（不含 DOM 和 React），环境是 Apple M2 Max 和
Node.js 26：在每种列表规模下，进行 200 次流式 token 更新（每次都用一个新对象替换
最后一条）、一次前插 50 条，以及 1,000 次滚动更新。
