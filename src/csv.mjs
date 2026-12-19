// CSV per RFC 4180, with a guard against spreadsheet formula injection.

const FORMULA = /^[=+\-@\t\r]/;

/** One cell. Text starting with = + - @ (or tab, CR) is prefixed with a single quote. */
export function csvCell(value) {
  if (value === null || value === undefined) return "";
  let s = typeof value === "number" ? (Number.isFinite(value) ? String(value) : "") : String(value);
  if (typeof value !== "number" && FORMULA.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * @param {object[]} rows
 * @param {[string, string, ((row: object) => unknown)?][]} columns key, header, optional getter
 */
export function toCsv(rows, columns) {
  const lines = [columns.map(([, header]) => csvCell(header)).join(",")];
  for (const row of rows) lines.push(columns.map(([key, , get]) => csvCell(get ? get(row) : row[key])).join(","));
  return `${lines.join("\r\n")}\r\n`;
}
