import { saveAs } from "file-saver";
import { fetchApiResponse } from "./api";
import { parseDelimitedRows } from "./delimited-rows";

const mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
const moneyFormat = '"S/ " #,##0.00;[Red]("S/ " #,##0.00);"S/ " 0.00';

export async function downloadWorkbook(headers: string[], rows: unknown[][], filename: string, sheetName: string) {
  const { default: ExcelJS } = await import("exceljs/dist/exceljs.min.js");
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(sheetName, { views: [{ state: "frozen", ySplit: 1 }] });
  const widths = headers.map(header => /correo|email|comentario|observación/i.test(header) ? 36 : Math.max(14, header.length + 5));
  const moneyColumns = headers.map(header => /\(S\/\)|^(monto|importe|salario base|bonos|deducciones|total)$/i.test(header));
  const numberColumns = headers.map((header, i) => moneyColumns[i] || /^(nota|cuota|promedio ponderado)$|\([\d.]+%\)$/i.test(header));
  const dateColumns = headers.map(header => /fecha|inscripción|^validado$|^rechazado$/i.test(header));

  const labels: Record<string, string> = { FechaInscripcion: "Fecha de inscripción", EstadoPago: "Estado del pago" };
  sheet.addRow(headers.map(header => labels[header] ?? header));
  for (const values of rows) {
    const row = sheet.addRow(headers.map((_, i) => {
      const value = values[i];
      if (value == null || value === "") return null;
      if (value instanceof Date || typeof value === "number" || typeof value === "boolean") return value;
      const text = String(value);
      if (numberColumns[i] && /^-?\d+(\.\d+)?$/.test(text)) return Number(text);
      if (dateColumns[i] && /^\d{4}-\d{2}-\d{2}(T[0-9:.]+Z)?$/.test(text)) return new Date(text);
      return text;
    }));
    row.eachCell((cell, i) => {
      const value = cell.value;
      if (value instanceof Date) cell.numFmt = "dd/mm/yyyy";
      else if (typeof value === "number" && moneyColumns[i - 1]) cell.numFmt = moneyFormat;
      widths[i - 1] = Math.max(widths[i - 1], Math.min(48, (value instanceof Date ? 12 : cell.text.length) + 3));
    });
  }
  sheet.columns.forEach((column, index) => {
    column.width = widths[index];
    column.alignment = { vertical: "middle", wrapText: true };
  });
  const heading = sheet.getRow(1);
  heading.height = 28;
  heading.font = { name: "Calibri", bold: true, color: { argb: "FFFFFFFF" } };
  heading.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF145D51" } };
  sheet.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(sheet.rowCount, 1), column: headers.length } };
  const bytes = await workbook.xlsx.writeBuffer();
  saveAs(new Blob([new Uint8Array(bytes)], { type: mime }), filename + ".xlsx");
}

export async function exportToExcel(data: Record<string, unknown>[], filename: string, sheetName: string) {
  if (!data.length) throw new Error("No hay registros para exportar.");
  const headers = Object.keys(data[0]);
  await downloadWorkbook(headers, data.map(row => headers.map(key => row[key])), filename, sheetName);
}

/** Las API de reportes mantienen el formato CSV para integraciones anteriores. */
export async function downloadReport(endpoint: string, filename: string, sheetName: string) {
  const response = await fetchApiResponse(endpoint);
  const [headers, ...rows] = parseDelimitedRows(await response.text(), ",");
  if (!headers?.length || headers.length < 2 || rows.some(row => row.length !== headers.length)) {
    throw new Error("El reporte recibido tiene columnas inconsistentes.");
  }
  await downloadWorkbook(headers, rows, filename, sheetName);
}
