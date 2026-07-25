import { randomUUID } from 'node:crypto'

import cookieParser from 'cookie-parser'
import cors from 'cors'
import express from 'express'
import { z } from 'zod'

import { AUTH_COOKIE_NAME, createSessionToken, requireAuth } from './auth.js'
import { db } from './db.js'
import { seedIfEmpty } from './seed.js'

const PORT = Number(process.env.PORT ?? 3333)
const API_URL = process.env.API_URL ?? `http://localhost:${PORT}`
const FRONT_URL = process.env.FRONT_URL ?? 'http://localhost:5173'
const AUTH_LINK_MAX_AGE_IN_SECONDS = 60 * 15

const app = express()

app.use(
  cors({
    origin: [FRONT_URL, 'http://localhost:5173', 'http://127.0.0.1:5173'],
    credentials: true,
  }),
)
app.use(express.json())
app.use(cookieParser())

const nowIso = () => new Date().toISOString()

function percentDiff(current: number, previous: number) {
  if (previous === 0) {
    return null
  }

  return Math.round((current / previous) * 10000) / 100 - 100
}

function monthKey(date: Date) {
  return date.toISOString().slice(0, 7) // yyyy-MM
}

function dayKey(date: Date) {
  return date.toISOString().slice(0, 10) // yyyy-MM-dd
}

// --- Auth & account ---------------------------------------------------------

app.post('/restaurants', (req, res) => {
  const bodySchema = z.object({
    restaurantName: z.string().min(1),
    managerName: z.string().min(1),
    email: z.string().email(),
    phone: z.string().min(1),
  })

  const body = bodySchema.safeParse(req.body)

  if (!body.success) {
    return res.status(400).json({ message: 'Invalid payload.' })
  }

  const { restaurantName, managerName, email, phone } = body.data

  const existing = db
    .prepare('SELECT id FROM users WHERE email = ?')
    .get(email.toLowerCase())

  if (existing) {
    return res.status(409).json({ message: 'E-mail already registered.' })
  }

  const managerId = randomUUID()

  db.prepare(
    'INSERT INTO users (id, name, email, phone, role) VALUES (?, ?, ?, ?, ?)',
  ).run(managerId, managerName, email.toLowerCase(), phone, 'manager')

  db.prepare(
    'INSERT INTO restaurants (id, name, manager_id) VALUES (?, ?, ?)',
  ).run(randomUUID(), restaurantName, managerId)

  return res.status(204).send()
})

app.post('/authenticate', (req, res) => {
  const bodySchema = z.object({ email: z.string().email() })
  const body = bodySchema.safeParse(req.body)

  if (!body.success) {
    return res.status(400).json({ message: 'Invalid payload.' })
  }

  const user = db
    .prepare("SELECT id FROM users WHERE email = ? AND role = 'manager'")
    .get(body.data.email.toLowerCase()) as { id: string } | undefined

  if (!user) {
    return res.status(401).json({ message: 'Invalid credentials.' })
  }

  const code = randomUUID()

  db.prepare('INSERT INTO auth_links (id, code, user_id) VALUES (?, ?, ?)').run(
    randomUUID(),
    code,
    user.id,
  )

  const authLinkUrl = new URL('/auth-links/authenticate', API_URL)
  authLinkUrl.searchParams.set('code', code)
  authLinkUrl.searchParams.set('redirect', FRONT_URL)

  console.log(`[auth] Magic link para ${body.data.email}: ${authLinkUrl}`)

  // Sem provedor de e-mail configurado, o link é devolvido na resposta para
  // que o frontend consiga completar o login em desenvolvimento.
  return res.status(200).json({ authLinkUrl: authLinkUrl.toString() })
})

