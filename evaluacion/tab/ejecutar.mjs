import { readFile, writeFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { chromium } from "playwright";
import { existsSync } from "node:fs";
import assert from "node:assert/strict";
import { scoreDocument } from "./diagnostico.mjs";

const [dataset, predictions, address = "http://127.0.0.1:4173"] =
  process.argv.slice(2);
assert(["localhost", "127.0.0.1"].includes(new URL(address).hostname));
const raw = await readFile(dataset);
const digest = createHash("sha256").update(raw).digest("hex");
const split = {
  cd0f0f15f84a8739654c7cf30c6be8ce27b051ef73974d39d792a0cb8c846379: "test",
  "8c3c7306f46b8d54debeb38ae11d8b0b8bcf4bdccbc3b6f13c12ad7be16893ec": "dev",
}[digest];
assert(split, "El archivo no coincide con las particiones TAB verificadas");
const docs = JSON.parse(raw);
const worker = (await readdir("dist/assets")).find((n) =>
  /^worker-[\w-]+\.js$/.test(n),
);
assert(worker);
const edge = "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const browser = await chromium.launch({
  executablePath: existsSync(edge) ? edge : undefined,
});
const context = await browser.newContext({ serviceWorkers: "block" });
await context.route("**/*", (route) =>
  new URL(route.request().url()).origin === new URL(address).origin
    ? route.continue()
    : route.abort(),
);
const page = await context.newPage();
const report = {
  split,
  digest,
  browser: browser.version(),
  worker,
  documents: 0,
  exported: 0,
  blocked: 0,
  blockedByFinalScan: 0,
  findings: 0,
  withFindings: 0,
  exposedAmongExported: 0,
  directExposedAmongExported: 0,
  exportedWithAllAnnotatedDirectCovered: 0,
  exportedWithDirectBeyondTitle: 0,
  blockedWithResidualDirect: 0,
  proposalsOutsideRequired: 0,
  characters: 0,
  charactersSuppressed: 0,
  categories: {},
  identifierTypes: {},
  typeByIdentifier: {},
};
const scorerInput = {};
report.firstBlockCause = {};
report.residualDirectGroups = {};
report.exportedWithResidualQuasi = 0;
try {
  await page.goto(address);
  for (const doc of docs) {
    assert.equal(doc.dataset_type, split);
    const result = await page.evaluate(
      async ({ text, worker }) => {
        const w = new Worker("./assets/" + worker, { type: "module" });
        let id = 0;
        function call(command) {
          return new Promise((resolve, reject) => {
            const timer = setTimeout(
              () => reject(Error("Tiempo de espera excedido")),
              60000,
            );
            w.onerror = () => {
              clearTimeout(timer);
              reject(Error("Worker interrumpido"));
            };
            w.onmessage = ({ data }) => {
              if (data.progress) return;
              clearTimeout(timer);
              resolve(data);
            };
            w.postMessage({ id: ++id, command });
          });
        }
        try {
          const input = new File([text], "prueba.txt", { type: "text/plain" });
          const loaded = await call({ op: "open", input, dictionary: [] });
          if (loaded.page?.total !== 1 || loaded.page.blocks[0].text !== text)
            throw Error("No coincide la extracción");
          const spans = [];
          for (const f of loaded.page.findings) {
            const decision = await call({
              op: "decide",
              id: f.id,
              same: false,
              decision: { action: "suppress" },
            });
            if (decision.error) throw Error("Fallo de decisión");
            spans.push([f.start, f.end]);
          }
          if ((await call({ op: "approve", readProse: true })).error)
            throw Error("Fallo de aprobación");
          const out = await call({
            op: "export",
            selection: {
              kind: "paragraphs",
              first: 1,
              last: 1,
              includeHidden: false,
            },
          });
          spans.sort((a, b) => a[0] - b[0]);
          let expected = "",
            last = 0;
          for (const [a, b] of spans) {
            if (a < last || b <= a) throw Error("Intervalos incompatibles");
            expected += text.slice(last, a);
            last = b;
          }
          if (out.error && !out.validationFailed)
            throw Error("Bloqueo ajeno al control final");
          if (!out.error && out.text !== expected + text.slice(last))
            throw Error("Salida divergente");
          let cause;
          if (out.error) {
            cause = "sin_tramo_del_bloque";
            if (out.issue?.reviewedRange) {
              const normalize = (s) =>
                s
                  .normalize("NFD")
                  .replace(/\p{M}/gu, "")
                  .toLowerCase()
                  .trim()
                  .replace(/\s+/gu, " ");
              const literal = normalize(
                (expected + text.slice(last)).slice(...out.issue.reviewedRange),
              );
              const categories = new Set();
              for (const f of loaded.page.findings)
                for (const s of [f, ...f.signals])
                  if (normalize(text.slice(s.start, s.end)) === literal)
                    categories.add(s.category);
              cause = categories.size
                ? [...categories].sort().join("+")
                : "sin_literal_previo_equivalente";
            }
          }
          return {
            spans,
            blocked: !!out.error,
            finalScan: out.validationFailed === true,
            cause,
          };
        } finally {
          w.terminate();
        }
      },
      { text: doc.text, worker },
    );
    const units = [0];
    for (const ch of doc.text) units.push(units.at(-1) + ch.length);
    const points = new Map(units.map((offset, i) => [offset, i]));
    const spans = result.spans.map(([a, b]) => {
      assert(points.has(a) && points.has(b));
      return [points.get(a), points.get(b)];
    });
    scorerInput[doc.doc_id] = spans;
    const gold = new Map();
    for (const annotation of Object.values(doc.annotations))
      for (const m of annotation.entity_mentions) {
        assert(
          doc.text.slice(units[m.start_offset], units[m.end_offset]) ===
            m.span_text,
        );
        if (m.identifier_type === "NO_MASK") continue;
        const key = m.start_offset + "-" + m.end_offset;
        if (!gold.has(key) || m.identifier_type === "DIRECT") gold.set(key, m);
      }
    const {
      missed,
      directMissed,
      directPresent,
      directBeyondTitle,
      quasiMissed,
    } = scoreDocument(doc.text, gold.values(), spans, report);
    report.documents++;
    report.findings += spans.length;
    if (spans.length) report.withFindings++;
    if (result.blocked) {
      report.blocked++;
      if (result.finalScan) report.blockedByFinalScan++;
      if (directMissed) report.blockedWithResidualDirect++;
      report.firstBlockCause[result.cause] =
        (report.firstBlockCause[result.cause] ?? 0) + 1;
    } else {
      report.exported++;
      if (missed) report.exposedAmongExported++;
      if (directMissed) report.directExposedAmongExported++;
      if (directPresent && !directMissed)
        report.exportedWithAllAnnotatedDirectCovered++;
      if (directBeyondTitle) report.exportedWithDirectBeyondTitle++;
      if (quasiMissed) report.exportedWithResidualQuasi++;
    }
  }
  await writeFile(predictions, JSON.stringify(scorerInput));
  await writeFile(
    process.env.PLIEGO_TAB_RESULTADOS ||
      new URL("./ultima-ejecucion-" + split + ".json", import.meta.url),
    JSON.stringify(report, null, 2) + "\n",
  );
  console.log(JSON.stringify(report));
} finally {
  await browser.close();
}
