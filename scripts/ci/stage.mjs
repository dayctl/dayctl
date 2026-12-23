import { isCancelled } from "./process.mjs";

export async function stage(name, action, print = console.log) {
  if (isCancelled()) throw new Error("Cancelled.");
  const started = Date.now();
  const elapsed = () => ((Date.now() - started) / 1000).toFixed(1);
  print(`[RUN] ${name}`);
  try {
    const result = await action();
    print(`[PASS] ${name} (${elapsed()}s)`);
    return result;
  } catch (error) {
    print(`[FAIL] ${name} (${elapsed()}s)`);
    throw error;
  }
}

export function parseStageLine(line) {
  const match = /^\[(RUN|PASS|FAIL|BLOCKED|REMOTE|SKIP)\] (.+?)(?: \((\d+(?:\.\d+)?)s\))?$/.exec(
    line,
  );
  return match && { status: match[1], name: match[2], seconds: Number(match[3] ?? 0) };
}
