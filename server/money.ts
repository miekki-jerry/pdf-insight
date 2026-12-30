import type { Findings, Page } from '../src/lib/schema.js'
type Amount = Findings['amounts'][number]

// Compare descriptive labels, preserving different products, periods and tax bases.
export function dedupeAmounts(amounts: Amount[]) {
  const result: Amount[] = []
  for (const item of amounts) {
    const context = item.context.trim().replace(/\s+/gu, ' ')
    const label = context.toLowerCase().replace(/[.,;:]+$/u, '')
    const base = label.split(/ (?:za |dla |\()/u)[0]
    const index = result.findIndex((a) => {
      if (a.value !== item.value || a.currency !== item.currency) return false
      const previous = a.context.toLowerCase().replace(/[.,;:]+$/u, '')
      if (previous === label) return true
      if (base.split(' ').length < 3 || !previous.startsWith(base + ' ')) return false
      const qualified = / \((?:przed zmianą|przed aneksem|previous rate)\)$/u
      return (
        (qualified.test(label) && previous.startsWith(base + ' za ')) ||
        (qualified.test(previous) && label.startsWith(base + ' za '))
      )
    })
    if (index < 0) result.push({ ...item, context })
    else if (context.includes('(')) result[index] = { ...item, context }
  }
  return result
}

// A text amount must be present in the source, including its whole thousands group.
// Image evidence is a transcription, so it remains less reliable than native text.
export function groundedAmounts(amounts: Amount[], pages: Page[]): Amount[] {
  const symbols: Record<string, string> = { PLN: 'zł', EUR: '€', USD: '\\$', GBP: '£', JPY: '¥' }
  return amounts.filter(({ value, currency }) => {
    const [integer, fraction] = Math.abs(value).toString().split('.')
    if (!/^\d+$/u.test(integer)) return false
    const groups = integer.replace(/\B(?=(\d{3})+(?!\d))/gu, "[\\s.,’']?")
    const decimal = fraction ? '[.,]' + fraction + '0*' : '(?:[.,]0{1,2})?'
    const sign = value < 0 ? '[-−] ?' : '(?<![-−])'
    const prefix = '(?<![\\d.,])(?<!(?:^|[^\\d.,])\\d{1,3}\\s)' + sign + groups
    const end = '(?![\\d]|[.,]\\d| *%)'
    const number = prefix + decimal + end
    const unit = '(?:' + currency + (symbols[currency] ? '|' + symbols[currency] : '') + ')'
    const quoted = new RegExp(
      number + '\\s*' + unit + '(?!\\p{L})|(?<!\\p{L})' + unit + '\\s*' + number,
      'iu',
    )
    const declared = new RegExp('^(?:waluta|currency) *: *' + currency + ' *$', 'imu')
    const cell = new RegExp(prefix + (fraction ? decimal : '[.,]00') + end, 'u')
    return pages.some(({ text }) => quoted.test(text) || (declared.test(text) && cell.test(text)))
  })
}

// Keep explicit currency codes that may disappear when the model summarizes a price list.
export function includeQuotedAmounts(result: Findings, pages: Page[]) {
  const amounts = result.amounts.filter(({ context, value }) => {
    if (/\(\s*%/u.test(context) || /^liczba (?:osób|użytkowników|sztuk)/iu.test(context))
      return false
    const percent = context.match(/(\d+(?:[.,]\d+)?)\s*%/u)
    if (!percent) return true
    const rate = Number(percent[1].replace(',', '.'))
    return value !== rate && value !== rate / 100
  })
  const currencies = new Set(Intl.supportedValuesOf('currency'))
  const known = new Set(amounts.map((a) => a.currency + ' ' + a.value))
  // Read only a complete net / VAT / gross row in a declared invoice currency.
  const total =
    /^Razem +(\d+(?: \d{3}){0,4},\d{2}) +(\d+(?: \d{3}){0,4},\d{2}) +(\d+(?: \d{3}){0,4},\d{2}) *$/imu
  const money =
    /(?<![\d.,-])(?<!(?:^|[^\d.,])\d{1,3}\s)(\d{1,3}(?: \d{3}){1,4}|\d{1,15})([.,]\d{2})? +([A-Z]{3}|zł)(?!\p{L})/gu
  for (const [index, { text }] of pages.entries()) {
    const currencyCode = text.match(/^Waluta: *([A-Z]{3}) *$/mu)?.[1]
    if (currencyCode && currencies.has(currencyCode) && /netto.*VAT.*brutto/iu.test(text)) {
      const row = total
        .exec(text)
        ?.slice(1)
        .map((n) => Number(n.replaceAll(' ', '').replace(',', '')))
      if (row && row.every(Number.isSafeInteger) && row[0] + row[1] === row[2]) {
        for (const [i, cents] of row.entries()) {
          const value = cents / 100
          const key = currencyCode + ' ' + value
          if (!known.has(key)) {
            amounts.push({
              currency: currencyCode,
              value,
              context: ['Razem netto', 'Razem VAT', 'Razem brutto'][i] + ' · Strona ' + (index + 1),
            })
            known.add(key)
          }
        }
      }
    }
    for (const match of text.matchAll(money)) {
      const before =
        text
          .slice(Math.max(0, match.index - 180), match.index)
          .split('\n')
          .at(-1) ?? ''
      const after = text
        .slice(match.index + match[0].length, match.index + match[0].length + 35)
        .trimStart()
      const tax = after.match(/^(netto|brutto)\b/iu)?.[0]
      const label = before.match(
        /(?:^|\s)(do zapłaty|razem|suma|należność|łącznie|stawki|maks\.?|budżet|rekompensat[ay]|abonament|koszt|cena|total|amount due|price|fee|rate)(?: w (?:maksymalnej )?wysokości)?[: ]*$/iu,
      )?.[1]
      const stage = /%\s*$/u.test(before) ? before.match(/^([A-Z]{1,4}\d{1,4})\s/u)?.[1] : undefined
      const period = after.match(
        /^(?:\/|za )?(\b(?:miesiąc|rok|rocznie|month|year|hour|km)\b)/iu,
      )?.[1]
      const rate = /stawki\s*$/iu.test(before) && after.startsWith('netto za')
      if (!stage && !tax && !label && !period && !/wynos(?:i|zą)\s*$/iu.test(before)) continue
      if (
        match[3] === 'zł' &&
        !stage &&
        !rate &&
        !/^(?:razem|suma|do zapłaty|łącznie|należność|maks\.?)$/iu.test(label ?? '')
      )
        continue
      const currency = match[3] === 'zł' ? 'PLN' : match[3]
      const value = Number(match[1].replaceAll(' ', '') + (match[2] ?? '').replace(',', '.'))
      const key = currency + ' ' + value
      if (
        !currencies.has(currency) ||
        (stage
          ? amounts.some(
              (a) =>
                a.currency === currency &&
                a.value === value &&
                a.context.split(/\W+/u).includes(stage),
            )
          : known.has(key)) ||
        !Number.isSafeInteger(Math.round(value * 100))
      )
        continue
      const page = { pl: 'Strona', en: 'Page', de: 'Seite' }[result.document.language ?? ''] ?? '§'
      const context = [stage ?? (rate ? 'Stawka' : label), tax, period, page + ' ' + (index + 1)]
        .filter(Boolean)
        .join(' · ')
      amounts.push({ value, currency, context })
      known.add(key)
      if (amounts.length >= 200) return { ...result, amounts }
    }
  }
  return { ...result, amounts }
}
