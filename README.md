# 🍕 pizzashop-web

Painel de gestão de pedidos para restaurantes — o "painel do parceiro" onde o lojista acompanha as vendas, registra e despacha pedidos e gerencia o cardápio.

Pensado para estabelecimentos que vendem por **múltiplos canais** (balcão, WhatsApp, iFood, 99Food) e querem um lugar único para registrar os pedidos diretos e enxergar o negócio como um todo. A demonstração vem configurada com o caso de uso real do **Fino Tempero Restaurante & Café** (Tatuí-SP): prato feito, comida por quilo, marmitas P/M/G, sucos e café.

![Dashboard](docs/dashboard.png)

## Estrutura do repositório

| Pasta | O que é | Stack |
| --- | --- | --- |
| `/` (raiz) | Frontend SPA | React 18, TypeScript, Vite, TanStack Query, React Hook Form + Zod, Tailwind + shadcn/ui, Recharts |
| `api/` | Backend REST (opção 1) | Node.js 22+, Express, SQLite nativo (`node:sqlite` — zero dependências de banco) |
| `api-php/` | Backend REST (opção 2) | PHP 8.1+ puro + MySQL, para **hospedagem compartilhada barata** — mesmo contrato de API ([instruções de deploy](api-php/README.md)) |

Os dois backends implementam a mesma API (autenticação por magic link com cookie de sessão): o frontend funciona com qualquer um deles, bastando apontar o `VITE_API_URL`. Use o Node para desenvolvimento e o PHP se for hospedar em serviço compartilhado (~R$ 10–15/mês).

## Funcionalidades

- **Login sem senha (magic link)** e cadastro de estabelecimento
- **Dashboard** com métricas reais: receita do mês, pedidos do mês/dia, cancelamentos, receita diária dos últimos 7 dias e produtos mais populares
- **Pedidos** com filtros por ID, cliente, status e canal, paginação sincronizada com a URL e fluxo operacional completo: *pendente → aprovar → em entrega → entregue* (com cancelamento enquanto pendente/em preparo)
- **Registro manual de pedidos** — para pedidos recebidos pelo balcão, WhatsApp ou apps de entrega, com múltiplos itens e total calculado em tempo real
- **Canal do pedido** (Balcão / WhatsApp / iFood / 99Food) visível na listagem e nos detalhes
- **Gestão de cardápio**: criar, editar e remover produtos pela interface
- **Perfil da loja** com atualização otimista, tema claro/escuro

| Cardápio | Novo pedido | Pedidos por canal |
| --- | --- | --- |
| ![Cardápio](docs/cardapio.png) | ![Novo pedido](docs/novo-pedido.png) | ![Pedidos](docs/pedidos.png) |

## Como rodar com Docker (jeito mais simples)

Pré-requisito: **Docker Desktop** (Windows/Mac) ou Docker Engine (Linux). Não precisa instalar Node, PHP nem MySQL.

```sh
git clone https://github.com/benhuur1/pizzashop-web.git
cd pizzashop-web
docker compose up
```

Na primeira vez leva alguns minutos (baixa as imagens e instala as dependências). Quando aparecer `Local: http://localhost:5173/`, acesse:

| Serviço | Endereço |
| --- | --- |
| Aplicação | http://localhost:5173 |
| API (PHP) | http://localhost:3333 |
| phpMyAdmin | http://localhost:8081 (usuário `root`, senha `root`) |

Faça login com `admin@finotempero.com` e clique em **Entrar** no aviso que aparece. O banco MySQL, as tabelas e os dados de demonstração são criados automaticamente.

Esse modo tem **hot reload**: editar arquivos em `src/` ou `api-php/` reflete na hora, sem reiniciar nada.

```sh
docker compose down     # para tudo
docker compose down -v  # para tudo e apaga o banco (recomeça do zero)
```

### Modo produção (tudo numa porta só)

Compila o frontend e serve tudo pelo mesmo Apache — o mesmo arranjo do deploy em hospedagem compartilhada, útil para testar antes de publicar:

```sh
docker compose -f docker-compose.prod.yml up --build
```

