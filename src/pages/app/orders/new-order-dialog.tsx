import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { Controller, useFieldArray, useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { createOrder } from '../../../api/create-order'
import { getProducts } from '../../../api/get-products'
import { orderChannelMap } from '../../../components/order-channel'
import { Button } from '../../../components/ui/button'
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '../../../components/ui/dialog'
import { Input } from '../../../components/ui/input'
import { Label } from '../../../components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../components/ui/select'

const newOrderSchema = z.object({
  customerName: z.string().min(1, 'Informe o nome do cliente'),
  channel: z.enum(['balcao', 'whatsapp', 'ifood', '99food']),
  items: z
    .array(
      z.object({
        productId: z.string().min(1, 'Selecione um produto'),
        quantity: z.coerce.number().int().min(1),
      }),
    )
    .min(1),
})

type NewOrderSchema = z.infer<typeof newOrderSchema>

export interface NewOrderDialogProps {
  onCreated: () => void
}

export function NewOrderDialog({ onCreated }: NewOrderDialogProps) {
  const queryClient = useQueryClient()

  const { data: products } = useQuery({
    queryKey: ['products'],
    queryFn: getProducts,
  })

  const {
    register,
    handleSubmit,
    control,
    watch,
    reset,
    formState: { isSubmitting },
  } = useForm<NewOrderSchema>({
    resolver: zodResolver(newOrderSchema),
    defaultValues: {
      customerName: '',
      channel: 'balcao',
      items: [{ productId: '', quantity: 1 }],
    },
  })

  const { fields, append, remove } = useFieldArray({ control, name: 'items' })

  const watchedItems = watch('items')

  const totalInCents = watchedItems.reduce((total, item) => {
    const product = products?.find(
      (candidate) => candidate.id === item.productId,
    )

    if (!product) {
      return total
    }

    return total + product.priceInCents * (Number(item.quantity) || 0)
  }, 0)

  const { mutateAsync: createOrderFn } = useMutation({
    mutationFn: createOrder,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['orders'] })
      queryClient.invalidateQueries({ queryKey: ['metrics'] })
    },
  })

  async function handleCreateOrder(data: NewOrderSchema) {
    try {
      await createOrderFn({
        customerName: data.customerName,
        channel: data.channel,
        items: data.items,
      })

      toast.success('Pedido registrado!')
      reset()
      onCreated()
    } catch {
      toast.error('Falha ao registrar o pedido, tente novamente.')
    }
  }

  return (
    <DialogContent className="max-w-lg">
      <DialogHeader>
        <DialogTitle>Novo pedido</DialogTitle>
        <DialogDescription>
          Registre um pedido recebido pelo balcão, WhatsApp ou apps de entrega
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit(handleCreateOrder)}>
        <div className="space-y-4 py-4">
          <div className="grid grid-cols-4 items-center gap-4">
            <Label className="text-right" htmlFor="customerName">
              Cliente
            </Label>
            <Input
              className="col-span-3"
              id="customerName"
              {...register('customerName')}
            />
          </div>

          <div className="grid grid-cols-4 items-center gap-4">
            <Label className="text-right">Canal</Label>
            <Controller
              name="channel"
              control={control}
              render={({ field }) => (
                <Select
                  name={field.name}
                  onValueChange={field.onChange}
                  value={field.value}
                >
                  <SelectTrigger className="col-span-3">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(orderChannelMap).map(([value, label]) => (
                      <SelectItem key={value} value={value}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
          </div>

          <div className="space-y-2">
            <Label>Itens</Label>

            {fields.map((field, index) => (
              <div key={field.id} className="flex items-center gap-2">
                <Controller
                  name={`items.${index}.productId`}
                  control={control}
                  render={({ field: itemField }) => (
                    <Select
                      name={itemField.name}
                      onValueChange={itemField.onChange}
                      value={itemField.value}
                    >
                      <SelectTrigger className="flex-1">
                        <SelectValue placeholder="Selecione o produto" />
                      </SelectTrigger>
                      <SelectContent>
                        {products?.map((product) => (
                          <SelectItem key={product.id} value={product.id}>
                            {product.name} —{' '}
                            {(product.priceInCents / 100).toLocaleString(
                              'pt-BR',
                              { style: 'currency', currency: 'BRL' },
                            )}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />

                <Input
                  className="w-20"
                  type="number"
                  min="1"
                  aria-label="Quantidade"
                  {...register(`items.${index}.quantity`)}
                />

                <Button
                  type="button"
                  variant="ghost"
                  size="xs"
                  disabled={fields.length === 1}
                  onClick={() => remove(index)}
                >
                  <Trash2 className="h-4 w-4" />
                  <span className="sr-only">Remover item</span>
                </Button>
              </div>
            ))}

            <Button
              type="button"
              variant="outline"
              size="xs"
              onClick={() => append({ productId: '', quantity: 1 })}
            >
              <Plus className="mr-2 h-3 w-3" />
              Adicionar item
            </Button>
          </div>

          <div className="flex items-center justify-between border-t pt-4">
            <span className="font-medium">Total do pedido</span>
            <span className="text-lg font-bold">
              {(totalInCents / 100).toLocaleString('pt-BR', {
                style: 'currency',
                currency: 'BRL',
              })}
            </span>
          </div>
        </div>

        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="ghost">
              Cancelar
            </Button>
          </DialogClose>
          <Button type="submit" variant="success" disabled={isSubmitting}>
            Registrar pedido
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  )
}
