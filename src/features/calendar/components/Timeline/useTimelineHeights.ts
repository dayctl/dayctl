import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

export const MEASURE_TOLERANCE = 0.5;

export function useTimelineHeights(indices: ReadonlyMap<string, number>) {
  const observerRef = useRef<ResizeObserver | null>(null);
  const elements = useRef(new Map<Element, string>());
  const mounted = useRef(new Set<string>());
  const latest = useRef(indices);
  const [heights, setHeights] = useState<ReadonlyMap<string, number>>(() => new Map());

  useLayoutEffect(() => {
    latest.current = indices;
  });

  const observe = useCallback((element: Element, key: string) => {
    observerRef.current ??= new ResizeObserver((entries) =>
      setHeights((current) => {
        let changed: Map<string, number> | null = null;
        let invalidated = false;

        for (const entry of entries) {
          const key = elements.current.get(entry.target);

          if (key === undefined || !entry.target.isConnected) continue;

          const height = entry.borderBoxSize?.[0]?.blockSize ?? entry.contentRect.height;

          if (height === 0) continue;

          const previous = (changed ?? current).get(key);

          if (previous !== undefined && Math.abs(previous - height) < MEASURE_TOLERANCE) continue;
          if (previous !== undefined) invalidated = true;

          changed ??= new Map(current);
          changed.set(key, height);
        }

        if (changed) {
          for (const key of changed.keys()) {
            if (!latest.current.has(key) || (invalidated && !mounted.current.has(key))) {
              changed.delete(key);
            }
          }
        }

        return changed ?? current;
      }),
    );

    elements.current.set(element, key);
    mounted.current.add(key);
    observerRef.current.observe(element);

    return () => {
      elements.current.delete(element);
      mounted.current.delete(key);
      observerRef.current?.unobserve(element);
    };
  }, []);

  useEffect(() => () => observerRef.current?.disconnect(), []);

  return { heights, observe };
}
