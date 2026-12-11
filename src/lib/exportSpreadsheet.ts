import * as XLSX from "xlsx";

export function exportRowsToExcel(
  rows: Record<string, unknown>[],
  fileBaseName = "pulse-coaching-logs"
) {
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Coaching Logs");

  const dateStamp = new Date().toISOString().slice(0, 10);
  XLSX.writeFile(workbook, `${fileBaseName}-${dateStamp}.xlsx`);
}
