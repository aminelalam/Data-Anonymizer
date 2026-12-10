import test from "node:test";
import assert from "node:assert/strict";
import { scoreDocument } from "./diagnostico.mjs";

test("separa omisión, cobertura parcial, tratamiento residual y cobertura por unión", () => {
  const text = "😀 Mr Sol, AB y XY";
  const ranges = [
    [2, 8, "PERSON"],
    [10, 12, "CODE"],
    [15, 17, "CODE"],
  ];
  const gold = ranges.map(([start_offset, end_offset, entity_type]) => ({
    start_offset,
    end_offset,
    entity_type,
    identifier_type: "DIRECT",
    span_text: Array.from(text).slice(start_offset, end_offset).join(""),
  }));
  const report = {
    categories: {},
    identifierTypes: {},
    typeByIdentifier: {},
    residualDirectGroups: {},
    characters: 0,
    charactersSuppressed: 0,
    proposalsOutsideRequired: 0,
  };
  const result = scoreDocument(
    text,
    gold,
    [
      [0, 1],
      [5, 8],
      [15, 16],
      [16, 17],
    ],
    report,
  );
  assert.deepEqual(report.identifierTypes.DIRECT, {
    total: 3,
    covered: 1,
    partial: 1,
    untouched: 1,
    onlyTitleVisible: 1,
  });
  assert.equal(report.proposalsOutsideRequired, 1);
  assert.equal(result.directBeyondTitle, true);
  assert.equal(result.quasiMissed, false);
  assert.deepEqual(report.residualDirectGroups, {
    solo_tratamiento_civil: 1,
    codigo_con_letras: 1,
  });
});
