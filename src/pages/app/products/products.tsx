import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Helmet } from 'react-helmet-async'
import { toast } from 'sonner'

import { deleteProduct } from '../../../api/delete-product'
import { getProducts } from '../../../api/get-products'
import { Button } from '../../../components/ui/button'
import { Dialog } from '../../../components/ui/dialog'
import { Skeleton } from '../../../components/ui/skeleton'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '../../../components/ui/table'
import { ProductDialog } from './product-dialog'

type EditingProduct =
  | { mode: 'create' }
  | {
      mode: 'edit'
      product: {
        id: string
        name: string
        description: string | null
        priceInCents: number
      }
    }
  | null

export function Products() {
  const [editingProduct, setEditingProduct] = useState<EditingProduct>(null)
  const queryClient = useQueryClient()

  const { data: products, isLoading } = useQuery({
    queryKey: ['products'],
    queryFn: getProducts,
  })

  const { mutateAsync: deleteProductFn, isPending: isDeletingProduct } =
    useMutation({
      mutationFn: deleteProduct,
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: ['products'] })
      },
    })

  async function handleDeleteProduct(productId: string) {
    try {
      await deleteProductFn({ productId })
      toast.success('Produto removido do cardápio.')
    } catch {
      toast.error('Falha ao remover o produto, tente novamente.')
    }
  }

  return (
    <>
      <Helmet title="Cardápio" />
      <div className="flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h1 className="text-3xl font-bold tracking-tight">Cardápio</h1>

          <Button onClick={() => setEditingProduct({ mode: 'create' })}>
            <Plus className="mr-2 h-4 w-4" />
            Novo produto
          </Button>
        </div>

        <div className="rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-[280px]">Produto</TableHead>
                <TableHead>Descrição</TableHead>
                <TableHead className="w-[140px]">Preço</TableHead>
                <TableHead className="w-[132px]"></TableHead>
                <TableHead className="w-[132px]"></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading &&
                Array.from({ length: 5 }).map((_, index) => (
                  <TableRow key={index}>
                    <TableCell colSpan={5}>
                      <Skeleton className="h-5 w-full" />
                    </TableCell>
                  </TableRow>
                ))}

              {products?.map((product) => (
                <TableRow key={product.id}>
                  <TableCell className="font-medium">{product.name}</TableCell>
                  <TableCell className="text-muted-foreground">
                    {product.description ?? '—'}
                  </TableCell>
                  <TableCell className="font-medium">
                    {(product.priceInCents / 100).toLocaleString('pt-BR', {
                      style: 'currency',
                      currency: 'BRL',
                    })}
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="outline"
                      size="xs"
                      onClick={() =>
                        setEditingProduct({ mode: 'edit', product })
                      }
                    >
                      <Pencil className="mr-2 h-3 w-3" />
                      Editar
                    </Button>
                  </TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="xs"
                      disabled={isDeletingProduct}
                      onClick={() => handleDeleteProduct(product.id)}
                    >
                      <Trash2 className="mr-2 h-3 w-3" />
                      Remover
                    </Button>
                  </TableCell>
                </TableRow>
              ))}

              {products && products.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className="py-10 text-center text-muted-foreground"
                  >
                    Nenhum produto cadastrado. Clique em &quot;Novo
                    produto&quot; para começar.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>
      </div>

      <Dialog
        open={editingProduct !== null}
        onOpenChange={(open) => {
          if (!open) {
            setEditingProduct(null)
          }
        }}
      >
        {editingProduct && (
          <ProductDialog
            product={
              editingProduct.mode === 'edit'
                ? editingProduct.product
                : undefined
            }
            onSaved={() => setEditingProduct(null)}
          />
        )}
      </Dialog>
    </>
  )
}
