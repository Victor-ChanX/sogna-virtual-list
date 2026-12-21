import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SognaVirtualList } from "./SognaVirtualList";
import { SognaVirtualListTestingContext } from "../testing/context";

// Its own file: the warning is once per page (module), and Vitest gives every
// test file a fresh module graph.
describe("missing computeItemKey", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("warns once in development, however many lists render without a key", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    const list = (withKey: boolean) => (
      <SognaVirtualList<{ id: string }, null>
        initialData={[{ id: "a" }, { id: "b" }]}
        {...(withKey ? { computeItemKey: ({ data }) => data.id } : {})}
      />
    );

    act(() => {
      root.render(
        <SognaVirtualListTestingContext.Provider value={{ viewportHeight: 100, itemHeight: 20 }}>
          {list(true)}
          {list(false)}
          {list(false)}
        </SognaVirtualListTestingContext.Provider>,
      );
    });

    const keyWarnings = warn.mock.calls.filter(([message]) =>
      String(message).includes("no computeItemKey"),
    );
    expect(keyWarnings).toHaveLength(1);

    act(() => root.unmount());
    container.remove();
  });
});
