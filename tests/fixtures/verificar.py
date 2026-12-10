"""Comprueba el material de ensayo frente a inventarios ajenos a la aplicación."""
import csv
import hashlib
import json
from email import policy
from email.parser import BytesParser
from pathlib import Path
from zipfile import ZipFile, is_zipfile

from docx import Document
from openpyxl import load_workbook
from pypdf import PdfReader

ROOT = Path(__file__).resolve().parent
DOCS = ROOT / "documentos"
ACCEPT = DOCS / "aceptacion"
ORACLES = ROOT / "oraculos"


def read_json(name):
    return json.loads((ORACLES / name).read_text(encoding="utf-8"))


def verify_acceptance():
    ref = read_json("aceptacion.json")
    wb = load_workbook(ACCEPT / "libro.xlsx")
    spec = ref["libro.xlsx"]
    assert wb.sheetnames == spec["hojas"]
    assert [sheet.sheet_state for sheet in wb] == spec["visibilidad"]
    for address in spec["mismaPersona"]:
        sheet, cell = address.split("!")
        assert wb[sheet][cell].value == "Nila Bruma"
    assert wb.worksheets[0].row_dimensions[9].hidden
    assert wb.worksheets[0].column_dimensions["K"].hidden
    assert wb.worksheets[0]["A12"].comment and wb.worksheets[0]["A12"].hyperlink
    assert wb.worksheets[1].tables["Posiciones"].ref == "B2:D4"
    cached = load_workbook(ACCEPT / "libro.xlsx", data_only=True)
    assert cached.worksheets[1]["H12"].value == 0
    assert cached.worksheets[1]["I12"].value is None
    assert wb.worksheets[1]["I12"].data_type == "f"

    pdf = PdfReader(ACCEPT / "mixto.pdf")
    assert len(pdf.pages) == 3
    assert [i for i, p in enumerate(pdf.pages, 1) if p.extract_text().strip()] == [1, 3]
    assert [i for i, p in enumerate(pdf.pages, 1) if p.images] == [2, 3]
    assert PdfReader(ACCEPT / "cifrado.pdf").is_encrypted
    assert not is_zipfile(ACCEPT / "truncado.xlsx")
    doc = Document(ACCEPT / "informe.docx")
    assert [[cell.text for cell in row.cells] for row in doc.tables[0].rows] == ref["informe.docx"]["tabla"]
    with ZipFile(ACCEPT / "informe.docx") as word:
        assert {"word/header1.xml", "word/footer1.xml", "word/comments.xml"}.issubset(word.namelist())
        xml = word.read("word/document.xml")
        assert b"<w:ins " in xml and b"<w:del " in xml
    msg = BytesParser(policy=policy.default).parsebytes((ACCEPT / "correo.eml").read_bytes())
    assert [p.get_filename() for p in msg.iter_attachments()] == ["cuenta-privada.txt"]
    assert "pixel.example.invalid" in msg.get_body(("html",)).get_content()
    text = (ACCEPT / "unicode.txt").read_text(encoding="utf-8").encode("utf-16-le")
    assert text[6:16].decode("utf-16-le") == "A\u0301lex"
    volume = load_workbook(ACCEPT / "volumen.xlsx", read_only=True)
    with (ACCEPT / "volumen.tsv").open(encoding="utf-8", newline="") as src:
        rows = csv.reader(src, delimiter="\t")
        count = 0
        for xlsx, tsv in zip(volume.active.values, rows, strict=True):
            assert list(map(str, xlsx)) == tsv
            count += 1
        assert count == 5001


def verify_families():
    for case in read_json("anotaciones-txt.json"):
        path = DOCS / case["document"]
        raw = path.read_text(encoding="utf-8").encode("utf-16-le")
        assert len(case["mentions"]) == 72
        for start, end, category in case["mentions"]:
            literal = raw[2 * start:2 * end].decode("utf-16-le")
            if category == "CORREO":
                assert literal.endswith("@example.invalid")
            elif category == "PERSONA":
                assert literal.startswith("Nira ")
            else:
                assert category == "CLIENTE" and literal.startswith("Taller Ficticio ")
        with path.with_suffix(".tsv").open(encoding="utf-8", newline="") as source:
            rows = list(csv.reader(source, delimiter="\t"))
        assert len(rows) == 25
        wb = load_workbook(path.with_suffix(".xlsx"), read_only=True)
        assert list(wb.active.values) == list(map(tuple, rows))
        wb.close()
        doc = Document(path.with_suffix(".docx"))
        assert [[c.text for c in r.cells] for r in doc.tables[0].rows] == rows
        extracted = PdfReader(path.with_suffix(".pdf")).pages[0].extract_text()
        msg = BytesParser(policy=policy.default).parsebytes(path.with_suffix(".eml").read_bytes())
        for _, client, person, email, _, _ in rows[1:]:
            for literal in (client, person, email):
                assert literal in extracted
                assert literal in msg.get_body(("plain",)).get_content()


if __name__ == "__main__":
    manifests = read_json("sha256.json")
    docs = [p for p in DOCS.rglob("*") if p.is_file()]
    assert len(docs) == len(manifests)
    for path in docs:
        assert hashlib.sha256(path.read_bytes()).hexdigest() == manifests[path.relative_to(DOCS).as_posix()]
    verify_acceptance()
    verify_families()
    print(f"Verificación de corpus superada. {len(docs)} archivos, 36 variantes lingüísticas, 2592 menciones anotadas.")
