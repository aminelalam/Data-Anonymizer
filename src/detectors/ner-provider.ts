import type { Block } from "../adapters/types";
import type { Signal } from "./rules";

export type NerMode = "rules" | "fast" | "onnx";

export interface NerSignal extends Signal {
  confidence?: "high" | "medium";
}

export interface LocalNerProvider {
  readonly id: string;
  readonly label: string;
  detectBlocks(
    blocks: readonly Block[],
    onProgress?: (msg: string) => void,
  ): Promise<Map<string, NerSignal[]>>;
}
