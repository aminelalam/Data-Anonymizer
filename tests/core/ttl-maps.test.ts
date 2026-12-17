import { describe, expect, it } from "vitest";
import {
  DAY_MS,
  DEFAULT_TTL_DAYS,
  EXPIRED_MAP_ERROR,
  MAX_IMPORT_BYTES,
  computeExpiresAt,
  deleteMap,
  formatRemainingTtl,
  importEncryptedMap,
  isExpired,
  isResponsePairs,
  listMapEntries,
  purgeAllMaps,
  purgeExpiredMaps,
  saveMap,
  unlockMap,
} from "../../src/local-maps";

const BASE_NOW = Date.UTC(2026, 0, 15, 12, 0, 0);

describe("TTL de mapas temporales cifrados", () => {
  it("calcula expiresAt para días válidos y omite caducidad en valores nulos o no positivos", () => {
    expect(DEFAULT_TTL_DAYS).toBe(7);
    expect(computeExpiresAt(7, BASE_NOW)).toBe(BASE_NOW + 7 * DAY_MS);
    expect(computeExpiresAt(3, BASE_NOW)).toBe(BASE_NOW + 3 * DAY_MS);
    expect(computeExpiresAt(1, BASE_NOW)).toBe(BASE_NOW + DAY_MS);

    expect(computeExpiresAt(null, BASE_NOW)).toBeUndefined();
    expect(computeExpiresAt(undefined, BASE_NOW)).toBeUndefined();
    expect(computeExpiresAt(0, BASE_NOW)).toBeUndefined();
    expect(computeExpiresAt(-5, BASE_NOW)).toBeUndefined();
    expect(computeExpiresAt(Number.NaN, BASE_NOW)).toBeUndefined();
    expect(computeExpiresAt(Number.POSITIVE_INFINITY, BASE_NOW)).toBeUndefined();
  });

  it("evalúa isExpired en frontera exacta, pasado, futuro y sin caducidad", () => {
    expect(isExpired(undefined, BASE_NOW)).toBe(false);
    expect(isExpired(null, BASE_NOW)).toBe(false);
    expect(isExpired(Number.NaN, BASE_NOW)).toBe(false);

    expect(isExpired(BASE_NOW + 1, BASE_NOW)).toBe(false);
    expect(isExpired(BASE_NOW + DAY_MS, BASE_NOW)).toBe(false);

    expect(isExpired(BASE_NOW, BASE_NOW)).toBe(true);
    expect(isExpired(BASE_NOW - 1, BASE_NOW)).toBe(true);
    expect(isExpired(BASE_NOW - 7 * DAY_MS, BASE_NOW)).toBe(true);
  });

  it("formatea el tiempo restante de caducidad con singular, plural y aviso <24 h", () => {
    expect(formatRemainingTtl(undefined, BASE_NOW)).toBeNull();
    expect(formatRemainingTtl(null, BASE_NOW)).toBeNull();
    expect(formatRemainingTtl(Number.NaN, BASE_NOW)).toBeNull();

    expect(formatRemainingTtl(BASE_NOW, BASE_NOW)).toMatch(/caducado/i);
    expect(formatRemainingTtl(BASE_NOW - 1000, BASE_NOW)).toMatch(/caducado/i);

    expect(formatRemainingTtl(BASE_NOW + 60_000, BASE_NOW)).toBe(
      "Caduca en menos de 24 h",
    );
    expect(formatRemainingTtl(BASE_NOW + DAY_MS - 1, BASE_NOW)).toBe(
      "Caduca en menos de 24 h",
    );

    expect(formatRemainingTtl(BASE_NOW + DAY_MS, BASE_NOW)).toBe(
      "Se borrará automáticamente en 1 día",
    );
    expect(formatRemainingTtl(BASE_NOW + 5.5 * DAY_MS, BASE_NOW)).toBe(
      "Se borrará automáticamente en 6 días",
    );
    expect(formatRemainingTtl(BASE_NOW + 7 * DAY_MS, BASE_NOW)).toBe(
      "Se borrará automáticamente en 7 días",
    );
  });

  it("rechaza importaciones .pliegomap por encima del límite de 5 MB", async () => {
    expect(MAX_IMPORT_BYTES).toBe(5 * 1024 * 1024);
    const oversized = "a".repeat(MAX_IMPORT_BYTES + 1);
    await expect(importEncryptedMap(oversized)).rejects.toThrow(/5 MB/);
  });

  it("acepta al abrir las equivalencias que genera el escalado proporcional", () => {
    expect(
      isResponsePairs([
        ["[CLIENTE_1]", "Acme SL"],
        ["902,46", "1234,56"],
        ["902.46", "1234,56"],
        ["-12,50 €", "-17,10 €"],
        ["__SCALE_FACTOR__", "0.731"],
        ["__SCALED_COLS__", '["Tabla!B"]'],
      ]),
    ).toBe(true);
    expect(isResponsePairs({})).toBe(false);
    expect(isResponsePairs([["", "x"]])).toBe(false);
    expect(isResponsePairs([["[CLIENTE_1]"]])).toBe(false);
    expect(isResponsePairs([["[CLIENTE_1]", 7]])).toBe(false);
  });

  it("exporta la API completa de gestión y purga de mapas", () => {
    expect(EXPIRED_MAP_ERROR).toBe(
      "Este mapa temporal ha caducado y se ha eliminado automáticamente.",
    );
    expect(typeof saveMap).toBe("function");
    expect(typeof listMapEntries).toBe("function");
    expect(typeof unlockMap).toBe("function");
    expect(typeof deleteMap).toBe("function");
    expect(typeof purgeExpiredMaps).toBe("function");
    expect(typeof purgeAllMaps).toBe("function");
    expect(typeof importEncryptedMap).toBe("function");
  });
});
