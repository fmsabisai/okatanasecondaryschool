/**
 * Export helpers: CSV downloads (open in Excel or Google Sheets) and printable
 * reports (the browser's Print dialog saves them as PDF).
 */

export function formatDate(value, options = { day: '2-digit', month: 'short', year: 'numeric' }) {
  if (value === null || value === undefined || value === '') return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('en-NA', options);
}

export function formatDateTime(value) {
  if (value === null || value === undefined || value === '') return '';
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString('en-NA', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function timeAgo(value) {
  if (!value) return '';
  const seconds = Math.round((Date.now() - Number(value)) / 1000);
  if (seconds < 45) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return `${days} d ago`;
  return formatDate(value);
}

export function todayIso() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  const text = String(value);
  // Prevent spreadsheet formula injection from user-entered text.
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function toCsv(columns, rows) {
  const header = columns.map((column) => escapeCsvCell(column.label)).join(',');
  const lines = rows.map((row) =>
    columns
      .map((column) => {
        const value = typeof column.value === 'function' ? column.value(row) : row[column.key];
        return escapeCsvCell(value);
      })
      .join(',')
  );
  return [header, ...lines].join('\r\n');
}

export function downloadText(fileName, text, mimeType = 'text/plain;charset=utf-8') {
  const blob = new Blob([text], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function downloadCsv(fileName, columns, rows) {
  // The UTF-8 byte order mark makes Excel read names such as "Ndapandula" with diacritics correctly.
  downloadText(fileName.endsWith('.csv') ? fileName : `${fileName}.csv`, `﻿${toCsv(columns, rows)}`, 'text/csv;charset=utf-8');
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/**
 * Opens a print-ready report in a new window and launches the Print dialog.
 * sections: [{ heading, columns, rows, note }]
 */
export function printReport({ title, subtitle = '', sections }) {
  const generated = formatDateTime(Date.now());
  const sectionHtml = sections
    .map((section) => {
      const head = section.columns.map((column) => `<th>${escapeHtml(column.label)}</th>`).join('');
      const body = section.rows.length
        ? section.rows
            .map(
              (row) =>
                `<tr>${section.columns
                  .map((column) => {
                    const value = typeof column.value === 'function' ? column.value(row) : row[column.key];
                    return `<td>${escapeHtml(value)}</td>`;
                  })
                  .join('')}</tr>`
            )
            .join('')
        : `<tr><td colspan="${section.columns.length}" class="empty">No records</td></tr>`;
      return `
        <section>
          ${section.heading ? `<h2>${escapeHtml(section.heading)}</h2>` : ''}
          <table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table>
          ${section.note ? `<p class="note">${escapeHtml(section.note)}</p>` : ''}
        </section>`;
    })
    .join('');

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${escapeHtml(title)}</title>
<style>
  body { font-family: "Source Sans 3", "Segoe UI", Arial, sans-serif; color: #1d2a2a; margin: 28px; }
  header { border-bottom: 3px solid #1b4a8a; padding-bottom: 12px; margin-bottom: 18px; }
  .school { font-size: 13px; letter-spacing: .08em; text-transform: uppercase; color: #1b4a8a; font-weight: 700; }
  h1 { font-size: 22px; margin: 6px 0 2px; }
  .subtitle { color: #4b5b5b; font-size: 14px; }
  h2 { font-size: 16px; margin: 22px 0 8px; color: #1b4a8a; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  th, td { border: 1px solid #c9d3d1; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #eef4fc; }
  td.empty { text-align: center; color: #6a7a7a; }
  .note { font-size: 12px; color: #4b5b5b; }
  footer { margin-top: 28px; font-size: 11px; color: #6a7a7a; }
  @media print { body { margin: 12mm; } }
</style>
</head>
<body>
  <header>
    <img src="${window.location.origin}${import.meta.env.BASE_URL || '/'}logo-128.png" alt="" style="height:64px;float:right;margin-left:12px">
    <div class="school">Okatana Secondary School · Striving for Success</div>
    <h1>${escapeHtml(title)}</h1>
    ${subtitle ? `<div class="subtitle">${escapeHtml(subtitle)}</div>` : ''}
  </header>
  ${sectionHtml}
  <footer>Generated ${escapeHtml(generated)} from the Okatana Secondary School portal · Private Bag 5544, Oshakati · 065 221 310 · info@okatanass.com</footer>
  <script>window.addEventListener('load', function () { window.focus(); window.print(); });</script>
</body>
</html>`;

  const reportWindow = window.open('', '_blank', 'width=960,height=720');
  if (!reportWindow) {
    // Pop-ups blocked: fall back to downloading the report as an HTML file.
    downloadText(`${title.replace(/[^a-z0-9]+/gi, '_')}.html`, html, 'text/html;charset=utf-8');
    return;
  }
  reportWindow.document.open();
  reportWindow.document.write(html);
  reportWindow.document.close();
}

export const gradebookColumns = [
  { label: 'Year', key: 'year' },
  { label: 'Term', key: 'term' },
  { label: 'Subject', key: 'subject' },
  { label: 'Activity', key: 'title' },
  { label: 'Type', key: 'type' },
  { label: 'Mark', value: (row) => (row.absent ? 'ABSENT' : row.mark) },
  { label: 'Out of', key: 'maxMark' },
  { label: 'Percentage', value: (row) => (row.percentage === null || row.percentage === undefined ? '' : `${row.percentage}%`) },
  { label: 'Symbol', key: 'symbol' },
  { label: 'Teacher', key: 'teacherName' },
  { label: 'Feedback', key: 'feedback' },
  { label: 'Recorded', value: (row) => formatDateTime(row.recordedAt) }
];

export function exportTestSeriesLog(learnerName, entries) {
  downloadCsv(`Test_Series_Log_${learnerName.replace(/\s+/g, '_')}`, gradebookColumns, entries);
}

export function printTestSeriesLog(learnerName, className, entries) {
  const groups = new Map();
  entries.forEach((entry) => {
    const key = `${entry.year} · Term ${entry.term}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(entry);
  });
  printReport({
    title: `Test Series Log — ${learnerName}`,
    subtitle: className ? `Class ${className}` : '',
    sections: [...groups.entries()].map(([heading, rows]) => ({
      heading,
      columns: gradebookColumns.filter((column) => column.label !== 'Year' && column.label !== 'Term'),
      rows
    }))
  });
}
