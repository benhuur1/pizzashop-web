import { api } from '../lib/axios'

export interface SignInBody {
  email: string
}

export interface SignInResponse {
  authLinkUrl?: string
}

export async function signIn({ email }: SignInBody) {
  const response = await api.post<SignInResponse>('/authenticate', { email })

  return response.data
}
