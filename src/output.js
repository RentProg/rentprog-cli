// src/output.js
import { checkFormat } from "./flags.js";
export function defaultFormat({ stdoutIsTTY, env }) {
  return env.RENTPROG_FORMAT ? checkFormat(env.RENTPROG_FORMAT, "RENTPROG_FORMAT") : stdoutIsTTY ? "table" : "json";
}
// Data from the server (client names, CRM messages) reaches a terminal: control characters are shown as text,
// never interpreted (escape sequences, title changes, screen clears): C0, DEL and C1.
const CONTROL = /[\u0000-\u001f\u007f-\u009f]/g;
const NAMED = { "\n": "\\n", "\r": "\\r", "\t": "\\t" };
export const visible = (s) => String(s).replace(CONTROL, (c) => NAMED[c] ?? `\\x${c.charCodeAt(0).toString(16).padStart(2, "0")}`);

// cli-contract §2: nested object → name / display_name / id; array → element count
const cell = (v) => visible(v && typeof v === "object" ? (Array.isArray(v) ? String(v.length) : String(v.name ?? v.display_name ?? v.id ?? JSON.stringify(v))) : v ?? "");

// CSV is opened in spreadsheets: a text cell that a spreadsheet would read as a formula gets a leading apostrophe
// (= @ tab CR, or + - followed by more than a number / phone). Numbers and phone-like text stay as they are.
const FORMULA = /^[=@\t\r]|^[+-](?![\d\s().,-]*$)/;
const csvCell = (v) => {
  let s = v && typeof v === "object" ? JSON.stringify(v) : String(v ?? "");
  if (typeof v === "string" && FORMULA.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
};

export function render(data, format) {
  if (format === "json") return `${JSON.stringify(data, null, 2)}\n`;
  const rows = Array.isArray(data?.items) ? data.items : null;
  if (format === "csv") {
    if (!rows) return `key,value\n${Object.entries(data ?? {}).map(([k, v]) => `${csvCell(k)},${csvCell(v)}`).join("\n")}\n`;
    if (!rows.length) return "\n";
    const cols = Object.keys(rows[0]);
    return `${cols.map(csvCell).join(",")}\n${rows.map((r) => cols.map((c) => csvCell(r[c])).join(",")).join("\n")}\n`;
  }
  if (!rows) return Object.entries(data ?? {}).map(([k, v]) => `${visible(k)}: ${cell(v)}`).join("\n") + "\n";
  if (!rows.length) return "(no rows)\n";
  const cols = Object.keys(rows[0]);
  const table = [cols.map(visible), ...rows.map((r) => cols.map((c) => cell(r[c])))];
  const w = cols.map((_, i) => Math.max(...table.map((r) => String(r[i]).length)));
  return table.map((r) => r.map((v, i) => String(v).padEnd(w[i])).join("  ").trimEnd()).join("\n") + "\n";
}
