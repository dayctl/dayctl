import { createHash, createPublicKey, verify } from "node:crypto";

const spkiPrefix = Buffer.from("302a300506032b6570032100", "hex");
const decode = (text) => Buffer.from(text.trim(), "base64");

export function verifyUpdaterSignature({ archive, signature, publicKey }) {
  const [, keyLine] = decode(publicKey).toString("utf8").split("\n");
  const [, signatureLine, comment, globalLine] = decode(signature).toString("utf8").split("\n");
  const key = decode(keyLine ?? "");
  const body = decode(signatureLine ?? "");
  const global = decode(globalLine ?? "");
  if (
    key.length !== 42 ||
    body.length !== 74 ||
    global.length !== 64 ||
    !comment?.startsWith("trusted comment: ") ||
    key.toString("latin1", 0, 2) !== "Ed" ||
    !key.subarray(2, 10).equals(body.subarray(2, 10))
  )
    throw new Error("Updater signature is malformed or was made with a different key.");
  const algorithm = body.toString("latin1", 0, 2);
  if (algorithm !== "ED" && algorithm !== "Ed")
    throw new Error("Unsupported updater signature algorithm.");
  const publicObject = createPublicKey({
    key: Buffer.concat([spkiPrefix, key.subarray(10)]),
    format: "der",
    type: "spki",
  });
  const message =
    algorithm === "ED" ? createHash("blake2b512").update(archive).digest() : Buffer.from(archive);
  const trusted = Buffer.from(comment.slice("trusted comment: ".length));
  if (
    !verify(null, message, publicObject, body.subarray(10)) ||
    !verify(null, Buffer.concat([body.subarray(10), trusted]), publicObject, global)
  )
    throw new Error("Updater archive signature does not verify against the embedded public key.");
}
