import { LICENSE_RESOURCE_FILES } from "../licenses/resources.mjs";
import { assertMacOSArchitectures } from "../ci/artifacts.mjs";
import { readTarGz } from "./tarArchive.mjs";

const FAT_MAGIC = 0xcafebabe;
const THIN_MAGIC = 0xfeedfacf;
const CPU_TYPES = new Map([
  [0x0100000c, "arm64"],
  [0x01000007, "x86_64"],
]);

function architectures(binary) {
  if (binary.length < 8) return [];
  if (binary.readUInt32LE(0) === THIN_MAGIC) return [CPU_TYPES.get(binary.readUInt32LE(4))];
  if (binary.readUInt32BE(0) !== FAT_MAGIC) return [];
  const count = Math.min(binary.readUInt32BE(4), 4);
  return Array.from({ length: count }, (_, index) =>
    CPU_TYPES.get(binary.readUInt32BE(8 + index * 20)),
  );
}

const plistValue = (plist, key) =>
  new RegExp(`<key>${key}</key>\\s*<string>([^<]*)</string>`).exec(plist)?.[1];

// Reads the archive as data, so a runner that holds the signing key never executes its content.
export function inspectArchive(bytes, version, expected) {
  const files = new Map(readTarGz(bytes).map((entry) => [entry.path, entry]));
  const content = (name) => files.get(`dayctl.app/Contents/${name}`)?.data ?? Buffer.alloc(0);
  const plist = content("Info.plist").toString("utf8");
  if (
    plistValue(plist, "CFBundleIdentifier") !== "app.dayctl.calendar" ||
    plistValue(plist, "CFBundleShortVersionString") !== version ||
    plistValue(plist, "CFBundleExecutable") !== "dayctl"
  )
    throw new Error("Application identifier or version metadata mismatch.");
  const executables = [...files].filter(
    ([path, entry]) => path.startsWith("dayctl.app/Contents/MacOS/") && entry.data?.length,
  );
  if (executables.length !== 1) throw new Error("Application executable is missing or ambiguous.");
  assertMacOSArchitectures(architectures(content("MacOS/dayctl")).join(" "), expected);
  if (!LICENSE_RESOURCE_FILES.every((name) => content(`Resources/licenses/${name}`).length))
    throw new Error("Bundled license resources are incomplete.");
}