Acesse http://localhost:8080. Configurações (`FRONT_URL`, `AUTH_SECRET`, `COOKIE_SECURE`, `APP_PORT`) podem ser ajustadas por variáveis de ambiente ou num arquivo `.env` na raiz.

## Como rodar sem Docker

Pré-requisito: **Node.js 22+** (o backend usa o SQLite embutido do Node).

**1. Backend** (terminal 1):

```sh
cd api
npm install
npm run dev
```

A API sobe em `http://localhost:3333`. Na primeira execução ela cria o banco SQLite em `api/data/` e o popula com o restaurante de demonstração e ~300 pedidos distribuídos entre os quatro canais de venda.

**2. Frontend** (terminal 2):

```sh
pnpm install
pnpm dev
```

A aplicação sobe em `http://localhost:5173`. Nenhum `.env` é necessário em desenvolvimento (os padrões já apontam para a API local); para customizar, copie `.env.example` para `.env`.

**3. Login de demonstração**

Acesse `http://localhost:5173/sign-in` e entre com:

```
admin@finotempero.com
```

Como não há provedor de e-mail configurado, o magic link é devolvido pela API e aparece no toast (botão **Entrar**) — e também no console do backend. Você também pode cadastrar seu próprio estabelecimento em `/sign-up`.

Para recriar os dados de demonstração do zero: `cd api && npm run seed`.

## API

Todas as rotas (exceto autenticação) exigem o cookie de sessão e são escopadas ao restaurante do gerente logado.

| Método e rota | Descrição |
| --- | --- |
| `POST /restaurants` | Cadastra estabelecimento + gerente |
| `POST /authenticate` | Gera o magic link para o e-mail do gerente |
| `GET /auth-links/authenticate` | Valida o link, cria a sessão (cookie) e redireciona |
| `POST /sign-out` | Encerra a sessão |
| `GET /me` · `GET /managed-restaurant` · `PUT /profile` | Perfil do gerente e da loja |
| `GET /orders` | Lista pedidos (filtros: `orderId`, `customerName`, `status`, `channel`; paginação por `pageIndex`) |
| `POST /orders` | Registra pedido manual (cliente, canal, itens) |
| `GET /orders/:id` | Detalhes do pedido com itens |
| `PATCH /orders/:id/approve` · `/dispatch` · `/deliver` · `/cancel` | Transições de status (validadas) |
| `GET /products` · `POST /products` · `PUT /products/:id` · `DELETE /products/:id` | Gestão do cardápio (remoção é *soft delete*) |
| `GET /metrics/month-receipt` · `/month-orders-amount` · `/day-orders-amount` · `/month-canceled-orders-amount` · `/popular-products` · `/daily-receipt-in-period` | Métricas do dashboard |

## Variáveis de ambiente

**Frontend:**

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `VITE_API_URL` | `http://localhost:3333` | URL da API |
| `VITE_ENABLE_API_DELAY` | `false` | Atrasa respostas em 2s para testar estados de loading |

**Backend (`api/`):**

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `PORT` | `3333` | Porta da API |
| `FRONT_URL` | `http://localhost:5173` | Origem permitida no CORS e destino do redirect pós-login |
| `AUTH_SECRET` | valor de dev | Chave de assinatura da sessão — **defina em produção** |
| `DATABASE_PATH` | `api/data/pizzashop.db` | Caminho do arquivo SQLite |

## Scripts

| Comando | Descrição |
| --- | --- |
| `docker compose up` | Sobe tudo (MySQL + API PHP + frontend) com hot reload |
| `pnpm dev` | Frontend em modo desenvolvimento |
| `pnpm dev:api` | Backend em modo desenvolvimento (atalho para `api/`) |
| `pnpm build` | Typecheck + build de produção do frontend |
| `pnpm lint` | ESLint |
| `cd api && npm run seed` | Recria os dados de demonstração |

## Roadmap

- [ ] Impressão de comanda ao aprovar o pedido + alerta sonoro de pedido novo
- [ ] Métricas por canal no dashboard (receita direta vs. apps de entrega)
- [ ] Integração oficial com o iFood (Merchant API) para receber pedidos automaticamente
- [ ] Testes automatizados (Vitest + Playwright) e CI

## Licença

[MIT](LICENSE)
