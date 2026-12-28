import type { Page } from "@playwright/test";

export async function instrument(page: Page) {
  await page.addInitScript((profileComponents) => {
    const counters = {
      reactCommits: 0,
      reactCommitMs: 0,
      resizeObserverCallbacks: 0,
      frameRequests: 0,
    };

    window.__counters = counters;
    window.__componentRenders = profileComponents ? {} : undefined;

    Object.defineProperty(window, "__REACT_DEVTOOLS_GLOBAL_HOOK__", {
      configurable: true,
      value: {
        supportsFiber: true,
        renderers: new Map(),
        inject: () => 1,
        onScheduleFiberRoot: () => undefined,
        onCommitFiberUnmount: () => undefined,
        onPostCommitFiberRoot: () => undefined,
        checkDCE: () => undefined,
        onCommitFiberRoot: (_id: number, root: { current?: { actualDuration?: number } }) => {
          counters.reactCommits += 1;
          counters.reactCommitMs += root.current?.actualDuration ?? 0;

          const componentRenders = window.__componentRenders;

          if (!componentRenders) return;

          interface Fiber {
            type?: { displayName?: string; name?: string } | string | null;
            flags: number;
            actualDuration?: number;
            child: Fiber | null;
            sibling: Fiber | null;
            alternate: Fiber | null;
          }

          const visit = (fiber: Fiber | null): number => {
            let total = 0;

            for (let node = fiber; node; node = node.sibling) {
              const reused = node.alternate?.child === node.child;
              const children = reused ? 0 : visit(node.child);
              const actual = node.actualDuration ?? 0;

              if (node.flags & 1 && node.type && typeof node.type !== "string") {
                const name = node.type.displayName ?? node.type.name ?? "anonymous";
                const entry = (componentRenders[name] ??= { count: 0, ms: 0 });

                entry.count += 1;
                entry.ms += Math.max(0, actual - children);
              }

              total += actual;
            }

            return total;
          };

          visit((root.current as Fiber | undefined) ?? null);
        },
      },
    });

    const NativeResizeObserver = window.ResizeObserver;

    window.ResizeObserver = class extends NativeResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        super((entries, observer) => {
          counters.resizeObserverCallbacks += 1;
          callback(entries, observer);
        });
      }
    };

    const nativeRequest = window.requestAnimationFrame.bind(window);

    window.requestAnimationFrame = (callback) => {
      counters.frameRequests += 1;
      return nativeRequest(callback);
    };
  }, process.env.PROFILE_COMPONENTS === "1");
}
