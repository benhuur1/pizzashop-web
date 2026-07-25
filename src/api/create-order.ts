import { api } from '../lib/axios'

import type { OrderChannel } from '../components/order-channel'

export interface CreateOrderBody {
  customerName: string
  channel: OrderChannel
  items: {
    productId: string
    quantity: number
  }[]
}

export async function createOrder(body: CreateOrderBody) {
  const response = await api.post<{ orderId: string }>('/orders', body)

  return response.data
}
