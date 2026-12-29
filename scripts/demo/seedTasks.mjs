import { runnerImport } from "vite";

export async function seedTasks(db) {
  const { module } = await runnerImport(
    new URL("../../src/app/demo/demoTasks.ts", import.meta.url).pathname,
    { configFile: false },
  );
  const { lists, tasks, blocks } = module.buildDemoTasks(new Date());

  db.exec("delete from task_time_blocks; delete from tasks; delete from task_lists");

  const list = db.prepare("insert into task_lists(id,name,color,icon,position) values(?,?,?,?,?)");
  for (const { id, name, color, icon, position } of lists)
    list.run(id, name, color, icon, position);

  const task = db.prepare(
    "insert into tasks(id,list_id,parent_id,title,notes,priority,due_date,scheduled_date,someday,estimate_minutes,position,completed_at,created_at,updated_at) values(?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
  );
  const tag = db.prepare("insert into task_tags(task_id,tag) values(?,?)");
  for (const entry of tasks) {
    task.run(
      entry.id,
      entry.listId,
      entry.parentId,
      entry.title,
      entry.notes,
      entry.priority,
      entry.dueDate,
      entry.scheduledDate,
      Number(entry.someday),
      entry.estimateMinutes,
      entry.position,
      entry.completedAt,
      entry.createdAt,
      entry.updatedAt,
    );
    for (const name of entry.tags) tag.run(entry.id, name);
  }

  const block = db.prepare(
    "insert into task_time_blocks(id,task_id,starts_at,ends_at) values(?,?,?,?)",
  );
  for (const { id, taskId, startsAt, endsAt } of blocks) block.run(id, taskId, startsAt, endsAt);
}
