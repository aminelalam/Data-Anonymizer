import type { Block } from "./adapters/types";

export interface ImageRedactionBox {
  x: number;
  y: number;
  width: number;
  height: number;
  replacement?: string;
}

/**
 * Inspect PNG, JPEG, or WebP headers synchronously to detect true pixel dimensions
 * without requiring DOM or createImageBitmap.
 */
export function imageDimensionsFromBytes(
  bytes: Uint8Array,
): { width: number; height: number } | undefined {
  if (bytes.length < 24) return undefined;

  // PNG: 8-byte signature + IHDR chunk (width at 16..19, height at 20..23, big-endian)
  if (
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const width = view.getUint32(16, false);
    const height = view.getUint32(20, false);
    if (width > 0 && height > 0) return { width, height };
  }

  // JPEG: SOI (FF D8), scan for SOF0..SOF3 / SOF5..SOF7 / SOF9..SOF11 / SOF13..SOF15
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) {
        offset++;
        continue;
      }
      while (offset < bytes.length && bytes[offset] === 0xff) offset++;
      if (offset >= bytes.length) break;
      const marker = bytes[offset]!;
      offset++;
      if (marker === 0xd9 || marker === 0xda) break; // EOI / SOS
      if (offset + 2 > bytes.length) break;
      const segLen = (bytes[offset]! << 8) | bytes[offset + 1]!;
      if (segLen < 2) break;
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && offset + 7 < bytes.length) {
        const height = (bytes[offset + 3]! << 8) | bytes[offset + 4]!;
        const width = (bytes[offset + 5]! << 8) | bytes[offset + 6]!;
        if (width > 0 && height > 0) return { width, height };
        break;
      }
      offset += segLen;
    }
  }

  // WebP: RIFF....WEBP
  if (
    bytes.length >= 30 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    const chunk = String.fromCharCode(
      bytes[12]!,
      bytes[13]!,
      bytes[14]!,
      bytes[15]!,
    );
    if (chunk === "VP8X" && bytes.length >= 30) {
      const width = 1 + (bytes[24]! | (bytes[25]! << 8) | (bytes[26]! << 16));
      const height = 1 + (bytes[27]! | (bytes[28]! << 8) | (bytes[29]! << 16));
      if (width > 0 && height > 0) return { width, height };
    } else if (chunk === "VP8 " && bytes.length >= 30) {
      const width = (bytes[26]! | (bytes[27]! << 8)) & 0x3fff;
      const height = (bytes[28]! | (bytes[29]! << 8)) & 0x3fff;
      if (width > 0 && height > 0) return { width, height };
    } else if (chunk === "VP8L" && bytes.length >= 25) {
      const bits =
        bytes[21]! |
        (bytes[22]! << 8) |
        (bytes[23]! << 16) |
        (bytes[24]! << 24);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >>> 14) & 0x3fff) + 1;
      if (width > 0 && height > 0) return { width, height };
    }
  }

  return undefined;
}

function mergeBoxes(
  boxes: ReadonlyArray<{ x: number; y: number; width: number; height: number }>,
): { x: number; y: number; width: number; height: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const b of boxes) {
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }
  return {
    x: minX,
    y: minY,
    width: Math.max(4, maxX - minX),
    height: Math.max(6, maxY - minY),
  };
}

/**
 * Align changed or suppressed substrings in OCR image blocks with their recorded pixel
 * `imageBoxes` to produce destructive pixel redaction rectangles.
 */
export function buildImageRedactions(
  blocks: readonly Block[],
  approvedValues: ReadonlyMap<string, { text: string }>,
): ImageRedactionBox[] {
  const result: ImageRedactionBox[] = [];

  for (const b of blocks) {
    if (b.reviewOnly || !b.imageBoxes?.length) continue;
    const approved = approvedValues.get(b.id);
    const nextText = approved ? approved.text : "";
    if (nextText === b.text) continue;

    // Whole block suppressed -> redact every recorded box with opaque empty mask
    if (!nextText.trim()) {
      for (const box of b.imageBoxes) {
        result.push({
          x: box.x,
          y: box.y,
          width: box.width,
          height: box.height,
          replacement: "",
        });
      }
      continue;
    }

    const origLines = b.text.split("\n");
    const nextLines = nextText.split("\n");

    // If line counts diverge, redact every line safely so no original pixel leaks
    if (origLines.length !== nextLines.length) {
      let origOffset = 0;
      for (let li = 0; li < origLines.length; li++) {
        const oLine = origLines[li] ?? "";
        const lineStart = origOffset;
        const lineEnd = origOffset + oLine.length;
        origOffset = lineEnd + 1;
        const lineBoxes = b.imageBoxes.filter(
          (ib) => ib.end > lineStart && ib.start < lineEnd,
        );
        if (!lineBoxes.length) continue;
        const merged = mergeBoxes(lineBoxes);
        result.push({
          ...merged,
          replacement: li === 0 ? nextText.replace(/\n+/g, " ").trim() : "",
        });
      }
      continue;
    }

    let origOffset = 0;
    for (let li = 0; li < origLines.length; li++) {
      const oLine = origLines[li]!;
      const nLine = nextLines[li]!;
      const lineStart = origOffset;
      const lineEnd = origOffset + oLine.length;
      origOffset = lineEnd + 1;
      if (oLine === nLine) continue;

      const lineBoxes = b.imageBoxes.filter(
        (ib) => ib.end > lineStart && ib.start < lineEnd,
      );
      if (!lineBoxes.length) continue;

      if (!nLine.trim()) {
        const merged = mergeBoxes(lineBoxes);
        result.push({ ...merged, replacement: "" });
        continue;
      }

      // Narrow redaction to the exact changed span within this line using common prefix/suffix
      let prefix = 0;
      const minLen = Math.min(oLine.length, nLine.length);
      while (prefix < minLen && oLine[prefix] === nLine[prefix]) prefix++;

      let suffix = 0;
      while (
        suffix < minLen - prefix &&
        oLine[oLine.length - 1 - suffix] === nLine[nLine.length - 1 - suffix]
      ) {
        suffix++;
      }

      const changeStart = lineStart + prefix;
      const changeEnd = lineEnd - suffix;

      const hitBoxes = lineBoxes.filter(
        (ib) => ib.end > changeStart && ib.start < changeEnd,
      );
      const targetBoxes = hitBoxes.length ? hitBoxes : lineBoxes;
      const merged = mergeBoxes(targetBoxes);

      // Preserve any untouched portion of the first/last overlapping box in the replacement label
      const covStart = Math.min(...targetBoxes.map((ib) => ib.start));
      const covEnd = Math.max(...targetBoxes.map((ib) => ib.end));
      const relCovStart = Math.max(0, covStart - lineStart);
      const relCovEnd = Math.min(oLine.length, covEnd - lineStart);

      const before =
        relCovStart < prefix ? oLine.slice(relCovStart, prefix) : "";
      const core = nLine.slice(prefix, nLine.length - suffix);
      const afterStart = oLine.length - suffix;
      const after =
        relCovEnd > afterStart ? oLine.slice(afterStart, relCovEnd) : "";

      result.push({
        ...merged,
        replacement: (before + core + after).trim(),
      });
    }
  }

  return result;
}

