const LIMIT = 2000;
const NESTING_LIMIT = 50;

const CONTAINERS = /^(?:[ \t]*(?:>|(?:[-*+]|\d{1,9}[.)])(?=[ \t]|$)))+/;
const CONTAINER = />|[-*+]|\d+[.)]/g;
const BLOCK_START = /\n(?=[ \t]*(?:\n|(?:[-*+]|1[.)]|#{1,6})[ \t]+\S))/;
const DELIMITER = /[*_<[]/g;

function count(text: string, pattern: RegExp): number {
  return text.match(pattern)?.length ?? 0;
}

export function isSlowMarkdown(text: string): boolean {
  const lines = text.split(/\r\n?|\n/);
  const nesting = lines.map((line) => count(CONTAINERS.exec(line)?.[0] ?? "", CONTAINER));

  return (
    lines.length > LIMIT ||
    nesting.some((depth) => depth > NESTING_LIMIT) ||
    nesting.reduce((total, depth) => total + depth, 0) > LIMIT ||
    lines
      .join("\n")
      .split(BLOCK_START)
      .some((block) => count(block, DELIMITER) > LIMIT)
  );
}
