import type { Block } from "../adapters/types";
import type { LocalNerProvider, NerSignal } from "./ner-provider";

const MAX_SEQ_LEN = 192;
const LABEL_MAP: Record<string, string> = {
  PER: "PERSONA",
  ORG: "ORGANIZACION",
  LOC: "LUGAR",
  MISC: "DATO",
};

interface WordPieceResult {
  inputIds: BigInt64Array;
  attentionMask: BigInt64Array;
  tokenTypeIds: BigInt64Array;
  offsets: Array<[number, number] | null>;
}

/**
 * Fast, dependency-free WordPiece tokenizer compatible with BETO / BERT cased vocab.txt.
 * Tracks exact UTF-16 character spans back to the original block text.
 */
export class BertWordPieceTokenizer {
  private vocab = new Map<string, number>();
  private clsId = 4;
  private sepId = 5;
  private unkId = 3;

  constructor(vocabText: string) {
    const lines = vocabText.split(/\r?\n/);
    for (let i = 0; i < lines.length; i++) {
      const tok = lines[i]!;
      if (tok) this.vocab.set(tok, i);
    }
    this.clsId = this.vocab.get("[CLS]") ?? 4;
    this.sepId = this.vocab.get("[SEP]") ?? 5;
    this.unkId = this.vocab.get("[UNK]") ?? 3;
  }

  encodeChunk(text: string): WordPieceResult {
    const ids: number[] = [this.clsId];
    const offsets: Array<[number, number] | null> = [null];

    // Pre-tokenize into words and punctuation keeping exact UTF-16 indices
    for (const m of text.matchAll(/[\p{L}\p{N}]+|[^\s\p{L}\p{N}]/gu)) {
      if (ids.length >= MAX_SEQ_LEN - 1) break;
      const word = m[0];
      const baseStart = m.index!;
      let start = 0;
      let bad = false;
      const subIds: number[] = [];
      const subOffsets: Array<[number, number]> = [];

      while (start < word.length) {
        let end = word.length;
        let foundId: number | undefined;
        while (start < end) {
          let piece = word.slice(start, end);
          if (start > 0) piece = "##" + piece;
          const id = this.vocab.get(piece);
          if (id !== undefined) {
            foundId = id;
            break;
          }
          end--;
        }
        if (foundId === undefined) {
          bad = true;
          break;
        }
        subIds.push(foundId);
        subOffsets.push([baseStart + start, baseStart + end]);
        start = end;
      }

      if (bad) {
        ids.push(this.unkId);
        offsets.push([baseStart, baseStart + word.length]);
      } else {
        for (let i = 0; i < subIds.length && ids.length < MAX_SEQ_LEN - 1; i++) {
          ids.push(subIds[i]!);
          offsets.push(subOffsets[i]!);
        }
      }
    }

    ids.push(this.sepId);
    offsets.push(null);

    const len = ids.length;
    const inputIds = new BigInt64Array(len);
    const attentionMask = new BigInt64Array(len);
    const tokenTypeIds = new BigInt64Array(len);
    for (let i = 0; i < len; i++) {
      inputIds[i] = BigInt(ids[i]!);
      attentionMask[i] = 1n;
      tokenTypeIds[i] = 0n;
    }

    return { inputIds, attentionMask, tokenTypeIds, offsets };
  }
}

function softmaxAt(
  logits: Float32Array,
  offset: number,
  numLabels: number,
): { bestIdx: number; bestProb: number } {
  let max = -Infinity;
  for (let c = 0; c < numLabels; c++) {
    const v = logits[offset + c]!;
    if (v > max) max = v;
  }
  let sum = 0;
  let bestIdx = 0;
  let bestExp = 0;
  for (let c = 0; c < numLabels; c++) {
    const e = Math.exp(logits[offset + c]! - max);
    sum += e;
    if (e > bestExp) {
      bestExp = e;
      bestIdx = c;
    }
  }
  return { bestIdx, bestProb: sum > 0 ? bestExp / sum : 0 };
}

/** Split text into sentence/line windows <= 480 chars keeping exact base offsets. */
function chunkText(text: string): Array<{ start: number; text: string }> {
  if (text.length <= 480) return [{ start: 0, text }];
  const chunks: Array<{ start: number; text: string }> = [];
  let pos = 0;
  while (pos < text.length) {
    let end = Math.min(text.length, pos + 480);
    if (end < text.length) {
      const cut = Math.max(
        text.lastIndexOf("\n", end),
        text.lastIndexOf(". ", end),
        text.lastIndexOf(" ", end),
      );
      if (cut > pos + 120) end = cut + 1;
    }
    chunks.push({ start: pos, text: text.slice(pos, end) });
    pos = end;
  }
  return chunks;
}

/**
 * Nivel 2 NER: Modelo BETO cuantizado INT8 ejecutado 100% offline con ONNX Runtime Web.
 * Optimizado con ventanas compactas (192 tokens), caché por párrafo y calibración por confianza.
 */
export class OnnxSpanishNer implements LocalNerProvider {
  readonly id = "beto-onnx-int8";
  readonly label = "IA local española (BETO ONNX int8)";

  private session: import("onnxruntime-web/wasm").InferenceSession | null = null;
  private tokenizer: BertWordPieceTokenizer | null = null;
  private id2label: Record<string, string> = {};
  private cache = new Map<string, NerSignal[]>();
  private loadingPromise: Promise<void> | null = null;

  constructor(private readonly baseUrl: string) {}

