/** File type by content: the PDF header decides, and a name or a near-miss prefix never does. */
import { describe, expect, it } from 'vitest'
import { isPdfHeader, PDF_HEADER, PDF_HEADER_BYTES } from '../src/client/pdf/file-kind.ts'

/** The leading bytes of a real PDF 1.7 file, the kind a `.24937` file can hold. */
const PDF_HEADER_BYTES_SEEN = new TextEncoder().encode('%PDF-1.7\n%����\n')

describe('file kind', () => {
  it('sniffs a pdf header by content instead of by extension', () => {
    expect(PDF_HEADER).toBe('%PDF')
    expect(PDF_HEADER_BYTES).toBe(4)
    expect(isPdfHeader(PDF_HEADER_BYTES_SEEN)).toBe(true)
    // A header probe only needs the four leading bytes; a longer read is fine too.
    expect(isPdfHeader(PDF_HEADER_BYTES_SEEN.subarray(0, PDF_HEADER_BYTES))).toBe(true)
    // Text never qualifies, whatever the file is called.
    expect(isPdfHeader(new TextEncoder().encode('# Release notes'))).toBe(false)
    // A read shorter than the header cannot claim a PDF.
    expect(isPdfHeader(new TextEncoder().encode('%PD'))).toBe(false)
    expect(isPdfHeader(new Uint8Array())).toBe(false)
  })

  it('rejects a pdf named file whose header is not a pdf header', () => {
    // Being named `.pdf` proves nothing: only the four bytes do.
    expect(isPdfHeader(new TextEncoder().encode('%PDX-1.7'))).toBe(false)
    // A case difference is a different header, not a PDF one.
    expect(isPdfHeader(new TextEncoder().encode('%pdf-1.7'))).toBe(false)
    // Bytes after the header do not make a text file a PDF.
    expect(isPdfHeader(new TextEncoder().encode('x%PDF-1.7'))).toBe(false)
  })
})
