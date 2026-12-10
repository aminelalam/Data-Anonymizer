function residualGroup(mention, title, onlyTitle) {
  const value = mention.span_text;
  if (onlyTitle)
    return /^dr\b/iu.test(value)
      ? "solo_tratamiento_profesional"
      : "solo_tratamiento_civil";
  if (mention.entity_type === "PERSON") {
    if (title) return "persona_con_tratamiento";
    if (/\b\p{L}\./u.test(value)) return "persona_con_inicial";
    return /\s/u.test(value.trim())
      ? "persona_varias_palabras"
      : "persona_una_palabra";
  }
  if (mention.entity_type === "CODE") {
    if (/^\d+\/\d+$/u.test(value)) return "codigo_numerico_con_barra";
    return /\p{L}/u.test(value) ? "codigo_con_letras" : "codigo_otro_formato";
  }
  return mention.entity_type;
}

// Both gold and predictions use Unicode code points here. No document text is stored.
export function scoreDocument(text, mentions, spans, report) {
  const chars = Array.from(text);
  const predicted = new Uint8Array(chars.length);
  for (const [a, b] of spans) predicted.fill(1, a, b);
  const required = new Uint8Array(chars.length);
  let missed = false,
    directMissed = false,
    directPresent = false,
    quasiMissed = false,
    directBeyondTitle = false;
  for (const m of mentions) {
    const a = m.start_offset,
      b = m.end_offset;
    required.fill(1, a, b);
    const covered = predicted.subarray(a, b).reduce((n, x) => n + x, 0);
    const state =
      covered === b - a ? "covered" : covered ? "partial" : "untouched";
    // A narrow diagnostic: precisely the initial honorific and its separator remain.
    const title = /^(?:mr|mrs|ms|dr|miss)\.?\s+/iu.exec(m.span_text);
    const titleOnly =
      state === "partial" &&
      m.entity_type === "PERSON" &&
      title &&
      !predicted.subarray(a, a + title[0].length).some(Boolean) &&
      predicted.subarray(a + title[0].length, b).every(Boolean);
    for (const [table, key] of [
      [report.categories, m.entity_type],
      [report.identifierTypes, m.identifier_type],
      [report.typeByIdentifier, m.identifier_type + "/" + m.entity_type],
    ]) {
      const row = (table[key] ??= {
        total: 0,
        covered: 0,
        partial: 0,
        untouched: 0,
        onlyTitleVisible: 0,
      });
      row.total++;
      row[state]++;
      if (titleOnly) row.onlyTitleVisible++;
    }
    if (m.identifier_type === "DIRECT") directPresent = true;
    if (state !== "covered") {
      missed = true;
      if (m.identifier_type === "DIRECT") {
        directMissed = true;
        if (!titleOnly) directBeyondTitle = true;
        const group = residualGroup(m, title, titleOnly);
        report.residualDirectGroups[group] =
          (report.residualDirectGroups[group] ?? 0) + 1;
      } else if (m.identifier_type === "QUASI") quasiMissed = true;
    }
  }
  report.proposalsOutsideRequired += spans.filter(
    ([a, b]) => !required.subarray(a, b).some(Boolean),
  ).length;
  report.characters += chars.length;
  report.charactersSuppressed += predicted.reduce((n, x) => n + x, 0);
  return {
    missed,
    directMissed,
    directPresent,
    directBeyondTitle,
    quasiMissed,
  };
}
