import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";

const BLOCK = 512;
export const ARCHIVE_LIMITS = Object.freeze({ bytes: 300 * 1024 * 1024, entries: 2000 });

const text = (bytes) => {
  const end = bytes.indexOf(0);
  return bytes.toString("utf8", 0, end < 0 ? bytes.length : end);
};

function octal(bytes) {
  const value = text(bytes).trim();
  if (!/^[0-7]+$/.test(value)) throw new Error("Updater archive has a malformed header.");
  return Number.parseInt(value, 8);
}

function assertChecksum(header) {
  let sum = 0;
  for (let index = 0; index < BLOCK; index += 1)
    sum += index >= 148 && index < 156 ? 32 : header[index];
  if (sum !== octal(header.subarray(148, 156)))
    throw new Error("Updater archive has a corrupt header.");
}

function paxPath(data) {
  let result;
  for (const record of data.toString("utf8").split("\n").filter(Boolean)) {
    const match = /^\d+ ([^=]+)=(.*)$/.exec(record);
    if (!match || match[1] === "linkpath" || match[1] === "size")
      throw new Error("Updater archive has unsupported extended metadata.");
    if (match[1] === "path") result = match[2];
  }
  return result;
}

function safePath(name, root) {
  const value = name.replace(/^\.\//, "").replace(/\/$/, "");
  const segments = value.split("/");
  if (
    segments[0] !== root ||
    value.includes("\\") ||
    segments.some((segment) => !segment || segment === "." || segment === "..")
  )
    throw new Error("Updater archive contains an unsafe path.");
  return value;
}

export function readTarGz(archive, { root = "dayctl.app", limits = ARCHIVE_LIMITS } = {}) {
  const tar = gunzipSync(archive, { maxOutputLength: limits.bytes });
  const entries = [];
  const seen = new Set();
  let longName;
  let offset = 0;

  while (offset + BLOCK <= tar.length) {
    const header = tar.subarray(offset, offset + BLOCK);
    if (header.every((byte) => byte === 0)) break;
    assertChecksum(header);
    const size = octal(header.subarray(124, 136));
    const start = offset + BLOCK;
    if (start + size > tar.length) throw new Error("Updater archive is truncated.");
    const data = tar.subarray(start, start + size);
    offset = start + Math.ceil(size / BLOCK) * BLOCK;
    const type = String.fromCharCode(header[156] || 48);

    if (type === "L" || type === "x") {
      longName = type === "L" ? text(data) : (paxPath(data) ?? longName);
      continue;
    }
    if (type !== "0" && type !== "5")
      throw new Error("Updater archive contains a link or special file.");

    const ustar = header.toString("latin1", 257, 263) === "ustar\0";
    const prefix = ustar ? text(header.subarray(345, 500)) : "";
    const short = text(header.subarray(0, 100));
    const name = safePath(longName ?? (prefix ? `${prefix}/${short}` : short), root);
    longName = undefined;
    if (seen.has(name.toLowerCase()))
      throw new Error("Updater archive contains duplicate members.");
    seen.add(name.toLowerCase());
    if (seen.size > limits.entries) throw new Error("Updater archive has too many members.");
    entries.push({
      path: name,
      directory: type === "5",
      executable: Boolean(octal(header.subarray(100, 108)) & 0o111),
      data,
    });
  }

  if (!entries.length) throw new Error("Updater archive is empty.");
  if (tar.subarray(offset).some((byte) => byte !== 0))
    throw new Error("Updater archive has data after its end marker.");
  return entries;
}

export async function writeEntries(entries, directory) {
  for (const entry of entries) {
    const target = path.join(directory, entry.path);
    await mkdir(entry.directory ? target : path.dirname(target), { recursive: true });
    if (!entry.directory)
      await writeFile(target, entry.data, { flag: "wx", mode: entry.executable ? 0o755 : 0o644 });
  }
}
