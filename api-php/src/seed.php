<?php

declare(strict_types=1);

const DEMO_MANAGER_EMAIL = 'admin@finotempero.com';

/**
 * Popula o banco com o restaurante de demonstração na primeira execução.
 * Mesmo conteúdo do seed da versão Node (api/src/seed.ts).
 */
function seed_if_empty(PDO $pdo): void
{
    $hasUsers = $pdo->query('SELECT id FROM users LIMIT 1')->fetch();

    if ($hasUsers) {
        return;
    }

    mt_srand(42); // seed reproduzível

    $products = [
        ['Prato Feito do Dia', 1990],
        ['Comida por Quilo (kg)', 2990],
        ['Marmita P', 1790],
        ['Marmita M', 2090],
        ['Marmita G', 2390],
        ['Suco Natural 300ml', 890],
        ['Suco Natural 500ml', 1090],
        ['Refrigerante Lata 350ml', 600],
        ['Refrigerante 600ml', 800],
        ['Refrigerante 2L', 1200],
        ['Café Espresso', 500],
    ];

    $channels = [
        'ifood', 'ifood', 'ifood',
        'whatsapp', 'whatsapp', 'whatsapp',
        'balcao', 'balcao',
        '99food', '99food',
    ];

    $customers = [
        'Ana Souza', 'Bruno Lima', 'Carla Mendes', 'Diego Santos',
        'Eduarda Ferreira', 'Felipe Rocha', 'Gabriela Alves', 'Henrique Costa',
        'Isabela Martins', 'João Pereira', 'Larissa Oliveira', 'Marcos Ribeiro',
        'Natália Cardoso', 'Otávio Nunes', 'Patrícia Gomes',
    ];

    $now = now_iso();

    $managerId = uuid4();
    $pdo->prepare(
        'INSERT INTO users (id, name, email, phone, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    )->execute([$managerId, 'Gerente Fino Tempero', DEMO_MANAGER_EMAIL, '(15) 99999-0000', 'manager', $now, $now]);

    $restaurantId = uuid4();
    $pdo->prepare(
        'INSERT INTO restaurants (id, name, description, manager_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)',
    )->execute([
        $restaurantId,
        'Fino Tempero Restaurante & Café',
        'Prato feito, comida por quilo (R$ 29,90/kg), marmitas P, M e G, sucos e café. Peça pelo WhatsApp, iFood ou 99Food.',
        $managerId,
        $now,
        $now,
    ]);

    $productRows = [];
    $insertProduct = $pdo->prepare(
        'INSERT INTO products (id, restaurant_id, name, price_in_cents) VALUES (?, ?, ?, ?)',
    );
    foreach ($products as [$name, $price]) {
        $id = uuid4();
        $insertProduct->execute([$id, $restaurantId, $name, $price]);
        $productRows[] = ['id' => $id, 'price' => $price];
    }

    $customerIds = [];
    $insertUser = $pdo->prepare(
        'INSERT INTO users (id, name, email, phone, role, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    foreach ($customers as $index => $name) {
        $id = uuid4();
        $email = strtolower(preg_replace('/[^a-z]/i', '.', $name)) . $index . '@email.com';
        $phone = '(15) 98888-' . substr((string) (1000 + $index), -4);
        $insertUser->execute([$id, $name, $email, $phone, 'customer', $now, $now]);
        $customerIds[] = $id;
    }

    $insertOrder = $pdo->prepare(
        'INSERT INTO orders (id, restaurant_id, customer_id, status, channel, total_in_cents, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
    );
    $insertItem = $pdo->prepare(
        'INSERT INTO order_items (id, order_id, product_id, price_in_cents, quantity) VALUES (?, ?, ?, ?, ?)',
    );

    $nowTs = time();
    $ordersCreated = 0;

    // Pedidos dos últimos 62 dias, para as comparações mês a mês fazerem sentido
    for ($daysAgo = 62; $daysAgo >= 0; $daysAgo--) {
        $ordersInDay = $daysAgo === 0 ? mt_rand(6, 10) : mt_rand(2, 8);

        for ($i = 0; $i < $ordersInDay; $i++) {
            if ($daysAgo === 0) {
                $createdTs = $nowTs - mt_rand(5, 600) * 60;
            } else {
                $dayTs = $nowTs - $daysAgo * 86400;
                $createdTs = strtotime(gmdate('Y-m-d', $dayTs) . ' ' . sprintf('%02d:%02d:00', mt_rand(11, 23), mt_rand(0, 59)));
            }

            if ($daysAgo === 0) {
                $status = ['pending', 'pending', 'processing', 'delivering', 'delivered'][mt_rand(0, 4)];
            } elseif ($daysAgo <= 1) {
                $status = ['delivered', 'delivered', 'delivered', 'canceled'][mt_rand(0, 3)];
            } else {
                $status = mt_rand(1, 100) <= 12 ? 'canceled' : 'delivered';
            }

            $itemCount = mt_rand(1, 3);
            $orderId = uuid4();
            $total = 0;

            $chosen = [];
            while (count($chosen) < $itemCount) {
                $chosen[mt_rand(0, count($productRows) - 1)] = true;
            }

            $items = [];
            foreach (array_keys($chosen) as $productIndex) {
                $product = $productRows[$productIndex];
                $quantity = mt_rand(1, 3);
                $total += $product['price'] * $quantity;
                $items[] = ['product' => $product, 'quantity' => $quantity];
            }

            $insertOrder->execute([
                $orderId,
                $restaurantId,
                $customerIds[mt_rand(0, count($customerIds) - 1)],
                $status,
                $channels[mt_rand(0, count($channels) - 1)],
                $total,
                gmdate('Y-m-d\TH:i:s.000\Z', $createdTs),
            ]);

            foreach ($items as $item) {
                $insertItem->execute([
                    uuid4(),
                    $orderId,
                    $item['product']['id'],
                    $item['product']['price'],
                    $item['quantity'],
                ]);
            }

            $ordersCreated++;
        }
    }

    error_log("[seed] {$ordersCreated} pedidos criados para o Fino Tempero Restaurante & Café. Login: " . DEMO_MANAGER_EMAIL);
}
