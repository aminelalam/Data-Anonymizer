import { isInteger, type ResponsePair } from "./core/response-map";

const storeName = "mapas";
interface StoredMap {
  id: string;
  version: 1;
  salt: Uint8Array<ArrayBuffer>;
  iv: Uint8Array<ArrayBuffer>;
  encrypted: ArrayBuffer;
  label?: string;
}

export interface MapEntry {
  id: string;
  title: string;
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
    const request = indexedDB.open("pliego-mapas", 1);
    request.onupgradeneeded = () =>
      request.result.createObjectStore(storeName, { keyPath: "id" });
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

async function access<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
  signal?: AbortSignal,
): Promise<T> {
  const db = await database();
  try {
    signal?.throwIfAborted();
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(storeName, mode);
      const cancel = () => tx.abort();
      const request = action(tx.objectStore(storeName));
      signal?.addEventListener("abort", cancel, { once: true });
      tx.oncomplete = () => {
        signal?.removeEventListener("abort", cancel);
        resolve(request.result);
      };
      tx.onabort = () => {
        signal?.removeEventListener("abort", cancel);
        reject(Error("La operación en la base local no se ha completado."));
      };
    });
  } finally {
    db.close();
  }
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
  await access("readwrite", (s) => s.add(record), signal);
  return id;
}
export async function listMaps() {
  const keys = await access("readonly", (s) => s.getAllKeys());
  return keys.map(String).sort().reverse();
}
export async function listMapEntries(): Promise<MapEntry[]> {
  const rows = (await access("readonly", (s) => s.getAll())) as StoredMap[];
  return rows
    .sort((a, b) => b.id.localeCompare(a.id))
    .map((r) => ({ id: r.id, title: mapTitle(r.id, r.label) }));
}
export async function exportEncryptedMap(id: string): Promise<string> {
  const data: StoredMap | undefined = await access("readonly", (s) =>
    s.get(id),
  );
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
export async function importEncryptedMap(jsonText: string): Promise<string> {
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
  await access("readwrite", (s) => s.put(record));
  return record.id;
}
export async function unlockMap(
  id: string,
  password: string,
): Promise<ResponsePair[]> {
  const data: StoredMap | undefined = await access("readonly", (s) =>
    s.get(id),
  );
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
    if (
      !Array.isArray(pairs) ||
      !pairs.every(
        (p) =>
          Array.isArray(p) &&
          p.length === 2 &&
          typeof p[0] === "string" &&
          (isInteger(p[0]) || /^\[[A-Z][A-Z0-9_]*_[1-9]\d*\]$/.test(p[0])) &&
          typeof p[1] === "string",
      )
    )
      throw Error();
    return pairs as ResponsePair[];
  } catch {
    throw Error(
      "No se pudo abrir el mapa. Comprueba la contraseña y el mapa elegido.",
    );
  }
}
export async function deleteMap(id: string) {
  await access("readwrite", (s) => s.delete(id));
}
