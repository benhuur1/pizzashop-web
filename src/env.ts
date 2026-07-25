import { z } from 'zod'

const envSchema = z.object({
  // Aceita uma URL absoluta (http://localhost:3333) ou um caminho relativo
  // (/api), usado quando frontend e API são servidos pelo mesmo domínio.
  VITE_API_URL: z
    .string()
    .refine(
      (value) => value.startsWith('/') || /^https?:\/\//.test(value),
      'VITE_API_URL deve ser uma URL http(s) ou um caminho começando com "/"',
    )
    .default('http://localhost:3333'),
  VITE_ENABLE_API_DELAY: z
    .string()
    .optional()
    .transform((value) => value === 'true'),
})

export const env = envSchema.parse(import.meta.env)
