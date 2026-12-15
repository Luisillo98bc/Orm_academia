/** Lee archivos de Excel exportados como CSV, incluidas celdas con comillas y saltos de línea. */
export function parseDelimitedRows(text: string, delimiter?: string): string[][] {
  const source = text.replace(/^\uFEFF/, "");
  const hint = /^sep=([,;\t])\r?\n/i.exec(source);
  const content = hint ? source.slice(hint[0].length) : source;
  const header = (content.split(/[\r\n]/, 1)[0] || "").replace(/"(?:[^"]|"")*"/g, "");
  const separator = delimiter ?? hint?.[1] ?? [",", ";", "\t"].reduce((best, option) =>
    header.split(option).length > header.split(best).length ? option : best, ",");
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  for (let i = 0; i < content.length; i++) {
    const char = content[i];
    if (char === '"') {
      if (quoted && content[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && char === separator) {
      row.push(cell);
      cell = "";
    } else if (!quoted && (char === "\r" || char === "\n")) {
      if (char === "\r" && content[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += char;
  }
  if (quoted) throw new Error("Hay una celda con comillas sin cerrar.");
  if (row.length || cell.length) rows.push([...row, cell]);
  return rows;
}