app.get('/auth-links/authenticate', (req, res) => {
  const querySchema = z.object({
    code: z.string().min(1),
    redirect: z.string().url().optional(),
  })

  const query = querySchema.safeParse(req.query)

  if (!query.success) {
    return res.status(400).json({ message: 'Invalid auth link.' })
  }

  const authLink = db
    .prepare('SELECT id, user_id, created_at FROM auth_links WHERE code = ?')
    .get(query.data.code) as
    | { id: string; user_id: string; created_at: string }
    | undefined

  if (!authLink) {
    return res.status(401).json({ message: 'Invalid auth link.' })
  }

  const ageInSeconds =
    (Date.now() - new Date(authLink.created_at).getTime()) / 1000

  if (ageInSeconds > AUTH_LINK_MAX_AGE_IN_SECONDS) {
    return res.status(401).json({ message: 'Expired auth link.' })
  }

  const restaurant = db
    .prepare('SELECT id FROM restaurants WHERE manager_id = ?')
    .get(authLink.user_id) as { id: string } | undefined

  if (!restaurant) {
    return res
      .status(401)
      .json({ message: 'User does not manage a restaurant.' })
  }

  db.prepare('DELETE FROM auth_links WHERE id = ?').run(authLink.id)

  const token = createSessionToken({
    sub: authLink.user_id,
    restaurantId: restaurant.id,
  })

  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 1000 * 60 * 60 * 24 * 7,
  })

  return res.redirect(query.data.redirect ?? FRONT_URL)
})

app.post('/sign-out', (req, res) => {
  res.clearCookie(AUTH_COOKIE_NAME, { path: '/' })

  return res.status(204).send()
})

app.get('/me', requireAuth, (req, res) => {
  const user = db
    .prepare(
      `SELECT id, name, email, phone, role,
              created_at AS createdAt, updated_at AS updatedAt
       FROM users WHERE id = ?`,
    )
    .get(req.session!.sub)

  if (!user) {
    return res.status(401).json({ message: 'Unauthorized.' })
  }

  return res.json(user)
})

app.get('/managed-restaurant', requireAuth, (req, res) => {
  const restaurant = db
    .prepare(
      `SELECT id, name, description, manager_id AS managerId,
              created_at AS createdAt, updated_at AS updatedAt
       FROM restaurants WHERE id = ?`,
    )
    .get(req.session!.restaurantId)

  if (!restaurant) {
    return res.status(404).json({ message: 'Restaurant not found.' })
  }

  return res.json(restaurant)
})

app.put('/profile', requireAuth, (req, res) => {
  const bodySchema = z.object({
    name: z.string().min(1),
    description: z.string().nullable(),
  })

  const body = bodySchema.safeParse(req.body)

  if (!body.success) {
    return res.status(400).json({ message: 'Invalid payload.' })
  }

  db.prepare(
    'UPDATE restaurants SET name = ?, description = ?, updated_at = ? WHERE id = ?',
  ).run(
    body.data.name,
    body.data.description,
    nowIso(),
    req.session!.restaurantId,
  )

  return res.status(204).send()
})

// --- Orders -----------------------------------------------------------------

const ORDER_STATUSES = [
  'pending',
  'canceled',
  'processing',
  'delivering',
  'delivered',
] as const

const ORDER_CHANNELS = ['balcao', 'whatsapp', 'ifood', '99food'] as const

app.get('/orders', requireAuth, (req, res) => {
  const querySchema = z.object({
    pageIndex: z.coerce.number().int().min(0).default(0),
    orderId: z.string().optional(),
    customerName: z.string().optional(),
    status: z.enum(ORDER_STATUSES).optional(),
    channel: z.enum(ORDER_CHANNELS).optional(),
  })

  const query = querySchema.safeParse(req.query)

  if (!query.success) {
    return res.status(400).json({ message: 'Invalid query.' })
  }

  const { pageIndex, orderId, customerName, status, channel } = query.data
  const perPage = 10

  const conditions = ['o.restaurant_id = ?']
  const params: (string | number)[] = [req.session!.restaurantId]

  if (orderId) {
    conditions.push('o.id LIKE ?')
    params.push(`%${orderId}%`)
  }

  if (customerName) {
    conditions.push('u.name LIKE ?')
    params.push(`%${customerName}%`)
  }

  if (status) {
    conditions.push('o.status = ?')
    params.push(status)
  }

  if (channel) {
    conditions.push('o.channel = ?')
    params.push(channel)
  }

  const where = conditions.join(' AND ')

  const { totalCount } = db
    .prepare(
      `SELECT COUNT(*) AS totalCount
       FROM orders o JOIN users u ON u.id = o.customer_id
       WHERE ${where}`,
    )
    .get(...params) as { totalCount: number }

  const orders = db
    .prepare(
      `SELECT o.id AS orderId, o.created_at AS createdAt, o.status, o.channel,
              u.name AS customerName, o.total_in_cents AS total
       FROM orders o JOIN users u ON u.id = o.customer_id
       WHERE ${where}
       ORDER BY
         CASE o.status
           WHEN 'pending' THEN 0
           WHEN 'processing' THEN 1
           WHEN 'delivering' THEN 2
           WHEN 'delivered' THEN 3
           WHEN 'canceled' THEN 4
         END,
         o.created_at DESC
       LIMIT ? OFFSET ?`,
    )
    .all(...params, perPage, pageIndex * perPage)

  return res.json({
    orders,
    meta: { pageIndex, perPage, totalCount },
  })
})

