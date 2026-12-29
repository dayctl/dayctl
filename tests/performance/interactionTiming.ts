import type { Page } from "@playwright/test";

type KeyPress = Pick<KeyboardEventInit, "key" | "code" | "metaKey">;

export interface InteractionTiming {
  handler: number;
  render: number;
  layout: number;
  frame: number;
  commits: number;
  components: number;
  rows: number;
  requests: number;
}

interface TimedWindow {
  timing: { commits: number; components: number; rows: number; requests: number };
  __REACT_DEVTOOLS_GLOBAL_HOOK__: unknown;
  __TAURI_INTERNALS__: { invoke: (...call: unknown[]) => unknown };
}

interface RenderedFiber {
  tag: number;
  flags: number;
  alternate: RenderedFiber | null;
  child: RenderedFiber | null;
  sibling: RenderedFiber | null;
  memoizedProps: { task?: unknown; position?: unknown } | null;
}

export function installInteractionTiming() {
  const target = window as unknown as TimedWindow;
  target.timing = { commits: 0, components: 0, rows: 0, requests: 0 };
  const COMPONENT_TAGS = new Set([0, 1, 11, 14, 15]);

  function walk(fiber: RenderedFiber | null) {
    for (let next = fiber; next; next = next.sibling) {
      const previous = next.alternate;
      if (COMPONENT_TAGS.has(next.tag) && next.flags & 1) {
        target.timing.components += 1;
        if (next.memoizedProps?.task && next.memoizedProps.position) target.timing.rows += 1;
      }
      if (!previous || previous.child !== next.child) walk(next.child);
    }
  }

  target.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
    supportsFiber: true,
    checkDCE: () => {},
    inject: () => 1,
    onCommitFiberUnmount: () => {},
    onPostCommitFiberRoot: () => {},
    onCommitFiberRoot: (_: number, root: { current: RenderedFiber }) => {
      target.timing.commits += 1;
      if ((window as unknown as { countRenders?: boolean }).countRenders) walk(root.current);
    },
  };
}

export async function timeInteraction(
  page: Page,
  key: KeyPress,
  { samples, before }: { samples: number; before?: KeyPress },
): Promise<InteractionTiming> {
  return page.evaluate(
    async ({ key, samples, before }) => {
      const target = window as unknown as TimedWindow & { countRenders: boolean };
      const { invoke } = target.__TAURI_INTERNALS__;
      target.__TAURI_INTERNALS__.invoke = (...call) => {
        target.timing.requests += 1;
        return invoke(...call);
      };
      const press = (init: KeyPress) =>
        (document.activeElement ?? document.body).dispatchEvent(
          new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...init }),
        );
      const task = () =>
        new Promise<void>((resolve) => {
          const channel = new MessageChannel();
          channel.port1.onmessage = () => resolve();
          channel.port2.postMessage(null);
        });
      const frame = () =>
        new Promise<void>((resolve) => requestAnimationFrame(() => setTimeout(resolve)));
      const settle = () => new Promise<void>((resolve) => setTimeout(resolve, before ? 260 : 40));
      const times: number[][] = [];

      async function sample() {
        if (before) {
          press(before);
          await settle();
          await frame();
        }
        const start = performance.now();
        press(key);
        const handled = performance.now();
        await task();
        const rendered = performance.now();
        document.body.getBoundingClientRect();
        const laidOut = performance.now();
        await frame();
        times.push([
          handled - start,
          rendered - handled,
          laidOut - rendered,
          performance.now() - start,
        ]);
        await settle();
      }

      for (let index = 0; index < samples; index += 1) await sample();
      const measured = times.slice();
      Object.assign(target.timing, { commits: 0, components: 0, rows: 0, requests: 0 });
      target.countRenders = true;
      if (before) {
        press(before);
        await settle();
        Object.assign(target.timing, { commits: 0, components: 0, rows: 0, requests: 0 });
      }
      press(key);
      await settle();
      target.countRenders = false;
      target.__TAURI_INTERNALS__.invoke = invoke;

      const mean = (column: number) =>
        Math.round(
          (measured.reduce((sum, row) => sum + row[column], 0) / Math.max(measured.length, 1)) * 10,
        ) / 10;
      const [handler, render, layout, painted] = [0, 1, 2, 3].map(mean);

      return { handler, render, layout, frame: painted, ...target.timing };
    },
    { key, samples, before },
  );
}
