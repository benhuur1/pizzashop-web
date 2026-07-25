import { api } from '../lib/axios'

export interface UpdateProductBody {
  productId: string
  name: string
  description?: string | null
  priceInCents: number
}

export async function updateProduct({
  productId,
  ...body
}: UpdateProductBody) {
  await api.put(`/products/${productId}`, body)
}
