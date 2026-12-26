import { act } from "react";
import { createRoot } from "react-dom/client";
import type { Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { SognaVirtualList } from "./SognaVirtualList";
import type { ItemContent } from "../types";
import { SognaVirtualListTestingContext } from "../testing/context";

type Item = { id: string };
type Content = ItemContent<Item, null>;

const items = [{ id: "a" }, { id: "b" }];
const Short: Content = ({ data }) => <p>{data.id}</p>;
const Long: Content = ({ data }) => <article>{data.id}</article>;

// Its own file: the warning is once per page (module), and Vitest gives every
// test file a fresh module graph. The case that warns has to stay last.
describe("inline ItemContent", () => {
  let container: HTMLElement;
  let root: Root;
  let warn: ReturnType<typeof vi.spyOn>;

  const render = (content: Content) =>
    act(() =>
      root.render(
        <SognaVirtualListTestingContext.Provider value={{ viewportHeight: 100, itemHeight: 20 }}>
          <SognaVirtualList<Item, null>
            data={{ data: items }}
            computeItemKey={({ data }) => data.id}
            ItemContent={content}
          />
        </SognaVirtualListTestingContext.Provider>,
      ),
    );
  const warnings = () =>
    warn.mock.calls.filter(([message]: unknown[]) => String(message).includes("ItemContent"));

  beforeEach(() => {
    warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.restoreAllMocks();
  });

  it("accepts a stable component", () => {
    for (let i = 0; i < 6; i += 1) render(Short);

    expect(warnings()).toHaveLength(0);
  });

  it("accepts switching between components", () => {
    for (let i = 0; i < 6; i += 1) render(i % 2 ? Short : Long);

    expect(warnings()).toHaveLength(0);
  });

  it("warns once when every render creates the function again", () => {
    for (let i = 0; i < 8; i += 1) render(({ data }) => <p>{data.id}</p>);

    expect(warnings()).toHaveLength(1);
  });
});
