import { test, expect } from '@playwright/test';
import ExcelJS from 'exceljs';
import { readGradeFile } from '../src/lib/grade-workbook';
import { parseDelimitedRows } from '../src/lib/delimited-rows';

test('interpreta decimales y comentarios con comas, saltos y comillas en CSV regional', async () => {
  const file = new File(['\uFEFFsep=;\r\nCorreo;Nota;Comentario\r\nana@example.test;17,5;"Bien, Ana; revisa ""B""\ny C"\r\nluz@example.test;;'], 'notas.csv');
  await expect(readGradeFile(file)).resolves.toEqual([
    { studentEmail: 'ana@example.test', score: 17.5, feedback: 'Bien, Ana; revisa "B"\ny C' },
  ]);
  expect(parseDelimitedRows('"Nombre","Apellido","DNI"\n"Ana, María","Sol","00123"')).toEqual([
    ['Nombre', 'Apellido', 'DNI'], ['Ana, María', 'Sol', '00123'],
  ]);
});

test('recupera cero y decimales en Excel, omite celdas vacías y detecta duplicados', async () => {
  const book = new ExcelJS.Workbook();
  const sheet = book.addWorksheet('Notas');
  sheet.addRows([['Comentario', 'Correo', 'Nota'], ['', 'ana@example.test', 0], ['Práctica', 'luz@example.test', 18.5], ['', 'otro@example.test', null]]);
  const file = async () => new File([await book.xlsx.writeBuffer()], 'notas.xlsx');
  await expect(readGradeFile(await file())).resolves.toEqual([
    { studentEmail: 'ana@example.test', score: 0, feedback: undefined },
    { studentEmail: 'luz@example.test', score: 18.5, feedback: 'Práctica' },
  ]);
  sheet.addRow(['', 'ANA@example.test', 20]);
  await expect(readGradeFile(await file())).rejects.toThrow('Fila 5');
});
