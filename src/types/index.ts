import type React from "react";

/** An easing curve: maps progress in time (0–1) to progress in distance. */
export type BezierFunction = (x: number) => number;

/**
 * How a scroll moves. "smooth" animates over 160–500 ms depending on the
 * distance; "auto" and "instant" jump. A function returns your own duration,
 * in milliseconds, and easing curve for a given start and target.
 */
export type ScrollBehavior =
  | "smooth"
  | "auto"
  | "instant"
  | ((
      currentTop: number,
      targetTop: number,
    ) => {
      /** Duration of the animation, in milliseconds. */
      duration: number;
      easing: BezierFunction;
    });

export type ItemLocation = number | ItemLocationWithAlign;

export type ShortSizeAlign = "top" | "bottom" | "bottom-smooth";

export type MessageFlow = "top-down" | "bottom-up";

export interface ItemLocationWithAlign {
  index: number | "LAST";
  align?: "start" | "center" | "end" | "start-no-overflow";
  behavior?: ScrollBehavior;
  offset?: number;
  done?: () => void;
}

export interface ListScrollLocation {
  listOffset: number;
  visibleListHeight: number;
  scrollHeight: number;
  bottomOffset: number;
  isAtBottom: boolean;
  isAtTop: boolean;
  firstVisibleItemIndex: number;
  lastVisibleItemIndex: number;
  lastItemBottomOffset: number;
}

export interface ItemLocationCallbackParams<Data = unknown, Context = unknown> {
  scrollLocation: ListScrollLocation;
  scrollInProgress: boolean;
  atBottom: boolean;
  data: Data[];
  context: Context;
}

export type ItemLocationCallback<Data = unknown, Context = unknown> = (
  params: ItemLocationCallbackParams<Data, Context>,
) => ScrollBehavior | boolean | ItemLocation;

export type AutoscrollToBottom<Data = unknown, Context = unknown> =
  | ItemLocationCallback<Data, Context>
  | NonNullable<ScrollToOptions["behavior"]>
  | boolean;

export interface DataChangeParams<Data = unknown> {
  newData: Data[];
  autoscrollToBottomBehavior?:
    | ScrollBehavior
    | {
        location: () => ItemLocation | null | undefined;
      };
}

export interface DataMethods<Data = unknown, Context = unknown> {
  prepend: (data: Data[]) => void;
  append: (
    data: Data[],
    scrollToBottom?: AutoscrollToBottom<Data, Context>,
  ) => void;
  map: (
    callbackfn: (data: Data, index: number) => Data,
    autoscrollToBottomBehavior?:
      | ScrollBehavior
      | {
          location: () => ItemLocation | null | undefined;
        },
  ) => void;
  mapWithAnchor: (
    callbackfn: (data: Data, index: number) => Data,
    anchorItemIndex: number,
  ) => void;
  findAndDelete: (predicate: (item: Data, index: number) => boolean) => void;
  findIndex: (
    predicate: (item: Data, index: number, data: Data[]) => boolean,
  ) => number;
  find: (
    predicate: (item: Data, index: number, data: Data[]) => boolean,
  ) => Data | undefined;
  replace: (
    data: Data[],
    options?: {
      initialLocation?: ItemLocation;
      purgeItemSizes?: boolean;
      suppressItemMeasure?: boolean;
    },
  ) => void;
  insert: (
    data: Data[],
    offset: number,
    scrollToBottom?: AutoscrollToBottom<Data, Context>,
  ) => void;
  deleteRange: (offset: number, count: number) => void;
  batch: (
    callback: () => void,
    scrollToBottom?: AutoscrollToBottom<Data, Context>,
  ) => void;
  get: () => Data[];
  getCurrentlyRendered: () => Data[];
  removeFromStart: (count: number) => void;
}

export interface DataWithScrollModifier<Data> {
  data: Data[] | null | undefined;
  scrollModifier?: ScrollModifier;
}

export const ScrollModifierOption = {
  prepend: "prepend",
  removeFromStart: "remove-from-start",
  removeFromEnd: "remove-from-end",
} as const;

export type ScrollModifierOptionType = typeof ScrollModifierOption;

export type ScrollModifierOptionValue =
  ScrollModifierOptionType[keyof ScrollModifierOptionType];

export type ScrollModifier =
  | null
  | undefined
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
      behavior:
        | ScrollBehavior
        | {
            location: () => ItemLocation | null | undefined;
          };
    }
  | ScrollModifierOptionValue;

export type ContextAwareComponent<Context = unknown> = React.ComponentType<{
  context: Context;
}>;

/**
 * Renders an item. This is a component: define it outside the component that
 * renders the list, because a function written inline in JSX is a new component
 * on every render and remounts all rows. Pass changing values as `context`.
 */
export type ItemContent<
  Data = unknown,
  Context = unknown,
> = React.ComponentType<{
  index: number;
  data: Data;
  prevData: Data | null;
  nextData: Data | null;
  context: Context;
}>;

/**
 * Renders a group header. It is used in two places: inline, above the first
 * item of each group (`sticky: false`), and pinned to the top of the viewport
 * for the group the reader is currently in (`sticky: true`).
 */
export type GroupHeaderContent<
  Data = unknown,
  Context = unknown,
> = React.ComponentType<{
  /** The value `computeItemGroup` returned for this group's items. */
  group: React.Key;
  /** The item the header is shown for: the group's first item when inline. */
  data: Data;
  index: number;
  sticky: boolean;
  context: Context;
}>;

