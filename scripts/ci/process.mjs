import { spawn } from "node:child_process";

const TERMINATION_GRACE_MS = 10_000;

let sink = null;
let cancelled = false;

export const isCancelled = () => cancelled;

export function cancelExecution() {
  cancelled = true;
}

export function captureOutput(next) {
  const previous = sink;
  sink = next;
  return previous;
}

function lineSplitter(emit) {
  let rest = "";
  return {
    push(chunk) {
      const lines = (rest + chunk).split("\n");
      rest = lines.pop();
      lines.forEach(emit);
    },
    flush() {
      if (rest) emit(rest);
      rest = "";
    },
  };
}

export function run(command, args, { cwd, env = process.env, inherit = true, timeout } = {}) {
  return new Promise((resolve, reject) => {
    const captured = inherit && sink;
    const child = spawn(command, args, {
      cwd,
      env,
      detached: Boolean(captured),
      stdio: captured
        ? ["ignore", "pipe", "pipe"]
        : inherit
          ? "inherit"
          : ["ignore", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    const kill = (signal) => {
      try {
        if (captured) process.kill(-child.pid, signal);
        else child.kill(signal);
      } catch (error) {
        if (error.code !== "ESRCH") throw error;
      }
    };
    const signals = ["SIGINT", "SIGTERM", "SIGHUP"].map((signal) => [signal, () => kill(signal)]);
    signals.forEach(([signal, handler]) => process.once(signal, handler));
    let timedOut = false;
    let escalation;
    const timer =
      timeout &&
      setTimeout(() => {
        timedOut = true;
        kill("SIGTERM");
        escalation = setTimeout(() => kill("SIGKILL"), TERMINATION_GRACE_MS);
      }, timeout);
    const splitters = [];
    for (const stream of [child.stdout, child.stderr]) {
      if (!stream) continue;
      stream.setEncoding("utf8");
      if (captured) {
        const splitter = lineSplitter(captured);
        splitters.push(splitter);
        stream.on("data", (value) => splitter.push(value));
      } else {
        const isError = stream === child.stderr;
        stream.on("data", (value) => (isError ? (stderr += value) : (stdout += value)));
      }
    }
    const settle = () => {
      clearTimeout(timer);
      clearTimeout(escalation);
      signals.forEach(([signal, handler]) => process.removeListener(signal, handler));
    };
    child.once("error", (error) => {
      settle();
      reject(error);
    });
    child.once("close", (code, signal) => {
      settle();
      splitters.forEach((splitter) => splitter.flush());
      if (timedOut && captured)
        captured(`Timed out after ${timeout}ms: ${command} ${args.join(" ")}`);
      resolve({ code: timedOut ? 124 : (code ?? 1), signal, stdout, stderr });
    });
  });
}
