import json
import os
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas
from docx import Document

ROOT = Path(__file__).resolve().parent
CASOS = ROOT / "casos"
CASOS.mkdir(parents=True, exist_ok=True)
(CASOS / "11-expediente-multidoc").mkdir(exist_ok=True)
(CASOS / "15-ia-modificados").mkdir(exist_ok=True)


def make_legal_docx():
    doc = Document()
    sec = doc.sections[0]
    sec.header.paragraphs[0].text = "Confidencial · Despacho Garrigues — Expediente 2026/441"
    sec.footer.paragraphs[0].text = "Contacto interno: despacho@example.invalid"

    p = doc.add_paragraph()
    p.add_run("CONTRATO DE SERVICIOS ENTRE ")
    r1 = p.add_run("Consultora ")
    r1.bold = True
    r2 = p.add_run("Ibérica SLU")
    r2.bold = True
    p.add_run(" (CIF B-85432109) y ")
    p.add_run("Mercadona S.A.").bold = True
    p.add_run(" (CIF A46103834).")

    doc.add_paragraph(
        "El proyecto será dirigido por María García Fernández (DNI 12345678Z) "
        "y Javier López Martín, con domicilio en Calle Gran Vía 42, 3º B, 28013 Madrid."
    )
    doc.add_paragraph(
        "Contacto técnico: 612.345.678 · IBAN de facturación: es91 2100 0418 4502 0005 1332."
    )

    tbl = doc.add_table(rows=2, cols=3)
    tbl.cell(0, 0).text = "Responsable"
    tbl.cell(0, 1).text = "Correo"
    tbl.cell(0, 2).text = "Importe"
    tbl.cell(1, 0).text = "Carlos Mendoza López"
    tbl.cell(1, 1).text = "carlos.mendoza@example.invalid"
    tbl.cell(1, 2).text = "18.500,00 €"

    doc.core_properties.author = "AUTOR_INTERNO_PRIVADO"
    doc.save(CASOS / "02-legal-contrato.docx")


def make_native_invoice_pdf(path: Path, client_name: str, person_name: str):
    c = canvas.Canvas(str(path), pagesize=A4)
    c.setTitle("Factura Privada")
    c.setAuthor("AUTOR_FACTURA_CONFIDENCIAL")
    c.setFont("Helvetica-Bold", 16)
    c.drawString(50, 790, "FACTURA COMERCIAL Nº F-2026-089")
    c.setFont("Helvetica", 11)
    c.drawString(50, 755, f"Cliente: {client_name} (CIF A46103834)")
    c.drawString(50, 735, f"Responsable: {person_name} - DNI 12345678Z")
    c.drawString(50, 715, "Domicilio: Avenida Diagonal 405, 08008 Barcelona")
    c.drawString(50, 695, "IBAN abono: ES91 2100 0418 4502 0005 1332")
    c.drawString(50, 675, "Contacto: facturacion@example.invalid · Tel: +34 912 345 678")
    # Draw clean table box (layout preservation check!)
    c.rect(50, 560, 490, 90, stroke=1, fill=0)
    c.drawString(60, 625, "Concepto: Auditoría de seguridad anual")
    c.drawString(60, 600, "Base imponible: 12.500,00 EUR")
    c.drawString(60, 575, "Total factura: 15.125,00 EUR")
    c.showPage()
    c.save()


def make_scanned_ocr_assets():
    # High-contrast crisp 1400x900 scanned invoice PNG + image-only PDF
    img = Image.new("RGB", (1400, 900), "white")
    draw = ImageDraw.Draw(img)
    try:
        font_lg = ImageFont.truetype("C:/Windows/Fonts/arialbd.ttf", 38)
        font_md = ImageFont.truetype("C:/Windows/Fonts/arial.ttf", 30)
    except Exception:
        font_lg = ImageFont.load_default()
        font_md = ImageFont.load_default()

    lines = [
        ("FACTURA ESCANEADA 2026", True, 60, 60),
        ("Cliente: Mercadona S.A.", False, 60, 150),
        ("CIF: A46103834", False, 60, 220),
        ("Contacto: Maria Garcia Fernandez", False, 60, 290),
        ("Correo: auditoria@example.invalid", False, 60, 360),
        ("DNI: 12345678Z", False, 60, 430),
        ("IBAN: ES91 2100 0418 4502 0005 1332", False, 60, 500),
        ("Total: 4.500,00 EUR", False, 60, 580),
    ]
    for txt, bold, x, y in lines:
        draw.text((x, y), txt, fill="black", font=font_lg if bold else font_md)

    png_path = CASOS / "04-ticket-imagen.png"
    img.save(png_path)

    pdf_path = CASOS / "04-escaneado-factura.pdf"
    c = canvas.Canvas(str(pdf_path), pagesize=A4)
    c.drawImage(str(png_path), 20, 350, width=550, height=354)
    c.showPage()
    c.save()


