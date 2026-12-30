import { input } from '../src/lib/schema.js'
import { analyze, InvalidResponse, GatewayError } from '../server/analyze.js'

const requests = new Map<string, number>()
let minute = 0
function allow(ip: string) {
  const now = Math.floor(Date.now() / 60_000)
  if (minute !== now) {
    requests.clear()
    minute = now
  }
  const count = requests.get(ip) ?? 0
  if (count >= 5 || requests.size >= 500) return false
  requests.set(ip, count + 1)
  return true
}

export default {
  async fetch(request: Request) {
    const demo = process.env.ALLOWED_ORIGIN || 'https://miekki-jerry.github.io'
    const origin = request.headers.get('origin')
    const local = process.env.VERCEL_ENV === 'development' && origin === 'http://localhost:5173'
    const sameOrigin =
      request.method === 'POST' &&
      origin === (process.env.APP_ORIGIN || 'https://pdf-insight-murex.vercel.app') &&
      origin === new URL(request.url).origin &&
      request.headers.get('sec-fetch-site') === 'same-origin'
    if (origin !== demo && !local && !sameOrigin) return new Response(null, { status: 403 })
    const headers: Record<string, string> = {
      ...(!sameOrigin && { 'Access-Control-Allow-Origin': origin ?? demo }),
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Cache-Control': 'no-store',
      Vary: 'Origin',
    }
    const fail = (status: number, error: string) => Response.json({ error }, { status, headers })
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers })
    if (request.method !== 'POST') return fail(405, 'Użyj POST.')
    if (
      request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() !== 'application/json'
    )
      return fail(415, 'Nieprawidłowy format danych.')
    const ip = request.headers.get('x-vercel-forwarded-for')?.split(',')[0].trim() || 'local'
    if (!allow(ip)) return fail(429, 'Limit analiz. Spróbuj za minutę.')
    const limit = 4_000_000
    if (Number(request.headers.get('content-length')) > limit) return fail(413, 'Za dużo danych.')
    const body = await request.arrayBuffer()
    if (body.byteLength > limit) return fail(413, 'Za dużo danych.')
    try {
      const { pages } = input.parse(JSON.parse(new TextDecoder().decode(body)))
      try {
        return Response.json(await analyze(pages), { headers })
      } catch (error) {
        if (error instanceof GatewayError) headers['X-Analysis-Status'] = error.message
        if (error instanceof InvalidResponse) {
          headers['X-Analysis-Status'] = error.message
          return fail(502, 'AI dwukrotnie zwróciła niepoprawne dane. Spróbuj ponownie.')
        }
        return fail(503, 'Usługa analizy jest chwilowo niedostępna. Spróbuj ponownie.')
      }
    } catch {
      return fail(400, 'Nieprawidłowa lub zbyt długa treść dokumentu.')
    }
  },
}
