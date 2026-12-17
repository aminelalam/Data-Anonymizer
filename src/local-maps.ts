import type { ResponsePair } from "./core/response-map";

const storeName = "mapas";
const expiryStoreName = "expiracion";
const dbName = "pliego-mapas";
const dbVersion = 2;

export const DAY_MS = 86_400_000;
export const DEFAULT_TTL_DAYS = 7;
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
export const EXPIRED_MAP_ERROR =
  "Este mapa temporal ha caducado y se ha eliminado automáticamente.";

interface StoredMap {
  id: string;
  version: 1;
  salt: Uint8Array<ArrayBuffer>;
  iv: Uint8Array<ArrayBuffer>;
  encrypted: ArrayBuffer;
  label?: string;
}

interface StoredExpiry {
  id: string;
  expiresAt: number;
}

export interface MapEntry {
  id: string;
  title: string;
  expiresAt?: number;
}

export function computeExpiresAt(
  ttlDays: number | null | undefined,
  now = Date.now(),
): number | undefined {
  if (ttlDays == null || !Number.isFinite(ttlDays) || ttlDays <= 0) {
    return undefined;
  }
  return now + ttlDays * DAY_MS;
}

export function isExpired(
  expiresAt: number | null | undefined,
  now = Date.now(),
): boolean {
  if (expiresAt == null || !Number.isFinite(expiresAt)) return false;
  return expiresAt <= now;
}

export function formatRemainingTtl(
  expiresAt: number | null | undefined,
  now = Date.now(),
): string | null {
  if (expiresAt == null || !Number.isFinite(expiresAt)) return null;
  const remainingMs = expiresAt - now;
  if (remainingMs <= 0) return "Caducado (se eliminará automáticamente)";
  if (remainingMs < DAY_MS) return "Caduca en menos de 24 h";
  const days = Math.ceil(remainingMs / DAY_MS);
  return days === 1
    ? "Se borrará automáticamente en 1 día"
    : `Se borrará automáticamente en ${days} días`;
}

function toBase64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]!);
  return btoa(s);
}

function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function database(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(dbName, dbVersion);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(storeName)) {
        db.createObjectStore(storeName, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains(expiryStoreName)) {
        db.createObjectStore(expiryStoreName, { keyPath: "id" });
      }
    };
    request.onerror = () =>
      reject(
        Error("El navegador no ha podido abrir la base de mapas locales."),
      );
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}

async function withTx<T>(
  stores: string | string[],
  mode: IDBTransactionMode,
  work: (tx: IDBTransaction, setResult: (value: T) => void) => void,
  signal?: AbortSignal,
): Promise<T> {
  const db = await database();
  try {
    signal?.throwIfAborted();
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(stores, mode);
      let result!: T;
      const cancel = () => {
        try {
          tx.abort();
        } catch {
          /* transaction already finished */
        }
      };
      signal?.addEventListener("abort", cancel, { once: true });
      const cleanup = () => signal?.removeEventListener("abort", cancel);
      tx.oncomplete = () => {
        cleanup();
        resolve(result);
      };
      tx.onabort = () => {
        cleanup();
        reject(Error("La operación en la base local no se ha completado."));
      };
      tx.onerror = () => {
        cleanup();
        reject(Error("La operación en la base local no se ha completado."));
      };
      work(tx, (value) => {
        result = value;
      });
    });
  } finally {
    db.close();
  }
}

