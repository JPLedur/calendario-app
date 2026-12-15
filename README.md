# Calendário App

Aplicativo de calendário pessoal para organizar compromissos e eventos. O aplicativo usa **React Native, Expo e TypeScript**; a API usa **Cloudflare Workers, Hono, Zod e TypeScript**, com persistência no **Cloudflare D1 (SQLite)**.

**Estado:** projeto em desenvolvimento. A autenticação por e-mail e senha e o controle de acesso aos eventos estão implementados. Melhorias de segurança e testes de integração ainda estão planejados.

## Funcionalidades

- Calendário mensal, filtro de eventos por dia e atualização da listagem.
- Criação, edição e exclusão de eventos com título, descrição, local, início e término.
- Cadastro, login, consulta da conta autenticada e logout.
- Eventos associados ao usuário autenticado, sem identificador de usuário fixo nas rotas atuais.

## Arquitetura

```text
app/ (Expo + React Native + TypeScript)
           | HTTPS / JSON
           v
api/ (Cloudflare Worker + Hono + Zod)
           |
           v
Cloudflare D1 (SQLite)
```

```text
calendario-app/
├── api/
│   ├── src/
│   │   ├── auth.ts
│   │   └── index.ts
│   ├── migrations/
│   │   ├── 0001_initial.sql
│   │   └── 0002_bootstrap_schema.sql
│   ├── schema.sql
│   ├── test/
│   └── wrangler.jsonc
├── app/
└── README.md
```

## Pré-requisitos

- Node.js e npm compatíveis com as dependências dos diretórios `api/` e `app/`.
- Conta Cloudflare com Workers e D1 configurados.
- Expo Go ou outro ambiente compatível para executar o aplicativo.

## Executar a API localmente

No PowerShell, a partir da raiz do repositório:

```powershell
cd api
npm install
npx wrangler login
npx wrangler d1 migrations apply calendario-db --local
npx wrangler dev
```

O Worker usa o binding `DB`, definido em `api/wrangler.jsonc`. Ao criar outro banco D1, ajuste o `database_id` no ambiente correspondente. Não reutilize cegamente o identificador de produção.

### Versionamento do banco D1

O esquema é gerenciado por **migrations**, e não pela aplicação repetida de `schema.sql`.

- `0001_initial.sql`: marco inicial vazio já registrado nos ambientes existentes. **Não editar nem reaplicar manualmente.**
- `0002_bootstrap_schema.sql`: cria, quando ausentes, as tabelas `users`, `sessions`, `events` e seus índices. Foi validada tanto em banco existente quanto em banco local novo.
- `schema.sql`: referência da estrutura; não substitui o histórico de migrations.

Dentro de `api/`:

```powershell
# Consultar pendências locais
npx wrangler d1 migrations list calendario-db --local

# Aplicar pendências locais
npx wrangler d1 migrations apply calendario-db --local

# Consultar pendências remotas
npx wrangler d1 migrations list calendario-db --remote
```

**Para o banco remoto:** revise o SQL e a estrutura, faça backup e planeje uma janela de manutenção antes de executar:

```powershell
npx wrangler d1 migrations apply calendario-db --remote
```

`CREATE TABLE IF NOT EXISTS` não corrige diferenças em tabelas já existentes. Mudanças futuras no esquema exigem novas migrations.

### Backup

Dentro de `api/`:

```powershell
npx wrangler d1 export calendario-db --remote --output=backup-calendario.sql
```

Mova o backup para uma pasta segura **fora do repositório**. Nunca versione backups, `.env`, `.dev.vars` ou o estado local `.wrangler/`.

## API HTTP

A API espera e devolve JSON, exceto nas respostas sem conteúdo. As rotas protegidas exigem o cabeçalho:

```http
Authorization: Bearer <token>
```

### Autenticação

| Método | Rota | Corpo | Sucesso |
|---|---|---|---|
| `POST` | `/register` | `{ "email": "pessoa@exemplo.com", "password": "senha-com-8-ou-mais" }` | `201`, com `token` e `user` |
| `POST` | `/login` | Mesmo formato | `200`, com `token` e `user` |
| `GET` | `/me` | Bearer token | `200`, com `id` e `email` |
| `POST` | `/logout` | Bearer token | `204`, sem corpo |

O cadastro normaliza o e-mail (remove espaços nas extremidades e converte para minúsculas). A senha deve ter **8 a 200 caracteres**. E-mail duplicado no cadastro retorna `409`; credenciais incorretas no login retornam `401`; falta de autenticação nas rotas protegidas retorna `401`.

