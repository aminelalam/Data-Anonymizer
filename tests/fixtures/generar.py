"""Genera documentos sintéticos localmente, sin depender de los detectores."""
import csv
import hashlib
import json
from datetime import datetime
from email import policy
from email.message import EmailMessage
from io import BytesIO
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

from docx import Document
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from openpyxl import Workbook
from openpyxl.comments import Comment
from openpyxl.worksheet.table import Table
from PIL import Image, ImageDraw
from reportlab.lib.utils import ImageReader
from reportlab.pdfgen.canvas import Canvas

ROOT = Path(__file__).resolve().parent
DOCS = ROOT / "documentos"
ACCEPT = DOCS / "aceptacion"
ORACLES = ROOT / "oraculos"
PERSON = "Nila Bruma"
SECRET = "sk-proj-FICTICIOsoloEnsayo1234567890123456789"
STAMP = b"2025-01-01T00:00:00Z"


def json_file(path, value):
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")


def canonical_package(path, replacements=None):
    """Fija marcas ZIP y propiedades OOXML que las bibliotecas fechan al guardar."""
    import re
    with ZipFile(path) as source:
        parts = {name: source.read(name) for name in source.namelist()}
    parts["docProps/core.xml"] = re.sub(
        rb"(<dcterms:(?:created|modified)[^>]*>)[^<]+",
        lambda match: match[1] + STAMP, parts["docProps/core.xml"])
    if "word/comments.xml" in parts:
        parts["word/comments.xml"] = re.sub(rb'w:date="[^"]+"', b'w:date="' + STAMP + b'"',
                                            parts["word/comments.xml"])
    for name, edits in (replacements or {}).items():
        for old, new in edits:
            assert old in parts[name], f"Parte OOXML inesperada: {name}"
            parts[name] = parts[name].replace(old, new)
    with ZipFile(path, "w") as target:
        for name, data in sorted(parts.items()):
            item = ZipInfo(name, (2025, 1, 1, 0, 0, 0))
            item.create_system = 0
            target.writestr(item, data, ZIP_DEFLATED)


def xlsx_acceptance():
    wb = Workbook()
    start = wb.active
    start.title = "Posición inicial"
    start["A2"] = PERSON
    start["A9"] = "fila-oculta@example.invalid"
    start.row_dimensions[9].hidden = True
    start["K3"] = "columna-oculta@example.invalid"
    start.column_dimensions["K"].hidden = True
    start["A12"] = "Página corporativa"
    start["A12"].hyperlink = "https://enlace.example.invalid/privado"
    start["A12"].comment = Comment("comentario@example.invalid", "Autor de prueba")
    selected = wb.create_sheet("Posición revisada")
    for row, cells in enumerate([
            ["Responsable", "Posición", "Importe"],
            [PERSON, "Inicial", "100,00 EUR"],
            [PERSON, "Revisada", "120,00 EUR"]], 2):
        for col, value in enumerate(cells, 2):
            selected.cell(row, col, value)
    selected.add_table(Table(displayName="Posiciones", ref="B2:D4"))
    selected["F8"] = "Ajuste de transporte de 20,00 EUR."
    for coord, value, fmt in [
        ("A12", 0, "0"), ("C12", "00123", "@"),
        ("D12", datetime(2025, 3, 15), "dd/mm/yyyy"),
        ("E12", .4, "0%"), ("F12", .4, "0.00"),
        ("G12", 'línea 1\nlínea 2\t"A|B"', "@"),
        ("H12", "=1-1", "0"), ("I12", "=1+2", "0"),
        ("J12", 123, "00000")]:
        c = selected[coord]
        c.value, c.number_format = value, fmt
    hidden = wb.create_sheet("Notas")
    hidden.sheet_state = "hidden"
    hidden["C7"] = PERSON
    very_hidden = wb.create_sheet("Archivo")
    very_hidden.sheet_state = "veryHidden"
    very_hidden["E13"] = "archivo@example.invalid"
    path = ACCEPT / "libro.xlsx"
    wb.save(path)
    canonical_package(path, {"xl/worksheets/sheet2.xml": [
        (b"<f>1-1</f><v></v>", b"<f>1-1</f><v>0</v>"),
        (b"<f>1+2</f><v></v>", b"<f>1+2</f>")]})


def write_mail(path, lines, title):
    message = EmailMessage(policy=policy.SMTP)
    message["From"] = "Auditora Sintetica <remitente@example.invalid>"
    message["To"] = "revisor@example.invalid"
    message["Cc"] = "archivo@example.invalid"
    message["Subject"] = title
    message["Message-ID"] = "<cabecera-tecnica@example.invalid>"
    message.set_content("\n".join(lines) + "\n-- \nFirma sintética\n> Historial de muestra")
    from html import escape
    html = "".join(f"<p>{escape(line)}</p>" for line in lines)
    message.add_alternative(html + '<img src="https://pixel.example.invalid/imagen">'
                            "<blockquote>Historial de muestra</blockquote>", subtype="html")
    message.set_boundary("ofuscador-alternativas-0001")
    message.add_attachment(b"ADJUNTO-OMITIDO", maintype="application",
                           subtype="octet-stream", filename="cuenta-privada.txt")
    message.set_boundary("ofuscador-partes-0002")
    path.write_bytes(message.as_bytes())


