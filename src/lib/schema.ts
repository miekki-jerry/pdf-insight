import { z } from 'zod'

export const maxScans = 8
export const maxImageBytes = 3_500_000
export const maxBytes = 10_000_000
export const page = z.strictObject({
  text: z.string().max(120_000),
  scan: z.string().max(1_000_000).startsWith('data:image/jpeg;base64,/9j/').optional(),
})
export type Page = z.infer<typeof page>
export const input = z
  .strictObject({ pages: z.array(page).min(1).max(100) })
  .refine(
    ({ pages }) =>
      pages.reduce((n, p) => n + p.text.length, 0) <= 120_000 &&
      pages.filter((p) => p.scan).length <= maxScans &&
      pages.reduce((n, p) => n + (p.scan?.length ?? 0), 0) <= maxImageBytes &&
      pages.some((p) => p.scan || p.text.trim()),
  )

const text = z.string().trim().min(1)
const currencyCodes = new Set(Intl.supportedValuesOf('currency'))
const metadata = z.strictObject({
  language: z
    .string()
    .regex(/^[a-z]{2}$/)
    .nullable(),
  type: z.enum(['faktura', 'umowa', 'oferta', 'raport', 'inne']),
  title: text.nullable(),
  date: z.iso.date().nullable(),
})

export const modelResult = z.strictObject({
  document: metadata,
  summary: z.array(text).min(3).max(5),
  keyPoints: z.array(text).min(3).max(7),
  entities: z.strictObject({ organizations: z.array(text), people: z.array(text) }),
  amounts: z.array(
    z.strictObject({
      value: z.number(),
      currency: z
        .string()
        .regex(/^[A-Z]{3}$/u)
        .refine((c) => currencyCodes.has(c)),
      context: text,
    }),
  ),
  dates: z.array(z.strictObject({ date: z.iso.date(), context: text })),
  keywords: z.array(text),
})
export type Findings = z.infer<typeof modelResult>
export const analysis = modelResult.extend({
  document: metadata.extend({ fileName: text, pages: z.number().int().positive() }),
  summary: text,
  skippedScans: z.array(z.number().int().positive()).optional(),
})
export type Analysis = z.infer<typeof analysis>