app.get('/orders/:orderId', requireAuth, (req, res) => {
  const order = db
    .prepare(
      `SELECT o.id, o.created_at AS createdAt, o.status, o.channel,
              o.total_in_cents AS totalInCents,
              u.name AS customerName, u.email AS customerEmail,
              u.phone AS customerPhone
       FROM orders o JOIN users u ON u.id = o.customer_id
       WHERE o.id = ? AND o.restaurant_id = ?`,
    )
    .get(req.params.orderId, req.session!.restaurantId) as
    | {
        id: string
        createdAt: string
        status: string
        channel: string
        totalInCents: number
        customerName: string
        customerEmail: string
        customerPhone: string | null
      }
    | undefined

  if (!order) {
    return res.status(404).json({ message: 'Order not found.' })
  }

  const orderItems = db
    .prepare(
      `SELECT oi.id, oi.price_in_cents AS priceInCents, oi.quantity,
              p.name AS productName
       FROM order_items oi JOIN products p ON p.id = oi.product_id
       WHERE oi.order_id = ?`,
    )
    .all(order.id) as {
    id: string
    priceInCents: number
    quantity: number
    productName: string
  }[]

  return res.json({
    id: order.id,
    createdAt: order.createdAt,
    status: order.status,
    channel: order.channel,
    totalInCents: order.totalInCents,
    customer: {
      name: order.customerName,
      email: order.customerEmail,
      phone: order.customerPhone,
    },
    orderItems: orderItems.map((item) => ({
      id: item.id,
      priceInCents: item.priceInCents,
      quantity: item.quantity,
      product: { name: item.productName },
    })),
  })
})

const STATUS_TRANSITIONS: Record<string, { from: string[]; to: string }> = {
  approve: { from: ['pending'], to: 'processing' },
  dispatch: { from: ['processing'], to: 'delivering' },
  deliver: { from: ['delivering'], to: 'delivered' },
  cancel: { from: ['pending', 'processing'], to: 'canceled' },
}

for (const [action, transition] of Object.entries(STATUS_TRANSITIONS)) {
  app.patch(`/orders/:orderId/${action}`, requireAuth, (req, res) => {
    const order = db
      .prepare(
        'SELECT id, status FROM orders WHERE id = ? AND restaurant_id = ?',
      )
      .get(req.params.orderId, req.session!.restaurantId) as
      | { id: string; status: string }
      | undefined

    if (!order) {
      return res.status(404).json({ message: 'Order not found.' })
    }

    if (!transition.from.includes(order.status)) {
      return res.status(400).json({
        message: `Order cannot transition from "${order.status}" via "${action}".`,
      })
    }

    db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(
      transition.to,
      order.id,
    )

    return res.status(204).send()
  })
}

// --- Products (cardápio) ----------------------------------------------------

app.get('/products', requireAuth, (req, res) => {
  const products = db
    .prepare(
      `SELECT id, name, description, price_in_cents AS priceInCents
       FROM products
       WHERE restaurant_id = ? AND active = 1
       ORDER BY name`,
    )
    .all(req.session!.restaurantId)

  return res.json(products)
})

const productBodySchema = z.object({
  name: z.string().min(1),
  description: z.string().nullable().optional(),
  priceInCents: z.number().int().min(0),
})

app.post('/products', requireAuth, (req, res) => {
  const body = productBodySchema.safeParse(req.body)

  if (!body.success) {
    return res.status(400).json({ message: 'Invalid payload.' })
  }

  const id = randomUUID()

  db.prepare(
    'INSERT INTO products (id, restaurant_id, name, description, price_in_cents) VALUES (?, ?, ?, ?, ?)',
  ).run(
    id,
    req.session!.restaurantId,
    body.data.name,
    body.data.description ?? null,
    body.data.priceInCents,
  )

  return res.status(201).json({ id })
})

