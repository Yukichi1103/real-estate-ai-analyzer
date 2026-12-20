export function csvCell(value: string | number | null | undefined) {
  const text = String(value ?? "");
  const guarded = typeof value === "string" && /^[\s\u0000-\u001f]*[=+\-@]/.test(value.normalize("NFKC"))
    ? "'" + text : text;
  return '"' + guarded.replaceAll('"', '""') + '"';
}
