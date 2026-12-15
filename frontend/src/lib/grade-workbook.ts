import { parseDelimitedRows } from "./delimited-rows";

export type GradeImportRow = { studentEmail: string; score: number; feedback?: string };

async function readGradeSheet(file: File): Promise<string[][]> {
  if (/\.csv$/i.test(file.name)) return parseDelimitedRows(await file.text());
  if (!/\.xlsx$/i.test(file.name)) throw new Error("Selecciona un archivo .xlsx o .csv.");
  const { default: ExcelJS } = await import("exceljs/dist/exceljs.min.js");
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await file.arrayBuffer());
  const sheet = book.getWorksheet("Notas") ?? book.worksheets[0];
  if (!sheet) throw new Error("El archivo no tiene hojas.");
  const rows: string[][] = [];
  sheet.eachRow((row, index) => {
    const fields: string[] = [];
    row.eachCell((cell, col) => {
      if (cell.formula && cell.result === undefined) throw new Error(`Fila ${index}: hay una fórmula sin resultado. Guarda la nota como número.`);
      fields[col - 1] = String(cell.result ?? cell.text);
    });
    rows[index - 1] = fields;
  });
  return rows;
}

export async function readGradeFile(file: File): Promise<GradeImportRow[]> {
  const [header, ...rows] = await readGradeSheet(file);
  const names = header?.map(name => name.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase()) ?? [];
  const emailIndex = names.findIndex(name => ["correo", "studentemail", "email"].includes(name));
  const gradeIndex = names.findIndex(name => ["nota", "score", "calificacion"].includes(name));
  const commentIndex = names.findIndex(name => ["comentario", "feedback", "observacion"].includes(name));
  if (emailIndex < 0 || gradeIndex < 0) throw new Error("Faltan los encabezados Correo y Nota. Usa la plantilla de notas.");

  const result: GradeImportRow[] = [];
  const emails = new Set<string>();
  rows.forEach((fields, i) => {
    const email = fields?.[emailIndex]?.trim().toLowerCase() ?? "";
    const text = fields?.[gradeIndex]?.trim() ?? "";
    const feedback = fields?.[commentIndex]?.trim() || undefined;
    if (!text && !feedback) return;
    if (!email || !/^\d+(?:[.,]\d+)?$/.test(text)) throw new Error(`Fila ${i + 2}: revisa el correo y la nota.`);
    const score = Number(text.replace(",", "."));
    if (!Number.isFinite(score)) throw new Error(`Fila ${i + 2}: nota fuera de rango.`);
    if (emails.has(email)) throw new Error(`Fila ${i + 2}: el correo ${email} está repetido.`);
    emails.add(email);
    result.push({ studentEmail: email, score, feedback });
  });
  if (!result.length) throw new Error("Escribe al menos una nota. Las celdas vacías se omiten.");
  if (result.length > 500) throw new Error("Puedes importar hasta 500 notas por operación.");
  return result;
}
