import type { Decision, Finding, Selection } from "./core";
import type { Block } from "./adapters/types";
import type { ColumnAction, ColumnPlan } from "./core/column-review";
import type { ObfuscationProfile } from "./core/profiles";
import type { SheetArea } from "./core/sheet-area";
import type { NerMode } from "./detectors/ner-provider";
import type {
  NumberInventory,
  NumberOptions,
  ResponsePair,
} from "./core/response-map";

export interface DocumentSummary {
  id: string;
  name: string;
  extension?: string;
  blockCount: number;
  pendingCount: number;
  warningCount: number;
  ocrUsed: boolean;
}

export interface ReviewIssue {
  reviewedRange?: readonly [number, number];
  blockId: string;
  location: string;
  index: number;
  cell: boolean;
  columnKey?: string;
  context?: { row: number; col: number; cells: string[][] };
}

export type BlockFilter = "all" | "pending" | "findings" | "clean" | "ocr";

export interface Page {
  blocks: Block[];
  findings: Finding[];
  total: number;
  filteredTotal: number;
  pending: number;
  offset: number;
  hasProse: boolean;
  dimensions: Record<string, [number, number]>;
  areas: Record<string, SheetArea>;
  allAreas: Record<string, SheetArea>;
  columns: ColumnPlan[];
  previews: Record<string, string>;
  sheets: string[];
  warnings: string[];
  revision: number;
  sourceExtension?: string;
  documents: DocumentSummary[];
  nerMode: NerMode;
  ocrUsed: boolean;
  searchQuery: string;
  filter: BlockFilter;
  filterCategory: string;
  filterDocId: string;
}

export type Command =
  | {
      op: "numbers";
      search: string;
      change?: Parameters<NumberInventory["change"]>[1];
    }
  | { op: "responseMap" }
  | {
      op: "columns";
      choices: Record<string, ColumnAction>;
      omitBlocks?: string[];
    }
  | { op: "suggest" }
  | { op: "redact"; blockId: string; start: number; end: number }
  | {
      op: "labelAll";
      blockId: string;
      start: number;
      end: number;
      category?: string;
    }
  | { op: "labelTerm"; term: string; category?: string }
  | { op: "hideBlock"; blockId: string }
  | { op: "prepare"; font: string }
  | {
      op: "open";
      input: File | File[] | string;
      dictionary: { category: string; aliases: string[] }[];
      nerMode?: NerMode;
      enableOcr?: boolean;
      baseUrl?: string;
    }
  | {
      op: "quickObfuscate";
      input: File | File[] | string;
      dictionary: { category: string; aliases: string[] }[];
      profile: ObfuscationProfile;
      nerMode?: NerMode;
      enableOcr?: boolean;
      baseUrl?: string;
      font?: string;
    }
  | {
      op: "addFiles";
      files: File[];
      enableOcr?: boolean;
      baseUrl?: string;
    }
  | { op: "setNerMode"; nerMode: NerMode; baseUrl?: string }
  | { op: "page"; offset: number; nextPending?: boolean }
  | {
      op: "search";
      query: string;
      filter?: BlockFilter;
      category?: string;
      docId?: string;
      offset?: number;
    }
  | { op: "decide"; id: string; decision: Decision; same: boolean }
  | {
      op: "mark";
      blockId: string;
      start: number;
      end: number;
      category: string;
      column: boolean;
    }
  | { op: "grid"; sheet: string; row: number; col: number; hidden: boolean }
  | { op: "approve"; readProse?: boolean }
  | {
      op: "export";
      selection:
        | Selection
        | {
            kind: "paragraphs";
            first: number;
            last: number;
            includeHidden: boolean;
          };
    }
  | { op: "restore"; text: string; numbers?: boolean }
  | { op: "restoreFile"; file: File; numbers?: boolean; font?: string }
  | {
      op: "exportOriginal";
      includeHidden?: boolean;
      docId?: string;
      font?: string;
    }
  | { op: "exportBundle"; includeHidden?: boolean; font?: string }
  | { op: "csv" }
  | { op: "xlsx" }
  | { op: "discardExport" }
  | { op: "pdf"; font: string };

export interface Reply {
  id: number;
  page?: Page;
  grid?: string[][];
  text?: string;
  unknown?: string[];
  numbers?: NumberOptions;
  responseMap?: ResponsePair[];
  mapCount?: number;
  hasNumericMap?: boolean;
  quickPolicies?: Record<string, ColumnAction>;
  bytes?: Uint8Array<ArrayBuffer>;
  mime?: string;
  extension?: string;
  replacements?: number;
  error?: string;
  validationFailed?: boolean;
  issue?: ReviewIssue;
  progress?: string;
}
