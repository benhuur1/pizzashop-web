import { api } from '../lib/axios'

export type GetProductsResponse = {
  id: string
  name: string
  description: string | null
  priceInCents: number
}[]

export async function getProducts() {
  const response = await api.get<GetProductsResponse>('/products')

  return response.data
}