Exemplo de login:

```powershell
$body = @{ email = "pessoa@exemplo.com"; password = "minha-senha-segura" } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri "http://localhost:8787/login" -ContentType "application/json" -Body $body
```

**Implementação atual de segurança:** senhas com PBKDF2-HMAC-SHA-256, salt aleatório de 16 bytes e **600.000 iterações** para novos hashes; verificação compatível com hashes antigos. Tokens de sessão são aleatórios de 32 bytes; somente seu SHA-256 é armazenado no D1. Cada sessão expira após **30 dias**. Logout exclui a sessão correspondente. Ainda **não há fluxo de refresh token/rotação** no código fornecido.

### Eventos

Todas as rotas abaixo exigem Bearer token e operam somente sobre os eventos do usuário autenticado.

| Método | Rota | Sucesso | Observações |
|---|---|---|---|
| `GET` | `/events?from=AAAA-MM-DD&to=AAAA-MM-DD` | `200` | Intervalo `[from, to)`; `from < to` |
| `POST` | `/events` | `201` | Cria evento |
| `PUT` | `/events/:id` | `200` | Substitui os campos editáveis; `404` se não encontrado ou de outro usuário |
| `DELETE` | `/events/:id` | `204` | Exclui; `404` se não encontrado ou de outro usuário |

Corpo de exemplo para `POST /events` e `PUT /events/:id`:

```json
{
  "title": "Consulta",
  "description": "Levar exames",
  "location": "Clínica",
  "start_at": "2026-12-20T14:00:00",
  "end_at": "2026-12-20T15:00:00"
}
```

- `title`: obrigatório, após remover espaços nas extremidades, de 1 a 150 caracteres.
- `description`: opcional, até 2.000 caracteres.
- `location`: opcional, até 200 caracteres.
- `start_at`: obrigatório; data e hora ISO local, sem fuso.
- `end_at`: opcional; deve ser igual ou posterior a `start_at`.
- Parâmetros `from` e `to`: datas válidas no formato `AAAA-MM-DD`.

A API utiliza consultas SQL parametrizadas e filtra os eventos pelo `user_id` obtido da sessão.

## Executar o aplicativo

Em outro terminal, a partir da raiz do projeto:

```powershell
cd app
npm install
npx expo start
```

Atualmente existe um arquivo local `app/.env`. Configure nele a URL da API, sem incluir segredos:

```dotenv
EXPO_PUBLIC_API_URL=https://sua-api.workers.dev
```

O arquivo `.env` não deve ser publicado. **Não foi confirmado um `.env.example` no diretório `app/`**; crie um modelo sem dados privados antes de recomendar sua cópia em novas instalações. No celular, `localhost` se refere ao próprio aparelho, não ao computador.

## Testes e validações

Dentro de `api/`:

```powershell
npx vitest run
npx tsc --noEmit
```

Na validação relatada em **15/12/2026**, os **98 testes automatizados passaram**. A migration `0002` foi aplicada em banco local existente e em estado local isolado, confirmando a criação das tabelas em uma instalação limpa. Isso não comprova, por si só, a segurança da API implantada nem substitui testes reais de integração.

Para testar as migrations com um estado local isolado, dentro de `api/`:

```powershell
npx wrangler d1 migrations apply calendario-db --local --persist-to ".\temp-d1-test"
npx wrangler d1 execute calendario-db --local --persist-to ".\temp-d1-test" --json --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;"
```

## Pendências conhecidas

- [x] Implementar autenticação por e-mail e senha e vincular eventos à sessão.
- [x] Criar e validar migrations `0001` e `0002` no D1 local e remoto.
- [x] Validar a inicialização de banco novo e os 98 testes automatizados.
- [x] Publicar o histórico de migrations na branch `main` (commit `61eea07`).
- [ ] Revisar CORS (`cors()` atualmente sem restrição explícita de origem), limitação de tentativas e proteção operacional das rotas de autenticação.
- [ ] Planejar expiração mais curta, refresh tokens, rotação, revogação e gerenciamento de sessões por dispositivo.
- [ ] Implementar testes de integração com D1 real e verificações da API publicada.
- [ ] Resolver o destino de **12 eventos legados associados a `user-1`** no D1 remoto; não alterar sem confirmar a titularidade e fazer backup.
- [ ] Avaliar compartilhamento de calendários, lembretes e builds instaláveis.

## Repositório

[GitHub: JPLedur/calendario-app](https://github.com/JPLedur/calendario-app)
