const fs = require("node:fs"),
  os = require("node:os"),
  path = require("node:path");
const { createHash } = require("node:crypto");
const { pipeline } = require("node:stream/promises");
const repo = "vijaypenmetsa2/Maestro";
const installer = "Maestro-Windows-x64.exe";
const headers = {
  "User-Agent": "Maestro-Windows",
  Accept: "application/vnd.github+json",
};
async function latest(version, request = fetch) {
  const res = await request(
    "https://api.github.com/repos/" + repo + "/releases/latest",
    {
      headers,
      credentials: "omit",
      redirect: "error",
      signal: AbortSignal.timeout(15000),
    },
  );
  if (!res.ok)
    throw Error(
      "Update check failed (HTTP " + res.status + "). Try again later.",
    );
  const r = await res.json(),
    tag = r.tag_name;
  if (r.draft || r.prerelease || !/^v\d+\.\d+\.\d+$/.test(tag)) return null;
  if (tag.slice(1).localeCompare(version, "en", { numeric: true }) <= 0)
    return null;
  const asset = r.assets?.find(
    (a) => a.name === installer && a.state === "uploaded",
  );
  if (
    !/^sha256:[a-f0-9]{64}$/.test(asset?.digest) ||
    !Number.isSafeInteger(asset.size) ||
    asset.size < 1 ||
    asset.size > 512 * 1024 * 1024
  )
    throw Error("The release has no verifiable Windows installer.");
  return { tag, digest: asset.digest, size: asset.size };
}
async function download(release, progress = () => {}, request = fetch) {
  const { tag, digest, size } = release;
  const url =
    "https://github.com/" +
    repo +
    "/releases/download/" +
    tag +
    "/" +
    installer;
  const signal = AbortSignal.timeout(300000);
  let target = new URL(url),
    response;
  for (let i = 0; i < 5; i++) {
    if (
      target.protocol !== "https:" ||
      ![
        "github.com",
        "release-assets.githubusercontent.com",
        "objects.githubusercontent.com",
      ].includes(target.host) ||
      target.username ||
      target.password
    )
      throw Error("Unexpected update server");
    response = await request(target, {
      headers: { "User-Agent": headers["User-Agent"] },
      credentials: "omit",
      redirect: "manual",
      signal,
    });
    if (response.status === 200) break;
    await response.body?.cancel();
    const location = response.headers.get("location");
    if (![301, 302, 303, 307, 308].includes(response.status) || !location)
      throw Error("Download failed (HTTP " + response.status + ")");
    target = new URL(location, target);
  }
  if (response.status !== 200 || !response.body)
    throw Error("Download unavailable");
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "MaestroUpdate-"));
  const file = path.join(folder, installer),
    part = file + ".part";
  const hash = createHash("sha256");
  let bytes = 0,
    last = 0;
  try {
    await pipeline(
      response.body,
      async function* (chunks) {
        for await (const chunk of chunks) {
          bytes += chunk.length;
          if (bytes > size) throw Error("Unexpected update size");
          hash.update(chunk);
          const percent = Math.floor((100 * bytes) / size);
          if (percent !== last) progress((last = percent));
          yield chunk;
        }
      },
      fs.createWriteStream(part, { flags: "wx" }),
      { signal },
    );
    if (bytes !== size || "sha256:" + hash.digest("hex") !== digest)
      throw Error("Installer verification failed. Nothing was launched.");
    fs.renameSync(part, file);
    return file;
  } catch (error) {
    fs.rmSync(part, { force: true });
    fs.rmdirSync(folder);
    throw error;
  }
}
module.exports = { latest, download, repo };
