import { Inflate, zipSync } from "fflate";
import { SaxesParser } from "saxes";
import { ImportError, LIMITS } from "./types";
import { decodeText } from "./text";

const invalid = () =>
  new ImportError(
    "El paquete Office está dañado, cifrado o usa una variante ZIP no admitida.",
  );
const tooLarge = () =>
  new ImportError(
    "El paquete Office supera los límites de expansión o de número de partes.",
  );
const crcTable = Uint32Array.from({ length: 256 }, (_, i) => {
  let v = i;
  for (let j = 0; j < 8; j++) v = (v >>> 1) ^ (v & 1 ? 0xedb88320 : 0);
  return v;
});

/** Validate the actual inflated bytes before giving a ZIP to a whole-file parser. */
export function openPackage(input: Uint8Array) {
  const parts = new Map<string, Uint8Array>();
  const view = new DataView(input.buffer, input.byteOffset, input.byteLength);
  const u16 = (i: number) => view.getUint16(i, true);
  const u32 = (i: number) => view.getUint32(i, true);
  let end = input.length - 22;
  for (; end >= Math.max(0, input.length - 65557); end--) {
    if (u32(end) === 0x06054b50 && end + 22 + u16(end + 20) === input.length)
      break;
  }
  if (
    end < Math.max(0, input.length - 65557) ||
    u16(end + 4) !== 0 ||
    u16(end + 6) !== 0 ||
    u16(end + 8) !== u16(end + 10)
  )
    throw invalid();
  const count = u16(end + 10);
  if (count > LIMITS.entries) throw tooLarge();
  let pos = u32(end + 16);
  const central = pos;
  if (pos + u32(end + 12) !== end) throw invalid();
  let total = 0;
  for (let n = 0; n < count; n++) {
    if (pos + 46 > end || u32(pos) !== 0x02014b50) throw invalid();
    const method = u16(pos + 10);
    const flags = u16(pos + 8);
    if (flags & 1 || (method !== 0 && method !== 8)) throw invalid();
    const size = u32(pos + 24);
    const compressed = u32(pos + 20);
    const expectedCrc = u32(pos + 16);
    const nameLength = u16(pos + 28);
    const local = u32(pos + 42);
    const next = pos + 46 + nameLength + u16(pos + 30) + u16(pos + 32);
    if (
      next > end ||
      local + 30 > central ||
      u32(local) !== 0x04034b50 ||
      u16(local + 8) !== method ||
      u16(local + 6) !== flags
    )
      throw invalid();
    const name = decodeText(input.subarray(pos + 46, pos + 46 + nameLength));
    const localName = decodeText(
      input.subarray(local + 30, local + 30 + u16(local + 26)),
    );
    if (
      name !== localName ||
      !name ||
      parts.has(name) ||
      /(^\/|\\|(?:^|\/)\.\.(?:\/|$))/.test(name)
    )
      throw invalid();
    const begin = local + 30 + u16(local + 26) + u16(local + 28);
    if (begin + compressed > central) throw invalid();
    if (size > LIMITS.entryBytes || total + size > LIMITS.expandedBytes)
      throw tooLarge();
    const source = input.subarray(begin, begin + compressed);
    const output = new Uint8Array(size);
    let written = 0;
    let crc = 0xffffffff;
    const append = (chunk: Uint8Array) => {
      if (written + chunk.length > size) throw invalid();
      output.set(chunk, written);
      written += chunk.length;
      for (const byte of chunk)
        crc = (crc >>> 8) ^ crcTable[(crc ^ byte) & 255];
    };
    if (method === 0) append(source);
    else {
      const inflater = new Inflate(append);
      // Bound output per call as well as cumulative output. Never inflate an untrusted entry in one allocation.
      for (let offset = 0; offset < source.length; offset += 1024) {
        inflater.push(
          source.subarray(offset, offset + 1024),
          offset + 1024 >= source.length,
        );
      }
    }
    if (written !== size || (crc ^ 0xffffffff) >>> 0 !== expectedCrc)
      throw invalid();
    parts.set(name, output);
    total += written;
    pos = next;
  }
  if (pos !== end) throw invalid();
  return parts;
}

export function checkedZip(parts: Map<string, Uint8Array>) {
  const entries: Record<string, Uint8Array> = Object.create(null);
  for (const [path, bytes] of parts) {
    if (
      path
        .split("/")
        .some((p) => ["__proto__", "constructor", "prototype"].includes(p))
    )
      throw invalid();
    entries[path] = bytes;
  }
  return zipSync(entries, { level: 0 });
}

export function readXml(
  bytes: Uint8Array,
  events: {
    open?: (local: string, attrs: Record<string, string>, uri: string) => void;
    close?: (local: string, uri: string) => void;
    text?: (value: string) => void;
  },
) {
  const parser = new SaxesParser({ xmlns: true });
  let depth = 0;
  parser.on("doctype", () => {
    throw invalid();
  });
  parser.on("opentag", (tag) => {
    if (++depth > 128) throw tooLarge();
    const attrs: Record<string, string> = Object.create(null);
    for (const attr of Object.values(tag.attributes))
      attrs[attr.name] = attr.value;
    events.open?.(tag.local, attrs, tag.uri);
  });
  parser.on("closetag", (tag) => {
    depth--;
    events.close?.(tag.local, tag.uri);
  });
  parser.on("text", (v) => events.text?.(v));
  parser.on("cdata", (v) => events.text?.(v));
  parser.write(decodeText(bytes)).close();
}
