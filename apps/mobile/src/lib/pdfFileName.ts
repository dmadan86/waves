/** A file name from a document title: no path or reserved characters, never empty. */
export function pdfFileName(title: string): string {
  const base = title
    .replace(/[\/:*?"<>|#%\u0000-\u001f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return `${base || 'document'}.pdf`;
}
