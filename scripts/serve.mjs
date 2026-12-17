import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
import { promisify } from "node:util";
import { gzip } from "node:zlib";
const root = resolve("dist");
const types = {
  ".js": "text/javascript",
  ".mjs": "text/javascript",
  ".css": "text/css",
  ".html": "text/html",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".wasm": "application/wasm",
  ".json": "application/json",
  ".gz": "application/gzip",
  ".onnx": "application/octet-stream",
  ".txt": "text/plain; charset=utf-8",
};
let cachedPolicy = "";
let cachedMtime = -1;
async function getPolicy() {
  const { mtimeMs } = await stat("dist/_headers");
  if (mtimeMs !== cachedMtime) {
    cachedPolicy = (await readFile("dist/_headers", "utf8"))
      .split("Content-Security-Policy: ")[1]
      .split("\n")[0]
      .trim();
    cachedMtime = mtimeMs;
  }
  return cachedPolicy;
}
// Los recursos se comprimen una sola vez y se guardan en memoria.
const compressible = new Set([
  ".js",
  ".mjs",
  ".css",
  ".html",
  ".json",
  ".txt",
  ".ttf",
  ".wasm",
]);
const compress = promisify(gzip);
const zipped = new Map();
function getZipped(file, mtimeMs) {
  const known = zipped.get(file);
  if (known?.mtimeMs === mtimeMs) return known.bytes;
  const bytes = readFile(file).then((raw) => compress(raw));
  bytes.catch(() => zipped.delete(file));
  zipped.set(file, { mtimeMs, bytes });
  return bytes;
}
const host =
  process.env.HOST || (process.env.WEBSITE_SITE_NAME ? "0.0.0.0" : "127.0.0.1");
const port = Number(process.env.PORT || 4173);
createServer(async (req, res) => {
  try {
    let path = new URL(req.url, "http://localhost").pathname;
    if (path.startsWith("/pliego/")) path = path.slice("/pliego".length);
    if (path.endsWith("/")) path += "index.html";
    const file = resolve(root, "." + decodeURIComponent(path));
    if (!file.startsWith(root + sep)) throw Error();
    const [{ mtimeMs, size }, policy] = await Promise.all([
      stat(file),
      getPolicy(),
    ]);
    const canZip = compressible.has(extname(file));
    const zip = canZip && /\bgzip\b/.test(req.headers["accept-encoding"] ?? "");
    const etag = `W/"${size.toString(36)}-${Math.trunc(mtimeMs).toString(36)}"`;
    const headers = {
      // Vite pone un hash en el nombre de assets/: ese contenido nunca cambia.
      "Cache-Control": file.startsWith(resolve(root, "assets") + sep)
        ? "public, max-age=31536000, immutable"
        : "no-cache",
      ETag: etag,
      ...(canZip ? { Vary: "Accept-Encoding" } : {}),
      "Content-Security-Policy": policy,
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
      "Permissions-Policy":
        "camera=(), microphone=(), geolocation=(), payment=(), usb=()",
    };
    if (req.headers["if-none-match"] === etag) {
      res.writeHead(304, headers);
      res.end();
      return;
    }
    const bytes = await (zip ? getZipped(file, mtimeMs) : readFile(file));
    res.writeHead(200, {
      ...headers,
      "Content-Type": types[extname(file)] || "application/octet-stream",
      "Content-Length": bytes.length,
      ...(zip ? { "Content-Encoding": "gzip" } : {}),
    });
    res.end(bytes);
  } catch {
    res.writeHead(404);
    res.end();
  }
}).listen(port, host, () =>
  console.log(`Pliego disponible en http://${host}:${port}`),
);