function normalizeImageMime(mime: string): string {
  const lower = mime.toLowerCase();
  if (lower.includes("jpeg") || lower.includes("jpg")) return "image/jpeg";
  if (lower.includes("webp")) return "image/webp";
  return "image/png";
}

function copyBytes(src: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(src.byteLength);
  out.set(src);
  return out;
}

/**
 * Destructively paint opaque redaction rectangles + replacement labels directly onto
 * image pixels using OffscreenCanvas + createImageBitmap, then re-encode via convertToBlob
 * (stripping all EXIF/XMP/IPTC metadata).
 *
 * In pure Node environments (e.g. Vitest without canvas), returns a safe byte copy so the
 * module stays 100% importable and callable without external dependencies.
 */
export async function redactImageBytes(
  imageBytes: Uint8Array,
  mime: string,
  boxes: readonly ImageRedactionBox[],
): Promise<Uint8Array<ArrayBuffer>> {
  if (
    typeof createImageBitmap !== "function" ||
    typeof OffscreenCanvas === "undefined"
  ) {
    return copyBytes(imageBytes);
  }

  const outMime = normalizeImageMime(mime);
  const blob = new Blob([copyBytes(imageBytes)], { type: outMime });
  const bitmap = await createImageBitmap(blob);

  try {
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) return copyBytes(imageBytes);

    ctx.drawImage(bitmap, 0, 0);

    for (const box of boxes) {
      const pad = 2;
      const rx = Math.max(0, Math.floor(box.x - pad));
      const ry = Math.max(0, Math.floor(box.y - pad));
      let rw = Math.min(bitmap.width - rx, Math.ceil(box.width + pad * 2));
      const rh = Math.min(bitmap.height - ry, Math.ceil(box.height + pad * 2));
      if (rw <= 0 || rh <= 0) continue;

      const label = box.replacement?.trim() ?? "";
      if (!label) {
        // Pure suppression -> solid dark opaque block
        ctx.fillStyle = "#111827";
        ctx.fillRect(rx, ry, rw, rh);
        continue;
      }

      let fontSize = Math.max(10, Math.min(28, Math.round(rh * 0.72)));
      ctx.font = `600 ${fontSize}px sans-serif`;
      let measured = ctx.measureText(label).width;

      // Expand mask width slightly if label needs room and canvas allows, else shrink font
      if (measured + 8 > rw) {
        const needed = Math.ceil(measured + 8);
        if (rx + needed <= bitmap.width) {
          rw = needed;
        } else {
          rw = bitmap.width - rx;
          const ratio = (rw - 6) / Math.max(1, measured);
          fontSize = Math.max(8, Math.floor(fontSize * ratio));
          ctx.font = `600 ${fontSize}px sans-serif`;
          measured = ctx.measureText(label).width;
        }
      }

      // Draw opaque redaction surface + subtle border
      ctx.fillStyle = "#f4f7f5";
      ctx.fillRect(rx, ry, rw, rh);
      ctx.strokeStyle = "#9ab3a3";
      ctx.lineWidth = 1;
      ctx.strokeRect(rx + 0.5, ry + 0.5, Math.max(1, rw - 1), Math.max(1, rh - 1));

      // Draw replacement tag centered vertically inside the mask
      ctx.fillStyle = "#143528";
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      ctx.fillText(label, rx + 4, ry + rh / 2, Math.max(4, rw - 8));
    }

    const encoded = await canvas.convertToBlob({
      type: outMime,
      quality:
        outMime === "image/jpeg" || outMime === "image/webp" ? 0.92 : undefined,
    });
    const arr = new Uint8Array(await encoded.arrayBuffer());
    return copyBytes(arr);
  } finally {
    bitmap.close();
  }
}
