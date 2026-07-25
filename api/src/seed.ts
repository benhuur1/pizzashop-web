import { randomUUID } from 'node:crypto'

import { db } from './db.js'

const DEMO_MANAGER_EMAIL = 'admin@finotempero.com'

// Gerador pseudoaleatório com semente fixa para um seed reproduzível
function mulberry32(seed: number) {
  return function () {
    let t = (seed += 0x6d2b79f5)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const random = mulberry32(42)

function pick<T>(items: T[]): T {
  return items[Math.floor(random() * items.length)]
}

function randomInt(min: number, max: number) {
  return min + Math.floor(random() * (max - min + 1))
}

// Cardápio do Fino Tempero Restaurante & Café. O valor por quilo (R$ 29,90)
// é real; os demais preços são estimativas editáveis na página Cardápio.
const PRODUCTS = [
  { name: 'Prato Feito do Dia', price: 1990 },
  { name: 'Comida por Quilo (kg)', price: 2990 },
  { name: 'Marmita P', price: 1790 },
  { name: 'Marmita M', price: 2090 },
  { name: 'Marmita G', price: 2390 },
  { name: 'Suco Natural 300ml', price: 890 },
  { name: 'Suco Natural 500ml', price: 1090 },
  { name: 'Refrigerante Lata 350ml', price: 600 },
  { name: 'Refrigerante 600ml', price: 800 },
  { name: 'Refrigerante 2L', price: 1200 },
  { name: 'Café Espresso', price: 500 },
]

const CHANNELS = [
  'ifood',
  'ifood',
  'ifood',
  'whatsapp',
  'whatsapp',
  'whatsapp',
  'balcao',
  'balcao',
  '99food',
  '99food',
]

const CUSTOMERS = [
  'Ana Souza',
  'Bruno Lima',
  'Carla Mendes',
  'Diego Santos',
  'Eduarda Ferreira',
  'Felipe Rocha',
  'Gabriela Alves',
  'Henrique Costa',
  'Isabela Martins',
  'João Pereira',
  'Larissa Oliveira',
  'Marcos Ribeiro',
  'Natália Cardoso',
  'Otávio Nunes',
  'Patrícia Gomes',
]

export function seedIfEmpty() {
  const hasUsers = db.prepare('SELECT id FROM users LIMIT 1').get()

  if (hasUsers) {
    return
  }

  console.log('[seed] Banco vazio — criando dados de demonstração...')

  const managerId = randomUUID()
  db.prepare(
    'INSERT INTO users (id, name, email, phone, role) VALUES (?, ?, ?, ?, ?)',
  ).run(
    managerId,
    'Gerente Fino Tempero',
    DEMO_MANAGER_EMAIL,
    '(15) 99999-0000',
    'manager',
  )

  const restaurantId = randomUUID()
  db.prepare(
    'INSERT INTO restaurants (id, name, description, manager_id) VALUES (?, ?, ?, ?)',
  ).run(
    restaurantId,
    'Fino Tempero Restaurante & Café',
    'Prato feito, comida por quilo (R$ 29,90/kg), marmitas P, M e G, sucos e café. Peça pelo WhatsApp, iFood ou 99Food.',
    managerId,
  )

  const productIds = PRODUCTS.map((product) => {
    const id = randomUUID()
    db.prepare(
      'INSERT INTO products (id, restaurant_id, name, price_in_cents) VALUES (?, ?, ?, ?)',
    ).run(id, restaurantId, product.name, product.price)
    return { id, price: product.price }
  })

  const customerIds = CUSTOMERS.map((name, index) => {
    const id = randomUUID()
    const email = `${name.toLowerCase().replace(/[^a-z]/g, '.')}${index}@email.com`
    db.prepare(
      'INSERT INTO users (id, name, email, phone, role) VALUES (?, ?, ?, ?, ?)',
    ).run(
      id,
      name,
      email,
      `(11) 98888-${String(1000 + index).slice(-4)}`,
      'customer',
    )
    return id
  })

  const insertOrder = db.prepare(
    'INSERT INTO orders (id, restaurant_id, customer_id, status, channel, total_in_cents, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
  )
  const insertItem = db.prepare(
    'INSERT INTO order_items (id, order_id, product_id, price_in_cents, quantity) VALUES (?, ?, ?, ?, ?)',
  )

  const now = new Date()
  let ordersCreated = 0

  // Pedidos dos últimos 62 dias (para as comparações mês a mês fazerem sentido)
  for (let daysAgo = 62; daysAgo >= 0; daysAgo--) {
    const ordersInDay = daysAgo === 0 ? randomInt(6, 10) : randomInt(2, 8)

    for (let i = 0; i < ordersInDay; i++) {
      const createdAt = new Date(now)
      createdAt.setUTCDate(createdAt.getUTCDate() - daysAgo)

      if (daysAgo === 0) {
        // Hoje: pedidos nas últimas horas
        createdAt.setTime(now.getTime() - randomInt(5, 600) * 60 * 1000)
      } else {
        createdAt.setUTCHours(randomInt(11, 23), randomInt(0, 59), 0, 0)
      }

      let status: string

      if (daysAgo === 0) {
        status = pick([
          'pending',
          'pending',
          'processing',
          'delivering',
          'delivered',
        ])
      } else if (daysAgo <= 1) {
        status = pick(['delivered', 'delivered', 'delivered', 'canceled'])
      } else {
        status = random() < 0.12 ? 'canceled' : 'delivered'
      }

      const itemCount = randomInt(1, 3)
      const orderId = randomUUID()
      let total = 0

      const chosenProducts = new Set<number>()
      while (chosenProducts.size < itemCount) {
        chosenProducts.add(randomInt(0, productIds.length - 1))
      }

      const items = [...chosenProducts].map((productIndex) => {
        const product = productIds[productIndex]
        const quantity = randomInt(1, 3)
        total += product.price * quantity
        return { product, quantity }
      })

      insertOrder.run(
        orderId,
        restaurantId,
        pick(customerIds),
        status,
        pick(CHANNELS),
        total,
        createdAt.toISOString(),
      )

      for (const item of items) {
        insertItem.run(
          randomUUID(),
          orderId,
          item.product.id,
          item.product.price,
          item.quantity,
        )
      }

      ordersCreated++
    }
  }

  console.log(
    `[seed] Pronto! ${ordersCreated} pedidos criados para o restaurante "Fino Tempero Restaurante & Café".`,
  )
  console.log(`[seed] Faça login com o e-mail: ${DEMO_MANAGER_EMAIL}`)
}

// Executado diretamente via `npm run seed`: limpa os dados e recria o seed
if (process.argv[1]?.endsWith('seed.ts')) {
  db.exec(`
    DELETE FROM order_items;
    DELETE FROM orders;
    DELETE FROM products;
    DELETE FROM auth_links;
    DELETE FROM restaurants;
    DELETE FROM users;
  `)
  seedIfEmpty()
}