def make_health_docs():
    doc = Document()
    doc.add_paragraph("INFORME CLÍNICO CONFIDENCIAL")
    doc.add_paragraph(
        "Paciente: Lucía Navarro Ruiz (DNI 12345678Z · NUSS 28 12345678 40)."
    )
    doc.add_paragraph(
        "Residente en Calle Alcalá 115, 28009 Madrid. Atendida por Dra. Carmen Vidal."
    )
    doc.save(CASOS / "09-salud-informe.docx")

    c = canvas.Canvas(str(CASOS / "09-salud-informe.pdf"), pagesize=A4)
    c.setFont("Helvetica", 11)
    c.drawString(50, 770, "INFORME CLÍNICO CONFIDENCIAL")
    c.drawString(50, 740, "Paciente: Lucía Navarro Ruiz (DNI 12345678Z)")
    c.drawString(50, 720, "NUSS: 28 12345678 40 · Tel: 612 345 678")
    c.showPage()
    c.save()


def make_multidoc_dossier():
    d = CASOS / "11-expediente-multidoc"
    doc = Document()
    doc.add_paragraph(
        "Contrato marco con Mercadona S.A. firmado por Carlos Mendoza López (DNI 12345678Z)."
    )
    doc.add_paragraph("Correo de seguimiento: carlos.mendoza@example.invalid.")
    doc.save(d / "contrato.docx")

    make_native_invoice_pdf(d / "anexo.pdf", "Mercadona S.A.", "Carlos Mendoza López")


