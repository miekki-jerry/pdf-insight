import { it, expect, vi } from 'vitest'
import api from '../api/analyze'
import { validated, InvalidResponse } from '../server/analyze'
const origin = 'https://miekki-jerry.github.io'
function request(method: string, source = origin, headers: Record<string, string> = {}) {
  return api.fetch(
    new Request('https://example.test/api/analyze', {
      method,
      headers: { origin: source, 'content-type': 'application/json', ...headers },
    }),
  )
}
it('denies unrelated sites and production localhost', async () => {
  for (const site of [origin + '.example', 'http://localhost:5173', 'null']) {
    const response = await request('OPTIONS', site)
    expect(response.status).toBe(403)
    expect(response.headers.has('access-control-allow-origin')).toBe(false)
  }
  expect((await request('OPTIONS')).headers.get('access-control-allow-origin')).toBe(origin)
})
it('enforces method, type, size and request limits before inference', async () => {
  expect((await request('GET')).status).toBe(405)
  expect((await request('POST', origin, { 'content-type': 'text/plain' })).status).toBe(415)
  expect((await request('POST', origin, { 'content-length': '4000001' })).status).toBe(413)
  for (let i = 0; i < 4; i++) expect((await request('POST')).status).toBe(400)
  expect((await request('POST')).status).toBe(429)
})
it('retries malformed responses exactly once', async () => {
  const generate = vi.fn().mockResolvedValue({ choices: [{ message: { content: '{}' } }] })
  await expect(validated(generate)).rejects.toBeInstanceOf(InvalidResponse)
  expect(generate).toHaveBeenCalledTimes(2)
})
