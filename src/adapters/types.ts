export interface PdfTextSpan {
  readonly page: number;
  readonly start: number;
  readonly end: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly fontSize: number;
}

export interface Block {
  readonly id: string;
  readonly text: string;
  readonly location: string;
  readonly kind: string;
  readonly docId?: string;
  readonly docName?: string;
  readonly sheet?: string;
  readonly row?: number;
  readonly col?: number;
  /** Excluded by default: hidden spreadsheet location or separately selectable secondary content. */
  readonly hidden?: boolean;
  readonly reviewOnly?: boolean;
  readonly context?: string;
  readonly valueType?: string;
  readonly rawValue?: number | string | boolean;
  readonly numberFormat?: string;
  readonly formulaCache?: "present" | "missing";
  readonly hiddenRows?: ReadonlyArray<readonly [number, number]>;
  readonly hiddenCols?: ReadonlyArray<readonly [number, number]>;
  readonly pdfSpans?: readonly PdfTextSpan[];
  readonly imageBoxes?: Array<{
    start: number;
    end: number;
    x: number;
    y: number;
    width: number;
    height: number;
  }>;
  readonly mediaPath?: string;
  readonly ocrConfidence?: number;
}

export type Progress = (message: string) => void;
export interface ParsedDocument {
  blocks: Block[];
  warnings: string[];
}

export const LIMITS = {
  inputBytes: 25 * 1024 * 1024,
  expandedBytes: 64 * 1024 * 1024,
  entryBytes: 12 * 1024 * 1024,
  entries: 2048,
  blocks: 50_000,
  characters: 6_000_000,
  blockCharacters: 500_000,
  pages: 250,
  sheets: 256,
  milliseconds: 60_000,
};

export class ImportError extends Error {}

export class Collection {
  readonly blocks: Block[] = [];
  readonly warnings: string[] = [];
  private characters = 0;
  private readonly start = performance.now();

  checkTime() {
    if (performance.now() - this.start > LIMITS.milliseconds) {
      throw new ImportError("Se ha superado el tiempo máximo de lectura.");
    }
  }

  add(block: Block) {
    this.checkTime();
    this.characters += block.text.length;
    if (
      block.text.length > LIMITS.blockCharacters ||
      this.characters > LIMITS.characters ||
      this.blocks.length >= LIMITS.blocks
    ) {
      throw new ImportError(
        "El contenido excede el límite de bloques o caracteres admitidos.",
      );
    }
    this.blocks.push(block);
  }
}