def make_text_formats():
    # 05 JSON DevOps
    json_data = {
        "service": "billing-api",
        "database": {
            "url": "postgresql://admin:Sup3rS3cretP@ss@db.empresa.internal:5432/prod",
            "hostIp": "10.24.18.92",
        },
        "auth": {
            "password": "MiPasswordJson99!",
            "apiKey": "clave_api_secreta_2026",
            "clientSecret": "cliente_secreto_prod_88",
            "jwt": "Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U",
        },
        "ownerEmail": "devops@example.invalid",
    }
    (CASOS / "05-devops-config.json").write_text(
        json.dumps(json_data, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    # 06 IT Logs
    (CASOS / "06-it-logs.txt").write_text(
        "\n".join([
            "[2026-11-10 10:15:00] Request from 10.24.18.92 for Factura #987654321",
            "Authorization: Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiI5OSJ9.abc1234567890",
            "STRIPE_KEY=sk_test_51Nx92837465192837465192837",
            "GOOGLE_KEY=AIzaSyDaGmWKa4JsXZ-HjGw7ISLn_3namBGqeQe",
            "-----BEGIN PRIVATE KEY-----",
            "MIIEvQIBADANBgkqhkiG9w0BAQEFAASCBKcwggSjAgEAAoIBAQC7",
            "-----END PRIVATE KEY-----",
        ]),
        encoding="utf-8",
    )

    # 07 CSV Spanish ; + BOM
    (CASOS / "07-crm-clientes.csv").write_text(
        "\ufeffCliente;Responsable;NIF/CIF;Importe EUR;Notas\r\n"
        'Mercadona S.A.;Ana Ruiz Vega;A46103834;12500,50;"Llamar al 612.345.678\nurgente"\r\n'
        'Logística Sur S.L.;Pedro Soto Gil;B-85432109;8400,00;"Correo: pedro@example.invalid"\r\n',
        encoding="utf-8",
    )

    # 08 EML
    (CASOS / "08-soporte-correo.eml").write_text(
        "\r\n".join([
            "From: Ana Ruiz <ana.ruiz@example.invalid>",
            "To: Soporte <soporte@example.invalid>",
            "Subject: Incidencia de Mercadona S.A. (CIF A46103834)",
            "Content-Type: text/plain; charset=utf-8",
            "",
            "Hola equipo,",
            "El usuario Javier López Martín (DNI 12345678Z) reporta fallo en producción.",
            "",
            "-- ",
            "Ana Ruiz · Directora de Operaciones",
            "",
            "On Mon, Nov 9, 2026 wrote:",
            "> Historial previo privado",
        ]),
        encoding="utf-8",
    )

    # 12 Markdown meeting notes
    (CASOS / "12-notas-reunion.md").write_text(
        "# Acta de reunión 2026\n\n"
        "Asistentes: **María García Fernández** (Banco Sabadell) y **Carlos Mendoza López**.\n"
        "Acuerdo: revisar transferencia a `es91 2100 0418 4502 0005 1332`.\n",
        encoding="utf-8",
    )

    # 14 Adversarial prose
    (CASOS / "14-adversarial-trampas.txt").write_text(
        "🧭 Cliente: Taller Lumbre.\n"
        "Archivo adjunto: contrato_Taller_Lumbre_2026.pdf\n"
        "Tarjeta Visa: 4532-0151-1283-0366\n",
        encoding="utf-8",
    )


def build_oracle():
    oracle = {
        "cases": [
            {
                "id": "01-rrhh-nominas",
                "file": "01-rrhh-nominas.xlsx",
                "mustHide": ["Ana Ruiz Vega", "Pedro Soto Gil", "12345678Z", "ES91 2100", "AUTOR_CONFIDENCIAL", "COMENTARIO_SECRETO"],
                "mustPreserveFormulas": ["SUM(D2:D3)", "'Nóminas 2026'!D4"],
            },
            {
                "id": "02-legal-contrato",
                "file": "02-legal-contrato.docx",
                "mustDetect": ["Consultora Ibérica SLU", "B-85432109", "Mercadona S.A.", "A46103834", "María García Fernández", "12345678Z", "Javier López Martín", "612.345.678", "es91 2100 0418 4502 0005 1332"],
                "mustHide": ["Consultora Ibérica SLU", "Mercadona S.A.", "María García Fernández", "12345678Z", "AUTOR_INTERNO_PRIVADO"],
            },
            {
                "id": "03-finanzas-factura",
                "file": "03-finanzas-factura.pdf",
                "mustDetect": ["Mercadona S.A.", "A46103834", "Carlos Mendoza López", "12345678Z", "ES91 2100 0418 4502 0005 1332", "facturacion@example.invalid"],
                "mustHide": ["Mercadona S.A.", "A46103834", "Carlos Mendoza López", "12345678Z", "AUTOR_FACTURA_CONFIDENCIAL"],
            },
            {
                "id": "04-escaneado-ocr",
                "files": ["04-escaneado-factura.pdf", "04-ticket-imagen.png"],
                "requiresBrowserOcr": True,
                "mustDetect": ["A46103834", "auditoria@example.invalid", "12345678Z"],
            },
            {
                "id": "05-devops-config",
                "file": "05-devops-config.json",
                "mustDetect": ["Sup3rS3cretP@ss", "10.24.18.92", "MiPasswordJson99!", "clave_api_secreta_2026", "cliente_secreto_prod_88", "devops@example.invalid"],
            },
            {
                "id": "06-it-logs",
                "file": "06-it-logs.txt",
                "mustDetect": ["10.24.18.92", "sk_test_51Nx92837465192837465192837", "AIzaSyDaGmWKa4JsXZ-HjGw7ISLn_3namBGqeQe"],
                "mustNotDetect": ["987654321"],
            },
            {
                "id": "07-crm-clientes",
                "file": "07-crm-clientes.csv",
                "mustHide": ["Mercadona S.A.", "Ana Ruiz Vega", "A46103834", "pedro@example.invalid"],
            },
            {
                "id": "08-soporte-correo",
                "file": "08-soporte-correo.eml",
                "mustDetect": ["Mercadona S.A.", "A46103834", "Javier López Martín", "12345678Z"],
            },
            {
                "id": "09-salud-informe",
                "files": ["09-salud-informe.docx", "09-salud-informe.pdf"],
                "mustDetect": ["Lucía Navarro Ruiz", "12345678Z", "28 12345678 40"],
            },
            {
                "id": "10-consultoria-conciliacion",
                "file": "10-consultoria-conciliacion.xlsx",
                "mustPreserveNumbers": True,
            },
            {
                "id": "11-expediente-multidoc",
                "files": ["11-expediente-multidoc/contrato.docx", "11-expediente-multidoc/facturas.xlsx", "11-expediente-multidoc/anexo.pdf"],
                "sharedEntities": ["Mercadona S.A.", "Carlos Mendoza López"],
            },
            {
                "id": "12-notas-reunion",
                "file": "12-notas-reunion.md",
                "mustDetect": ["María García Fernández", "Banco Sabadell", "Carlos Mendoza López", "es91 2100 0418 4502 0005 1332"],
            },
            {
                "id": "13-libro-disperso-oculto",
                "file": "13-libro-disperso-oculto.xlsx",
                "mustHide": ["DATO_MUY_OCULTO", "FILA_OCULTA_PRIVADA"],
            },
            {
                "id": "14-adversarial-trampas",
                "files": ["14-adversarial-trampas.txt", "14-adversarial.xlsx"],
            },
            {
                "id": "15-ia-modificados",
                "roundTripRound": True,
            },
        ]
    }
    (ROOT / "oraculo.json").write_text(
        json.dumps(oracle, indent=2, ensure_ascii=False), encoding="utf-8"
    )


if __name__ == "__main__":
    make_legal_docx()
    make_native_invoice_pdf(CASOS / "03-finanzas-factura.pdf", "Mercadona S.A.", "Carlos Mendoza López")
    make_scanned_ocr_assets()
    make_health_docs()
    make_multidoc_dossier()
    make_text_formats()
    build_oracle()
    print("Dataset Python generado correctamente en tests/dataset/casos/")