  private async ensureLoaded(onProgress?: (msg: string) => void) {
    if (this.session && this.tokenizer) return;
    if (this.loadingPromise) return this.loadingPromise;

    this.loadingPromise = (async () => {
      onProgress?.("Cargando modelo IA local (BETO int8)…");
      const ort = await import("onnxruntime-web/wasm");
      ort.env.wasm.wasmPaths = new URL("ort/", this.baseUrl).href;
      // Single-threaded WASM avoids Cross-Origin-Isolation header issues while keeping CSP strict.
      ort.env.wasm.numThreads = 1;

      const [cfgRes, vocabRes, modelRes] = await Promise.all([
        fetch(new URL("ner/config.json", this.baseUrl).href),
        fetch(new URL("ner/vocab.txt", this.baseUrl).href),
        fetch(new URL("ner/model_quantized.onnx", this.baseUrl).href),
      ]);
      if (!cfgRes.ok || !vocabRes.ok || !modelRes.ok) {
        throw new Error(
          "Modelo NER local no disponible. Ejecuta `npm run prepare:offline` o usa NER rápido.",
        );
      }
      const cfg = (await cfgRes.json()) as { id2label: Record<string, string> };
      const vocabText = await vocabRes.text();
      const modelBytes = new Uint8Array(await modelRes.arrayBuffer());

      this.id2label = cfg.id2label;
      this.tokenizer = new BertWordPieceTokenizer(vocabText);
      this.session = await ort.InferenceSession.create(modelBytes, {
        executionProviders: ["wasm"],
      });
    })();

    try {
      await this.loadingPromise;
    } catch (e) {
      this.loadingPromise = null;
      throw e;
    }
  }

  private async inferText(text: string): Promise<NerSignal[]> {
    const cached = this.cache.get(text);
    if (cached) return cached;
    const ort = await import("onnxruntime-web/wasm");
    const session = this.session!;
    const tokenizer = this.tokenizer!;
    const numLabels = Object.keys(this.id2label).length;
    const signals: NerSignal[] = [];

    for (const chunk of chunkText(text)) {
      const encoded = tokenizer.encodeChunk(chunk.text);
      const seqLen = encoded.inputIds.length;
      const feeds: Record<string, import("onnxruntime-web/wasm").Tensor> = {
        input_ids: new ort.Tensor("int64", encoded.inputIds, [1, seqLen]),
        attention_mask: new ort.Tensor("int64", encoded.attentionMask, [
          1,
          seqLen,
        ]),
      };
      if (session.inputNames.includes("token_type_ids")) {
        feeds.token_type_ids = new ort.Tensor("int64", encoded.tokenTypeIds, [
          1,
          seqLen,
        ]);
      }

      const outputs = await session.run(feeds);
      const outName = session.outputNames[0]!;
      const logits = outputs[outName]!.data as Float32Array;

      let active: {
        type: string;
        start: number;
        end: number;
        minProb: number;
      } | null = null;

      const flush = () => {
        if (!active) return;
        const raw = chunk.text.slice(active.start, active.end).trim();
        const minThreshold = active.type === "MISC" ? 0.9 : 0.72;
        if (
          raw.length >= 3 &&
          active.minProb >= minThreshold &&
          !/^\d+$/.test(raw) &&
          active.type !== "MISC"
        ) {
          const category = LABEL_MAP[active.type] ?? "DATO";
          signals.push({
            start: chunk.start + active.start,
            end: chunk.start + active.end,
            category,
            rule: "ner-onnx-beto-v1",
            confidence: active.minProb >= 0.88 ? "high" : "medium",
            evidence:
              active.minProb >= 0.88
                ? "Entidad detectada por IA local (confianza alta)"
                : "Sugerencia de IA local (revisar)",
          });
        }
        active = null;
      };

      for (let i = 0; i < seqLen; i++) {
        const span = encoded.offsets[i];
        if (!span) {
          flush();
          continue;
        }
        const { bestIdx, bestProb } = softmaxAt(logits, i * numLabels, numLabels);
        const tag = this.id2label[String(bestIdx)] ?? "O";
        if (tag === "O" || !tag.includes("-")) {
          flush();
          continue;
        }
        const [prefix, entityType] = tag.split("-");
        if (
          prefix === "I" &&
          active &&
          active.type === entityType &&
          span[0] - active.end <= 2
        ) {
          active.end = span[1];
          active.minProb = Math.min(active.minProb, bestProb);
        } else {
          flush();
          active = {
            type: entityType!,
            start: span[0],
            end: span[1],
            minProb: bestProb,
          };
        }
      }
      flush();
    }

    if (this.cache.size < 2000) this.cache.set(text, signals);
    return signals;
  }

  async detectBlocks(
    blocks: readonly Block[],
    onProgress?: (msg: string) => void,
  ): Promise<Map<string, NerSignal[]>> {
    const result = new Map<string, NerSignal[]>();
    // Selective inference: only prose blocks with alphabetic content
    const targets = blocks.filter(
      (b) =>
        !b.reviewOnly &&
        b.kind !== "cell" &&
        b.text.trim().length >= 4 &&
        /\p{L}{2}/u.test(b.text),
    );
    if (!targets.length) return result;
    await this.ensureLoaded(onProgress);
    for (let i = 0; i < targets.length; i++) {
      const b = targets[i]!;
      if (i % 4 === 0) {
        onProgress?.(`Analizando prosa con IA local (${i + 1}/${targets.length})…`);
      }
      const sigs = await this.inferText(b.text);
      if (sigs.length) result.set(b.id, sigs);
    }
    return result;
  }
}
