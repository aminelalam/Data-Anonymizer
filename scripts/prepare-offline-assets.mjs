import { copyFile, mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { join } from "node:path";

async function copyIfExists(src, dst) {
  if (!existsSync(src)) throw new Error("Archivo fuente ausente: " + src);
  await copyFile(src, dst);
}

async function ensureDir(dir) {
  await mkdir(dir, { recursive: true });
}

async function main() {
  const ocrDir = "public/ocr";
  const ortDir = "public/ort";
  const nerDir = "public/ner";
  await Promise.all([ensureDir(ocrDir), ensureDir(ortDir), ensureDir(nerDir)]);

  // 1. Tesseract.js worker + core WASM + spa/eng traineddata (100% offline)
  await copyIfExists(
    "node_modules/tesseract.js/dist/worker.min.js",
    join(ocrDir, "worker.min.js"),
  );
  const coreFiles = [
    "tesseract-core-lstm.wasm.js",
    "tesseract-core-lstm.wasm",
    "tesseract-core-simd-lstm.wasm.js",
    "tesseract-core-simd-lstm.wasm",
    "tesseract-core-relaxedsimd-lstm.wasm.js",
    "tesseract-core-relaxedsimd-lstm.wasm",
    "tesseract-core.wasm.js",
    "tesseract-core.wasm",
    "tesseract-core-simd.wasm.js",
    "tesseract-core-simd.wasm",
  ];
  for (const f of coreFiles) {
    const src = join("node_modules/tesseract.js-core", f);
    if (existsSync(src)) await copyFile(src, join(ocrDir, f));
  }
  await copyIfExists(
    "node_modules/@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz",
    join(ocrDir, "spa.traineddata.gz"),
  );
  await copyIfExists(
    "node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz",
    join(ocrDir, "eng.traineddata.gz"),
  );

  // 2. ONNX Runtime Web WASM assets (100% offline)
  const ortFiles = [
    "ort-wasm-simd-threaded.mjs",
    "ort-wasm-simd-threaded.wasm",
    "ort-wasm-simd-threaded.jsep.mjs",
    "ort-wasm-simd-threaded.jsep.wasm",
  ];
  for (const f of ortFiles) {
    await copyIfExists(join("node_modules/onnxruntime-web/dist", f), join(ortDir, f));
  }

  // 3. Spanish BETO quantized NER model (SantiMB/bert-spanish-cased-ner-onnx)
  const base =
    "https://huggingface.co/SantiMB/bert-spanish-cased-ner-onnx/resolve/main";
  const nerFiles = [
    { remote: "config.json", local: "config.json", minBytes: 200 },
    { remote: "vocab.txt", local: "vocab.txt", minBytes: 100_000 },
    {
      remote: "onnx/model_quantized.onnx",
      local: "model_quantized.onnx",
      minBytes: 50_000_000,
    },
  ];
  for (const item of nerFiles) {
    const dst = join(nerDir, item.local);
    let ok = false;
    if (existsSync(dst)) {
      const info = await stat(dst);
      if (info.size >= item.minBytes) ok = true;
    }
    if (!ok) {
      console.log(`Descargando ${item.remote} en ${dst}...`);
      const res = await fetch(`${base}/${item.remote}`);
      if (!res.ok)
        throw new Error(`Error descargando ${item.remote}: HTTP ${res.status}`);
      const buf = new Uint8Array(await res.arrayBuffer());
      if (buf.byteLength < item.minBytes)
        throw new Error(`Archivo incompleto ${item.remote}: ${buf.byteLength} bytes`);
      await writeFile(dst, buf);
    }
  }
  // Validate config.json parses cleanly
  const cfg = JSON.parse(await readFile(join(nerDir, "config.json"), "utf8"));
  if (!cfg.id2label) throw new Error("config.json de NER inválido.");

  console.log("Recursos offline OCR, ORT y NER preparados en public/.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
