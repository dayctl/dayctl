import readline from "node:readline";
import { parseStageLine } from "./stage.mjs";

const interactive = () => Boolean(process.stdin.isTTY && process.stdout.isTTY);

const paint = (code, text) =>
  process.stdout.isTTY && !process.env.NO_COLOR ? `\x1b[${code}m${text}\x1b[0m` : text;

const fit = (text) => text.slice(0, Math.max(20, (process.stdout.columns ?? 80) - 1));

const MARKS = {
  RUN: ["RUN ", 36],
  PASS: ["PASS", 32],
  FAIL: ["FAIL", 31],
  BLOCKED: ["HOLD", 33],
  REMOTE: ["CI  ", 2],
  SKIP: ["SKIP", 2],
};

const stageRow = (name, status, seconds) => {
  const [label, color] = MARKS[status];
  const time = ["BLOCKED", "REMOTE", "SKIP"].includes(status) ? "" : `${seconds.toFixed(1)}s`;
  return `${paint(color, label)}  ${fit(`${name.padEnd(44)} ${time.padStart(7)}`)}`;
};

export function createViewModel() {
  return { stages: [], progress: "", failures: [], notes: [] };
}

export function applyLine(model, line, now = Date.now()) {
  const event = parseStageLine(line);
  if (event) {
    const known = model.stages.findLast((stage) => stage.name === event.name);
    const next = { name: event.name, status: event.status, seconds: event.seconds, started: now };
    if (known?.status === "RUN") Object.assign(known, next, { started: known.started });
    else model.stages.push(next);
    if (event.status !== "RUN") model.progress = "";
    return;
  }
  if (/^(Target commit|Reusing |Unsigned local|FLAKY|FAILED|\d+\/\d+ browser|Timed out)/.test(line))
    model.notes.push(line);
  const total = /^Running (\d+) tests?/.exec(line);
  if (total) model.total = Number(total[1]);
  const test = /^\s+[✓✘-]\s+(\d+) /.exec(line);
  if (test) model.progress = `${test[1]}/${model.total ?? "?"}`;
  if (/^\s+(✘|\d+\) )|Error:|^error/.test(line)) model.failures.push(line.trim());
}

export function renderRows(model, now = Date.now()) {
  return model.stages.map((stage) => {
    const running = stage.status === "RUN";
    const row = stageRow(
      stage.name,
      stage.status,
      running ? (now - stage.started) / 1000 : stage.seconds,
    );
    return running && model.progress ? `${row}  ${model.progress}` : row;
  });
}

export function createView({ profile, sha }) {
  if (!interactive()) return { line: (text) => console.log(text), note() {}, close() {} };
  const model = createViewModel();
  const header = `dayctl / ${profile}\n\ncommit    ${sha.slice(0, 7)}\nplatform  ${process.platform === "darwin" ? "macOS" : process.platform} ${process.arch}\n`;
  const draw = () => {
    const height = Math.max(5, (process.stdout.rows ?? 30) - 12);
    process.stdout.write(
      `\x1b[H\x1b[2J${header}\n${renderRows(model).slice(-height).join("\n")}\n\n${paint(2, "ctrl+c cancel")}\n`,
    );
  };
  const timer = setInterval(draw, 250);
  return {
    line: (text) => applyLine(model, text),
    note: (text) => model.notes.push(text),
    close() {
      clearInterval(timer);
      draw();
      for (const note of model.notes) console.log(note);
      for (const failure of model.failures.slice(0, 8)) console.log(fit(failure));
    },
  };
}

function keypress(handle) {
  readline.emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  return new Promise((resolve) => {
    const listener = (_input, key = {}) => {
      const value = key.ctrl && key.name === "c" ? null : handle(key);
      if (value === undefined) return;
      process.stdin.removeListener("keypress", listener);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      resolve(value);
    };
    process.stdin.on("keypress", listener);
  });
}

export async function chooseAction(items) {
  if (!interactive()) return null;
  let index = 0;
  const render = () => {
    const rows = items.map((item, position) =>
      position === index ? paint(1, `> ${item.label}`) : `  ${item.label}`,
    );
    process.stdout.write(
      `\x1b[H\x1b[2Jdayctl / test runner\n\n${rows.join("\n")}\n\n${paint(2, "↑↓ navigate   enter select   q quit")}\n`,
    );
  };
  render();
  return keypress((key) => {
    if (key.name === "q") return null;
    if (key.name === "return") return items[index].value;
    if (key.name === "up") index = (index - 1 + items.length) % items.length;
    else if (key.name === "down") index = (index + 1) % items.length;
    render();
    return undefined;
  });
}

export async function chooseFollowUp() {
  if (!interactive()) return null;
  console.log(`\n${paint(2, "r retry failed   l logs   o report   q quit")}`);
  const actions = { r: "retry", l: "logs", o: "open", q: null };
  return keypress((key) => actions[key.name]);
}
