(function (root) {
  function protectText(value) {
    if (typeof value !== "string") return value;
    if (/^[\u0000-\u001f]/.test(value) || /^[\s]*[=+\-@]/u.test(value)) {
      return "'" + value;
    }
    return value;
  }

  function serializeCell(value) {
    const text = String(protectText(value) ?? "");
    return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
  }

  function serializeRows(rows) {
    return rows.map(row => row.map(serializeCell).join(",")).join("\r\n");
  }

  const api = Object.freeze({ protectText, serializeRows });
  root.VTCBoothCSV = api;
  if (typeof module !== "undefined" && module.exports) module.exports = api;
})(globalThis);
