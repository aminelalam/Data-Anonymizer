import { expect, it } from "vitest";
import { CaseEngine } from "../../src/core";
import type { Block } from "../../src/adapters/types";

const paragraph = (id: string, text: string): Block => ({
  id,
  text,
  location: id,
  kind: "paragraph",
});

it("encuentra indicios al otro lado de un salto de página y mantiene decisiones separadas", () => {
  const a = paragraph(
    "a",
    "😀 Nila de Bruma remitió el informe 43215/26. Horas revisadas: 17.",
  );
  const b = paragraph(
    "b",
    "La solicitante, Nila de Bruma, vive en Vallclara. Expedientes núm. 43215/26 y 43921/26.",
  );
  const engine = new CaseEngine([a, b]);
  const names = engine.findings.filter((f) => f.category === "PERSONA");
  expect(names).toHaveLength(2);
  for (const f of engine.findings) engine.decide(f.id, { action: "replace" });
  engine.approve();
  const answer = engine.export({ kind: "text", blockIds: ["a", "b"] });
  expect(answer).toContain(
    "😀 [PERSONA_1] remitió el informe [ID_INTERNO_1]. Horas revisadas: 17.",
  );
  expect(answer).toContain("La solicitante, [PERSONA_2], vive en [LUGAR_1].");
  expect(answer).not.toMatch(/Bruma|Vallclara|43215|43921/);
  expect(engine.restore("[PERSONA_1]").text).toBe("Nila de Bruma");
});

it("cubre tratamientos civiles, iniciales, apóstrofes y los dos números de una lista", () => {
  const text =
    "Applications (nos. 80125/19 and 80126/19) were lodged by Ms A.B. d’Alba and Mr X. O’Luna.";
  const engine = new CaseEngine([paragraph("p", text)]);
  const found = engine.findings.map((f) => text.slice(f.start, f.end));
  expect(found).toEqual([
    "80125/19",
    "80126/19",
    "Ms A.B. d’Alba",
    "Mr X. O’Luna",
  ]);
});

it("respeta mayúsculas, offsets originales y palabras compuestas en catalán", () => {
  const text =
    "La sol·licitant, Nu\u0301ria Serra, viu a Rocaforta. El total és de 60 hores.";
  const engine = new CaseEngine([paragraph("p", text)]);
  expect(
    engine.findings.map((f) => [f.category, text.slice(f.start, f.end)]),
  ).toEqual([
    ["PERSONA", "Nu\u0301ria Serra"],
    ["LUGAR", "Rocaforta"],
  ]);
});

it("mantiene medidas, citas y actores genéricos que sostienen la consulta", () => {
  const text =
    "The applicant submitted 3/12 of the total. The Court referred to Article 6. " +
    "It was represented by the finance team. Pliego Grove District Court received the report.";
  const engine = new CaseEngine([paragraph("p", text)]);
  expect(
    engine.findings.map((f) => [f.category, text.slice(f.start, f.end)]),
  ).toEqual([["ORGANIZACION", "Pliego Grove District Court"]]);
});

it("también propone una localidad que se repite sin la frase de residencia", () => {
  const a = paragraph(
    "a",
    "Rocaforta received the same 42 units. Rocafortana kept 19 units.",
  );
  const b = paragraph("b", "The applicant lives in Rocaforta.");
  const engine = new CaseEngine([a, b]);
  expect(engine.findings.filter((f) => f.category === "LUGAR")).toHaveLength(2);
  for (const f of engine.findings) engine.decide(f.id, { action: "suppress" });
  engine.approve();
  expect(engine.export({ kind: "text", blockIds: ["a", "b"] })).toBe(
    " received the same 42 units. Rocafortana kept 19 units.\nThe applicant lives in .",
  );
});
