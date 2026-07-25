import axios, { isAxiosError } from 'axios'

import { env } from '../env'

export const api = axios.create({
  baseURL: env.VITE_API_URL,
  withCredentials: true,
})

if (env.VITE_ENABLE_API_DELAY) {
  api.interceptors.request.use(async (config) => {
    await new Promise((resolve) => setTimeout(resolve, 2000))

    return config
  })
}

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (
      isAxiosError(error) &&
      error.response?.status === 401 &&
      error.config?.url !== '/authenticate'
    ) {
      const { pathname } = window.location

      if (
        !pathname.startsWith('/sign-in') &&
        !pathname.startsWith('/sign-up')
      ) {
        window.location.href = '/sign-in'
      }
    }

    return Promise.reject(error)
  },
)
