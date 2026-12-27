export interface CommandWord {
  text: string;
  start: number;
}

export function splitCommandWords(line: string): { words: CommandWord[]; open: boolean } {
  const words: CommandWord[] = [];
  let current: CommandWord | null = null;
  let quoted = false;

  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];

    if (character === '"') {
      quoted = !quoted;
      current ??= { text: "", start: index };
    } else if (/\s/.test(character) && !quoted) {
      if (current) words.push(current);
      current = null;
    } else {
      current ??= { text: "", start: index };
      current.text += character;
    }
  }

  if (current) words.push(current);

  return { words, open: quoted };
}

export function quoteCommandWord(text: string): string {
  return /\s/.test(text) ? `"${text}"` : text;
}
