import { it, expect } from 'vitest'
import { checkFile } from '../src/lib/file'

it('checks MIME, signature and decimal size before parsing', async () => {
  const pdf = (content: string, type = 'application/pdf') =>
    new File([content], 'file.pdf', { type })
  await expect(checkFile(pdf('%PDF-1.6'))).resolves.toBeUndefined()
  await expect(checkFile(pdf('%PDF-1.6', ''))).resolves.toBeUndefined()
  await expect(checkFile(pdf('not a PDF'))).rejects.toThrow('PDF')
  await expect(checkFile(pdf('%PDF-', 'text/html'))).rejects.toThrow('PDF')
  await expect(checkFile(pdf('%PDF-' + 'a'.repeat(10_000_000)))).rejects.toThrow('10 MB')
})
