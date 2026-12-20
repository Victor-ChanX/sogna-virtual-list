import React, { createRef, act } from "react";

import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SognaVirtualList } from "./SognaVirtualList";
import { SognaVirtualListTestingContext } from "../testing/context";
import type {
  SognaVirtualListMethods,
  SognaVirtualListProps,
} from "../types";

type Message = {
  id: string;
  text: string;
};

const ItemContent: SognaVirtualListProps<Message, null>["ItemContent"] = ({
  data,
}) => <div>{data.text}</div>;

describe("SognaVirtualList", () => {
  let container: HTMLDivElement;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);

    Element.prototype.scrollTo = vi.fn(function scrollTo(
      this: Element,
      options?: ScrollToOptions | number,
    ) {
      if (typeof options === "object" && options.top !== undefined) {
        Object.defineProperty(this, "scrollTop", {
          configurable: true,
          value: options.top,
          writable: true,
        });
      }
    });
  });

  afterEach(() => {
    document.body.removeChild(container);
    vi.restoreAllMocks();
  });

  it("renders data and exposes imperative append/map/delete methods", () => {
    const root = createRoot(container);
    const ref = createRef<SognaVirtualListMethods<Message, null>>();

    act(() => {
      root.render(
        <SognaVirtualListTestingContext.Provider
          value={{
            itemHeight: 20,
            viewportHeight: 100,
          }}
        >
          <SognaVirtualList<Message, null>
            ref={ref}
            computeItemKey={({ data }) => data.id}
            initialData={[
              {
                id: "1",
                text: "hello",
              },
            ]}
            ItemContent={ItemContent}
          />
        </SognaVirtualListTestingContext.Provider>,
      );
    });

    expect(container.textContent).toContain("hello");

    act(() => {
      ref.current?.data.append([
        {
          id: "2",
          text: "world",
        },
      ]);
    });

    expect(ref.current?.data.get()).toHaveLength(2);
    expect(container.textContent).toContain("world");

    act(() => {
      ref.current?.data.map((message) =>
        message.id === "2"
          ? {
              ...message,
              text: "updated",
            }
          : message,
      );
    });

    expect(container.textContent).toContain("updated");

    act(() => {
      ref.current?.data.findAndDelete((message) => message.id === "1");
    });

    expect(ref.current?.data.get()).toEqual([
      {
        id: "2",
        text: "updated",
      },
    ]);
  });

  it("leaves scrolling to an external scroller when one is given", () => {
    const parent = document.createElement("div");
    document.body.appendChild(parent);

    const render = (props: Partial<SognaVirtualListProps<Message, null>>) => {
      const host = document.createElement("div");
      parent.appendChild(host);
      const root = createRoot(host);
      const ref = createRef<SognaVirtualListMethods<Message, null>>();

      act(() => {
        root.render(
          <SognaVirtualListTestingContext.Provider
            value={{ itemHeight: 20, viewportHeight: 100 }}
          >
            <SognaVirtualList<Message, null>
              ref={ref}
              computeItemKey={({ data }) => data.id}
              initialData={[{ id: "1", text: "hello" }]}
              ItemContent={ItemContent}
              {...props}
            />
          </SognaVirtualListTestingContext.Provider>,
        );
      });

      const element = host.querySelector<HTMLElement>(
        '[data-testid="sogna-virtual-list-scroller"]',
      )!;

      return { element, ref, unmount: () => act(() => root.unmount()) };
    };

    const own = render({});
    expect(own.element.style.overflowY).toBe("auto");
    expect(own.ref.current?.scrollerElement()).toBe(own.element);
    own.unmount();

    const inParent = render({ customScrollParent: parent });
    // The root is a plain block: it does not scroll, and the props are not
    // forwarded to the DOM.
    expect(inParent.element.style.overflowY).toBe("");
    expect(inParent.element.getAttributeNames()).not.toContain(
      "customscrollparent",
    );
    expect(inParent.ref.current?.scrollerElement()).toBe(parent);
    expect(inParent.element.textContent).toContain("hello");
    inParent.unmount();

    const inWindow = render({ useWindowScroll: true });
    expect(inWindow.element.style.overflowY).toBe("");
    expect(inWindow.element.getAttributeNames()).not.toContain(
      "usewindowscroll",
    );
    expect(inWindow.ref.current?.scrollerElement()).toBe(
      document.scrollingElement ?? document.documentElement,
    );
    inWindow.unmount();

    document.body.removeChild(parent);
  });

  it("renders group headers inline and pins the current group's header", () => {
    const root = createRoot(container);
    const messages = Array.from({ length: 20 }, (_, index) => ({
      id: String(index),
      text: `message ${index}`,
    }));

    act(() => {
      root.render(
        <SognaVirtualListTestingContext.Provider
          value={{ itemHeight: 20, viewportHeight: 100 }}
        >
          <SognaVirtualList<Message, null>
            computeItemKey={({ data }) => data.id}
            // Groups of five: 0-4, 5-9, …
            computeItemGroup={({ data }) => Math.floor(Number(data.id) / 5)}
            GroupHeader={({ group, sticky }) => (
              <div data-group={group} data-sticky={String(sticky)} />
            )}
            initialData={messages}
            ItemContent={ItemContent}
          />
        </SognaVirtualListTestingContext.Provider>,
      );
    });

    const scroller = container.querySelector<HTMLElement>(
      '[data-testid="sogna-virtual-list-scroller"]',
    )!;
    const headers = (sticky: boolean) =>
      Array.from(
        scroller.querySelectorAll<HTMLElement>(`[data-sticky="${sticky}"]`),
      ).map((header) => header.dataset.group);
    const scrollTo = (top: number) =>
      act(() => {
        scroller.scrollTop = top;
        scroller.dispatchEvent(new Event("scroll"));
      });

    // Rows 0-5 are rendered (row 5 touches the bottom edge): an inline
    // header for each group that starts among them. The first group's own
    // header is on screen, so nothing is pinned.
    expect(headers(false)).toEqual(["0", "1"]);
    expect(headers(true)).toEqual([]);

    // Row 1 is under the top edge: group 0's inline header has scrolled away.
    scrollTo(30);
    expect(headers(true)).toEqual(["0"]);
    expect(headers(false)).toEqual(["1"]);

    // Row 5, the start of group 1, sits exactly on the top edge.
    scrollTo(100);
    expect(headers(true)).toEqual([]);
    expect(headers(false)).toEqual(["1", "2"]);

    // Deep inside group 1.
    scrollTo(130);
    expect(headers(true)).toEqual(["1"]);

    act(() => root.unmount());
  });

  it("uses top-down message flow by default", () => {
    const root = createRoot(container);

    act(() => {
      root.render(
        <SognaVirtualListTestingContext.Provider
          value={{
            itemHeight: 20,
            viewportHeight: 100,
          }}
        >
          <SognaVirtualList<Message, null>
            computeItemKey={({ data }) => data.id}
            initialData={[
              {
                id: "1",
                text: "hello",
              },
            ]}
            ItemContent={ItemContent}
          />
        </SognaVirtualListTestingContext.Provider>,
      );
    });

    const list = container.querySelector<HTMLElement>(
      "[data-testid='sogna-virtual-list-list']",
    );

    expect(list?.style.marginTop).toBe("0px");
  });

  it("supports bottom-up message flow for classic chat alignment", () => {
    const root = createRoot(container);

    act(() => {
      root.render(
        <SognaVirtualListTestingContext.Provider
          value={{
            itemHeight: 20,
            viewportHeight: 100,
          }}
        >
          <SognaVirtualList<Message, null>
            computeItemKey={({ data }) => data.id}
            initialData={[
              {
                id: "1",
                text: "hello",
              },
            ]}
            ItemContent={ItemContent}
            messageFlow="bottom-up"
          />
        </SognaVirtualListTestingContext.Provider>,
      );
    });

    const list = container.querySelector<HTMLElement>(
      "[data-testid='sogna-virtual-list-list']",
    );

    expect(list?.style.marginTop).toBe("80px");
  });
});
