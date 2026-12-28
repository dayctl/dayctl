export const MAX_LINES = 200;

function countLines(text) {
  return text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
}

const counts = new Map();

export const fileSizeProcessor = {
  meta: { name: "file-size" },
  preprocess(text, filename) {
    counts.set(filename, countLines(text));
    return [];
  },
  postprocess(_messages, filename) {
    const lines = counts.get(filename);

    counts.delete(filename);
    if (lines <= MAX_LINES) return [];

    return [
      {
        ruleId: "max-lines",
        severity: 2,
        line: MAX_LINES + 1,
        column: 1,
        message: `File has too many lines (${lines}). Maximum allowed is ${MAX_LINES}.`,
      },
    ];
  },
};
