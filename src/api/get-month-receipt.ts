import { api } from '../lib/axios'

export interface GetMonthReceiptResponse {
  receipt: number
  diffFromLastMonth: number | null
}

export async function getMonthReceipt() {
  const response = await api.get<GetMonthReceiptResponse>(
    '/metrics/month-receipt',
  )

  return response.data
}
