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
