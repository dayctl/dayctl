import { generateKeyPairSync, createHash, sign } from "node:crypto";
import { gzipSync } from "node:zlib";

export function tarHeader(name, { size = 0, type = "0", mode = 0o644, link = "" } = {}) {
  const header = Buffer.alloc(512);
  const octal = (value, length) => value.toString(8).padStart(length - 1, "0");
  header.write(name, 0, 100);
  header.write(octal(mode, 8), 100);
  header.write(octal(0, 8), 108);
  header.write(octal(0, 8), 116);
  header.write(octal(size, 12), 124);
  header.write(octal(0, 12), 136);
  header.write("        ", 148);
  header.write(type, 156);
  header.write(link, 157, 100);
  header.write("ustar\u000000", 257);
  const sum = header.reduce((total, byte) => total + byte, 0);
  header.write(`${octal(sum, 7)}\u0000`, 148);
  return header;
}

export function tarGz(members, trailer = Buffer.alloc(1024)) {
  const blocks = members.flatMap(([name, content = "", options = {}]) => {
    const data = Buffer.from(content);
    const padding = Buffer.alloc((512 - (data.length % 512)) % 512);
    return [tarHeader(name, { ...options, size: data.length }), data, padding];
  });
  return gzipSync(Buffer.concat([...blocks, trailer]));
}

export function updaterKey() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const id = Buffer.from("01020304", "hex");
  const keyId = Buffer.concat([id, id]);
  const raw = publicKey.export({ format: "der", type: "spki" }).subarray(-32);
  const encode = (lines) => Buffer.from(lines.join("\n")).toString("base64");
  return {
    publicKey: encode([
      "untrusted comment: key",
      Buffer.concat([Buffer.from("Ed"), keyId, raw]).toString("base64"),
      "",
    ]),
    sign(archive) {
      const signature = sign(null, createHash("blake2b512").update(archive).digest(), privateKey);
      const trusted = "timestamp:1\tfile:fixture";
      const global = sign(null, Buffer.concat([signature, Buffer.from(trusted)]), privateKey);
      return encode([
        "untrusted comment: signature",
        Buffer.concat([Buffer.from("ED"), keyId, signature]).toString("base64"),
        `trusted comment: ${trusted}`,
        global.toString("base64"),
        "",
      ]);
    },
  };
}
