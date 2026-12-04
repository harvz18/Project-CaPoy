export const validateProviderContractPdf = (filename: string, content: ArrayBuffer) => {
  const bytes = new Uint8Array(content)
  return Boolean(filename.trim()) && filename.length <= 255 && /\.pdf$/i.test(filename)
    && bytes.length >= 5 && bytes.length <= 10 * 1024 * 1024
    && String.fromCharCode(...bytes.slice(0, 5)) === '%PDF-'
}
