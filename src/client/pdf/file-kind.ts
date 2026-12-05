/**
 * File type by content: the PDF header, read from the file's first bytes.
 *
 * A name says nothing here — the file a reader opens may be named `.24937` and still be a PDF 1.7
 * document — and a failed text read is no substitute either, because a PDF that happens to be pure
 * ASCII passes a UTF-8 check and would render as mojibake. Only the header decides.
 * @module src/client/pdf/file-kind
 */

/** Bytes of the PDF header this plugin reads: `%PDF`. */
export const PDF_HEADER = '%PDF'

/** How many leading bytes `readBytes` must return for {@link isPdfHeader} to answer. */
export const PDF_HEADER_BYTES = PDF_HEADER.length

/**
 * Whether these leading bytes are a PDF header.
 * @param bytes - the file's first {@link PDF_HEADER_BYTES} bytes; a shorter read is not a header.
 * @returns whether the file starts with `%PDF`.
 */
export function isPdfHeader(bytes: Uint8Array): boolean {
  if (bytes.length < PDF_HEADER_BYTES) return false
  for (let index = 0; index < PDF_HEADER_BYTES; index += 1) {
    if (bytes[index] !== PDF_HEADER.charCodeAt(index)) return false
  }
  return true
}
