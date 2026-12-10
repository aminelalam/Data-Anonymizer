# Design System: Pliego · Ofuscador Local de Documentos

## 1. Visual Theme & Atmosphere

**Pliego** is an archival-grade, zero-telemetry local document privacy instrument built for legal, financial, HR, and consulting teams preparing real files (`.xlsx`, `.docx`, `.pdf`, `.eml`, `.csv`, scanned images, `.zip` dossiers) before sharing them with external AI tools — and restoring original entities afterward via AES-GCM encrypted maps.

- **Mood:** Calm, clear, bright Swiss-editorial precision. Warm archival paper surfaces, crisp pure white folio cards, deep botanical forest accent, and monospace semantic redaction tokens.
- **Density:** Daily App Balanced (`5/10`) in Entrada and Resultado; Focused Analytical (`6.5/10`) in Revisión por columnas and Revisión detallada.
- **Variance:** Asymmetric functional hierarchy (`5/10`) — a `1.65 : 1` primary-folio + contextual-companion split on Stage 0, shifting to a unified full-alignment `1120px` workspace grid on Stages 1 and 2.
- **Motion:** Restrained tactile physics (`4/10`) — crisp `150ms–220ms` decelerated transitions (`cubic-bezier(0.2, 0, 0, 1)`), tactile `0.97` press scale, gated under `@media (prefers-reduced-motion: no-preference)`.
- **Strict Security Constraint:** 100% offline-ready under `Content-Security-Policy: default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self' data: blob:;`. Zero external CDNs, zero inline `style=""` attributes, zero unrequested browser storage writes.

---

## 2. Color Palette & Semantic Roles

All colors are calibrated for WCAG 2.2 AA/AAA legibility (`>= 4.5:1` body text, `>= 3:1` UI boundaries and focus indicators).

### Surface & Neutral Ramp (Warm Archival Paper)
- **Archival Paper (`#F6F5F0`)** — `--surface-canvas` · Primary page background and solid sticky header.
- **Pure Folio (`#FFFFFF`)** — `--surface-elevated` · Elevated primary workspace cards, inputs, tables, and sticky confirmation footer.
- **Vellum Tint (`#EFECE4`)** — `--surface-subtle` · Contextual companion sidebar, table headers, and segmented tab tracks.
- **Paper Well (`#F4F2EC`)** — `--surface-well` · Dropzone interior, comparison strips, and code blocks.
- **Hairline Rule (`#DFDCD2`)** — `--border-subtle` · Structural card edges and table dividers.
- **Control Stroke (`#C2BEB1`)** — `--border-control` · Interactive borders for inputs, selects, and secondary buttons.

### Ink Ramp (Never Pure Black)
- **Charcoal Ink (`#181A18`)** — `--ink-primary` · Headings, primary labels, data values (`16.8:1` on Pure Folio).
- **Slate Graphite (`#454C47`)** — `--ink-secondary` · Body copy and descriptions (`8.6:1` on Pure Folio).
- **Muted Pewter (`#5E6660`)** — `--ink-muted` · Captions, row counters, column letters (`5.7:1` on Pure Folio).

### Brand Accent Ramp (Single Primary Accent: Deep Archival Forest)
- **Deep Archival Forest (`#1A4D3E`)** — `--accent-solid` · Singular primary CTA fill, active step badge, active pill filter, and focus ring (`9.7:1` with Pure Folio text).
- **Deep Canopy (`#133A2E`)** — `--accent-hover` · Primary CTA hover/active fill.
- **Botanical Wash (`#E9F3EF`)** — `--accent-soft` · Local-only security pill, semantic `[ETIQUETA_1]` redaction badges, active dropzone state, and Track 1 original-export card.
- **Sage Hairline (`#B6D3C8`)** — `--accent-border` · Border for accent-tinted pills, tags, and featured export cards.

### Functional Status Ramps
- **Ochre Amber (`#7D4608` ink / `#FDF6E4` surface / `#E5C889` border)** — NER suggestions, coverage notices, and leak-conflict panels.
- **Slate Cobalt (`#1E436B` ink / `#EDF3FA` surface / `#B9CEE6` border)** — Proportional numeric scaling (`×factor`) previews.
- **Burgundy Rust (`#8E2424` ink / `#FDF0F0` surface / `#E6BABA` border)** — Destructive map deletion confirmation and omitted cell tags.

---

## 3. Typography Rules

- **Primary Interface & Display:** `"Geist Variable"` (bundled locally via `@fontsource-variable/geist`).
- **Monospace Data & Tokens:** `"Geist Mono Variable"` (bundled locally via `@fontsource-variable/geist-mono`).
- **Prohibited:** `Inter`, generic serifs, `font-weight > 700`, italic text.
- **Accessibility & Mobile Safety:** `1rem` (`16px`) on inputs/selects at `<= 640px`, `tabular-nums` on counters and tables, `text-wrap: balance` on headings, `text-wrap: pretty` on paragraphs.

Hola, prueba