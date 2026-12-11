import { createError, getHeader, readBody, type H3Event } from 'h3'

export function fail(statusCode: number, code: string): never {
  throw createError({ statusCode, statusMessage: code, data: { code } })
}

export async function readCommand<T>(event: H3Event): Promise<Partial<T>> {
  if (getHeader(event, 'x-returnloop-request') !== '1') fail(403, 'request_origin')
  const source = getHeader(event, 'sec-fetch-site')
  if (source && source !== 'same-origin') fail(403, 'request_origin')
  const type = getHeader(event, 'content-type')?.split(';')[0]
  if (type !== 'application/json') fail(415, 'invalid_input')
  if (Number(getHeader(event, 'content-length')) > 8192) fail(413, 'invalid_input')
  const body: unknown = await readBody(event)
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'invalid_input')
  return body as Partial<T>
}
