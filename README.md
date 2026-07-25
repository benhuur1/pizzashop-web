# 🍕 pizzashop-web

Painel de gestão de pedidos para restaurantes e pizzarias — o "painel do parceiro" onde o lojista acompanha vendas, aprova e despacha pedidos e edita o perfil da loja.

O repositório contém a aplicação completa:

- **Frontend** (raiz): React 18 + TypeScript + Vite, TanStack Query, React Hook Form + Zod, Tailwind + shadcn/ui
- **Backend** (`api/`): Node.js + Express + SQLite (nativo do Node, sem dependências de banco externas), autenticação por magic link com cookie de sessão

## Funcionalidades

- Cadastro de estabelecimento e login sem senha (magic link)
- Dashboard com métricas reais: receita do mês, pedidos do mês/dia, cancelamentos, receita diária dos últimos 7 dias e produtos mais populares
- Listagem de pedidos com filtros (ID, cliente, status, canal) e paginação sincronizadas com a URL
- **Registro manual de pedidos** — para pedidos recebidos pelo balcão, WhatsApp, iFood ou 99Food, com múltiplos itens e total calculado
- **Canal do pedido** (Balcão / WhatsApp / iFood / 99Food) visível na listagem e nos detalhes
- **Gestão de cardápio**: criar, editar e remover produtos
- Fluxo operacional completo: **pendente → aprovar → em entrega → entregue**, com cancelamento enquanto pendente/em preparo
- Edição do perfil da loja com atualização otimista
- Tema claro/escuro

## Como rodar

Pré-requisito: Node.js 22+.

**1. Backend** (terminal 1):

```sh
cd api
npm install
npm run dev
```

A API sobe em `http://localhost:3333`. Na primeira execução ela cria o banco SQLite em `api/data/` e o popula com um restaurante de demonstração (**Fino Tempero Restaurante & Café** — prato feito, comida por quilo, marmitas P/M/G, sucos e refrigerantes) e ~300 pedidos distribuídos entre balcão, WhatsApp, iFood e 99Food.

**2. Frontend** (terminal 2):

```sh
pnpm install
pnpm dev
```

A aplicação sobe em `http://localhost:5173`. Nenhum `.env` é necessário para desenvolvimento local (os padrões já apontam para a API local); para customizar, copie `.env.example` para `.env`.

**3. Login de demonstração**

Acesse `http://localhost:5173/sign-in` e entre com:

```
admin@finotempero.com
```

Como não há provedor de e-mail configurado, o magic link aparece no toast (botão **Entrar**) e também no console da API. Você também pode cadastrar seu próprio estabelecimento em `/sign-up`.

Para recriar os dados de demonstração: `cd api && npm run seed`.

## Variáveis de ambiente

| Variável | Padrão | Descrição |
| --- | --- | --- |
| `VITE_API_URL` | `http://localhost:3333` | URL da API |
| `VITE_ENABLE_API_DELAY` | `false` | Atrasa respostas em 2s para testar estados de loading |

Backend (`api/`): `PORT` (3333), `FRONT_URL` (`http://localhost:5173`), `AUTH_SECRET` (defina em produção), `DATABASE_PATH`.

## Scripts

| Comando | Descrição |
| --- | --- |
| `pnpm dev` | Frontend em modo desenvolvimento |
| `pnpm dev:api` | Backend em modo desenvolvimento (atalho para `api/`) |
| `pnpm build` | Typecheck + build de produção do frontend |
| `pnpm lint` | ESLint |
