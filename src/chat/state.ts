import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useSyncExternalStore,
} from "react";
import type React from "react";

import { MethodsContext } from "../components/contexts";

import type { ChatLabels } from "./labels";
import type { ImageView } from "./content";
import type {
  AppHost,
  ChatAction,
  PartRenderers,
  ResourceLinkPart,
  ResourcePart,
} from "./types";
import type { UrlUse } from "./url";

/**
 * State that belongs to a part of a message but must outlive its row: the
 * list unmounts rows that leave the viewport, and `useState` goes with them.
 */
export interface PartStateStore {
  get(key: string): unknown;
  set(key: string, value: unknown): void;
  subscribe(listener: () => void): () => void;
}

export function createPartStateStore(): PartStateStore {
  const values = new Map<string, unknown>();
  const listeners = new Set<() => void>();

  return {
    get: (key) => values.get(key),
    set(key, value) {
      if (values.has(key) && Object.is(values.get(key), value)) return;

      values.set(key, value);
      for (const listener of listeners) listener();
    },
    subscribe(listener) {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },
  };
}

export interface GalleryImage {
  part: ImageView;
  partId: string;
}

export interface ChatContentContextValue {
  store: PartStateStore;
  labels: ChatLabels;
  renderers: PartRenderers;
  renderText:
    | ((text: string, info: { messageId: string; partId: string }) => React.ReactNode)
    | undefined;
  /** URL checks: the built-in one, then the caller's. */
  checkUrl: (url: unknown, use: UrlUse) => string | null;
  /** Settles with what the caller's handler returned; rejects when it failed. */
  emit: (action: ChatAction) => Promise<unknown>;
  appHost: AppHost;
  openImages: (images: GalleryImage[], index: number) => void;
  /** Null when the caller did not pass one. */
  resolveUrl: ((part: ResourceLinkPart) => Promise<string>) | null;
  openFile: ((part: ResourceLinkPart | ResourcePart) => void) | null;
}

export const ChatContentContext =
  createContext<ChatContentContextValue | null>(null);

export function useChatContent(): ChatContentContextValue {
  const value = useContext(ChatContentContext);

  if (!value) {
    throw new Error("MessageContent must be rendered inside ChatContentProvider.");
  }

  return value;
}

export interface PartIdentity {
  messageId: string;
  partId: string;
}

export const PartContext = createContext<PartIdentity | null>(null);

function usePart(): PartIdentity {
  const value = useContext(PartContext);

  if (!value) {
    throw new Error("This hook must be used inside a part renderer.");
  }

  return value;
}

/**
 * `useState` for part renderers that survives scrolling out of view. `name`
 * tells several states of one part apart.
 */
export function usePartState<T>(
  name: string,
  initial: T,
): [T, (next: T | ((previous: T) => T)) => void] {
  const { store } = useChatContent();
  const { messageId, partId } = usePart();
  const key = JSON.stringify([messageId, partId, name]);

  const read = () => store.get(key);
  const stored = useSyncExternalStore(store.subscribe, read, read);
  const value = stored === undefined ? initial : (stored as T);

  const setValue = (next: T | ((previous: T) => T)) => {
    const current = store.get(key);

    store.set(
      key,
      typeof next === "function"
        ? (next as (previous: T) => T)(
            current === undefined ? initial : (current as T),
          )
        : next,
    );
  };

  return [value, setValue];
}

/**
 * Report something the reader did in your own renderer. The promise follows
 * `onAction`: it resolves with what the handler returned and rejects if it
 * failed.
 */
export function useChatAction(): (name: string, value?: unknown) => Promise<unknown> {
  const { emit } = useChatContent();
  const part = usePart();

  return useCallback(
    (name, value) => emit({ ...part, type: "custom", name, value }),
    [emit, part],
  );
}

/**
 * Wrap a change that resizes a part — expanding, collapsing — so the control
 * the reader just used stays under their pointer.
 */
export function useKeepInPlace(): (element: Element, change: () => void) => void {
  // Null outside a list, e.g. when a message is shown on its own.
  const methods = useContext(MethodsContext);

  return useMemo(
    () => methods?.keepInPlace ?? ((_element, change) => change()),
    [methods],
  );
}