export type ScrollElementComponent<Context = unknown> = React.ComponentType<
  React.HTMLProps<HTMLDivElement> & {
    context?: Context;
  } & React.RefAttributes<HTMLDivElement>
>;

export type ScrollerProps = Omit<
  React.HTMLProps<HTMLDivElement>,
  "ref" | "data" | "onScroll"
>;

export type HeaderWrapperComponent = React.ComponentType<
  {
    style: React.CSSProperties;
    children: React.ReactNode;
  } & React.RefAttributes<HTMLDivElement>
>;

export type FooterWrapperComponent = HeaderWrapperComponent;

export type StickyHeaderWrapperComponent = HeaderWrapperComponent;

export type StickyFooterWrapperComponent = HeaderWrapperComponent;

export interface SognaVirtualListMethods<Data = unknown, Context = unknown> {
  data: DataMethods<Data, Context>;
  scrollToItem: (location: ItemLocation) => void;
  scrollIntoView: (location: ItemLocation) => void;
  scrollerElement: () => HTMLDivElement | null;
  getScrollLocation: () => ListScrollLocation;
  cancelSmoothScroll: () => void;
  height: (item: Data) => number;
  /**
   * Run a change that resizes a row — expanding a card, showing more table
   * rows — and leave `element` where it is on screen, as far as the scroll
   * range allows. Pass the control the reader just used. Without this, a list
   * that sits at the bottom stays at the bottom, and the growth pushes that
   * control upward.
   *
   * `change` runs inside `flushSync`: call this from an event handler, not
   * while rendering or in an effect.
   */
  keepInPlace: (element: Element, change: () => void) => void;
}

export interface SognaVirtualListProps<Data, Context> extends ScrollerProps {
  initialData?: Data[];
  context?: Context;
  messageFlow?: MessageFlow;
  initialLocation?: ItemLocation;
  computeItemKey?: (params: {
    data: Data;
    index: number;
    context: Context;
  }) => React.Key;
  ItemContent?: ItemContent<Data, Context>;
  Header?: ContextAwareComponent<Context>;
  StickyHeader?: ContextAwareComponent<Context>;
  Footer?: ContextAwareComponent<Context>;
  StickyFooter?: ContextAwareComponent<Context>;
  EmptyPlaceholder?: ContextAwareComponent<Context>;
  ScrollElement?: ScrollElementComponent<Context> | "div";
  onScroll?: (location: ListScrollLocation) => void;
  onRenderedDataChange?: (range: Data[]) => void;
  /**
   * Fires once when the viewport reaches the top of the list (edge-triggered;
   * re-arms after leaving the top zone). The typical chat trigger for loading
   * older history. Scroll compensation from a `prepend` moves the viewport
   * out of the zone, so applying the loaded page re-arms the callback without
   * refiring it.
   */
  onStartReached?: (firstVisibleItemIndex: number) => void;
  /** Edge-triggered counterpart of `onStartReached` for the list end. */
  onEndReached?: (lastVisibleItemIndex: number) => void;
  /** Distance in pixels from the top edge that counts as "at top". */
  atTopThreshold?: number;
  /** Distance in pixels from the bottom edge that counts as "at bottom". */
  atBottomThreshold?: number;
  HeaderWrapper?: HeaderWrapperComponent;
  StickyHeaderWrapper?: StickyHeaderWrapperComponent;
  FooterWrapper?: FooterWrapperComponent;
  StickyFooterWrapper?: StickyFooterWrapperComponent;
  shortSizeAlign?: ShortSizeAlign;
  increaseViewportBy?: number;
  data?: DataWithScrollModifier<Data> | null | undefined;
  itemIdentity?: (item: Data) => unknown;
  enforceStickyFooterAtBottom?: boolean;
  /**
   * Group consecutive items, e.g. chat messages by day. Adjacent items for
   * which this returns the same value belong to one group; return `null` or
   * `undefined` for an item that belongs to none. Has no effect without
   * `GroupHeader`.
   */
  computeItemGroup?: (params: {
    data: Data;
    index: number;
    context: Context;
  }) => React.Key | null | undefined;
  /**
   * Header shown above the first item of every group, and pinned to the top
   * of the viewport for the group currently being read.
   */
  GroupHeader?: GroupHeaderContent<Data, Context>;
  /** Pin the current group's header to the top of the viewport. Default true. */
  stickyGroupHeader?: boolean;
  /**
   * Virtualize against the window instead of an own scroller: the list is a
   * plain block in the page and the document scrolls. Other content may sit
   * above and below it.
   */
  useWindowScroll?: boolean;
  /**
   * Virtualize against an ancestor element that scrolls (it needs
   * `overflow-y: auto` or `scroll` and a bounded height). Takes precedence
   * over `useWindowScroll`. Pass the element itself — typically kept in state
   * from a ref callback so the list re-renders once it exists; while it is
   * `null` the list uses its own scroller.
   */
  customScrollParent?: HTMLElement | null;
}

export interface SognaVirtualListTestingContextValue {
  viewportHeight: number;
  itemHeight: number;
  /**
   * Optional per-item height resolver for tests that need heterogeneous or
   * changing heights. Takes precedence over `itemHeight`.
   */
  getItemHeight?: (data: unknown, index: number) => number;
}

export interface VisibleItem<Data> {
  data: Data;
  prevData: Data | null;
  nextData: Data | null;
  index: number;
  offset: number;
  height: number;
}