app.put('/products/:productId', requireAuth, (req, res) => {
  const body = productBodySchema.safeParse(req.body)

  if (!body.success) {
    return res.status(400).json({ message: 'Invalid payload.' })
  }

  const result = db
    .prepare(
      `UPDATE products SET name = ?, description = ?, price_in_cents = ?
       WHERE id = ? AND restaurant_id = ? AND active = 1`,
    )
    .run(
      body.data.name,
      body.data.description ?? null,
      body.data.priceInCents,
      req.params.productId,
      req.session!.restaurantId,
    )

  if (result.changes === 0) {
    return res.status(404).json({ message: 'Product not found.' })
  }

  return res.status(204).send()
})

app.delete('/products/:productId', requireAuth, (req, res) => {
  // Soft delete: pedidos antigos continuam referenciando o produto
  const result = db
    .prepare(
      'UPDATE products SET active = 0 WHERE id = ? AND restaurant_id = ? AND active = 1',
    )
    .run(req.params.productId, req.session!.restaurantId)

  if (result.changes === 0) {
    return res.status(404).json({ message: 'Product not found.' })
  }

  return res.status(204).send()
})

// --- Criação manual de pedido (balcão / WhatsApp) ---------------------------

app.post('/orders', requireAuth, (req, res) => {
  const bodySchema = z.object({
    customerName: z.string().min(1),
    channel: z.enum(ORDER_CHANNELS).default('balcao'),
    items: z
      .array(
        z.object({
          productId: z.string().min(1),
          quantity: z.number().int().min(1).max(99),
        }),
      )
      .min(1),
  })

  const body = bodySchema.safeParse(req.body)

  if (!body.success) {
    return res.status(400).json({ message: 'Invalid payload.' })
  }

  const { customerName, channel, items } = body.data
  const restaurantId = req.session!.restaurantId

  const products = items.map((item) => {
    const product = db
      .prepare(
        `SELECT id, price_in_cents AS priceInCents FROM products
         WHERE id = ? AND restaurant_id = ? AND active = 1`,
      )
      .get(item.productId, restaurantId) as
      | { id: string; priceInCents: number }
      | undefined

    return { product, quantity: item.quantity }
  })

  if (products.some((item) => !item.product)) {
    return res.status(400).json({ message: 'Unknown product in order.' })
  }

  // Reusa o cliente pelo nome ou cria um novo registro de cliente
  let customer = db
    .prepare("SELECT id FROM users WHERE name = ? AND role = 'customer'")
    .get(customerName) as { id: string } | undefined

  if (!customer) {
    const customerId = randomUUID()
    db.prepare(
      'INSERT INTO users (id, name, email, role) VALUES (?, ?, ?, ?)',
    ).run(customerId, customerName, `${customerId}@cliente.local`, 'customer')
    customer = { id: customerId }
  }

  const orderId = randomUUID()
  const totalInCents = products.reduce(
    (total, item) => total + item.product!.priceInCents * item.quantity,
    0,
  )

  db.prepare(
    'INSERT INTO orders (id, restaurant_id, customer_id, status, channel, total_in_cents) VALUES (?, ?, ?, ?, ?, ?)',
  ).run(orderId, restaurantId, customer.id, 'pending', channel, totalInCents)

  for (const item of products) {
    db.prepare(
      'INSERT INTO order_items (id, order_id, product_id, price_in_cents, quantity) VALUES (?, ?, ?, ?, ?)',
    ).run(
      randomUUID(),
      orderId,
      item.product!.id,
      item.product!.priceInCents,
      item.quantity,
    )
  }

  return res.status(201).json({ orderId })
})

// --- Metrics ----------------------------------------------------------------

function monthMetric(restaurantId: string, sql: string) {
  const now = new Date()
  const lastMonth = new Date(now)
  lastMonth.setUTCDate(1)
  lastMonth.setUTCMonth(lastMonth.getUTCMonth() - 1)

  const rows = db.prepare(sql).all(restaurantId) as {
    month: string
    value: number
  }[]

  const current = rows.find((row) => row.month === monthKey(now))?.value ?? 0
  const previous =
    rows.find((row) => row.month === monthKey(lastMonth))?.value ?? 0

  return { current, previous }
}

app.get('/metrics/month-receipt', requireAuth, (req, res) => {
  const { current, previous } = monthMetric(
    req.session!.restaurantId,
    `SELECT strftime('%Y-%m', created_at) AS month,
            SUM(total_in_cents) AS value
     FROM orders
     WHERE restaurant_id = ? AND status != 'canceled'
     GROUP BY month`,
  )

  return res.json({
    receipt: current,
    diffFromLastMonth: percentDiff(current, previous),
  })
})

