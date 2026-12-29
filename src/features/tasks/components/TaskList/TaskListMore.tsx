import { useEffect, useRef } from "react";
import type { RefObject } from "react";

import type { TasksController } from "../../hooks/useTasksController";
import { isFiltering } from "../../utils/taskFilter";

interface TaskListMoreProps {
  tasks: TasksController;
  container: RefObject<HTMLElement | null>;
}

export function TaskListMore({ tasks, container }: TaskListMoreProps) {
  const sentinel = useRef<HTMLDivElement>(null);
  const { store, snapshot, view, visible } = tasks;
  const more =
    visible &&
    view.view === "completed" &&
    typeof snapshot.completed === "object" &&
    !isFiltering(view.filter);

  useEffect(() => {
    if (!more || !sentinel.current || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && void store.loadCompleted(),
      { root: container.current, rootMargin: "400px" },
    );
    observer.observe(sentinel.current);

    return () => observer.disconnect();
  }, [more, snapshot.completed, store, container]);

  return more ? <div ref={sentinel} className="h-px" aria-hidden="true" /> : null;
}
