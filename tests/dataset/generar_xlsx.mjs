import { writeFileSync } from "node:fs";
import { join } from "node:path";
import * as XLSX from "xlsx";

const casosDir = "tests/dataset/casos";

// 01-rrhh-nominas.xlsx
{
  const wb = XLSX.utils.book_new();
  const ws1 = XLSX.utils.aoa_to_sheet([
    ["Empleado", "NIF/CIF", "IBAN", "Salario Bruto", "Proveedor"],
    ["Ana Ruiz Vega", "12345678Z", "ES91 2100 0418 4502 0005 1332", 42500.5, "Logística Sur S.L."],
    ["Pedro Soto Gil", "X1234567L", "ES79 2100 0813 6101 2345 6789", 38000, "Logística Sur S.L."],
    ["Total", "", "", 80500.5, ""],
  ]);
  ws1["D2"].z = "#,##0.00";
  ws1["D3"].z = "#,##0.00";
  ws1["D4"].f = "SUM(D2:D3)";
  ws1["D4"].z = "#,##0.00";
  ws1["A2"].c = [{ a: "AUTOR_CONFIDENCIAL", t: "COMENTARIO_SECRETO" }];
  ws1["!cols"] = [{ wch: 24 }, { wch: 16 }, { wch: 30 }, { wch: 16 }, { wch: 24 }];
  XLSX.utils.book_append_sheet(wb, ws1, "Nóminas 2026");

  const ws2 = XLSX.utils.aoa_to_sheet([
    ["Cliente", "Importe"],
    ["Logística Sur S.L.", 80500.5],
  ]);
  ws2["B2"].f = "'Nóminas 2026'!D4";
  XLSX.utils.book_append_sheet(wb, ws2, "Resumen");
  wb.Props = { Author: "AUTOR_CONFIDENCIAL", Title: "Nóminas 2026" };
  writeFileSync(join(casosDir, "01-rrhh-nominas.xlsx"), XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
}

// 10-consultoria-conciliacion.xlsx
{
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ["Concepto", "Unidades", "Importe EUR", "Divisa"],
    ["Pedido Alfa", 5, 1250.5, 1250.5],
    ["Pedido Beta", 5, 2500, 2500],
  ]);
  ws["C2"].z = "#,##0.00";
  ws["C3"].z = "#,##0.00";
  ws["D2"].z = '#,##0.00 "U.S.D."';
  ws["D3"].z = '#,##0.00 "U.S.D."';
  XLSX.utils.book_append_sheet(wb, ws, "Conciliación");
  writeFileSync(join(casosDir, "10-consultoria-conciliacion.xlsx"), XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
}

// 11-expediente-multidoc/facturas.xlsx
{
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ["Cliente", "Responsable", "Importe EUR"],
    ["Mercadona S.A.", "Carlos Mendoza López", 15125],
  ]);
  XLSX.utils.book_append_sheet(wb, ws, "Facturas");
  writeFileSync(join(casosDir, "11-expediente-multidoc/facturas.xlsx"), XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
}

// 13-libro-disperso-oculto.xlsx
{
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Privado"], ["DATO_MUY_OCULTO"]]), "Secreta");
  const ws = XLSX.utils.aoa_to_sheet([]);
  XLSX.utils.sheet_add_aoa(ws, [["Ticket", "Segundos", "Descripción"], ["INC8001002", 375, "Visible"], ["INC8001003", 999, "FILA_OCULTA_PRIVADA"]], { origin: "F60001" });
  ws["!rows"] = [];
  ws["!rows"][60002] = { hidden: true };
  XLSX.utils.book_append_sheet(wb, ws, "Operaciones");
  wb.Workbook = { Sheets: [{ Hidden: 2 }, { Hidden: 0 }] };
  writeFileSync(join(casosDir, "13-libro-disperso-oculto.xlsx"), XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
}

// 14-adversarial.xlsx
{
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet([
    ["Clave", "Descripción", "Importe"],
    ["SecretoTest99", "=1+2", 1200],
    ["OtraClave88", "_x0041_ 🧭", 800],
  ]);
  XLSX.utils.book_append_sheet(wb, ws, "Trampas");
  writeFileSync(join(casosDir, "14-adversarial.xlsx"), XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
}

console.log("Workbooks XLSX del dataset generados en tests/dataset/casos/");
