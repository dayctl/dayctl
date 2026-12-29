import { DatabaseSync } from "node:sqlite";
import { randomUUID } from "node:crypto";
import { seedTasks } from "./seedTasks.mjs";

const [path, reminderLead = "12"] = process.argv.slice(2);
if (!/app\.dayctl\.calendar\.[a-z]*demo\//.test(path ?? ""))
  throw new Error("Refusing to seed a non-demo database.");

const db = new DatabaseSync(path);
const stamp = new Date().toISOString();
const monday = new Date();
monday.setHours(0, 0, 0, 0);
monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
const at = (offset, time = "00:00") => {
  const day = new Date(monday);
  day.setDate(day.getDate() + offset);
  const [hours, minutes] = time.split(":").map(Number);
  day.setHours(hours, minutes);
  return day;
};
const date = (offset) => at(offset, "12:00").toISOString().slice(0, 10);

db.exec("delete from event_reminders; delete from reminder_deliveries; delete from events");
for (const [id, name, color] of [
  ["local-personal", "Personal", "#10b981"],
  ["local-work", "Work", "#3b82f6"],
  ["local-projects", "Projects", "#8b5cf6"],
]) {
  db.prepare(
    "insert into calendars(id,source,name,color,access_level,is_default,created_at,updated_at) values(?,'local',?,?,'owner',0,?,?) on conflict(id) do update set name=excluded.name,color=excluded.color",
  ).run(id, name, color, stamp, stamp);
}

const timed = db.prepare(
  "insert into events(id,calendar_id,title,all_day,starts_at,ends_at,created_at,updated_at) values(?,?,?,0,?,?,?,?)",
);
const add = (calendar, title, start, end) => {
  const id = randomUUID();
  timed.run(id, `local-${calendar}`, title, start.toISOString(), end.toISOString(), stamp, stamp);
  return id;
};
const week = [
  [
    "work Standup 09:00 09:30",
    "projects Deep_work 10:00 12:00",
    "personal Lunch_with_Nora 13:00 14:00",
    "work Design_review 15:00 16:00",
    "personal Bouldering 18:00 19:30",
  ],
  [
    "work Standup 09:00 09:30",
    "work Roadmap_planning 10:00 11:30",
    "projects Release_notes 13:00 14:30",
    "work 1:1_with_Alex 16:00 16:45",
    "personal Cooking_class 19:00 20:30",
  ],
  [
    "personal Morning_run 07:30 08:30",
    "projects Month_view_prototype 10:00 12:00",
    "personal Coffee_with_Maya 12:30 13:30",
    "work User_interview 14:00 15:00",
    "work Code_review 15:30 16:30",
  ],
  [
    "work Standup 09:00 09:30",
    "projects Shortcuts_pass 09:45 11:45",
    "work Retrospective 14:00 15:00",
    "personal Pick_up_cake 17:00 17:30",
  ],
  [
    "personal Slow_breakfast 09:30 10:30",
    "personal Walk_by_the_river 13:00 15:00",
    "projects Sketch_the_year 16:00 17:30",
  ],
  [
    "personal Farmers_market 09:30 11:00",
    "projects Plotter_side_project 13:00 16:00",
    "personal Board_games 18:00 19:30",
  ],
  [
    "personal Long_run 09:00 10:30",
    "personal Call_parents 12:00 13:00",
    "work Week_preview 17:00 18:00",
  ],
];
for (let offset = -35; offset < 42; offset += 1) {
  const day = week[((offset % 7) + 7) % 7];
  const current = offset >= 0 && offset < 7;
  day.forEach((entry, index) => {
    if (!current && (index + offset * 3) % 3 !== 0) return;
    const [calendar, title, from, to] = entry.split(" ");
    add(calendar, title.replaceAll("_", " "), at(offset, from), at(offset, to));
  });
}
const allDay = db.prepare(
  "insert into events(id,calendar_id,title,all_day,start_date,end_date,created_at,updated_at) values(?,?,?,1,?,?,?,?)",
);
for (const [calendar, title, from, days] of [
  ["work", "Focus week", 0, 3],
  ["personal", "Cabin weekend", 5, 2],
  ["personal", "Winter market", -9, 2],
  ["work", "Release freeze", 9, 3],
]) {
  allDay.run(randomUUID(), `local-${calendar}`, title, date(from), date(from + days), stamp, stamp);
}

const start = new Date(Math.ceil(Date.now() / 60_000) * 60_000 + Number(reminderLead) * 60_000);
const reminded = add(
  "personal",
  "Night train to Vienna",
  start,
  new Date(start.getTime() + 3_600_000),
);
db.prepare("insert into event_reminders(owner,minutes) values(?,'[10]')").run(reminded);
await seedTasks(db);
db.prepare(
  "delete from events where all_day = 0 and id <> ? and exists (select 1 from task_time_blocks where starts_at < events.ends_at and ends_at > events.starts_at)",
).run(reminded);
db.close();
