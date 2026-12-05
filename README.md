# Calendário de Eventos

Aplicativo de calendário pessoal para salvar eventos do dia a dia (visita aos pais, show, consulta, aniversário). Feito com **React Native (Expo) + TypeScript** no app e **Cloudflare Workers (serverless) + D1** na API.

**API em produção:** https://api.ledur-apps.workers.dev

## Funcionalidades

- Calendário mensal com marcação nos dias que têm evento
- Toque em um dia para filtrar a lista; toque de novo para ver o mês todo
- Criar, editar e excluir eventos (com confirmação na exclusão)
- Campos: título, local, descrição, data e hora
- Carregamento por mês, puxar para atualizar, estados de loading e de erro
- Eventos passados esmaecidos

## Arquitetura

```
┌──────────────────────┐   HTTPS / JSON   ┌───────────────────────────┐        ┌──────────────┐
│  App (Expo / RN)     │ ───────────────▶ │  API (Cloudflare Worker)  │ ─────▶ │  D1 (SQLite) │
│  TypeScript          │ ◀─────────────── │  Hono + Zod + TypeScript  │ ◀───── │  tabela      │
└──────────────────────┘                  └───────────────────────────┘        │  events      │
                                                                               └──────────────┘
```

```
calendario-app/
├── api/    Worker (Hono), schema.sql, testes (Vitest)
└── app/    App Expo / React Native
```

## Stack e motivos

| Tecnologia | Por que |
|---|---|
| **Cloudflare Workers** | Serverless: sem servidor para administrar, deploy com um comando, plano gratuito |
| **D1** | Banco SQL (SQLite) acessado por *binding*, sem string de conexão |
| **Hono** | Framework minúsculo e tipado para rotas em Workers |
| **Zod** | Validação em runtime e tipos TypeScript a partir do mesmo schema |
| **Expo** | Desenvolvimento React Native rápido, testável no celular com o Expo Go |
| **react-native-calendars** | Componente de calendário com marcação de datas |
| **Vitest** | Testes das rotas, com o banco substituído por um mock |

## Como rodar

Pré-requisitos: Node 20+, conta na Cloudflare (gratuita) e o app Expo Go no celular.

### API

```bash
cd api
npm install
npx wrangler login
npx wrangler d1 create calendario-db     # copie o database_id para o wrangler.jsonc (binding "DB")
npx wrangler types

# cria a tabela (banco local e remoto são separados)
npx wrangler d1 execute calendario-db --local  --file=./schema.sql
npx wrangler d1 execute calendario-db --remote --file=./schema.sql

npx wrangler dev        # http://localhost:8787
npx wrangler deploy     # publica em workers.dev
```

### Testes

```bash
cd api
npx vitest run
```

### App

```bash
cd app
npm install
cp .env.example .env    # ajuste EXPO_PUBLIC_API_URL para a sua API
npx expo start          # escaneie o QR code com o Expo Go
```

Reinicie o `expo start` sempre que alterar o `.env`. No celular, `localhost` não aponta para o computador, por isso o app usa a URL publicada.

## Endpoints

Datas no formato `AAAA-MM-DDTHH:MM:SS` (horário local, sem fuso).

| Método | Rota | Descrição | Respostas |
|---|---|---|---|
| `GET` | `/events?from=&to=` | Lista eventos no intervalo `[from, to)`, ordenados por data | 200, 400 |
| `POST` | `/events` | Cria um evento | 201, 400 |
| `PUT` | `/events/:id` | Substitui os dados de um evento | 200, 400, 404 |
| `DELETE` | `/events/:id` | Exclui um evento | 204, 404 |

Corpo do `POST` e do `PUT`:

```json
{
  "title": "Show Bruno Mars",
  "location": "Estádio",
  "description": "Portão abre às 17h",
  "start_at": "2026-12-27T20:00:00",
  "end_at": "2026-12-27T23:30:00"
}
```

Apenas `title` e `start_at` são obrigatórios.

## Modelo de dados

```sql
CREATE TABLE IF NOT EXISTS events (
    id          TEXT PRIMARY KEY,
    user_id     TEXT NOT NULL,
    title       TEXT NOT NULL,
    description TEXT,
    location    TEXT,
    start_at    TEXT NOT NULL,
    end_at      TEXT,
    created_at  TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_events_user_start ON events (user_id, start_at);
```

## Decisões técnicas

- **Consultas parametrizadas** (`prepare` + `bind`) em todas as queries, evitando SQL injection.
- **Validação com Zod** nas rotas de escrita; corpo que não é JSON também devolve 400.
- **Datas como texto ISO 8601**, porque o SQLite não tem tipo de data. O formato ordena corretamente como string, e o índice `(user_id, start_at)` atende a consulta por período.
- **Horário local sem fuso:** o evento representa "20h no relógio de quem criou". Em uma versão com várias pessoas em fusos diferentes, seria preciso guardar o fuso.
- **`user_id` na tabela desde o início**, preparando o terreno para multiusuário e calendário compartilhado.
- **`id` gerado no servidor** com `crypto.randomUUID()`.
- **Tratamento global de erros** (`onError`) e **CORS** habilitado.
- **Estado derivado no app:** as marcações do calendário são calculadas a partir da lista de eventos (`useMemo`), sem estado duplicado.
- Um único modal serve para criar e editar, decidido por `editingId`.

## Testes

Os testes de rota usam `app.request()` do Hono com o D1 substituído por um objeto falso, cobrindo validação, códigos de status e o 404 da exclusão. Não cobrem o SQL real.

## Limitações conhecidas

- Sem autenticação: o `user_id` é fixo (`user-1`) no código. Em produção viria de um token.
- Qualquer pessoa com a URL da API consegue ler e alterar os eventos.
- Sem paginação nas listagens (consulta limitada a um mês).
- Data e hora digitadas como texto no formulário.
- Testes não exercitam o banco real.

## Próximos passos

- Autenticação e `user_id` vindo do token
- Calendário compartilhado (convites e permissões)
- Seletor de data e hora nativo
- Notificações de lembrete
- Testes de integração com D1 local
- Build instalável com EAS Build