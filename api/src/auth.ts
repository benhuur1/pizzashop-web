import { createHmac, timingSafeEqual } from 'node:crypto'

import type { NextFunction, Request, Response } from 'express'

const AUTH_SECRET = process.env.AUTH_SECRET ?? 'pizzashop-dev-secret'
const SESSION_DURATION_IN_SECONDS = 60 * 60 * 24 * 7 // 7 days

export const AUTH_COOKIE_NAME = 'auth'

export interface SessionPayload {
  sub: string
  restaurantId: string
  exp: number
}

function base64UrlEncode(value: string) {
  return Buffer.from(value, 'utf8').toString('base64url')
}

function base64UrlDecode(value: string) {
  return Buffer.from(value, 'base64url').toString('utf8')
}

function signatureFor(encodedPayload: string) {
  return createHmac('sha256', AUTH_SECRET)
    .update(encodedPayload)
    .digest('base64url')
}

export function createSessionToken(payload: Omit<SessionPayload, 'exp'>) {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Math.floor(Date.now() / 1000) + SESSION_DURATION_IN_SECONDS,
  }

  const encodedPayload = base64UrlEncode(JSON.stringify(fullPayload))

  return `${encodedPayload}.${signatureFor(encodedPayload)}`
}

export function verifySessionToken(token: string): SessionPayload | null {
  const [encodedPayload, signature] = token.split('.')

  if (!encodedPayload || !signature) {
    return null
  }

  const expectedSignature = signatureFor(encodedPayload)
  const received = Buffer.from(signature)
  const expected = Buffer.from(expectedSignature)

  if (
    received.length !== expected.length ||
    !timingSafeEqual(received, expected)
  ) {
    return null
  }

  try {
    const payload = JSON.parse(
      base64UrlDecode(encodedPayload),
    ) as SessionPayload

    if (payload.exp < Math.floor(Date.now() / 1000)) {
      return null
    }

    return payload
  } catch {
    return null
  }
}

declare module 'express-serve-static-core' {
  interface Request {
    session?: SessionPayload
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.[AUTH_COOKIE_NAME]

  if (typeof token !== 'string') {
    return res.status(401).json({ message: 'Unauthorized.' })
  }

  const session = verifySessionToken(token)

  if (!session) {
    return res.status(401).json({ message: 'Unauthorized.' })
  }

  req.session = session

  return next()
}
