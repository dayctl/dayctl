import { memo, useMemo } from "react";
import type { ReactNode } from "react";
import { Hash, Plus, Search } from "lucide-react";

import { SidebarSection } from "../../../../app/layouts/SidebarSection";
import type { SidebarSectionMove } from "../../../../app/layouts/SidebarSection";
import { SidebarSections } from "../../../../app/layouts/SidebarSections";
import type { SidebarSectionsState } from "../../../../app/layouts/SidebarSections";
import type { TaskSectionId } from "../../../../app/preferences/sidebarSections";
import { IconButton } from "../../../../design-system/components";
import type { RunCommand } from "../../../../app/workspace/workspace.types";
import type { TaskStore } from "../../store/taskStore";
import type { TaskListDialogState } from "../../taskDialogs.types";
import type { TaskIndex } from "../../utils/taskIndex";
import { countTasks, TASK_VIEW_LABELS, TASK_VIEWS } from "../../utils/taskViews";
import type { TaskViewId } from "../../utils/taskViews";
import { getTaskListIcon } from "../taskListIcons";
import { TaskSidebarRow } from "./TaskSidebarRow";
import { TASK_VIEW_ICONS } from "../taskViewIcons";
import { useTaskSidebarActions } from "./useTaskSidebarActions";
import "./TaskSidebar.css";

interface TaskSidebarProps extends SidebarSectionsState {
  index: TaskIndex;
  view: TaskViewId;
  store: TaskStore;
  onOpen: (view: TaskViewId) => void;
  onDialog: (dialog: TaskListDialogState) => void;
  run: RunCommand;
}

export const TaskSidebar = memo(function TaskSidebar(props: TaskSidebarProps) {
  const { index, view, onOpen, onDialog, run, sections, onToggleSection } = props;
  const counts = useMemo(() => countTasks(index), [index]);
  const { rootRef, listsRef, lists, announcement, stepList, getListMenu, getTagMenu } =
    useTaskSidebarActions(props);

  const renderSection: Record<TaskSectionId, (move: SidebarSectionMove) => ReactNode> = {
    views: (move) => (
      <SidebarSection
        move={move}
        title="Views"
        expanded={sections.views}
        onToggle={() => onToggleSection("views")}
      >
        <div className="task-sidebar__rows">
          {TASK_VIEWS.map((id) => (
            <TaskSidebarRow
              key={id}
              view={id}
              icon={TASK_VIEW_ICONS[id]}
              label={TASK_VIEW_LABELS[id]}
              count={id === "inbox" || id === "today" ? counts[id] : undefined}
              current={view === id}
              onOpen={onOpen}
            />
          ))}
        </div>
      </SidebarSection>
    ),
    lists: (move) => (
      <SidebarSection
        move={move}
        title="Lists"
        expanded={sections.lists}
        onToggle={() => onToggleSection("lists")}
        actions={
          <IconButton
            icon={Plus}
            size="compact"
            aria-label="New list"
            title="New list"
            onClick={() => onDialog({ mode: "create" })}
          />
        }
      >
        <div ref={listsRef} className="task-sidebar__rows">
          {lists.map((list) => (
            <TaskSidebarRow
              key={list.id}
              view={`list:${list.id}`}
              icon={getTaskListIcon(list.icon)}
              label={list.name}
              color={list.color}
              count={counts.lists.get(list.id)}
              current={view === `list:${list.id}`}
              id={list.id}
              onOpen={onOpen}
              onStep={stepList}
              getMenu={getListMenu}
            />
          ))}
          {lists.length === 0 && (
            <button
              type="button"
              className="task-sidebar__note"
              data-region-item=""
              onClick={() => onDialog({ mode: "create" })}
            >
              Create a list
            </button>
          )}
        </div>
      </SidebarSection>
    ),
    tags: (move) =>
      counts.tags.length > 0 && (
        <SidebarSection
          move={move}
          title="Tags"
          expanded={sections.tags}
          onToggle={() => onToggleSection("tags")}
          actions={
            <IconButton
              icon={Search}
              size="compact"
              aria-label="Search tags"
              title="Search tags"
              onClick={() => run("tasks.searchTags")}
            />
          }
        >
          <div className="task-sidebar__rows">
            {counts.tags.map(({ tag, count }) => (
              <TaskSidebarRow
                key={tag.toLowerCase()}
                view={`tag:${tag}`}
                icon={Hash}
                label={tag}
                count={count}
                current={view.toLowerCase() === `tag:${tag}`.toLowerCase()}
                onOpen={onOpen}
                id={tag}
                getMenu={getTagMenu}
              />
            ))}
          </div>
        </SidebarSection>
      ),
  };

  return (
    <div ref={rootRef} className="app-sidebar" data-region-handler>
      <SidebarSections
        workspace="tasks"
        label="Task views"
        sections={sections}
        onToggleSection={onToggleSection}
        renderSection={(id, move) => renderSection[id as TaskSectionId](move)}
      />
      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>
    </div>
  );
});
