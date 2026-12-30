import { maxBytes } from './schema'
export class Notice extends Error {}

export async function checkFile(file: File) {
  if (file.size > maxBytes) throw new Notice('Plik przekracza 10 MB. Wybierz mniejszy PDF.')
  if (
    (file.type ? file.type !== 'application/pdf' : !/\.pdf$/i.test(file.name)) ||
    (await file.slice(0, 5).text()) !== '%PDF-'
  ) {
    throw new Notice('Wybierz prawidłowy plik PDF.')
  }
}