async function readMapWithExpiry(id: string): Promise<{
  data: StoredMap | undefined;
  expiry: StoredExpiry | undefined;
}> {
  return withTx<{
    data: StoredMap | undefined;
    expiry: StoredExpiry | undefined;
  }>([storeName, expiryStoreName], "readonly", (tx, setResult) => {
    let data: StoredMap | undefined;
    let expiry: StoredExpiry | undefined;
    const mapReq = tx.objectStore(storeName).get(id) as IDBRequest<
      StoredMap | undefined
    >;
    const expReq = tx.objectStore(expiryStoreName).get(id) as IDBRequest<
      StoredExpiry | undefined
    >;
    mapReq.onsuccess = () => {
      data = mapReq.result;
      setResult({ data, expiry });
    };
    expReq.onsuccess = () => {
      expiry = expReq.result;
      setResult({ data, expiry });
    };
  });
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: 600_000 },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
function cipher(id: string, iv: Uint8Array<ArrayBuffer>) {
  return {
    name: "AES-GCM",
    iv,
    additionalData: new TextEncoder().encode("pliego/mapa/1/" + id),
  };
}
export function mapTitle(id: string, label?: string) {
  const [stamp, code] = id.split("_");
  const base =
    new Date(stamp).toLocaleString("es-ES") + " · " + (code ?? "").slice(0, 8);
  return label ? `${label} · ${base}` : base;
}
export async function saveMap(
  pairs: ResponsePair[],
  password: string,
  signal: AbortSignal,
  label?: string,
  ttlDays: number | null = DEFAULT_TTL_DAYS,
) {
  if (!pairs.length)
    throw Error("Esta selección todavía no tiene equivalencias reversibles.");
  if (password.length < 10)
    throw Error("Elige una contraseña de al menos 10 caracteres.");
  const id = new Date().toISOString() + "_" + crypto.randomUUID();
  const salt = crypto.getRandomValues(new Uint8Array(16)),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await derive(password, salt);
  signal.throwIfAborted();
  const encrypted = await crypto.subtle.encrypt(
    cipher(id, iv),
    key,
    new TextEncoder().encode(JSON.stringify(pairs)),
  );
  const record: StoredMap = { id, version: 1, salt, iv, encrypted };
  const cleanLabel = label?.trim().slice(0, 80);
  if (cleanLabel) record.label = cleanLabel;
  const expiresAt = computeExpiresAt(ttlDays);
  await withTx<void>(
    [storeName, expiryStoreName],
    "readwrite",
    (tx) => {
      tx.objectStore(storeName).add(record);
      if (expiresAt !== undefined) {
        const expiry: StoredExpiry = { id, expiresAt };
        tx.objectStore(expiryStoreName).put(expiry);
      }
    },
    signal,
  );
  return id;
}
export async function purgeExpiredMaps(now = Date.now()): Promise<number> {
  return withTx<number>(
    [storeName, expiryStoreName],
    "readwrite",
    (tx, setResult) => {
      const mapStore = tx.objectStore(storeName);
      const expiryStore = tx.objectStore(expiryStoreName);
      const req = expiryStore.getAll() as IDBRequest<StoredExpiry[]>;
      req.onsuccess = () => {
        let purged = 0;
        for (const row of req.result) {
          if (isExpired(row.expiresAt, now)) {
            mapStore.delete(row.id);
            expiryStore.delete(row.id);
            purged++;
          }
        }
        setResult(purged);
      };
    },
  );
}
export async function purgeAllMaps(): Promise<number> {
  return withTx<number>(
    [storeName, expiryStoreName],
    "readwrite",
    (tx, setResult) => {
      const mapStore = tx.objectStore(storeName);
      const expiryStore = tx.objectStore(expiryStoreName);
      const countReq = mapStore.count();
      countReq.onsuccess = () => {
        setResult(countReq.result);
        mapStore.clear();
        expiryStore.clear();
      };
    },
  );
}
export async function listMaps() {
  await purgeExpiredMaps();
  const keys = await withTx<IDBValidKey[]>(
    storeName,
    "readonly",
    (tx, setResult) => {
      const req = tx.objectStore(storeName).getAllKeys();
      req.onsuccess = () => setResult(req.result);
    },
  );
  return keys.map(String).sort().reverse();
}
export async function listMapEntries(): Promise<MapEntry[]> {
  await purgeExpiredMaps();
  const { rows, expiries } = await withTx<{
    rows: StoredMap[];
    expiries: StoredExpiry[];
  }>([storeName, expiryStoreName], "readonly", (tx, setResult) => {
    let rows: StoredMap[] = [];
    let expiries: StoredExpiry[] = [];
    const mapReq = tx.objectStore(storeName).getAll() as IDBRequest<
      StoredMap[]
    >;
    const expReq = tx.objectStore(expiryStoreName).getAll() as IDBRequest<
      StoredExpiry[]
    >;
    mapReq.onsuccess = () => {
      rows = mapReq.result;
      setResult({ rows, expiries });
    };
    expReq.onsuccess = () => {
      expiries = expReq.result;
      setResult({ rows, expiries });
    };
  });
  const expiryById = new Map(expiries.map((e) => [e.id, e.expiresAt]));
  return rows
    .sort((a, b) => b.id.localeCompare(a.id))
    .map((r) => {
      const expiresAt = expiryById.get(r.id);
      return {
        id: r.id,
        title: mapTitle(r.id, r.label),
        ...(expiresAt !== undefined ? { expiresAt } : {}),
      };
    });
}
export async function exportEncryptedMap(id: string): Promise<string> {
  const { data, expiry } = await readMapWithExpiry(id);
  if (expiry && isExpired(expiry.expiresAt)) {
    await deleteMap(id);
    throw Error(EXPIRED_MAP_ERROR);
  }
  if (!data || data.version !== 1)
    throw Error("Este mapa ya no está disponible o tiene otro formato.");
  return JSON.stringify(
    {
      format: "pliegomap",
      version: 1,
      id: data.id,
      ...(data.label ? { label: data.label } : {}),
      salt: toBase64(data.salt),
      iv: toBase64(data.iv),
      encrypted: toBase64(new Uint8Array(data.encrypted)),
    },
    null,
    2,
  );
}
export async function importEncryptedMap(
  jsonText: string,
  ttlDays: number | null = DEFAULT_TTL_DAYS,
): Promise<string> {
  if (
    jsonText.length > MAX_IMPORT_BYTES ||
    new TextEncoder().encode(jsonText).byteLength > MAX_IMPORT_BYTES
  ) {
    throw Error(
      "El archivo .pliegomap supera el tamaño máximo permitido (5 MB).",
    );
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw Error("El archivo no es un mapa cifrado .pliegomap válido.");
  }
  const obj = parsed as Record<string, unknown>;
  if (
    !obj ||
    obj.format !== "pliegomap" ||
    obj.version !== 1 ||
    typeof obj.id !== "string" ||
    typeof obj.salt !== "string" ||
    typeof obj.iv !== "string" ||
    typeof obj.encrypted !== "string"
  ) {
    throw Error("Estructura de mapa cifrado no reconocida.");
  }
  const salt = fromBase64(obj.salt);
  const iv = fromBase64(obj.iv);
  const encBytes = fromBase64(obj.encrypted);
  if (salt.length !== 16 || iv.length !== 12 || !encBytes.length) {
    throw Error("Datos criptográficos incompletos en el archivo .pliegomap.");
  }
  const record: StoredMap = {
    id: obj.id,
    version: 1,
    salt,
    iv,
    encrypted: encBytes.buffer,
  };
  if (typeof obj.label === "string" && obj.label.trim()) {
    record.label = obj.label.trim().slice(0, 80);
  }
  const expiresAt = computeExpiresAt(ttlDays);
  await withTx<void>([storeName, expiryStoreName], "readwrite", (tx) => {
    tx.objectStore(storeName).put(record);
    if (expiresAt !== undefined) {
      const expiry: StoredExpiry = { id: record.id, expiresAt };
      tx.objectStore(expiryStoreName).put(expiry);
    } else {
      tx.objectStore(expiryStoreName).delete(record.id);
    }
  });
  return record.id;
}
/**
 * AES-GCM already authenticates the payload, so only its structure is checked.
 * Keys are not limited to labels and integers: proportional scaling also stores
 * decimals, formatted amounts and the __SCALE_FACTOR__ / __SCALED_COLS__ entries.
 */
