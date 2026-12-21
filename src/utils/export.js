/**
 * Ekspor array objek ke file CSV (UTF-8 BOM agar karakter & kolom terbaca rapi di Excel).
 * Catatan: format .csv murni adalah teks biasa sehingga secara spesifikasi tidak menyimpan warna sel;
 * gunakan exportToExcel (.xls) untuk kepala tabel berwarna & format tabel penuh.
 */
export function exportToCsv(filename, columns, rows) {
  const escapeCsv = (val) => {
    const str = String(val ?? '').replace(/\r?\n/g, ' ');
    if (/[",]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headerLine = columns.map((c) => escapeCsv(c.label)).join(',');
  const dataLines = rows.map((row) =>
    columns
      .map((c) => escapeCsv(typeof c.value === 'function' ? c.value(row) : row[c.key]))
      .join(',')
  );

  const csvContent = '\uFEFF' + [headerLine, ...dataLines].join('\r\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  triggerDownload(blob, filename.endsWith('.csv') ? filename : `${filename}.csv`);
}

function getStatusExcelStyle(statusVal) {
  const s = String(statusVal || '').toLowerCase();
  if (s === 'berlangsung') return { bg: '#d1fae5', fg: '#065f46' };
  if (s === 'approved') return { bg: '#e0f2fe', fg: '#075985' };
  if (s === 'pending') return { bg: '#fef3c7', fg: '#92400e' };
  if (s === 'rejected' || s === 'cancelled') return { bg: '#ffe4e6', fg: '#9f1239' };
  if (s === 'tidak_hadir') return { bg: '#ffedd5', fg: '#9a3412' };
  if (s === 'selesai') return { bg: '#f1f5f9', fg: '#334155' };
  return null;
}

/**
 * Ekspor array objek ke format Excel (.xls) dengan kepala tabel berwarna penuh
 * (menggunakan bgcolor + background-color + CSS agar pasti tampil berwarna di Microsoft Excel).
 */
export function exportToExcel(filename, title, columns, rows) {
  const escapeHtml = (val) =>
    String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  const exportTimestamp = new Date().toLocaleString('id-ID', {
    timeZone: 'Asia/Jakarta',
    dateStyle: 'full',
    timeStyle: 'medium',
  });

  const colSpan = Math.max(1, columns.length);

  const headerCells = columns
    .map(
      (c) =>
        `<th bgcolor="#059669" style="background-color:#059669;color:#ffffff;font-weight:bold;font-size:11pt;padding:10px 12px;border:1px solid #047857;text-align:center;vertical-align:middle;white-space:nowrap;">${escapeHtml(
          c.label
        )}</th>`
    )
    .join('');

  const bodyRows = rows
    .map((row, rowIdx) => {
      const zebraBg = rowIdx % 2 === 1 ? '#f0fdf4' : '#ffffff';
      const cells = columns
        .map((c) => {
          const raw = typeof c.value === 'function' ? c.value(row) : row[c.key];
          const statusColor = c.key === 'status' ? getStatusExcelStyle(raw) : null;
          const cellBg = statusColor ? statusColor.bg : zebraBg;
          const cellFg = statusColor ? statusColor.fg : '#1e293b';
          const fontWeight = statusColor ? 'font-weight:bold;' : '';
          const textAlign =
            c.key === 'jumlah_orang' || c.key === 'status' || c.key === 'tanggal'
              ? 'text-align:center;'
              : 'text-align:left;';
          return `<td bgcolor="${cellBg}" style="background-color:${cellBg};color:${cellFg};${fontWeight}${textAlign}font-size:10pt;padding:7px 10px;border:1px solid #cbd5e1;vertical-align:middle;mso-number-format:'\\@';">${escapeHtml(
            raw
          )}</td>`;
        })
        .join('');
      return `<tr>${cells}</tr>`;
    })
    .join('');

  const html = `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8" />
  <style>
    body { font-family: 'Calibri', 'Segoe UI', Arial, sans-serif; }
    table { border-collapse: collapse; width: 100%; }
    th { background-color: #059669 !important; color: #ffffff !important; font-weight: bold; }
  </style>
</head>
<body>
  <table border="1" cellspacing="0" cellpadding="6">
    <thead>
      <tr>
        <th colspan="${colSpan}" bgcolor="#0b172a" style="background-color:#0b172a;color:#ffffff;font-size:14pt;font-weight:bold;padding:12px;text-align:left;border:1px solid #0b172a;">
          ${escapeHtml(title)}
        </th>
      </tr>
      <tr>
        <td colspan="${colSpan}" bgcolor="#ecfdf5" style="background-color:#ecfdf5;color:#065f46;font-size:10pt;font-weight:bold;padding:8px 12px;text-align:left;border:1px solid #a7f3d0;">
          Diekspor dari RuangHub pada ${escapeHtml(exportTimestamp)} WIB • Total Data: ${rows.length} baris
        </td>
      </tr>
      <tr>${headerCells}</tr>
    </thead>
    <tbody>${bodyRows}</tbody>
  </table>
</body>
</html>`;

  const blob = new Blob(['\uFEFF' + html], {
    type: 'application/vnd.ms-excel;charset=utf-8;',
  });
  triggerDownload(blob, filename.endsWith('.xls') ? filename : `${filename}.xls`);
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
