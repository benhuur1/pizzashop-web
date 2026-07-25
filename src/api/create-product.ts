import { api } from '../lib/axios'

export interface CreateProductBody {
  name: string
  description?: string | null
  priceInCents: number
}

export async function createProduct(body: CreateProductBody) {
  const response = await api.post<{ id: string }>('/products', body)

  return response.data
}
