import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { resolve, extname, sep } from "node:path";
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
createServer(async (req, res) => {
  try {
    let path = new URL(req.url, "http://localhost").pathname;
    if (path.startsWith("/pliego/")) path = path.slice("/pliego".length);
    if (path.endsWith("/")) path += "index.html";
    const file = resolve(root, "." + decodeURIComponent(path));
    if (!file.startsWith(root + sep)) throw Error();
    const [bytes, policy] = await Promise.all([readFile(file), getPolicy()]);
    res.writeHead(200, {
      "Content-Type": types[extname(file)] || "application/octet-stream",
      "Content-Security-Policy": policy,
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    });
    res.end(bytes);
  } catch {
    res.writeHead(404);
    res.end();
  }
}).listen(Number(process.env.PORT || 4173), "127.0.0.1", () =>
  console.log(
    "Pliego disponible en http://127.0.0.1:" + (process.env.PORT || 4173),
  ),
);
