import { access, readdir, readFile } from "node:fs/promises";
import path from "node:path";

const LINK = /!?\[[^\]]*\]\(([^)]+)\)/g;
const HEADING = /^#{1,6}\s+(.*)$/gm;

const slugify = (title) =>
  title
    .replace(/[^\w\- ]/g, "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-");

function headingSlugs(text) {
  const slugs = new Set();
  for (const match of text.matchAll(HEADING)) slugs.add(slugify(match[1].trim()));
  return slugs;
}

async function exists(file) {
  return access(file).then(
    () => true,
    () => false,
  );
}

async function markdownFiles(root) {
  const topLevel = await readdir(root, { withFileTypes: true });
  const docs = await readdir(path.join(root, "docs"), { withFileTypes: true }).catch(() => []);
  return [
    ...topLevel
      .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
      .map((entry) => path.join(root, entry.name)),
    ...docs
      .filter((entry) => entry.isFile() && entry.name.endsWith(".md"))
      .map((entry) => path.join(root, "docs", entry.name)),
  ];
}

/**
 * Checks every relative link and image reference in the repository's root and docs/ Markdown
 * files: the target file exists, and any #anchor resolves to a real heading in it (or in the
 * same file, for a same-page anchor). Markdown formatting itself is already covered by
 * `pnpm format:check` (Prettier formats Markdown too); this is the link/anchor/image check that
 * Prettier does not do. Returns a list of problem strings; empty means clean.
 */
export async function checkDocumentationLinks(root) {
  const files = await markdownFiles(root);
  const headingCache = new Map();
  const headingsOf = async (file) => {
    if (!headingCache.has(file)) {
      const text = await readFile(file, "utf8").catch(() => null);
      headingCache.set(file, text === null ? null : headingSlugs(text));
    }
    return headingCache.get(file);
  };

  const problems = [];
  for (const file of files) {
    const text = await readFile(file, "utf8");
    const relative = path.relative(root, file);
    for (const match of text.matchAll(LINK)) {
      const link = match[1].trim();
      if (/^(https?:|mailto:)/.test(link)) continue;
      const [pathPart, anchor] = link.split("#");
      const target = pathPart ? path.resolve(path.dirname(file), pathPart) : file;
      if (pathPart && !(await exists(target))) {
        problems.push(`${relative}: ${link} -> file not found`);
        continue;
      }
      if (anchor) {
        const slugs = await headingsOf(target);
        if (!slugs || !slugs.has(anchor))
          problems.push(`${relative}: ${link} -> anchor "${anchor}" not found`);
      }
    }
  }
  return problems;
}
