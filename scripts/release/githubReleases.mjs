import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { readFile } from "node:fs/promises";
import { Readable, Transform } from "node:stream";
import { pipeline } from "node:stream/promises";

export const MAX_ASSET_BYTES = 200 * 1024 * 1024;

export function githubReleases({ repository, token, apiUrl = "https://api.github.com" }) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(repository ?? "") || !token)
    throw new Error("Missing release repository or token.");
  const api = `${apiUrl.replace(/\/$/, "")}/repos/${repository}`;

  async function request(url, { method = "GET", accept, type, body } = {}) {
    const response = await fetch(url.startsWith("https://") ? url : `${api}${url}`, {
      method,
      body,
      headers: {
        authorization: `Bearer ${token}`,
        accept: accept ?? "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        ...(type ? { "content-type": type } : {}),
      },
      signal: AbortSignal.timeout(5 * 60_000),
    });
    if (!response.ok)
      throw new Error(`GitHub release request failed (${response.status}): ${method} ${url}`);
    return response;
  }

  const json = async (url, options) => (await request(url, options)).json();

  return {
    async findByTag(tag) {
      const matches = [];
      for (let page = 1; page <= 10; page += 1) {
        const releases = await json(`/releases?per_page=100&page=${page}`);
        matches.push(...releases.filter((release) => release.tag_name === tag));
        if (releases.length < 100) break;
      }
      if (matches.length > 1) throw new Error(`More than one release exists for ${tag}.`);
      return matches[0] ?? null;
    },
    get: (id) => json(`/releases/${id}`),
    async tagCommit(tag) {
      let { object } = await json(`/git/ref/tags/${encodeURIComponent(tag)}`);
      if (object.type === "tag") ({ object } = await json(`/git/tags/${object.sha}`));
      return object.sha;
    },
    createDraft: ({ tag, sha, body }) =>
      json("/releases", {
        method: "POST",
        type: "application/json",
        body: JSON.stringify({
          tag_name: tag,
          target_commitish: sha,
          name: `dayctl ${tag}`,
          body,
          draft: true,
          prerelease: false,
        }),
      }),
    updateBody: (id, body) =>
      json(`/releases/${id}`, {
        method: "PATCH",
        type: "application/json",
        body: JSON.stringify({ body }),
      }),
    publish: (id) =>
      json(`/releases/${id}`, {
        method: "PATCH",
        type: "application/json",
        body: JSON.stringify({ draft: false, make_latest: "true" }),
      }),
    deleteAsset: (id) => request(`/releases/assets/${id}`, { method: "DELETE" }),
    async upload(release, name, file) {
      const base = release.upload_url.replace(/\{.*$/, "");
      return json(`${base}?name=${encodeURIComponent(name)}`, {
        method: "POST",
        type: "application/octet-stream",
        body: await readFile(file),
      });
    },
    async download(asset, destination) {
      if (asset.size > MAX_ASSET_BYTES)
        throw new Error("Release asset exceeds safe verification size.");
      const response = await request(`/releases/assets/${asset.id}`, {
        accept: "application/octet-stream",
      });
      if (!response.body) throw new Error("Release asset download had no body.");
      const hash = createHash("sha256");
      let bytes = 0;
      const meter = new Transform({
        transform(chunk, encoding, callback) {
          bytes += chunk.length;
          hash.update(chunk);
          callback(
            bytes > asset.size ? new Error("Release asset exceeds published size.") : null,
            chunk,
          );
        },
      });
      await pipeline(
        Readable.fromWeb(response.body),
        meter,
        createWriteStream(destination, { flags: "wx" }),
      );
      if (bytes !== asset.size) throw new Error("Release asset size does not match metadata.");
      const digest = hash.digest("hex");
      if (`sha256:${digest}` !== asset.digest)
        throw new Error(`Release asset digest mismatch: ${asset.name}`);
      return { size: bytes, sha256: digest };
    },
  };
}