def write_pdf(path, lines, mixed=False):
    canvas = Canvas(str(path), invariant=1, pagesize=(595, 842))
    canvas.setTitle("Metadato privado sintético")
    canvas.setAuthor("Autor sintético")
    for index, line in enumerate(lines):
        y = 806 - index % 38 * 20
        canvas.setFont("Helvetica", 8)
        canvas.drawString(24, y, line)
        if index % 38 == 37 or index == len(lines) - 1:
            canvas.showPage()
    if mixed:
        pic = Image.new("RGB", (250, 45), "white")
        ImageDraw.Draw(pic).text((6, 6), "SOLO EN IMAGEN: SECRETO VISUAL", fill="black")
        image = ImageReader(pic)
        canvas.drawImage(image, 25, 700, width=250, height=45)
        canvas.showPage()
        canvas.drawString(20, 780, "Columna izquierda")
        canvas.drawString(320, 780, "Columna derecha")
        canvas.drawImage(image, 30, 715, width=250, height=45)
        canvas.showPage()
    canvas.save()


def write_word(path, rows, detailed=False):
    doc = Document()
    doc.add_heading("Conciliación ficticia", 1)
    doc.sections[0].header.paragraphs[0].text = "cabecera@example.invalid"
    doc.sections[0].footer.paragraphs[0].text = "pie@example.invalid"
    doc.add_paragraph("Contexto de la revisión de posiciones.")
    table = doc.add_table(rows=0, cols=len(rows[0]))
    for values in rows:
        for cell, value in zip(table.add_row().cells, values):
            cell.text = str(value)
    if detailed:
        paragraph = doc.add_paragraph()
        run = paragraph.add_run("Texto comentado.")
        doc.add_comment(runs=run, text="comentario@example.invalid", author="Revisora")
        for number, tag in enumerate(["del", "ins"], 1):
            revision = OxmlElement("w:" + tag)
            revision.set(qn("w:id"), str(number))
            revision.set(qn("w:author"), "Revisora")
            wrapped = OxmlElement("w:r")
            content = OxmlElement("w:delText" if tag == "del" else "w:t")
            content.text = tag + "@example.invalid"
            wrapped.append(content)
            revision.append(wrapped)
            paragraph._p.append(revision)
    doc.save(path)
    canonical_package(path)


def write_tsv(path, rows):
    with path.open("w", newline="", encoding="utf-8") as output:
        csv.writer(output, delimiter="\t", lineterminator="\n").writerows(rows)


def acceptance():
    xlsx_acceptance()
    text = "🧭 A\u0301lex / Álex / Mar / alex@example.invalid / [PERSONA_1] / Nil Rierol."
    (ACCEPT / "unicode.txt").write_text(text, encoding="utf-8")
    (ACCEPT / "secretos.txt").write_text(f"API key: {SECRET}\nCredencial repetida: {SECRET}", encoding="utf-8", newline="\n")
    (ACCEPT / "sin-hallazgos.txt").write_text("La diferencia se explica por una entrega pendiente.", encoding="utf-8")
    (ACCEPT / "caso-mixto.txt").write_text(
        "Nila Bruma (NB) revisa el sistema Duna para el cliente Taller Ficticio Lumbre.\n"
        "Project Boreal / BRL reveals quarterly losses. La directora única valida la fusión.\n"
        "En el projecte Boreal, NB proposa generalitzar la data 15/03/2025 i l'import 1200,40 EUR.\n"
        "ID interno: CAL-00892. Nombre de uso compartido: Nila Bruma (otra entidad).",
        encoding="utf-8", newline="\n")
    (ACCEPT / "identificadores.txt").write_text(
        "DNI: 00000000T\nDNI: 00000000A\nNIE: X0000000T\n"
        "IBAN: ES91 2100 0418 4502 0005 1332\nTeléfono: +34 600 000 000\n",
        encoding="utf-8", newline="\n")
    write_tsv(ACCEPT / "tabla.tsv", [["Código", "Importe", "Detalle", ""],
              ["00123", "0,40", 'línea 1\nlínea 2\t"A|B"', ""], ["0", "", "", ""]])
    write_word(ACCEPT / "informe.docx", [["Posición", "Importe"],["Inicial","100"],["Final","120"]], True)
    write_pdf(ACCEPT / "mixto.pdf", ["Expediente de prueba", "Contacto: informe@example.invalid"], True)
    write_mail(ACCEPT / "correo.eml", ["Consulta de Nila Bruma", "Ajuste de 20 EUR."], "Revisión de conciliación")
    (ACCEPT / "truncado.xlsx").write_bytes((ACCEPT / "libro.xlsx").read_bytes()[:80])
    (ACCEPT / "truncado.pdf").write_bytes(b"%PDF-1.7\n1 0 obj\n")
    (ACCEPT / "utf8-invalido.txt").write_bytes(b"\xff\xff\x80\n")
    encrypted = Canvas(str(ACCEPT / "cifrado.pdf"), invariant=1, encrypt="ficticio")
    encrypted.drawString(40, 740, "Contenido de prueba")
    encrypted.save()


