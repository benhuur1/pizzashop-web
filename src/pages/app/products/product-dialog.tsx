import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useForm } from 'react-hook-form'
import { toast } from 'sonner'
import { z } from 'zod'

import { createProduct } from '../../../api/create-product'
import { updateProduct } from '../../../api/update-product'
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
import { Textarea } from '../../../components/ui/textarea'

const productFormSchema = z.object({
  name: z.string().min(1, 'Informe o nome do produto'),
  description: z.string().optional(),
  price: z.coerce.number().min(0, 'Informe um preço válido'),
})

type ProductFormSchema = z.infer<typeof productFormSchema>

export interface ProductDialogProps {
  product?: {
    id: string
    name: string
    description: string | null
    priceInCents: number
  }
  onSaved: () => void
}

export function ProductDialog({ product, onSaved }: ProductDialogProps) {
  const queryClient = useQueryClient()
  const isEditing = Boolean(product)

  const {
    register,
    handleSubmit,
    formState: { isSubmitting },
  } = useForm<ProductFormSchema>({
    resolver: zodResolver(productFormSchema),
    values: {
      name: product?.name ?? '',
      description: product?.description ?? '',
      price: product ? product.priceInCents / 100 : 0,
    },
  })

  const { mutateAsync: saveProductFn } = useMutation({
    mutationFn: async (data: ProductFormSchema) => {
      const body = {
        name: data.name,
        description: data.description || null,
        priceInCents: Math.round(data.price * 100),
      }

      if (product) {
        await updateProduct({ productId: product.id, ...body })
      } else {
        await createProduct(body)
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['products'] })
    },
  })

  async function handleSaveProduct(data: ProductFormSchema) {
    try {
      await saveProductFn(data)
      toast.success(
        isEditing ? 'Produto atualizado!' : 'Produto adicionado ao cardápio!',
      )
      onSaved()
    } catch {
      toast.error('Falha ao salvar o produto, tente novamente.')
    }
  }

  return (
    <DialogContent>
      <DialogHeader>
        <DialogTitle>
          {isEditing ? 'Editar produto' : 'Novo produto'}
        </DialogTitle>
        <DialogDescription>
          {isEditing
            ? 'Atualize as informações do item do cardápio'
            : 'Adicione um novo item ao cardápio'}
        </DialogDescription>
      </DialogHeader>

      <form onSubmit={handleSubmit(handleSaveProduct)}>
        <div className="space-y-4 py-4">
          <div className="grid grid-cols-4 items-center gap-4">
            <Label className="text-right" htmlFor="name">
              Nome
            </Label>
            <Input className="col-span-3" id="name" {...register('name')} />
          </div>

          <div className="grid grid-cols-4 items-center gap-4">
            <Label className="text-right" htmlFor="price">
              Preço (R$)
            </Label>
            <Input
              className="col-span-3"
              id="price"
              type="number"
              step="0.01"
              min="0"
              {...register('price')}
            />
          </div>

          <div className="grid grid-cols-4 items-center gap-4">
            <Label className="text-right" htmlFor="description">
              Descrição
            </Label>
            <Textarea
              className="col-span-3"
              id="description"
              {...register('description')}
            />
          </div>
        </div>

        <DialogFooter>
          <DialogClose asChild>
            <Button type="button" variant="ghost">
              Cancelar
            </Button>
          </DialogClose>
          <Button type="submit" variant="success" disabled={isSubmitting}>
            Salvar
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  )
}
