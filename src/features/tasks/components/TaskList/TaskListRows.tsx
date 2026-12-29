import { useMemo } from "react";
import type { ReactNode } from "react";

import type { TaskRow } from "../../utils/taskGroups";
import { TaskListChunk } from "./TaskListChunk";
import type { TaskListContext } from "./TaskListChunk";

const CHUNK_SIZE = 50;
const NOTHING_PICKED: ReadonlySet<string> = new Set();

interface TaskListRowsProps {
  context: TaskListContext;
  rows: readonly TaskRow[];
  start: number;
  knownDay: string | null;
  cursor: string | null;
  editing: string | null;
  picked: ReadonlySet<string>;
  draftAfter: string | null;
  draft: ReactNode;
}

export function TaskListRows({
  context,
  rows,
  start,
  knownDay,
  cursor,
  editing,
  picked,
  draftAfter,
  draft,
}: TaskListRowsProps) {
  const chunks = useMemo(
    () =>
      Array.from({ length: Math.ceil(rows.length / CHUNK_SIZE) }, (_, index) => {
        const chunk = rows.slice(index * CHUNK_SIZE, (index + 1) * CHUNK_SIZE);

        return { rows: chunk, ids: new Set(chunk.map(({ task }) => task.id)) };
      }),
    [rows],
  );

  return chunks.map(({ rows: chunk, ids }, index) => {
    const held = (id: string | null) => (id !== null && ids.has(id) ? id : null);
    const drafted = held(draftAfter);

    return (
      <TaskListChunk
        key={index}
        context={context}
        rows={chunk}
        start={start + index * CHUNK_SIZE}
        knownDay={knownDay}
        cursor={held(cursor)}
        editing={held(editing)}
        picked={[...picked].some((id) => ids.has(id)) ? picked : NOTHING_PICKED}
        draftAfter={drafted}
        draft={drafted && draft}
      />
    );
  });
}
