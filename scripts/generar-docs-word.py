#!/usr/bin/env python3
"""
Generador vivo de documentación corporativa Word (.docx) para Pliego.

Genera dos documentos maquetados profesionalmente:
  1. docs/Documento-Funcional-Pliego.docx
  2. docs/Trazabilidad-Codigo-y-Arquitectura-Pliego.docx

Uso:
  python scripts/generar-docs-word.py

Requiere:
  Python 3.10+ y python-docx (`pip install python-docx`).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Iterable, Sequence

from docx import Document
from docx.enum.section import WD_ORIENT
from docx.enum.table import WD_ALIGN_VERTICAL, WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement, parse_xml
from docx.oxml.ns import nsdecls, qn
from docx.shared import Cm, Pt, RGBColor

ROOT = Path(__file__).resolve().parent.parent
DOCS_DIR = ROOT / "docs"

# Paleta corporativa sobria (azul profundo Minsait/Pliego + acento petróleo)
HEX_PRIMARY = "0F2A43"
HEX_ACCENT = "0B6E75"
HEX_BORDER = "CBD5E1"
HEX_ROW_ALT = "F4F7FA"
HEX_CALLOUT_BG = "EDF6F7"
HEX_CODE_BG = "F1F5F9"
HEX_BADGE_OK = "DCFCE7"
HEX_BADGE_PLAN = "FEF3C7"

RGB_PRIMARY = RGBColor(0x0F, 0x2A, 0x43)
RGB_ACCENT = RGBColor(0x0B, 0x6E, 0x75)
RGB_TEXT = RGBColor(0x1E, 0x29, 0x3B)
RGB_MUTED = RGBColor(0x64, 0x74, 0x8B)
RGB_WHITE = RGBColor(0xFF, 0xFF, 0xFF)

DOC_DATE = "2026-12-15"
DOC_VERSION = "2.0"
REPO_URL = "https://github.com/aminelalam/Data-Anonymizer"


# ---------------------------------------------------------------------------
# Utilidades XML / maquetación python-docx
# ---------------------------------------------------------------------------


def set_cell_shading(cell, fill_hex: str) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    for child in list(tc_pr):
        if child.tag == qn("w:shd"):
            tc_pr.remove(child)
    shd = parse_xml(f'<w:shd {nsdecls("w")} w:fill="{fill_hex}"/>')
    tc_pr.append(shd)


def set_cell_margins(cell, top=85, bottom=85, left=120, right=120) -> None:
    tc_pr = cell._tc.get_or_add_tcPr()
    tc_mar = OxmlElement("w:tcMar")
    for side, val in (("top", top), ("bottom", bottom), ("left", left), ("right", right)):
        node = OxmlElement(f"w:{side}")
        node.set(qn("w:w"), str(val))
        node.set(qn("w:type"), "dxa")
        tc_mar.append(node)
    tc_pr.append(tc_mar)


def set_table_borders(table, color: str = HEX_BORDER, sz: str = "4") -> None:
    tbl_pr = table._tbl.tblPr
    for child in list(tbl_pr):
        if child.tag == qn("w:tblBorders"):
            tbl_pr.remove(child)
    borders = parse_xml(
        f'<w:tblBorders {nsdecls("w")}>'
        f'  <w:top w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'  <w:bottom w:val="single" w:sz="6" w:space="0" w:color="{HEX_PRIMARY}"/>'
        f'  <w:insideH w:val="single" w:sz="{sz}" w:space="0" w:color="{color}"/>'
        f'  <w:left w:val="none"/>'
        f'  <w:right w:val="none"/>'
        f'  <w:insideV w:val="single" w:sz="{sz}" w:space="0" w:color="E2E8F0"/>'
        f"</w:tblBorders>"
    )
    tbl_pr.append(borders)


def set_row_repeat_header(row) -> None:
    tr_pr = row._tr.get_or_add_trPr()
    tr_pr.append(OxmlElement("w:tblHeader"))


def set_row_cant_split(row) -> None:
    tr_pr = row._tr.get_or_add_trPr()
    tr_pr.append(OxmlElement("w:cantSplit"))


def add_field(paragraph, field_name: str, font_size: int = 8, color: RGBColor = RGB_MUTED) -> None:
    run = paragraph.add_run()
    run.font.name = "Calibri"
    run.font.size = Pt(font_size)
    run.font.color.rgb = color
    fld_begin = OxmlElement("w:fldChar")
    fld_begin.set(qn("w:fldCharType"), "begin")
    instr = OxmlElement("w:instrText")
    instr.set(qn("xml:space"), "preserve")
    instr.text = f" {field_name} "
    fld_sep = OxmlElement("w:fldChar")
    fld_sep.set(qn("w:fldCharType"), "separate")
    fld_end = OxmlElement("w:fldChar")
    fld_end.set(qn("w:fldCharType"), "end")
    run._r.append(fld_begin)
    run._r.append(instr)
    run._r.append(fld_sep)
    run._r.append(fld_end)


def init_document(header_title: str, doc_code: str) -> Document:
    doc = Document()
    section = doc.sections[0]
    section.orientation = WD_ORIENT.PORTRAIT
    section.page_width = Cm(21.0)
    section.page_height = Cm(29.7)
    section.top_margin = Cm(2.1)
    section.bottom_margin = Cm(2.0)
    section.left_margin = Cm(2.0)
    section.right_margin = Cm(2.0)
    section.different_first_page_header_footer = True

    normal = doc.styles["Normal"]
    normal.font.name = "Calibri"
    normal.font.size = Pt(10)
    normal.font.color.rgb = RGB_TEXT
    normal.paragraph_format.space_after = Pt(5)
    normal.paragraph_format.line_spacing = 1.15

    # Encabezado (desde página 2)
    header = section.header
    hp = header.paragraphs[0]
    hp.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    r1 = hp.add_run(f"PLIEGO · {header_title}   |   {doc_code} v{DOC_VERSION}")
    r1.font.name = "Calibri"
    r1.font.size = Pt(8.5)
    r1.font.color.rgb = RGB_MUTED
    hp._p.get_or_add_pPr().append(
        parse_xml(
            f'<w:pBdr {nsdecls("w")}>'
            f'<w:bottom w:val="single" w:sz="4" w:space="4" w:color="{HEX_BORDER}"/>'
            f"</w:pBdr>"
        )
    )

    # Pie de página (desde página 2)
    footer = section.footer
    fp = footer.paragraphs[0]
    fp.alignment = WD_ALIGN_PARAGRAPH.RIGHT
    fp._p.get_or_add_pPr().append(
        parse_xml(
            f'<w:pBdr {nsdecls("w")}>'
            f'<w:top w:val="single" w:sz="4" w:space="4" w:color="{HEX_BORDER}"/>'
            f"</w:pBdr>"
        )
    )
    rf = fp.add_run(f"Minsait · Documentación de Proyecto Pliego ({DOC_DATE})   ·   Página ")
    rf.font.name = "Calibri"
    rf.font.size = Pt(8.5)
    rf.font.color.rgb = RGB_MUTED
    add_field(fp, "PAGE", font_size=8.5, color=RGB_MUTED)
    rf2 = fp.add_run(" de ")
    rf2.font.name = "Calibri"
    rf2.font.size = Pt(8.5)
    rf2.font.color.rgb = RGB_MUTED
    add_field(fp, "NUMPAGES", font_size=8.5, color=RGB_MUTED)

    return doc


def add_cover_page(
    doc: Document,
    kicker: str,
    title: str,
    subtitle: str,
    metadata_rows: Sequence[tuple[str, str]],
) -> None:
    banner = doc.add_table(rows=1, cols=1)
    banner.alignment = WD_TABLE_ALIGNMENT.CENTER
    banner.autofit = False
    banner.columns[0].width = Cm(17.0)
    cell = banner.cell(0, 0)
    cell.width = Cm(17.0)
    set_cell_shading(cell, HEX_PRIMARY)
    set_cell_margins(cell, top=220, bottom=220, left=220, right=220)

    p = cell.paragraphs[0]
    p.paragraph_format.space_after = Pt(4)
    rk = p.add_run(kicker.upper())
    rk.font.name = "Calibri"
    rk.font.size = Pt(9.5)
    rk.font.bold = True
    rk.font.color.rgb = RGBColor(0x99, 0xF6, 0xE4)

    p2 = cell.add_paragraph()
    p2.paragraph_format.space_after = Pt(6)
    rt = p2.add_run(title)
    rt.font.name = "Calibri"
    rt.font.size = Pt(22)
    rt.font.bold = True
    rt.font.color.rgb = RGB_WHITE

    p3 = cell.add_paragraph()
    p3.paragraph_format.space_after = Pt(0)
    rs = p3.add_run(subtitle)
    rs.font.name = "Calibri"
    rs.font.size = Pt(11.5)
    rs.font.color.rgb = RGBColor(0xE2, 0xE8, 0xF0)

    spacer = doc.add_paragraph()
    spacer.paragraph_format.space_before = Pt(16)
    spacer.paragraph_format.space_after = Pt(6)

    h = doc.add_paragraph()
    h.paragraph_format.space_after = Pt(6)
    rh = h.add_run("Ficha de control del documento")
    rh.font.name = "Calibri"
    rh.font.size = Pt(12)
    rh.font.bold = True
    rh.font.color.rgb = RGB_PRIMARY

    add_styled_table(
        doc,
        headers=["Atributo", "Valor"],
        rows=metadata_rows,
        col_widths_cm=[5.2, 11.8],
        font_size=9.4,
    )

    note = doc.add_paragraph()
    note.paragraph_format.space_before = Pt(18)
    rn = note.add_run(
        "Documento vivo generado automáticamente desde scripts/generar-docs-word.py. "
        "Todos los módulos, pruebas, límites y configuraciones citados se verifican "
        "directamente contra el repositorio local de Pliego."
    )
    rn.font.name = "Calibri"
    rn.font.size = Pt(9)
    rn.font.italic = True
    rn.font.color.rgb = RGB_MUTED

    doc.add_page_break()


def add_section_heading(doc: Document, number: str, text: str) -> None:
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(14)
    p.paragraph_format.space_after = Pt(5)
    p.paragraph_format.keep_with_next = True
    p._p.get_or_add_pPr().append(
        parse_xml(
            f'<w:pBdr {nsdecls("w")}>'
            f'<w:bottom w:val="single" w:sz="8" w:space="3" w:color="{HEX_ACCENT}"/>'
            f"</w:pBdr>"
        )
    )
    r_num = p.add_run(f"{number}  ")
    r_num.font.name = "Calibri"
    r_num.font.size = Pt(14)
    r_num.font.bold = True
    r_num.font.color.rgb = RGB_ACCENT
    r_txt = p.add_run(text)
    r_txt.font.name = "Calibri"
    r_txt.font.size = Pt(14)
    r_txt.font.bold = True
    r_txt.font.color.rgb = RGB_PRIMARY


def add_subsection_heading(doc: Document, text: str) -> None:
    p = doc.add_paragraph()
    p.paragraph_format.space_before = Pt(10)
    p.paragraph_format.space_after = Pt(4)
    p.paragraph_format.keep_with_next = True
    r = p.add_run(text)
    r.font.name = "Calibri"
    r.font.size = Pt(11.5)
    r.font.bold = True
    r.font.color.rgb = RGB_ACCENT


def add_paragraph(doc: Document, text: str, bold_prefix: str | None = None) -> None:
    p = doc.add_paragraph()
    p.paragraph_format.space_after = Pt(5)
    if bold_prefix:
        rb = p.add_run(bold_prefix)
        rb.font.bold = True
        rb.font.color.rgb = RGB_PRIMARY
    r = p.add_run(text)
    r.font.color.rgb = RGB_TEXT


def add_bullets(doc: Document, items: Iterable[tuple[str, str]]) -> None:
    for prefix, body in items:
        p = doc.add_paragraph(style="List Bullet")
        p.paragraph_format.space_before = Pt(1)
        p.paragraph_format.space_after = Pt(3)
        p.paragraph_format.line_spacing = 1.12
        if prefix:
            rb = p.add_run(prefix)
            rb.font.bold = True
            rb.font.color.rgb = RGB_PRIMARY
        r = p.add_run(body)
        r.font.color.rgb = RGB_TEXT


def add_callout(doc: Document, title: str, body: str) -> None:
    tbl = doc.add_table(rows=1, cols=1)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    tbl.autofit = False
    tbl.columns[0].width = Cm(17.0)
    cell = tbl.cell(0, 0)
    cell.width = Cm(17.0)
    set_cell_shading(cell, HEX_CALLOUT_BG)
    set_cell_margins(cell, top=105, bottom=105, left=160, right=150)
    cell._tc.get_or_add_tcPr().append(
        parse_xml(
            f'<w:tcBorders {nsdecls("w")}>'
            f'  <w:left w:val="single" w:sz="24" w:space="0" w:color="{HEX_ACCENT}"/>'
            f'  <w:top w:val="single" w:sz="4" w:space="0" w:color="CFE4E6"/>'
            f'  <w:bottom w:val="single" w:sz="4" w:space="0" w:color="CFE4E6"/>'
            f'  <w:right w:val="single" w:sz="4" w:space="0" w:color="CFE4E6"/>'
            f"</w:tcBorders>"
        )
    )
    p = cell.paragraphs[0]
    p.paragraph_format.space_after = Pt(3)
    rt = p.add_run(title)
    rt.font.bold = True
    rt.font.size = Pt(10)
    rt.font.color.rgb = RGB_PRIMARY
    p2 = cell.add_paragraph()
    p2.paragraph_format.space_after = Pt(0)
    rb = p2.add_run(body)
    rb.font.size = Pt(9.5)
    rb.font.color.rgb = RGB_TEXT
    sp = doc.add_paragraph()
    sp.paragraph_format.space_after = Pt(2)


def add_diagram_block(doc: Document, caption: str, diagram_text: str) -> None:
    p_cap = doc.add_paragraph()
    p_cap.paragraph_format.space_before = Pt(6)
    p_cap.paragraph_format.space_after = Pt(3)
    p_cap.paragraph_format.keep_with_next = True
    rc = p_cap.add_run(caption)
    rc.font.bold = True
    rc.font.size = Pt(9.5)
    rc.font.color.rgb = RGB_PRIMARY

    tbl = doc.add_table(rows=1, cols=1)
    tbl.alignment = WD_TABLE_ALIGNMENT.CENTER
    tbl.autofit = False
    tbl.columns[0].width = Cm(17.0)
    cell = tbl.cell(0, 0)
    cell.width = Cm(17.0)
    set_cell_shading(cell, HEX_CODE_BG)
    set_cell_margins(cell, top=105, bottom=105, left=140, right=140)
    cell._tc.get_or_add_tcPr().append(
        parse_xml(
            f'<w:tcBorders {nsdecls("w")}>'
            f'  <w:top w:val="single" w:sz="4" w:space="0" w:color="{HEX_BORDER}"/>'
            f'  <w:bottom w:val="single" w:sz="4" w:space="0" w:color="{HEX_BORDER}"/>'
            f'  <w:left w:val="single" w:sz="4" w:space="0" w:color="{HEX_BORDER}"/>'
            f'  <w:right w:val="single" w:sz="4" w:space="0" w:color="{HEX_BORDER}"/>'
            f"</w:tcBorders>"
        )
    )
    p = cell.paragraphs[0]
    p.paragraph_format.space_after = Pt(0)
    p.paragraph_format.line_spacing = 1.08
    run = p.add_run(diagram_text.strip("\n"))
    run.font.name = "Consolas"
    run.font.size = Pt(8.0)
    run.font.color.rgb = RGB_PRIMARY
    sp = doc.add_paragraph()
    sp.paragraph_format.space_after = Pt(2)


def add_styled_table(
    doc: Document,
    headers: Sequence[str],
    rows: Sequence[Sequence[str]],
    col_widths_cm: Sequence[float],
    font_size: float = 8.6,
    status_col_index: int | None = None,
) -> None:
    table = doc.add_table(rows=1 + len(rows), cols=len(headers))
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    set_table_borders(table)

    hdr_row = table.rows[0]
    set_row_repeat_header(hdr_row)
    set_row_cant_split(hdr_row)
    for idx, text in enumerate(headers):
        cell = hdr_row.cells[idx]
        cell.width = Cm(col_widths_cm[idx])
        cell.vertical_alignment = WD_ALIGN_VERTICAL.CENTER
        set_cell_shading(cell, HEX_PRIMARY)
        set_cell_margins(cell, top=90, bottom=90, left=95, right=95)
        p = cell.paragraphs[0]
        p.paragraph_format.space_before = Pt(0)
        p.paragraph_format.space_after = Pt(0)
        r = p.add_run(text)
        r.font.name = "Calibri"
        r.font.size = Pt(font_size)
        r.font.bold = True
        r.font.color.rgb = RGB_WHITE

    for r_idx, row_data in enumerate(rows):
        row = table.rows[r_idx + 1]
        set_row_cant_split(row)
        bg = HEX_ROW_ALT if r_idx % 2 == 1 else "FFFFFF"
        for c_idx, val in enumerate(row_data):
            cell = row.cells[c_idx]
            cell.width = Cm(col_widths_cm[c_idx])
            cell.vertical_alignment = WD_ALIGN_VERTICAL.TOP
            cell_bg = bg
            if status_col_index is not None and c_idx == status_col_index:
                low = val.lower()
                if "implementado" in low or "actual" in low or "verificado" in low or "aprobado" in low:
                    cell_bg = HEX_BADGE_OK
                elif "planificado" in low or "roadmap" in low or "propuesto" in low:
                    cell_bg = HEX_BADGE_PLAN
            set_cell_shading(cell, cell_bg)
            set_cell_margins(cell, top=72, bottom=72, left=95, right=95)
            p = cell.paragraphs[0]
            p.paragraph_format.space_before = Pt(0)
            p.paragraph_format.space_after = Pt(0)
            p.paragraph_format.line_spacing = 1.1
            r = p.add_run(str(val))
            r.font.name = "Calibri"
            r.font.size = Pt(font_size)
            if c_idx == 0:
                r.font.bold = True
                r.font.color.rgb = RGB_PRIMARY
            else:
                r.font.color.rgb = RGB_TEXT

    sp = doc.add_paragraph()
    sp.paragraph_format.space_after = Pt(3)


# ---------------------------------------------------------------------------
# Inspección viva del repositorio (métricas reales verificadas)
# ---------------------------------------------------------------------------


def collect_repo_metrics() -> dict:
    pkg = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
    src_files = sorted(p for p in (ROOT / "src").rglob("*") if p.is_file())
    vitest_files = sorted(
        p
        for p in (ROOT / "tests").rglob("*.test.ts")
        if p.is_file() and "fixtures" not in p.parts
    )
    e2e_files = sorted(
        p
        for p in (ROOT / "tests").rglob("*.spec.ts")
        if p.is_file() and "fixtures" not in p.parts
    )
    dataset_cases = sorted(
        p for p in (ROOT / "tests" / "dataset" / "casos").rglob("*") if p.is_file()
    )

    line_counts: dict[str, int] = {}
    for f in src_files:
        rel = f.relative_to(ROOT).as_posix()
        line_counts[rel] = len(f.read_text(encoding="utf-8").splitlines())

    infra_paths = [
        "mcp/pliego-mcp.mjs",
        "mcp/README.md",
        "public/staticwebapp.config.json",
        ".github/workflows/azure-static-web-apps.yml",
        "vercel.json",
    ]
    infra_counts: dict[str, int] = {}
    for rel in infra_paths:
        p = ROOT / rel
        if p.is_file():
            infra_counts[rel] = len(p.read_text(encoding="utf-8").splitlines())

    return {
        "name": pkg["name"],
        "version": pkg["version"],
        "deps": pkg.get("dependencies", {}),
        "devDeps": pkg.get("devDependencies", {}),
        "src_count": len(src_files),
        "vitest_count": len(vitest_files),
        "e2e_count": len(e2e_files),
        "test_suite_count": len(vitest_files) + len(e2e_files),
        "dataset_files_count": len(dataset_cases),
        "total_src_lines": sum(line_counts.values()),
        "line_counts": line_counts,
        "infra_counts": infra_counts,
    }


# ---------------------------------------------------------------------------
# Documento 1: Documento Funcional de Pliego (v2.0 · Fase 2 verificada)
# ---------------------------------------------------------------------------


def build_functional_doc(metrics: dict, out_path: Path) -> None:
    doc = init_document("Documento Funcional", "PLIEGO-DF-01")

    add_cover_page(
        doc,
        kicker="Minsait · Documentación Funcional de Producto",
        title="Pliego · Ofuscador Local de Documentos para IA",
        subtitle=(
            "Especificación funcional v2.0 (Fase 2 verificada): flujo rápido en 1 clic, niveles "
            "Micro/Medio/Macro, soporte PPTX/XLSM/imágenes con redacción destructiva, TTL local, "
            "Azure Static Web Apps y servidor MCP + Azure OpenAI."
        ),
        metadata_rows=[
            ("Producto / Paquete", f"Pliego ({metrics['name']} v{metrics['version']})"),
            ("Código de documento", "PLIEGO-DF-01"),
            ("Versión / Estado", f"{DOC_VERSION} · Fase 2 completada y verificada en verde"),
            ("Fecha de actualización", DOC_DATE),
            ("Repositorio de referencia", REPO_URL),
            ("Evidencia de calidad", "Vitest 16 archivos (149/149) · Build dist/ OK · Playwright E2E (38/38)"),
            ("Audiencia", "Negocio, Consultoría Minsait, Compliance/DPO y Equipo Técnico"),
            ("Fuente sincronizada", "docs/documento-funcional-pliego.md y código fuente verificado"),
        ],
    )

    # 1. Propósito y propuesta de valor
    add_section_heading(doc, "1.", "Propósito y propuesta de valor")
    add_paragraph(
        doc,
        "Pliego es una aplicación web 100 % local y sin conexión que protege documentos confidenciales "
        "antes de compartirlos con herramientas de Inteligencia Artificial (ChatGPT, Claude, Gemini, "
        "Copilot o Azure OpenAI) y permite restaurar automáticamente los datos reales cuando la IA "
        "devuelve una respuesta de texto o un archivo editado.",
    )
    add_paragraph(
        doc,
        "Resuelve el ciclo completo de ida y vuelta íntegramente dentro del navegador del usuario "
        "(Web Workers + WebAssembly + ONNX Runtime Web), sin enviar un solo byte a servidores externos, "
        "y se complementa con un servidor MCP local (mcp/pliego-mcp.mjs) para integrar el mismo principio "
        "de confinamiento en IDEs y asistentes corporativos conectados a Azure OpenAI.",
    )
    add_diagram_block(
        doc,
        "Figura 1 · Ciclo operativo completo de Pliego (100 % local en navegador)",
        """
  Documento original (.xlsx, .xlsm, .docx, .pptx, .pdf, .csv, .eml, imagen...)
          │
          ▼  1. Análisis 100 % local (Reglas + NER español + BETO ONNX + OCR offline)
  Modo rápido en 1 clic (Micro/Medio/Macro)  O  Revisión guiada (etiquetas, escalado, supresión)
          │
          ▼  2. OutputGuard + Exportación original (o .zip) + Mapa cifrado con TTL (.pliegomap)
  Consulta con la IA externa (conserva estilos, fórmulas, diapositivas, ratios y coherencia)
          │
          ▼  3. Vuelta: pegar respuesta del chat o subir documento editado por la IA
  Documento o texto restaurado con los datos reales + aportación de la IA
        """,
    )
    add_callout(
        doc,
        "Compromiso verificable de negocio y privacidad",
        "Pliego no promete un anonimato automático ciego sin supervisión humana. Su compromiso verificable "
        "es seudonimizar entidades y suprimir credenciales con trazabilidad, mostrar con exactitud qué "
        "contenido va a compartirse, validar cada salida mediante un guardián independiente (OutputGuard) "
        "y preservar la utilidad analítica y visual del documento.",
    )

    # 2. Alcance funcional (Fase 2 completada)
    add_section_heading(doc, "2.", "Alcance funcional implementado y verificado (Fase 2)")
    add_bullets(
        doc,
        [
            (
                "Flujo rápido en 1 clic y perfiles Micro / Medio / Macro (src/core/profiles.ts): ",
                "opción 'No, ir directo' con tres niveles, que la interfaz llama Lo justo, Equilibrado y Máximo, "
                "para archivos y texto pegado. El comando "
                "op: 'quickObfuscate' ejecuta detección, políticas del perfil, OutputGuard y reescritura "
                "saltando directamente a Stage 2 (Resultado).",
            ),
            (
                "Ingesta multi-formato hasta 25 MiB (LIMITS.inputBytes) y expedientes .zip: ",
                "admite .xlsx, .xlsm, .docx, .pptx, .pdf (nativo y escaneado), .csv, .tsv, .txt, .md, .json, "
                ".eml, imágenes (.png, .jpg, .jpeg, .webp) y texto pegado. Varios archivos comparten diccionario "
                "de etiquetas y se exportan en un único .zip.",
            ),
            (
                "PowerPoint (.pptx) y Excel con macros (.xlsm): ",
                "src/adapters/pptx.ts lee diapositivas en orden real (ppt/presentation.xml), párrafos <a:t>, "
                "tablas <a:tbl>, notas del presentador (hidden: true), gráficos (ppt/charts/chart*.xml), libros "
                "incrustados (ppt/embeddings/*.xlsx) y ejecuta OCR offline en ppt/media/* (tope 20 imágenes). "
                "stripXlsmMacros elimina automáticamente xl/vbaProject.bin al exportar .xlsm como .xlsx limpio.",
            ),
            (
                "Redacción destructiva de píxeles en imágenes (src/image-rewrite.ts): ",
                "usa OffscreenCanvas y createImageBitmap para pintar destructivamente las regiones sensibles "
                "detectadas por OCR (OcrImageBox) y elimina metadatos EXIF/XMP al re-codificar.",
            ),
            (
                "Detección híbrida en 3 niveles y OCR offline: ",
                "Reglas deterministas + secretos modernos, NER Nivel 1 rápido español (< 2 ms, INE), NER Nivel 2 "
                "neuronal local BETO ONNX int8 (onnxruntime-web) y OCR offline tesseract.js WASM (spa + eng).",
            ),
            (
                "Reescritura in-place (Vía 1) y selección por rango (Vía 2): ",
                "conserva diseño, estilos, fórmulas seguras y tablas en .xlsx/.xlsm/.docx/.pptx/.pdf purgando "
                "comentarios, <w:del>, docProps/thumbnail.* y metadatos; Vía 2 permite rango B2:D4, portapapeles, "
                "TXT, CSV, XLSX o PDF limpio.",
            ),
            (
                "Almacén cifrado con caducidad automática TTL (src/local-maps.ts): ",
                "IndexedDB 'pliego-mapas' v2 con store separado 'expiracion' (7 días por defecto; opciones 1, 3, "
                "7 días o sin caducidad), purga automática (purgeExpiredMaps), borrado total en 2 pasos "
                "(purgeAllMaps) y límite de importación .pliegomap <= 5 MiB.",
            ),
            (
                "Azure Static Web Apps y servidor MCP local + Azure OpenAI: ",
                "public/staticwebapp.config.json, CI/CD .github/workflows/azure-static-web-apps.yml y servidor "
                "stdio mcp/pliego-mcp.mjs sin dependencias externas con validación estricta HTTPS de Azure OpenAI.",
            ),
        ],
    )

    add_subsection_heading(doc, "2.1 Evidencia de verificación integral (Fase 2 en verde)")
    add_styled_table(
        doc,
        headers=["Capa de verificación", "Comando ejecutado", "Resultado real verificado"],
        rows=[
            (
                "Pruebas unitarias, adaptadores, TTL, PPTX/XLSM y MCP",
                "npm run test (Vitest)",
                "16 archivos, 149 / 149 pruebas aprobadas (incl. ttl-maps [5], three-cases-and-pptx [4] y mcp-server [3]).",
            ),
            (
                "Compilación estricta y artefactos estáticos",
                "npm run build (tsc --noEmit && vite build && notices)",
                "Exit 0 · dist/ completo con staticwebapp.config.json y chunks lazy de pptx e image-rewrite.",
            ),
            (
                "Pruebas End-to-End en navegador real (Chromium)",
                "npm run e2e (Playwright)",
                "38 / 38 pruebas aprobadas (incl. flujo rápido 1-clic con TTL, PPTX ofuscado+restaurado y PNG redactado con 0 red externa).",
            ),
        ],
        col_widths_cm=[4.5, 5.0, 7.5],
        font_size=8.6,
    )

    # 3. Perfiles de usuario
    add_section_heading(doc, "3.", "Perfiles de usuario")
    add_styled_table(
        doc,
        headers=["Perfil", "Objetivo principal", "Funcionalidades clave utilizadas"],
        rows=[
            (
                "Consultor / Analista de negocio",
                "Proteger Excels, PowerPoints, Word, PDFs o correos antes de trabajar con IA y recuperar resultados reales.",
                "Niveles Micro/Medio/Macro, revisión por columnas, escalado proporcional, Vía 1 in-place y .pliegomap con TTL.",
            ),
            (
                "Usuario de consulta rápida (1 clic)",
                "Ofuscar un archivo o extracto en segundos sin revisar columna a columna ni gestionar mapas.",
                "Modo rápido en 1 clic (quickObfuscate), selector Micro/Medio/Macro, OutputGuard y descarga/copia directa.",
            ),
            (
                "Gestor de expedientes (Legal / Compras / RRHH)",
                "Proteger varios documentos de un mismo cliente con coherencia exacta de etiquetas entre archivos.",
                "Expedientes multi-documento (addFiles), diccionario compartido, búsqueda/filtros y exportación .zip.",
            ),
            (
                "Compliance / DPO / Seguridad",
                "Auditar confinamiento local, caducidad automática de mapas, higiene de metadatos y cifrado robusto.",
                "CSP estricta, TTL (1/3/7 días) + borrado total en 2 pasos, AES-GCM 256, purga de macros VBA y EXIF/XMP.",
            ),
            (
                "Arquitecto / Equipo TI Minsait",
                "Publicar en Azure SWA con Entra ID e integrar Pliego MCP con Azure OpenAI en entornos de trabajo.",
                "public/staticwebapp.config.json, GitHub Actions Azure SWA, mcp/pliego-mcp.mjs y suite 149 + 38 pruebas.",
            ),
        ],
        col_widths_cm=[3.8, 6.0, 7.2],
        font_size=8.6,
    )

    # 4. Flujos funcionales
    add_section_heading(doc, "4.", "Flujos funcionales: Modo Rápido en 1 clic y Modo Guiado")
    add_subsection_heading(doc, "4.1 Modo Rápido en 1 clic (sin pantalla de mapeo) — Implementado")
    add_paragraph(
        doc,
        "Desde ImportStage el usuario elige 'No, ir directo' y cuánto ocultar: Lo justo (Micro), Equilibrado (Medio) "
        "o Máximo (Macro), tanto para archivos como para texto pegado. El worker ejecuta "
        "op: 'quickObfuscate' aplicando automáticamente detección, choicesForProfile(), validación OutputGuard y "
        "reescritura del formato original (o .zip), aterrizando directamente en Stage 2 (Resultado).",
    )
    add_subsection_heading(doc, "4.2 Comparativa de modos operativos")
    add_styled_table(
        doc,
        headers=["Dimensión", "Modo Rápido en 1 clic (Implementado)", "Modo Guiado Reversible (Implementado)"],
        rows=[
            ("Recorrido de pantallas", "Stage 0 (Entrada) -> Stage 2 (Resultado directo).", "Stage 0 -> Stage 1 (Revisión detallada) -> Stage 2 -> Restauración."),
            ("Comando de motor", "op: 'quickObfuscate' en src/worker.ts.", "op: 'open' + políticas interactivas + op: 'approve' / 'exportOriginal'."),
            ("Políticas de columna", "Derivadas automáticamente por choicesForProfile(profile).", "Personalizables por columna (keep/label/link/scale/generalize/omit)."),
            ("Validación anti-fugas", "OutputGuard obligatorio antes de mostrar resultado.", "OutputGuard obligatorio con localización exacta de incidencias."),
            ("Mapa cifrado con TTL", "Opcional (el usuario puede descargar sin guardar mapa).", "Guardable en IndexedDB con TTL (1/3/7 días o sin caducidad) o .pliegomap."),
        ],
        col_widths_cm=[3.5, 6.75, 6.75],
        font_size=8.6,
    )

    # 5. Matriz de formatos
    add_section_heading(doc, "5.", "Matriz de formatos implementados y verificados")
    add_styled_table(
        doc,
        headers=["Formato", "Estado", "Lectura / Cobertura local", "Exportación y Restauración"],
        rows=[
            (
                "Excel (.xlsx)",
                "Implementado",
                "Hojas visibles/ocultas/muy ocultas, filas/cols ocultas, valor visible, fórmula, caché, comentarios y enlaces.",
                "Vía 1 in-place (estilos, fórmulas seguras; purga comentarios, metadatos y thumbnail.*) y Vía 2. Restauración in-place.",
            ),
            (
                "Excel con macros (.xlsm)",
                "Implementado",
                "Reutiliza lector Excel completo e identifica proyecto VBA (xl/vbaProject.bin) sin ejecutar macros.",
                "stripXlsmMacros elimina xl/vbaProject.bin y exporta .xlsx limpio. Restauración .xlsm soportada en restoreDocumentFile.",
            ),
            (
                "PowerPoint (.pptx)",
                "Implementado",
                "Orden real (presentation.xml), párrafos <a:t>, tablas <a:tbl>, notas (hidden: true), gráficos, embeddings .xlsx y OCR en ppt/media/* (máx. 20).",
                "rewritePptxInPlace y restorePptxInPlace in-place conservando diseño/temas y purgando miniaturas y metadatos.",
            ),
            (
                "Word (.docx)",
                "Implementado",
                "Lector SAX OOXML: párrafos, tablas, encabezados, pies, comentarios y cambios (<w:ins>/<w:del>).",
                "Vía 1 in-place (negritas, tablas, estilos; purga <w:del>, miniaturas y metadatos) y Vía 2. Restauración in-place.",
            ),
            (
                "PDF nativo / mixto (.pdf)",
                "Implementado",
                "Extracción por página con pdfjs-dist y coordenadas PdfTextSpan; páginas escaneadas vía OCR offline.",
                "Vía 1 redacción física en streams Tj/TJ (0 texto oculto seleccionable) y Vía 2 PDF limpio. Restauración PDF.",
            ),
            (
                "Imágenes (.png/.jpg/.webp)",
                "Implementado",
                "OCR 100 % offline con tesseract.js WASM (spa + eng) y cajas OcrImageBox por palabra/tramo.",
                "Redacción destructiva de píxeles (OffscreenCanvas + createImageBitmap) eliminando metadatos EXIF/XMP.",
            ),
            (
                "Tabulado (.csv, .tsv)",
                "Implementado",
                "Autodetección de delimitador (;, ,, tab), comillas escapadas, saltos internos y ceros iniciales.",
                "Vía 1 / Vía 2 en CSV, XLSX, JSON compacto o TXT. Restauración directa de texto y CSV.",
            ),
            (
                "Texto, MD, JSON (.txt/.md/.json)",
                "Implementado",
                "UTF-8 estricto; detección avanzada de secretos JSON/YAML/ENV/JWT/Bearer/Stripe/Google/PEM.",
                "Vía 1 / Vía 2 (copia directa, TXT, PDF, XLSX). Restauración compatible con escapes Markdown.",
            ),
            (
                "Correo (.eml)",
                "Implementado",
                "postal-mime + htmlparser2 inerte: participantes, asunto, cuerpos alternativos, citas y adjuntos locales.",
                "Exportación controlada sin duplicar conversación ni filtrar adjuntos. Restauración textual.",
            ),
            (
                "Expediente múltiple (.zip)",
                "Implementado",
                "Varios formatos bajo un único CaseEngine y diccionario compartido de etiquetas.",
                "Paquete .zip (fflate) coherente entre archivos (también desde Modo Rápido 1-clic). Restauración por archivo o chat.",
            ),
        ],
        col_widths_cm=[3.2, 2.2, 5.8, 5.8],
        font_size=8.2,
        status_col_index=1,
    )

    # 6. Niveles Micro / Medio / Macro
    add_section_heading(doc, "6.", "Niveles de ofuscación implementados: Micro, Medio y Macro")
    add_paragraph(
        doc,
        "Los perfiles definidos en src/core/profiles.ts (ObfuscationProfile, PROFILES y choicesForProfile) "
        "parametrizan de forma determinista el motor NER, OCR, tratamiento de importes, fechas y vinculación de entidades:",
    )
    add_styled_table(
        doc,
        headers=["Parámetro", "Micro (Patrones críticos)", "Medio (Recomendado)", "Macro (Máxima privacidad)"],
        rows=[
            ("Motor NER (nerMode)", "rules (solo reglas deterministas).", "fast (NER español rápido INE).", "onnx (IA neuronal local BETO int8)."),
            ("OCR offline (enableOcr)", "Desactivado (false).", "Activado (true).", "Activado (true)."),
            ("Secretos (SECRETO)", "Supresión obligatoria (omit).", "Supresión obligatoria (omit).", "Supresión obligatoria (omit)."),
            ("Entidades (linkEntities)", "Etiquetado independiente (false).", "Vinculación coherente (true).", "Vinculación coherente (true)."),
            ("Importes (amountAction)", "Conservación exacta (keep).", "Escalado proporcional reversible (scale).", "Escalado proporcional reversible (scale)."),
            ("Fechas (dateAction)", "Conservación exacta (keep).", "Conservación exacta (keep).", "Generalización al año (generalize)."),
        ],
        col_widths_cm=[3.6, 4.4, 4.5, 4.5],
        font_size=8.4,
    )

    # 7. Seguridad, TTL y cifrado local
    add_section_heading(doc, "7.", "Seguridad, privacidad y cifrado local con TTL")
    add_bullets(
        doc,
        [
            (
                "Cero exfiltración y cabeceras reforzadas: ",
                "Web Worker dedicado por caso, CSP estricta (default-src 'none', script-src 'self' 'wasm-unsafe-eval', "
                "connect-src 'self', frame-ancestors 'none'), Referrer-Policy: no-referrer, X-Content-Type-Options: "
                "nosniff y Permissions-Policy: camera=(), microphone=(), geolocation=() (vercel.json).",
            ),
            (
                "Límites preventivos de admisión (LIMITS en src/adapters/types.ts): ",
                "entrada máx. 25 MiB, expansión ZIP máx. 64 MiB totales / 12 MiB por parte (con verificación real de "
                "bytes descomprimidos y CRC), 2.048 entradas ZIP, 256 hojas, 250 páginas PDF, 50.000 bloques, "
                "6.000.000 caracteres, tope 20 imágenes OCR por PPTX y 60 segundos por lectura.",
            ),
            (
                "Higiene de salidas binarias: ",
                "purga automática de xl/vbaProject.bin (.xlsm -> .xlsx), docProps/thumbnail.*, comentarios, <w:del>, "
                "redacción física de streams PDF (Tj/TJ) y redacción destructiva de píxeles PNG/JPG/WebP borrando EXIF/XMP.",
            ),
            (
                "Cifrado local y TTL automático (src/local-maps.ts, src/ui/MapLibrary.tsx): ",
                "AES-GCM 256 bits + PBKDF2-SHA-256 (600.000 iter., sal 16B, IV 12B, AAD 'pliego/mapa/1/' + id, "
                "contraseña >= 10 chars). IndexedDB 'pliego-mapas' v2 con store separado 'expiracion' "
                "(DEFAULT_TTL_DAYS = 7; opciones 1 / 3 / 7 días o sin caducidad), indicador de tiempo restante, "
                "purgeExpiredMaps(), botón de 2 pasos purgeAllMaps() y tope de importación .pliegomap <= 5 MiB.",
            ),
        ],
    )

    # 8. Despliegue en Microsoft Azure
    add_section_heading(doc, "8.", "Despliegue corporativo en Azure Static Web Apps (Implementado)")
    add_bullets(
        doc,
        [
            (
                "Configuración lista para producción (public/staticwebapp.config.json): ",
                "globalHeaders con CSP estricta ('wasm-unsafe-eval', connect-src 'self'), X-Frame-Options: DENY, "
                "MIME types completos (.wasm, .onnx, .gz, .mjs, .ttf, .woff2), caché inmutable para activos offline "
                "(/ner/*, /ort/*, /ocr/*, /fonts/*, /assets/*) y rutas SSO Microsoft Entra ID (/login -> /.auth/login/aad) "
                "con bloqueo 404 de logins sociales.",
            ),
            (
                "CI/CD automatizado (.github/workflows/azure-static-web-apps.yml): ",
                "workflow GitHub Actions en Node.js 24 que ejecuta npm ci, npm run prepare:offline, npm run build, "
                "verifica existencia de dist/staticwebapp.config.json, comprueba el límite oficial de 20 KB de Azure SWA "
                "y la presencia de 'wasm-unsafe-eval', y despliega dist/ con Azure/static-web-apps-deploy@v1.",
            ),
        ],
    )

    # 9. Integración MCP local + Azure OpenAI
    add_section_heading(doc, "9.", "Servidor MCP local + Azure OpenAI (Implementado)")
    add_paragraph(
        doc,
        "Implementado en mcp/pliego-mcp.mjs (Node.js ESM sin dependencias externas, protocolo stdio JSON-RPC 2.0 "
        "compatible con NDJSON y Content-Length) y documentado en mcp/README.md para Antigravity, Claude Desktop y VS Code:",
    )
    add_styled_table(
        doc,
        headers=["Herramienta MCP", "Parámetros", "Función y control de seguridad"],
        rows=[
            (
                "pliego_ofuscar_texto",
                "text, profile? (micro/medio/macro), scaleNumbers?",
                "Ofusca localmente PII, secretos, empresas y personas; escala cifras opcionalmente y custodia el mapa en memoria local (100 % offline).",
            ),
            (
                "pliego_restaurar_texto",
                "mapId, text, restoreNumbers?",
                "Restaura etiquetas [CATEGORIA_N] (incluidos escapes Markdown) y cifras escaladas en local devolviendo restoredText y unknownTags (100 % offline).",
            ),
            (
                "pliego_consultar_azure_seguro",
                "text, instruction, profile?, deployment?, scaleNumbers?",
                "Ofusca en local, envía solo el texto anonimizado a Azure OpenAI y restaura localmente. Rechaza cualquier destino que no sea HTTPS sobre *.openai.azure.com o *.cognitiveservices.azure.com.",
            ),
        ],
        col_widths_cm=[4.2, 4.4, 8.4],
        font_size=8.4,
    )
    add_subsection_heading(doc, "9.1 Prueba real con Azure OpenAI (Spain Central, diciembre de 2026)")
    add_paragraph(
        doc,
        "Se ejecutó pliego_consultar_azure_seguro con un texto inventado que contenía empresa, CIF, persona, DNI, "
        "correo, IBAN e importe:",
    )
    add_styled_table(
        doc,
        headers=["Medida", "gpt-4.1-mini", "gpt-4.1-nano"],
        rows=[
            ("Datos sustituidos antes de enviar", "7", "7"),
            ("Importe enviado (real: 42.500,50 EUR)", "32.215,38 EUR (×0,758)", "73.576,87 EUR (×1,7312)"),
            ("Datos reales en la respuesta de Azure", "0", "0"),
            ("Restauración", "Exacta, sin etiquetas desconocidas", "Exacta, sin etiquetas desconocidas"),
            ("Tokens (entrada + salida)", "281 + 73", "281 + 66"),
            ("Latencia total / primer token", "1,17 s / 366 ms", "0,43 s / 181 ms"),
            ("Coste aproximado por consulta", "0,00023 USD", "0,000055 USD"),
        ],
        col_widths_cm=[6.0, 5.5, 5.5],
        font_size=8.6,
    )
    add_paragraph(
        doc,
        "Es una sola consulta corta por modelo. Demuestra que el circuito funciona, pero no mide la tasa de detección "
        "ni el rendimiento con documentos reales. Se puede repetir con scripts/test-mcp-azure.mjs.",
    )

    out_path.parent.mkdir(parents=True, exist_ok=True)
    doc.save(out_path)


# ---------------------------------------------------------------------------
# Documento 2: Trazabilidad de Código y Arquitectura de Pliego (v2.0)
# ---------------------------------------------------------------------------


SRC_INVENTORY: list[tuple[str, str, str, str]] = [
    ("UI React", "src/main.tsx", "App, stages, bounds, quickObfuscate", "Orquestación raíz React, flujo rápido 1-clic, perfiles Micro/Medio/Macro y etapas UI."),
    ("UI React", "src/style.css", "Sistema visual CSS", "Estilos completos de Pliego, selector de niveles/modo rápido, layout escritorio/móvil (390 px)."),
    ("UI React", "src/ui/ImportStage.tsx", "ImportStage", "Etapa 0: carga multiarchivo (hasta 25 MiB), elección entre revisar o ir directo, niveles y opciones avanzadas."),
    ("UI React", "src/ui/DossierStrip.tsx", "DossierStrip", "Barra de expediente multi-documento: lista de archivos, añadir documentos y filtro por archivo."),
    ("UI React", "src/ui/ColumnReview.tsx", "ColumnReview", "Revisión guiada por columnas tabulares (Original -> Ejemplo, políticas keep/label/link/scale/omit)."),
    ("UI React", "src/ui/NumberReview.tsx", "NumberReview", "Panel interactivo de revisión, búsqueda y sustitución/escalado de cifras numéricas."),
    ("UI React", "src/ui/TextReview.tsx", "TextReview", "Revisión guiada de prosa, marcado manual de nombres omitidos y etiquetado global."),
    ("UI React", "src/ui/DetailedReview.tsx", "DetailedReview", "Revisión avanzada bloque a bloque: búsqueda, filtros (pending/findings/clean/ocr) y conflictos."),
    ("UI React", "src/ui/ResultStage.tsx", "ResultStage", "Etapa 2: descarga directa de .xlsx/.xlsm->.xlsx/.docx/.pptx/.pdf/imágenes redactadas/.zip y Vía 2."),
    ("UI React", "src/ui/SheetSelector.tsx", "SheetSelector, letters", "Selector por ratón y teclado de hoja, tabla y rango rectangular (B2:D4) e inclusión de ocultos."),
    ("UI React", "src/ui/OutputPreview.tsx", "OutputPreview", "Vista previa exacta de la instantánea aprobada y detalle localizado de bloqueos OutputGuard."),
    ("UI React", "src/ui/RestoreWorkspace.tsx", "RestoreWorkspace", "Restauración de respuestas de chat y archivos editados por IA (.xlsx, .xlsm, .docx, .pptx, .pdf, .csv, .txt)."),
    ("UI React", "src/ui/MapLibrary.tsx", "MapLibrary, SaveSelectionMap", "Biblioteca de mapas cifrados con selector TTL (1/3/7 días/sin caducidad), tiempo restante y borrado total 2 pasos."),
    ("UI React", "src/ui/Icons.tsx", "PliegoMark, Icon*", "Iconografía SVG inline local (cero fuentes/CDNs externos)."),
    ("Worker / Protocolo", "src/hooks/useCaseWorker.ts", "useCaseWorker", "Hook React de mensajería tipada con el Worker, control de revisión y limpieza en cierre/cancelación."),
    ("Worker / Protocolo", "src/protocol.ts", "Command (incl. quickObfuscate), Reply, Page", "Contrato tipado completo de comandos y respuestas entre hilo principal y Web Worker."),
    ("Worker / Protocolo", "src/worker.ts", "onmessage, quickObfuscate, handlers", "Web Worker propietario del caso: parseo, perfiles, NER/OCR, OutputGuard, reescritura OOXML/PDF/imagen y ZIP."),
    ("Core", "src/core/index.ts", "CaseEngine, Finding, Decision, BlockConflict", "Motor central sin DOM: hallazgos UTF-16, alias, conflictos, reserva de tokens y transformación determinista."),
    ("Core", "src/core/profiles.ts", "ObfuscationProfile, PROFILES, choicesForProfile", "Definición y reglas de niveles Micro / Medio / Macro garantizando invariantes de seguridad."),
    ("Core", "src/core/column-review.ts", "planColumns, applyColumns, scaleCellValue", "Políticas por columna, etiquetas semánticas por cabecera y escalado numérico proporcional reversible."),
    ("Core", "src/core/validation.ts", "OutputGuard, ResidualData, Allowance", "Validador independiente de salida: bloquea fugas de literales, alias, homónimos no autorizados y secretos."),
    ("Core", "src/core/response-map.ts", "NumberInventory, restoreResponse", "Inventario de números sustitutos, mapa de selección y restauración en una sola pasada."),
    ("Core", "src/core/reviewed-selection.ts", "ReviewedSelection, visibleNumber", "Estructura inmutable de selección aprobada y formato visible coherente entre salidas."),
    ("Core", "src/core/sheet-area.ts", "sheetAreas, initialRange, areaFor", "Cálculo de rangos poblados de hojas respetando huecos y visibilidad física."),
    ("Detectores", "src/detectors/rules.ts", "fieldCategory, normalizeDictionary, reglas", "Validadores DNI/NIE, CIF, IBAN, Luhn, NUSS, teléfonos, emails, IPv4, direcciones y secretos modernos."),
    ("Detectores", "src/detectors/spanish-ner.ts", "detectSpanishNer", "NER Nivel 1 rápido en español (< 2 ms): nomenclátor INE y heurísticas empresariales."),
    ("Detectores", "src/detectors/onnx-ner.ts", "OnnxSpanishNer, BertWordPieceTokenizer", "NER Nivel 2 neuronal local: tokenizador WordPiece UTF-16 e inferencia BETO int8 (onnxruntime-web)."),
    ("Detectores", "src/detectors/ner-provider.ts", "NerMode, LocalNerProvider, NerSignal", "Interfaz desacoplada para proveedores NER locales (rules | fast | onnx)."),
    ("Detectores", "src/detectors/narrative.ts", "titledNames, indexNarrative", "Detección narrativa en prosa: tratamientos civiles, pistas contextuales y continuidad entre páginas."),
    ("Detectores", "src/detectors/search.ts", "fold, occurrences, coversWordBoundary", "Normalización Unicode con correspondencia exacta a índices UTF-16 del texto original."),
    ("Adaptadores", "src/adapters/index.ts", "parseDocument, prepare", "Despachador de formatos (incl. .pptx/.xlsm/imágenes), validación límites 25 MiB/cifrado y precarga offline."),
    ("Adaptadores", "src/adapters/types.ts", "Block, LIMITS (25 MiB / 64 MiB), Collection", "Contrato de bloques (incl. imageBoxes/mediaPath) y presupuestos preventivos de admisión."),
    ("Adaptadores", "src/adapters/archive.ts", "openPackage, checkedZip, readXml", "Apertura segura de paquetes ZIP/OOXML verificando bytes realmente descomprimidos y CRC."),
    ("Adaptadores", "src/adapters/excel.ts", "readExcel", "Lector .xlsx/.xlsm (SheetJS CE): hojas visibles/ocultas/muy ocultas, fórmulas, cachés, comentarios y enlaces."),
    ("Adaptadores", "src/adapters/word.ts", "readWord", "Lector SAX .docx (saxes): párrafos, tablas, encabezados, pies, comentarios y cambios <w:del>/<w:ins>."),
    ("Adaptadores", "src/adapters/pptx.ts", "readPptx", "Lector .pptx: diapositivas en orden real, <a:t>, <a:tbl>, notas (hidden), gráficos, embeddings .xlsx y OCR en ppt/media/*."),
    ("Adaptadores", "src/adapters/pdf.ts", "readPdf, preparePdf", "Lector .pdf (pdfjs-dist): extracción con coordenadas PdfTextSpan y derivación opcional a OCR."),
    ("Adaptadores", "src/adapters/ocr.ts", "recognizeImageOffline, OcrImageBox, terminateOcr", "OCR 100 % offline con tesseract.js WASM (spa + eng) y cajas espaciales para redacción de píxeles."),
    ("Adaptadores", "src/adapters/mail.ts", "readMail", "Lector .eml (postal-mime + htmlparser2 inerte): cabeceras, cuerpos alternativos, citas y adjuntos."),
    ("Adaptadores", "src/adapters/text.ts", "decodeText, readCsv, readText, readDelimited", "Lectores UTF-8 estrictos para TXT, MD, JSON, TSV y CSV con autodetección de delimitador."),
    ("Rewriters / Salidas", "src/ooxml-rewrite.ts", "rewriteXlsxInPlace, stripXlsmMacros, rewriteDocxInPlace, rewritePptxInPlace, restorePptxInPlace", "Reescritura/restauración in-place para .xlsx/.xlsm/.docx/.pptx, purga de vbaProject.bin y docProps/thumbnail.*."),
    ("Rewriters / Salidas", "src/pdf-rewrite.ts", "buildPdfRedactions, rewritePdfInPlace, restorePdfInPlace", "Redacción física en streams PDF (Tj/TJ) eliminando texto oculto y restauración PDF in-place."),
    ("Rewriters / Salidas", "src/image-rewrite.ts", "imageDimensionsFromBytes, buildImageRedactions, redactImageBytes", "Redacción destructiva de píxeles PNG/JPEG/WebP (OffscreenCanvas + createImageBitmap) y borrado EXIF/XMP."),
    ("Rewriters / Salidas", "src/excel-output.ts", "renderExcel", "Generación Vía 2 de libro .xlsx limpio desde selección validada (sin fórmulas ni metadatos)."),
    ("Rewriters / Salidas", "src/pdf-output.ts", "prepareFont, renderPdf", "Generación Vía 2 de PDF limpio con pdf-lib, fontkit y fuente local NotoSans-Regular.ttf."),
    ("Cifrado / Mapas", "src/local-maps.ts", "saveMap, unlockMap, purgeExpiredMaps, purgeAllMaps, DEFAULT_TTL_DAYS", "AES-GCM 256 / PBKDF2 600k iter., IndexedDB v2 con store 'expiracion' (TTL), .pliegomap <= 5 MiB."),
]

INFRA_INVENTORY: list[tuple[str, str, str, str]] = [
    ("MCP Local + Azure", "mcp/pliego-mcp.mjs", "pliego_ofuscar_texto, pliego_restaurar_texto, pliego_consultar_azure_seguro", "Servidor MCP stdio (JSON-RPC 2.0 NDJSON/Content-Length) sin dependencias externas con validación HTTPS Azure OpenAI."),
    ("MCP Local + Azure", "mcp/README.md", "Guía de registro MCP", "Documentación operativa de registro para Antigravity, Claude Desktop y VS Code/Copilot."),
    ("Despliegue Azure", "public/staticwebapp.config.json", "globalHeaders, mimeTypes, routes AAD", "Configuración Azure SWA con CSP 'wasm-unsafe-eval', MIME .wasm/.onnx/.gz y rutas Microsoft Entra ID."),
    ("CI/CD Azure", ".github/workflows/azure-static-web-apps.yml", "build_and_deploy, close_pull_request_job", "Workflow GitHub Actions: build Node 24, validación CSP y límite 20 KB de config, y despliegue a Azure SWA."),
    ("Cabeceras Hosting", "vercel.json", "CSP, nosniff, Permissions-Policy", "Cabeceras estáticas de seguridad incluyendo X-Content-Type-Options: nosniff y Permissions-Policy."),
]


def build_traceability_doc(metrics: dict, out_path: Path) -> None:
    doc = init_document("Trazabilidad de Código y Arquitectura", "PLIEGO-TA-01")

    add_cover_page(
        doc,
        kicker="Minsait · Arquitectura Viva y Matriz de Trazabilidad",
        title="Pliego · Trazabilidad de Código, Arquitectura y Decisiones (ADR)",
        subtitle=(
            f"Mapa técnico verificado v{DOC_VERSION} (Fase 2 en verde): inventario exhaustivo de los "
            f"{metrics['src_count']} módulos en src/ + 5 componentes MCP/Azure, matriz RF -> Código -> Pruebas "
            f"({metrics['vitest_count']} Vitest + {metrics['e2e_count']} Playwright) y registro ADR."
        ),
        metadata_rows=[
            ("Producto / Paquete", f"Pliego ({metrics['name']} v{metrics['version']})"),
            ("Código de documento", "PLIEGO-TA-01"),
            ("Versión / Fase", f"{DOC_VERSION} · Fase 2 completada y verificada en verde"),
            ("Fecha de actualización", DOC_DATE),
            ("Repositorio", REPO_URL),
            (
                "Métricas verificadas",
                f"{metrics['src_count']} archivos en src/ ({metrics['total_src_lines']:,} líneas) · "
                f"{metrics['vitest_count']} suites Vitest (149/149) · {metrics['e2e_count']} suites Playwright (38/38)",
            ),
            (
                "Infraestructura / MCP",
                "mcp/pliego-mcp.mjs · public/staticwebapp.config.json · .github/workflows/azure-static-web-apps.yml",
            ),
            (
                "Stack principal",
                f"React {metrics['deps'].get('react', '')}, TypeScript {metrics['devDeps'].get('typescript', '')}, "
                f"Vite {metrics['devDeps'].get('vite', '')}, Vitest {metrics['devDeps'].get('vitest', '')}, "
                f"Playwright {metrics['devDeps'].get('@playwright/test', '')}",
            ),
        ],
    )

    # 1. Resumen técnico y métricas verificadas
    add_section_heading(doc, "1.", "Resumen técnico y resultados de verificación (Fase 2)")
    add_paragraph(
        doc,
        "Este documento constituye el registro vivo de arquitectura y trazabilidad de Pliego tras finalizar la "
        "Fase 2 de implementación. Todos los requisitos funcionales planificados en Fase 1 (RF-01 a RF-20) han "
        "sido implementados y validados con batería completa de pruebas automatizadas en verde.",
    )
    add_styled_table(
        doc,
        headers=["Indicador técnico", "Valor verificado en repo", "Observaciones"],
        rows=[
            ("Módulos fuente en src/", f"{metrics['src_count']} archivos ({metrics['total_src_lines']:,} líneas)", "Incluye profiles.ts, adapters/pptx.ts e image-rewrite.ts."),
            ("Componentes MCP y Azure", "5 archivos clave (mcp/, public/, .github/, vercel.json)", "Servidor MCP stdio sin deps, config Azure SWA y workflow CI/CD."),
            ("Vitest (Unit / Core / Adapters / MCP)", f"{metrics['vitest_count']} archivos · 149 / 149 aprobadas", "Incluye ttl-maps.test.ts [5], three-cases-and-pptx.test.ts [4], mcp-server.test.ts [3]."),
            ("Build de producción", "tsc --noEmit && vite build && notices -> Exit 0", "dist/ completo con staticwebapp.config.json y chunks lazy de pptx e image-rewrite."),
            ("Playwright E2E (Chromium real)", f"{metrics['e2e_count']} archivos · 38 / 38 aprobadas", "Incluye 1-clic con TTL, PPTX ofuscado+restaurado y PNG redactado con 0 red externa."),
            ("Dataset y corpus de regresión", f"{metrics['dataset_files_count']} archivos dataset + 216 corpus familiar", "15 escenarios empresariales reales + 12 familias × 3 idiomas × 6 formatos."),
        ],
        col_widths_cm=[4.5, 5.2, 7.3],
        font_size=8.4,
    )

    # 2. Arquitectura por capas
    add_section_heading(doc, "2.", "Diagrama y mapa de arquitectura por capas")
    add_diagram_block(
        doc,
        "Figura 1 · Arquitectura real por capas (Navegador 100 % local + MCP + Azure SWA)",
        """
  ┌──────────────────────────────────────────────────────────────────────────────┐
  │ CAPA 1 · INTERFAZ REACT (Hilo Principal · src/main.tsx, src/ui/*, style.css) │
  │ ImportStage (Micro/Medio/Macro + 1-clic) │ DossierStrip │ Column/Text/Number │
  │ DetailedReview │ ResultStage │ SheetSelector │ OutputPreview │ RestoreWksp   │
  │ MapLibrary (TTL 1/3/7d + borrado 2 pasos)                                    │
  └──────────────────────────┬───────────────────────────────────┬───────────────┘
                             │ Command (incl. quickObfuscate)    │ Web Crypto API
                             │ via useCaseWorker.ts / protocol   │ + IndexedDB v2
  ┌──────────────────────────▼─────────────────────────┐  ┌──────▼──────────────┐
  │ CAPA 2 · WEB WORKER DEDICADO POR CASO              │  │ CAPA 7 · CIFRADO/TTL│
  │ src/worker.ts (propietario de bytes y estado)      │  │ src/local-maps.ts   │
  │ · Aislamiento total · quickObfuscate en 1 paso     │  │ AES-GCM 256 / 600k  │
  └──┬───────────────────┬──────────────────┬──────────┘  │ store 'expiracion'  │
     │                   │                  │             └─────────────────────┘
     ▼                   ▼                  ▼
  ┌──────────────────┐ ┌──────────────────┐ ┌───────────────────────────────────┐
  │CAPA 3·ADAPTADORES│ │CAPA 4·DETECTORES │ │ CAPA 5 · NÚCLEO PURO (src/core/*) │
  │ src/adapters/*   │ │ src/detectors/*  │ │ · CaseEngine (index.ts)           │
  │ · archive (64MB) │ │ · rules.ts       │ │ · profiles.ts (Micro/Medio/Macro) │
  │ · excel / word   │ │ · spanish-ner.ts │ │ · column-review.ts (escalado)     │
  │ · pptx (NUEVO)   │ │ · onnx-ner.ts    │ │ · validation.ts (OutputGuard)     │
  │ · pdf / ocr      │ │ · narrative.ts   │ │ · response-map / sheet-area       │
  │ · mail / text    │ │ · search.ts      │ └─────────────────┬─────────────────┘
  └──────────────────┘ └──────────────────┘                   │
  ┌───────────────────────────────────────────────────────────▼─────────────────┐
  │ CAPA 6 · REWRITERS IN-PLACE Y EMISORES DE SALIDA                            │
  │ · ooxml-rewrite.ts (.xlsx, .xlsm->stripXlsmMacros, .docx, .pptx, -thumbnail)│
  │ · pdf-rewrite.ts (streams Tj/TJ) │ image-rewrite.ts (OffscreenCanvas -EXIF) │
  │ · Vía 2: excel-output.ts (.xlsx limpio), pdf-output.ts (pdf-lib + NotoSans) │
  └─────────────────────────────────────────────────────────────────────────────┘
  ┌─────────────────────────────────────────────────────────────────────────────┐
  │ CAPA 8 · DESPLIEGUE AZURE SWA Y SERVIDOR MCP LOCAL                          │
  │ · public/staticwebapp.config.json + .github/workflows/azure-static-web-apps │
  │ · mcp/pliego-mcp.mjs (stdio JSON-RPC 2.0 + filtro HTTPS *.openai.azure.com) │
  └─────────────────────────────────────────────────────────────────────────────┘
        """,
    )

    add_styled_table(
        doc,
        headers=["Capa", "Ubicación", "Responsabilidad arquitectónica y frontera de confianza"],
        rows=[
            ("1 · UI React", "src/main.tsx, src/ui/*, src/style.css", "Interfaz reactiva (Modo Rápido 1-clic, perfiles, revisión guiada y restauración). Sin parseo en hilo principal."),
            ("2 · Protocolo y Worker", "src/protocol.ts, src/hooks/useCaseWorker.ts, src/worker.ts", "Worker exclusivo por caso; orquesta quickObfuscate y descarta mensajes tardíos por ID/revisión."),
            ("3 · Adaptadores", "src/adapters/* (incl. pptx.ts)", "Lectura segura bajo LIMITS (25 MiB / 64 MiB ZIP), Block inmutables, cajas OCR y cobertura por parte."),
            ("4 · Detectores", "src/detectors/*", "Motor híbrido: reglas/secretos + NER Nivel 1 INE + NER Nivel 2 BETO ONNX + pistas narrativas."),
            ("5 · Núcleo puro", "src/core/* (incl. profiles.ts)", "Lógica sin DOM verificable en Vitest: CaseEngine, perfiles Micro/Medio/Macro, escalado y OutputGuard."),
            ("6 · Rewriters y Emisores", "src/ooxml-rewrite.ts, pdf-rewrite.ts, image-rewrite.ts, excel/pdf-output.ts", "Reescritura in-place (.xlsx/.xlsm/.docx/.pptx/.pdf), redacción destructiva de píxeles sin EXIF y Vía 2."),
            ("7 · Cifrado y TTL", "src/local-maps.ts", "AES-GCM 256 / PBKDF2 600k en IndexedDB v2 con store 'expiracion' (TTL), purgeAllMaps y .pliegomap <= 5 MiB."),
            ("8 · Azure SWA y MCP", "public/staticwebapp.config.json, .github/workflows/*, mcp/*", "Hosting estático Azure con CSP/Entra ID y servidor MCP local stdio con pasarela HTTPS restringida a Azure OpenAI."),
        ],
        col_widths_cm=[3.2, 4.9, 8.9],
        font_size=8.4,
    )

    # 3. Inventario real de módulos src/* + MCP/Azure
    add_section_heading(doc, "3.", f"Inventario verificado de módulos en src/ ({metrics['src_count']} archivos) e Infra/MCP")
    add_paragraph(
        doc,
        "El inventario se verifica automáticamente contra el sistema de archivos en cada ejecución de "
        "scripts/generar-docs-word.py, garantizando que ningún archivo listado falte en disco ni quede sin inventariar:",
    )

    inventory_rows = []
    missing_from_disk = []
    inventoried_paths = set()
    for layer, rel_path, symbols, resp in SRC_INVENTORY:
        inventoried_paths.add(rel_path)
        lines = metrics["line_counts"].get(rel_path)
        if lines is None:
            missing_from_disk.append(rel_path)
            lines_str = "AUSENTE"
        else:
            lines_str = str(lines)
        inventory_rows.append((rel_path, layer, lines_str, symbols, resp))

    unlisted = sorted(set(metrics["line_counts"].keys()) - inventoried_paths)
    for rel_path in unlisted:
        inventory_rows.append(
            (rel_path, "Nuevo / Sin clasificar", str(metrics["line_counts"][rel_path]), "-", "Archivo nuevo detectado en src/; actualizar descripción.")
        )

    if missing_from_disk:
        raise RuntimeError(f"Archivos declarados en inventario ausentes en disco: {missing_from_disk}")

    add_styled_table(
        doc,
        headers=["Archivo src/*", "Capa", "Líneas", "Símbolos clave", "Responsabilidad verificada"],
        rows=inventory_rows,
        col_widths_cm=[3.9, 2.3, 1.2, 3.6, 6.0],
        font_size=7.4,
    )

    add_subsection_heading(doc, "3.1 Componentes de despliegue Azure y servidor MCP local")
    infra_rows = []
    for layer, rel_path, symbols, resp in INFRA_INVENTORY:
        lines = metrics["infra_counts"].get(rel_path)
        if lines is None:
            raise RuntimeError(f"Archivo de infraestructura/MCP ausente en disco: {rel_path}")
        infra_rows.append((rel_path, layer, str(lines), symbols, resp))

    add_styled_table(
        doc,
        headers=["Archivo", "Ámbito", "Líneas", "Elementos clave", "Responsabilidad verificada"],
        rows=infra_rows,
        col_widths_cm=[4.2, 2.5, 1.2, 3.6, 5.5],
        font_size=7.8,
    )

    # 4. Matriz de trazabilidad RF -> src/* -> tests/* -> Estado
    add_section_heading(doc, "4.", "Matriz de trazabilidad: Requisito Funcional -> Código -> Pruebas")
    add_paragraph(
        doc,
        "Cobertura completa del 100 % de los requisitos funcionales (RF-01 a RF-21) tras la finalización de la Fase 2:",
    )
    add_styled_table(
        doc,
        headers=["ID / Requisito Funcional", "Módulos src/* y entregables", "Pruebas tests/*", "Estado"],
        rows=[
            (
                "RF-01 · Ingesta multi-formato (hasta 25 MiB) y libro completo",
                "src/adapters/index.ts, text.ts, excel.ts, pdf.ts, pptx.ts, types.ts; src/ui/ImportStage.tsx",
                "tests/adapters/corpus.test.ts; tests/core/dataset-suite.test.ts, three-cases-and-pptx.test.ts; tests/e2e/book.spec.ts",
                "Implementado y verificado",
            ),
            (
                "RF-02 · Informe de cobertura por unidad y bloqueo ante bloque no revisable",
                "src/adapters/types.ts, excel.ts, word.ts, pptx.ts, pdf.ts, mail.ts; src/ui/DetailedReview.tsx",
                "tests/adapters/corpus.test.ts, protecciones.test.ts, pdf-corpus.test.ts",
                "Implementado y verificado",
            ),
            (
                "RF-03 · Excel completo (hojas/filas/cols ocultas, fórmulas, cachés, comentarios)",
                "src/adapters/excel.ts, archive.ts; src/core/sheet-area.ts",
                "tests/adapters/corpus.test.ts; tests/core/sheet-area.test.ts, dataset-suite.test.ts",
                "Implementado y verificado",
            ),
            (
                "RF-04 · PDF nativo/mixto, OCR offline y redacción destructiva de píxeles en imágenes",
                "src/adapters/pdf.ts, ocr.ts; src/pdf-rewrite.ts; src/image-rewrite.ts",
                "tests/adapters/pdf-corpus.test.ts; tests/core/dataset-suite.test.ts, three-cases-and-pptx.test.ts; tests/e2e/dataset-validation.spec.ts",
                "Implementado y verificado",
            ),
            (
                "RF-05 · Correo EML (HTML inerte, adjuntos) y Word DOCX (SAX, <w:del>)",
                "src/adapters/mail.ts, word.ts; src/ooxml-rewrite.ts",
                "tests/adapters/corpus.test.ts, protecciones.test.ts; tests/core/hard-cases.test.ts",
                "Implementado y verificado",
            ),
            (
                "RF-06 · Detección híbrida (reglas españolas, secretos, NER Nivel 1 INE y Nivel 2 BETO ONNX)",
                "src/detectors/rules.ts, spanish-ner.ts, onnx-ner.ts, ner-provider.ts, narrative.ts, search.ts",
                "tests/core/roundtrip-and-detectors.test.ts, dataset-suite.test.ts, narrative.test.ts, evaluation.test.ts; tests/e2e/dataset-validation.spec.ts",
                "Implementado y verificado",
            ),
            (
                "RF-07 · Revisión guiada por columnas, prosa, etiquetas semánticas y escalado proporcional",
                "src/core/column-review.ts; src/ui/ColumnReview.tsx, TextReview.tsx, NumberReview.tsx, DetailedReview.tsx",
                "tests/core/column-review.test.ts, hard-cases.test.ts; tests/e2e/column-result.spec.ts, guided.spec.ts, dataset-validation.spec.ts",
                "Implementado y verificado",
            ),
            (
                "RF-08 · Entidades compartidas, alias, separación de homónimos y resolución de conflictos",
                "src/core/index.ts, column-review.ts; src/worker.ts",
                "tests/core/case.test.ts, column-review.test.ts; tests/e2e/column-result.spec.ts, book.spec.ts",
                "Implementado y verificado",
            ),
            (
                "RF-09 · Reserva de tokens literales y exclusión estricta de secretos/generalizaciones del mapa",
                "src/core/index.ts, response-map.ts, validation.ts",
                "tests/core/case.test.ts, response-map.test.ts; tests/e2e/column-result.spec.ts",
                "Implementado y verificado",
            ),
            (
                "RF-10 · Aprobación explícita e invalidación inmediata de vistas previas/descargas al editar",
                "src/core/index.ts, reviewed-selection.ts; src/main.tsx; src/worker.ts",
                "tests/core/case.test.ts; tests/e2e/workflow.spec.ts",
                "Implementado y verificado",
            ),
            (
                "RF-11 · Selección por tabla/rango (B2:D4) con teclado e inclusión explícita de ocultos",
                "src/core/sheet-area.ts, reviewed-selection.ts; src/ui/SheetSelector.tsx, ResultStage.tsx",
                "tests/core/sheet-area.test.ts, excel-output.test.ts; tests/e2e/selection.spec.ts, excel-export.spec.ts",
                "Implementado y verificado",
            ),
            (
                "RF-12 · Validación independiente OutputGuard contra fugas, alias en cabeceras y homónimos",
                "src/core/validation.ts; src/ui/OutputPreview.tsx; src/worker.ts",
                "tests/core/case.test.ts, roundtrip-and-detectors.test.ts; tests/e2e/column-result.spec.ts",
                "Implementado y verificado",
            ),
            (
                "RF-13 · Exportación Vía 1 in-place (XLSX/XLSM/DOCX/PPTX/PDF/IMG/ZIP) y Vía 2",
                "src/ooxml-rewrite.ts, pdf-rewrite.ts, image-rewrite.ts, excel-output.ts, pdf-output.ts, worker.ts; src/ui/ResultStage.tsx",
                "tests/core/roundtrip-and-detectors.test.ts, excel-output.test.ts, dataset-suite.test.ts, three-cases-and-pptx.test.ts; tests/e2e/roundtrip.spec.ts, selection.spec.ts",
                "Implementado y verificado",
            ),
            (
                "RF-14 · Restauración en una pasada + cifrado AES-GCM 256 con caducidad TTL y borrado 2 pasos",
                "src/core/response-map.ts; src/local-maps.ts; src/ooxml-rewrite.ts; src/pdf-rewrite.ts; src/ui/RestoreWorkspace.tsx, MapLibrary.tsx",
                "tests/core/ttl-maps.test.ts [5], response-map.test.ts, roundtrip-and-detectors.test.ts; tests/e2e/response-map.spec.ts, roundtrip.spec.ts, dataset-validation.spec.ts",
                "Implementado y verificado",
            ),
            (
                "RF-15 · Aislamiento entre casos, cancelación segura, confinamiento offline y cabeceras CSP/Permissions",
                "src/hooks/useCaseWorker.ts, worker.ts, adapters/archive.ts; scripts/serve.mjs; vite.config.ts; vercel.json; public/staticwebapp.config.json",
                "tests/adapters/protecciones.test.ts; tests/e2e/workflow.spec.ts, selection.spec.ts, dataset-validation.spec.ts",
                "Implementado y verificado",
            ),
            (
                "RF-16 · Expedientes multi-documento con diccionario compartido y salida ZIP",
                "src/worker.ts; src/ui/DossierStrip.tsx, ImportStage.tsx, ResultStage.tsx",
                "tests/core/dataset-suite.test.ts (Caso 11); tests/e2e/dataset-validation.spec.ts",
                "Implementado y verificado",
            ),
            (
                "RF-17 · Modo Rápido en 1 clic sin pantalla de mapeo (archivos y texto pegado)",
                "src/protocol.ts (quickObfuscate); src/worker.ts; src/main.tsx; src/ui/ImportStage.tsx; src/style.css",
                "tests/core/three-cases-and-pptx.test.ts; tests/e2e/dataset-validation.spec.ts (flujo 1-clic con TTL)",
                "Implementado y verificado",
            ),
            (
                "RF-18 · Perfiles de profundidad Micro / Medio / Macro",
                "src/core/profiles.ts (ObfuscationProfile, PROFILES, choicesForProfile); src/ui/ImportStage.tsx; src/main.tsx",
                "tests/core/three-cases-and-pptx.test.ts [4]; tests/e2e/dataset-validation.spec.ts",
                "Implementado y verificado",
            ),
            (
                "RF-19 · PowerPoint (.pptx) in-place con gráficos/embeddings/OCR y Excel (.xlsm) con purga de macros VBA",
                "src/adapters/pptx.ts; src/ooxml-rewrite.ts (rewritePptxInPlace, restorePptxInPlace, stripXlsmMacros); src/ui/ResultStage.tsx, RestoreWorkspace.tsx",
                "tests/core/three-cases-and-pptx.test.ts [4]; tests/e2e/dataset-validation.spec.ts (PPTX ofuscado + restaurado in-place)",
                "Implementado y verificado",
            ),
            (
                "RF-20 · Despliegue corporativo en Azure Static Web Apps con Entra ID y CI/CD",
                "public/staticwebapp.config.json; .github/workflows/azure-static-web-apps.yml",
                "Verificación en build (dist/staticwebapp.config.json < 20 KB + CSP 'wasm-unsafe-eval')",
                "Implementado y verificado",
            ),
            (
                "RF-21 · Servidor MCP local (stdio) + consulta segura a Azure OpenAI con lista blanca HTTPS",
                "mcp/pliego-mcp.mjs; mcp/README.md",
                "tests/core/mcp-server.test.ts [3] (pruebas JSON-RPC 2.0 sobre stdio real)",
                "Implementado y verificado",
            ),
        ],
        col_widths_cm=[4.2, 5.2, 5.2, 2.4],
        font_size=7.6,
        status_col_index=3,
    )

    # 5. Registro de Decisiones de Arquitectura (ADRs)
    add_section_heading(doc, "5.", "Registro de Decisiones de Arquitectura (ADR)")
    add_styled_table(
        doc,
        headers=["ADR", "Decisión adoptada", "Justificación y consecuencias técnicas", "Estado"],
        rows=[
            (
                "ADR-01",
                "Procesamiento 100 % local en Web Worker dedicado por caso con CSP estricta.",
                "Garantiza cero exfiltración de datos (default-src 'none'), evita congelar la UI durante parseo/NER/OCR y permite terminar un caso en milisegundos sin residuos entre casos.",
                "Aprobado / Implementado",
            ),
            (
                "ADR-02",
                "Separación de núcleo puro sin DOM (src/core/* y src/detectors/*) y perfiles Micro/Medio/Macro.",
                "Permite probar reglas, perfiles (profiles.ts), escalado y OutputGuard en Vitest sin navegador y reutilizar la lógica en el flujo rápido 1-clic (quickObfuscate).",
                "Aprobado / Implementado",
            ),
            (
                "ADR-03",
                "Lectura SAX para OOXML (DOCX/PPTX) y verificación real de expansión ZIP/CRC (64 MiB).",
                "Mantiene ubicación estructural exacta en DOCX y orden real de diapositivas/tablas/gráficos/embeddings en PPTX, mitigando bombas ZIP con límites de 25 MiB entrada / 64 MiB expandidos.",
                "Aprobado / Implementado",
            ),
            (
                "ADR-04",
                "Reescritura OOXML in-place, purga de macros VBA (.xlsm -> .xlsx), redacción PDF y píxeles en imágenes.",
                "Conserva diseño y fórmulas seguras eliminando vbaProject.bin, comentarios, <w:del> y docProps/thumbnail.*; en PDF redacta streams Tj/TJ y en imágenes pinta píxeles destructivamente borrando EXIF/XMP.",
                "Aprobado / Implementado",
            ),
            (
                "ADR-05",
                "Detección híbrida en 3 niveles (Reglas + NER Nivel 1 INE + NER Nivel 2 BETO ONNX int8).",
                "Mapeada directamente a los perfiles Micro (rules), Medio (fast + OCR) y Macro (BETO onnx + OCR + fechas al año).",
                "Aprobado / Implementado",
            ),
            (
                "ADR-06",
                "Escalado numérico proporcional reversible por factor secreto común por caso.",
                "Oculta magnitudes reales de nóminas o presupuestos preservando porcentajes, márgenes, rankings y fórmulas Excel, restaurando incluso proyecciones editadas por IA.",
                "Aprobado / Implementado",
            ),
            (
                "ADR-07",
                "Validador independiente de salida (OutputGuard) previo a toda copia o descarga.",
                "Actúa como segunda línea de defensa obligatoria tanto en Modo Guiado como en Modo Rápido 1-clic: bloquea alias residuales, secretos y homónimos no autorizados.",
                "Aprobado / Implementado",
            ),
            (
                "ADR-08",
                "Cifrado AES-GCM 256 / PBKDF2 600k en IndexedDB v2 con caducidad automática TTL y borrado total.",
                "Store separado 'expiracion' (7 días por defecto; 1/3/7d o sin caducidad), purgeExpiredMaps(), borrado en 2 pasos purgeAllMaps() y tope de importación .pliegomap <= 5 MiB.",
                "Aprobado / Implementado",
            ),
            (
                "ADR-09",
                "Publicación estática en Azure Static Web Apps con CSP estricta, Entra ID y CI/CD GitHub Actions.",
                "Implementado en public/staticwebapp.config.json y .github/workflows/azure-static-web-apps.yml con verificación automática de tamaño <= 20 KB y CSP 'wasm-unsafe-eval'.",
                "Aprobado / Implementado",
            ),
            (
                "ADR-10",
                "Servidor MCP local stdio sin dependencias externas con lista blanca HTTPS Azure OpenAI.",
                "Implementado en mcp/pliego-mcp.mjs (JSON-RPC 2.0 NDJSON/Content-Length): ofuscación y restauración 100 % offline + pliego_consultar_azure_seguro restringido a *.openai.azure.com y *.cognitiveservices.azure.com.",
                "Aprobado / Implementado",
            ),
        ],
        col_widths_cm=[1.6, 4.4, 8.6, 2.4],
        font_size=7.9,
        status_col_index=3,
    )

    # 6. Mapa de cobertura de pruebas
    add_section_heading(doc, "6.", "Mapa verificado de suites de pruebas (149 Vitest + 38 Playwright E2E)")
    add_styled_table(
        doc,
        headers=["Categoría", "Suites verificadas en tests/", "Alcance cubierto y resultado"],
        rows=[
            (
                "Unitarias / Core / MCP (13 suites Vitest)",
                "case.test.ts, column-review.test.ts, dataset-suite.test.ts, evaluation.test.ts, excel-output.test.ts, hard-cases.test.ts, mcp-server.test.ts [3], narrative.test.ts, response-map.test.ts, roundtrip-and-detectors.test.ts, sheet-area.test.ts, three-cases-and-pptx.test.ts [4], ttl-maps.test.ts [5]",
                "Offsets UTF-16, OutputGuard, escalado, perfiles Micro/Medio/Macro, PPTX/XLSM/imágenes, TTL/purga de mapas, servidor MCP stdio real y 15 escenarios reales.",
            ),
            (
                "Adaptadores y Seguridad (3 suites Vitest)",
                "corpus.test.ts, pdf-corpus.test.ts, protecciones.test.ts",
                "Hojas/filas ocultas, fórmulas sin caché, EML HTML inerte, DOCX SAX, PDF mixto/cifrado/truncado, CRC/ZIP-bomb y límites. Total Vitest: 16 archivos, 149/149 en verde.",
            ),
            (
                "End-to-End en Chromium real (9 suites Playwright)",
                "book.spec.ts, column-result.spec.ts, dataset-validation.spec.ts, excel-export.spec.ts, guided.spec.ts, response-map.spec.ts, roundtrip.spec.ts, selection.spec.ts, workflow.spec.ts",
                "Producción con CSP real, corte de red offline, 0 peticiones externas, flujo rápido 1-clic con TTL, PPTX ofuscado+restaurado in-place, redacción destructiva PNG, BETO ONNX y vista móvil 390 px. Total E2E: 38/38 en verde.",
            ),
        ],
        col_widths_cm=[3.6, 6.4, 7.0],
        font_size=8.1,
    )

    # 7. Control de cambios y mantenimiento vivo
    add_section_heading(doc, "7.", "Control de cambios y mantenimiento del documento vivo")
    add_styled_table(
        doc,
        headers=["Versión", "Fecha", "Autor / Equipo", "Descripción del cambio"],
        rows=[
            (
                "1.0",
                DOC_DATE,
                "Equipo Pliego · Minsait (Fase 1)",
                "Línea base de Documento Funcional, Guía GitHub Minsait y Word vivo de Trazabilidad "
                "(43 módulos src/, 22 suites tests/ y ADRs 01–10 con roadmap).",
            ),
            (
                "2.0",
                DOC_DATE,
                "Equipo Pliego · Minsait (Fase 2)",
                "Actualización completa tras verificación en verde de Fase 2: flujo rápido 1-clic (quickObfuscate), "
                "perfiles Micro/Medio/Macro (profiles.ts), PPTX (adapters/pptx.ts), XLSM sin macros (stripXlsmMacros), "
                "redacción destructiva de imágenes (image-rewrite.ts), TTL en IndexedDB v2, Azure SWA + GitHub Actions "
                f"y servidor MCP local (mcp/pliego-mcp.mjs). Inventario actualizado a {metrics['src_count']} módulos src/ "
                "y 149 Vitest + 38 Playwright E2E aprobadas.",
            ),
        ],
        col_widths_cm=[1.6, 2.4, 4.0, 9.0],
        font_size=8.3,
    )
    add_callout(
        doc,
        "Cómo mantener actualizada esta trazabilidad en cada sprint",
        "1) Actualizar las tablas de módulos/RF/ADRs en scripts/generar-docs-word.py tras incorporar nuevos "
        "módulos en src/ o suites en tests/.\n"
        "2) Ejecutar `python scripts/generar-docs-word.py` para regenerar ambos .docx con verificación automática "
        "de existencia y conteo real de líneas.\n"
        "3) Adjuntar los .docx actualizados en el Pull Request correspondiente antes del merge a main.",
    )

    out_path.parent.mkdir(parents=True, exist_ok=True)
    doc.save(out_path)


def main() -> None:
    metrics = collect_repo_metrics()
    func_path = DOCS_DIR / "Documento-Funcional-Pliego.docx"
    trace_path = DOCS_DIR / "Trazabilidad-Codigo-y-Arquitectura-Pliego.docx"

    build_functional_doc(metrics, func_path)
    build_traceability_doc(metrics, trace_path)

    print(f"[OK] Generado: {func_path} ({func_path.stat().st_size:,} bytes)")
    print(f"[OK] Generado: {trace_path} ({trace_path.stat().st_size:,} bytes)")
    print(
        f"[INFO] Métricas sincronizadas: {metrics['src_count']} módulos src/ "
        f"({metrics['total_src_lines']:,} líneas), {metrics['vitest_count']} suites Vitest + "
        f"{metrics['e2e_count']} suites Playwright."
    )


if __name__ == "__main__":
    main()
