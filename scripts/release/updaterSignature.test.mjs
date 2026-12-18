import { createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifyUpdaterSignature } from "./updaterSignature.mjs";

const archive = Buffer.from("updater archive bytes");
const trustedComment = "timestamp:1\tfile:dayctl.app.tar.gz";

function minisign(content, { algorithm = "ED", keyId = randomBytes(8) } = {}) {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const raw = publicKey.export({ format: "der", type: "spki" }).subarray(-32);
  const message = algorithm === "ED" ? createHash("blake2b512").update(content).digest() : content;
  const body = sign(null, message, privateKey);
  const global = sign(null, Buffer.concat([body, Buffer.from(trustedComment)]), privateKey);
  const text = (lines) => Buffer.from(lines.join("\n")).toString("base64");
  return {
    publicKey: text([
      "untrusted comment: minisign public key",
      Buffer.concat([Buffer.from("Ed"), keyId, raw]).toString("base64"),
    ]),
    signature: text([
      "untrusted comment: signature",
      Buffer.concat([Buffer.from(algorithm), keyId, body]).toString("base64"),
      `trusted comment: ${trustedComment}`,
      global.toString("base64"),
      "",
    ]),
  };
}

describe("updater signature", () => {
  it("accepts prehashed and legacy signatures from the embedded key", () => {
    for (const algorithm of ["ED", "Ed"])
      expect(() =>
        verifyUpdaterSignature({ archive, ...minisign(archive, { algorithm }) }),
      ).not.toThrow();
  });

  it("rejects a modified archive", () => {
    expect(() =>
      verifyUpdaterSignature({ archive: Buffer.from("tampered"), ...minisign(archive) }),
    ).toThrow("does not verify");
  });

  it("rejects a signature from another key or with a different key id", () => {
    const other = minisign(archive);
    expect(() =>
      verifyUpdaterSignature({
        archive,
        publicKey: minisign(archive).publicKey,
        signature: other.signature,
      }),
    ).toThrow();
  });

  it("rejects malformed and truncated signatures", () => {
    const valid = minisign(archive);
    for (const signature of ["", "AAAA", Buffer.from("a\nb\n").toString("base64")])
      expect(() =>
        verifyUpdaterSignature({ archive, publicKey: valid.publicKey, signature }),
      ).toThrow();
  });

  it("rejects a modified trusted comment", () => {
    const valid = minisign(archive);
    const signature = Buffer.from(valid.signature, "base64")
      .toString("utf8")
      .replace(trustedComment, "timestamp:2\tfile:tampered.tar.gz");

    expect(() =>
      verifyUpdaterSignature({
        archive,
        publicKey: valid.publicKey,
        signature: Buffer.from(signature).toString("base64"),
      }),
    ).toThrow("does not verify");
  });
});
