/* CSV export for admin tables: what the user is looking at, UTF-8 with BOM, stable snake_case columns. */
(function () {
  'use strict';

  function cell(v) {
    if (v === null || v === undefined) return '';
    var s = String(v).replace(/\r?\n/g, ' ').trim();
    if (/[",;]/.test(s)) s = '"' + s.replace(/"/g, '""') + '"';
    return s;
  }

  function build(columns, rows) {
    var head = columns.map(function (c) { return c.key; }).join(',');
    var body = rows.map(function (r) {
      return columns.map(function (c) { return cell(typeof c.value === 'function' ? c.value(r) : r[c.key]); }).join(',');
    }).join('\r\n');
    return '\ufeff' + head + '\r\n' + body + '\r\n';
  }

  function stamp() {
    var d = new Date();
    var p = function (n) { return String(n).padStart(2, '0'); };
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
  }

  function download(name, text) {
    var blob = new Blob([text], { type: 'text/csv;charset=utf-8;' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name + '_' + stamp() + '.csv';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    return a.download;
  }

  function exportTable(name, columns, rows) {
    if (!rows || !rows.length) return null;
    return download(name, build(columns, rows));
  }

  window.HYT_EXPORT = { exportTable: exportTable, build: build, stamp: stamp };
})();
