const LINK = /https:\/\/[^\s<>"'`]+/gi;
const TRAILING = /[.,;:!?]+$/;

interface TextPart {
  text: string;
  url?: string;
}

function trimLink(link: string): string {
  const trimmed = link.replace(TRAILING, "");

  return trimmed.endsWith(")") && !trimmed.includes("(") ? trimmed.slice(0, -1) : trimmed;
}

export function splitLinks(text: string): TextPart[] {
  const parts: TextPart[] = [];
  let end = 0;

  for (const match of text.matchAll(LINK)) {
    const url = trimLink(match[0]);
    if (!URL.canParse(url)) continue;

    if (match.index > end) parts.push({ text: text.slice(end, match.index) });
    parts.push({ text: url, url });
    end = match.index + url.length;
  }
  if (end < text.length) parts.push({ text: text.slice(end) });

  return parts;
}