export function isResponsePairs(value: unknown): value is ResponsePair[] {
  return (
    Array.isArray(value) &&
    value.every(
      (p) =>
        Array.isArray(p) &&
        p.length === 2 &&
        typeof p[0] === "string" &&
        p[0].length > 0 &&
        typeof p[1] === "string",
    )
  );
}
export async function unlockMap(
  id: string,
  password: string,
): Promise<ResponsePair[]> {
  const { data, expiry } = await readMapWithExpiry(id);
  if (expiry && isExpired(expiry.expiresAt)) {
    await deleteMap(id);
    throw Error(EXPIRED_MAP_ERROR);
  }
  if (!data || data.version !== 1)
    throw Error("Este mapa ya no está disponible o tiene otro formato.");
  try {
    const key = await derive(password, data.salt);
    const clear = await crypto.subtle.decrypt(
      cipher(id, data.iv),
      key,
      data.encrypted,
    );
    const pairs: unknown = JSON.parse(new TextDecoder().decode(clear));
    if (!isResponsePairs(pairs)) throw Error();
    return pairs;
  } catch {
    throw Error(
      "No se pudo abrir el mapa. Comprueba la contraseña y el mapa elegido.",
    );
  }
}
export async function deleteMap(id: string) {
  await withTx<void>([storeName, expiryStoreName], "readwrite", (tx) => {
    tx.objectStore(storeName).delete(id);
    tx.objectStore(expiryStoreName).delete(id);
  });
}
