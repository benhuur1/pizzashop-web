export type OrderChannel = 'balcao' | 'whatsapp' | 'ifood' | '99food'

export const orderChannelMap: Record<OrderChannel, string> = {
  balcao: 'Balcão',
  whatsapp: 'WhatsApp',
  ifood: 'iFood',
  '99food': '99Food',
}

interface OrderChannelBadgeProps {
  channel: OrderChannel
}

export function OrderChannelBadge({ channel }: OrderChannelBadgeProps) {
  return (
    <span className="inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
      {orderChannelMap[channel]}
    </span>
  )
}