LANGUAGES = {
    "es": ("Revisión de", "por", "contacto", "ajuste pendiente"),
    "ca": ("Revisió de", "per", "contacte", "ajust pendent"),
    "en": ("Review of", "by", "contact", "pending adjustment"),
}
FAMILIES = ["facturas", "expediciones", "licencias", "obras", "seguros", "turnos",
            "compras", "entregas", "alquileres", "reservas", "anticipos", "cierres"]


def families():
    annotations = []
    inventory = []
    for number, family in enumerate(FAMILIES, 1):
        split = "desarrollo" if number <= 6 else "evaluacion"
        for lang, (review, by, contact, adjustment) in LANGUAGES.items():
            folder = DOCS / split / family / lang
            folder.mkdir(exist_ok=True, parents=True)
            lines, rows, mentions = [], [], []
            for i in range(1, 25):
                person = f"Nira {family.capitalize()} {i:02}"
                company = f"Taller Ficticio {family.capitalize()} {1+i%3}"
                email = f"{family}.{i:02}@example.invalid"
                entities = [(company, "CLIENTE"), (person, "PERSONA"), (email, "CORREO")]
                # Las variantes de una familia y su vocabulario permanecen en la misma partición.
                layouts = [f"{review} {company} {by} {person}. {contact}: {email}.",
                           f"{person} | {email} | {company} | {adjustment}.",
                           f"{company}\t{contact}: {email}\t{by} {person}."]
                if split == "evaluacion":
                    layouts = [f"({email}) {person} — {company}. {adjustment}.",
                               f"{review} «{company}». {person} <{email}>.",
                               f"{contact.upper()} [{email}] / {company} ({person})."]
                line = layouts[(number + i) % len(layouts)]
                start = sum(len(prev.encode("utf-16-le")) // 2 + 1 for prev in lines)
                for literal, category in entities:
                    pos = start + len(line[:line.index(literal)].encode("utf-16-le")) // 2
                    mentions.append([pos, pos + len(literal.encode("utf-16-le")) // 2, category])
                rows.append([f"{i:05}", company, person, email, str(1000 + i), adjustment])
                lines.append(line)
            headers = ["ID", "Cliente", "Persona", "Email", "EUR", "Concepto"]
            (folder / "consulta.txt").write_text("\n".join(lines), encoding="utf-8", newline="\n")
            write_tsv(folder / "consulta.tsv", [headers] + rows)
            wb = Workbook()
            sheet = wb.active
            sheet.append(headers)
            for row in rows:
                sheet.append(row)
            wb.save(folder / "consulta.xlsx")
            canonical_package(folder / "consulta.xlsx")
            write_word(folder / "consulta.docx", [headers] + rows)
            write_pdf(folder / "consulta.pdf", lines)
            write_mail(folder / "consulta.eml", lines, f"{family} ({lang})")
            annotations.append({"family": family, "split":split, "language":lang,
                "document":str((folder / "consulta.txt").relative_to(DOCS).as_posix()), "mentions":mentions})
            inventory.append({"family":family, "split":split, "language":lang, "records":len(rows)})
    json_file(ORACLES / "anotaciones-txt.json", annotations)
    json_file(ORACLES / "familias.json", inventory)


def volume():
    wb = Workbook(write_only=True)
    sheet = wb.create_sheet("Operaciones")
    headers = ["Referencia", "Correo", "EUR", "Unidades"]
    sheet.append(headers)
    with (ACCEPT / "volumen.tsv").open("w", newline="", encoding="utf-8") as stream:
        out = csv.writer(stream, delimiter="\t", lineterminator="\n")
        out.writerow(headers)
        for i in range(1, 5001):
            row = [f"{i:06}", f"caso.{i}@example.invalid", i % 97, i % 7]
            out.writerow(row)
            sheet.append(row)
    wb.save(ACCEPT / "volumen.xlsx")
    canonical_package(ACCEPT / "volumen.xlsx")


if __name__ == "__main__":
    ACCEPT.mkdir(exist_ok=True, parents=True)
    ORACLES.mkdir(exist_ok=True, parents=True)
    acceptance()
    families()
    volume()
    manifest = {p.relative_to(DOCS).as_posix(): hashlib.sha256(p.read_bytes()).hexdigest()
                for p in sorted(DOCS.rglob("*")) if p.is_file()}
    json_file(ORACLES / "sha256.json", manifest)
    print(f"Documentos generados: {len(manifest)}")
