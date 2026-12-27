import { stdin, stdout } from "node:process";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

export async function ask(question, { hidden = false, input = stdin } = {}) {
  const silent = new Writable({ write: (chunk, encoding, done) => done() });
  if (hidden) stdout.write(question);
  const prompt = createInterface({
    input,
    output: hidden ? silent : stdout,
    terminal: input.isTTY,
    historySize: 0,
  });
  const cancelled = new Promise((resolve, reject) => {
    const cancel = () => reject(new Error("Cancelled."));
    prompt.once("SIGINT", cancel);
    prompt.once("close", cancel);
  });
  try {
    return await Promise.race([prompt.question(hidden ? "" : question), cancelled]);
  } finally {
    prompt.close();
    if (hidden) stdout.write("\n");
  }
}

export const confirm = async (question) => /^y(es)?$/i.test((await ask(question)).trim());