app.get('/metrics/month-orders-amount', requireAuth, (req, res) => {
  const { current, previous } = monthMetric(
    req.session!.restaurantId,
    `SELECT strftime('%Y-%m', created_at) AS month, COUNT(*) AS value
     FROM orders WHERE restaurant_id = ? GROUP BY month`,
  )

  return res.json({
    amount: current,
    diffFromLastMonth: percentDiff(current, previous),
  })
})

app.get('/metrics/month-canceled-orders-amount', requireAuth, (req, res) => {
  const { current, previous } = monthMetric(
    req.session!.restaurantId,
    `SELECT strftime('%Y-%m', created_at) AS month, COUNT(*) AS value
     FROM orders WHERE restaurant_id = ? AND status = 'canceled'
     GROUP BY month`,
  )

  return res.json({
    amount: current,
    diffFromLastMonth: percentDiff(current, previous),
  })
})

app.get('/metrics/day-orders-amount', requireAuth, (req, res) => {
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setUTCDate(yesterday.getUTCDate() - 1)

  const rows = db
    .prepare(
      `SELECT strftime('%Y-%m-%d', created_at) AS day, COUNT(*) AS value
       FROM orders
       WHERE restaurant_id = ? AND created_at >= ?
       GROUP BY day`,
    )
    .all(req.session!.restaurantId, dayKey(yesterday)) as {
    day: string
    value: number
  }[]

  const current = rows.find((row) => row.day === dayKey(today))?.value ?? 0
  const previous = rows.find((row) => row.day === dayKey(yesterday))?.value ?? 0

  return res.json({
    amount: current,
    diffFromYesterday: percentDiff(current, previous),
  })
})

app.get('/metrics/popular-products', requireAuth, (req, res) => {
  const rows = db
    .prepare(
      `SELECT p.name AS product, SUM(oi.quantity) AS amount
       FROM order_items oi
       JOIN products p ON p.id = oi.product_id
       JOIN orders o ON o.id = oi.order_id
       WHERE o.restaurant_id = ? AND o.status != 'canceled'
       GROUP BY p.name
       ORDER BY amount DESC
       LIMIT 5`,
    )
    .all(req.session!.restaurantId)

  return res.json(rows)
})

app.get('/metrics/daily-receipt-in-period', requireAuth, (req, res) => {
  const querySchema = z.object({
    from: z.string().date().optional(),
    to: z.string().date().optional(),
  })

  const query = querySchema.safeParse(req.query)

  if (!query.success) {
    return res.status(400).json({ message: 'Invalid query.' })
  }

  const to = query.data.to ? new Date(`${query.data.to}T00:00:00Z`) : new Date()
  const from = query.data.from
    ? new Date(`${query.data.from}T00:00:00Z`)
    : new Date(to.getTime() - 6 * 24 * 60 * 60 * 1000)

  const periodInDays = Math.round(
    (Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), to.getUTCDate()) -
      Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate())) /
      (24 * 60 * 60 * 1000),
  )

  if (periodInDays < 0 || periodInDays > 90) {
    return res
      .status(400)
      .json({ message: 'Period must be between 0 and 90 days.' })
  }

  const rows = db
    .prepare(
      `SELECT strftime('%Y-%m-%d', created_at) AS day,
              SUM(total_in_cents) AS receipt
       FROM orders
       WHERE restaurant_id = ? AND status != 'canceled'
         AND strftime('%Y-%m-%d', created_at) BETWEEN ? AND ?
       GROUP BY day`,
    )
    .all(req.session!.restaurantId, dayKey(from), dayKey(to)) as {
    day: string
    receipt: number
  }[]

  const receiptByDay = new Map(rows.map((row) => [row.day, row.receipt]))
  const result: { date: string; receipt: number }[] = []

  for (let i = 0; i <= periodInDays; i++) {
    const date = new Date(from.getTime() + i * 24 * 60 * 60 * 1000)
    const key = dayKey(date)
    const [, month, day] = key.split('-')

    result.push({
      date: `${day}/${month}`,
      receipt: receiptByDay.get(key) ?? 0,
    })
  }

  return res.json(result)
})

// ----------------------------------------------------------------------------

seedIfEmpty()

app.listen(PORT, () => {
  console.log(`🍕 Pizza Shop API rodando em http://localhost:${PORT}`)
})
