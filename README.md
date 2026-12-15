# Calendário App

Aplicativo de calendário pessoal para organizar eventos, com interface em **React Native (Expo + TypeScript)** e API em **Cloudflare Workers (Hono + TypeScript)**, utilizando **Cloudflare D1 (SQLite)**.

> **Estado do projeto:** em desenvolvimento. O versionamento inicial do banco foi validado localmente, em um banco novo e no D1 remoto. A autenticação já foi implementada no projeto, mas sua configuração e seus fluxos devem ser conferidos no código atual antes de publicar novas versões.

## Funcionalidades

- Visualização mensal de eventos e filtro por dia.
- Cadastro, edição e exclusão de eventos com título, descrição, local, início e término.
- Carregamento por período e atualização da lista.
- Autenticação de usuários e sessões (implementação em `api/src/auth.ts` e integração em `api/src/index.ts`; verificar contratos das rotas no código).

## Arquitetura

```text
app/ (Expo / React Native / TypeScript)
        |
        | HTTPS / JSON
        v
api/ (Cloudflare Worker / Hono / Zod)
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

## Requisitos

- Node.js e npm compatíveis com as dependências do projeto.
- Conta Cloudflare com acesso ao Workers e D1.
- Expo Go ou ambiente de execução compatível para testar o aplicativo.

## API: instalação e execução

No terminal, a partir da raiz do repositório:

```powershell
cd api
npm install
npx wrangler login
npx wrangler dev
```

O binding `DB` e o banco `calendario-db` estão configurados em `api/wrangler.jsonc`. Para um banco D1 criado separadamente, configure o `database_id` correspondente antes de executar as migrations.

### Migrations do D1

O esquema deve ser inicializado **por migrations**, não por execução manual de `schema.sql` em cada ambiente.

```powershell
# Inspecionar migrations pendentes no ambiente local
npx wrangler d1 migrations list calendario-db --local

# Aplicar no banco local
npx wrangler d1 migrations apply calendario-db --local

# Inspecionar migrations pendentes no banco remoto
npx wrangler d1 migrations list calendario-db --remote
```

Para aplicar no remoto, primeiro confira o SQL, a estrutura atual e um backup recente. Só então execute:

```powershell
npx wrangler d1 migrations apply calendario-db --remote
```

**Histórico:**

- `0001_initial.sql`: marco inicial vazio, já aplicado. **Não editar.**
- `0002_bootstrap_schema.sql`: cria as tabelas `users`, `sessions`, `events` e os índices com `IF NOT EXISTS`; permite inicializar um banco novo sem recriar objetos existentes.

O `schema.sql` permanece como referência de esquema. `IF NOT EXISTS` não corrige diferenças de colunas ou restrições de uma tabela já existente: alterações futuras exigem migrations específicas.

### Backup do D1

```powershell
# Executar dentro de api/; guardar o arquivo fora do repositório
npx wrangler d1 export calendario-db --remote --output=backup-calendario.sql
```

Backups, arquivos `.env`, `.dev.vars`, estado `.wrangler` e bancos temporários não devem ser versionados. Confira os arquivos com `git status` antes de cada commit.

## Testes

Dentro de `api/`:

```powershell
npx vitest run
npx tsc --noEmit
```

**Última validação relatada (15/12/2026):** 98 testes automatizados aprovados. Isso não substitui testes de integração e segurança em ambiente implantado.

O teste de inicialização limpa do D1 foi realizado com estado local isolado:

```powershell
npx wrangler d1 migrations apply calendario-db --local --persist-to ".\temp-d1-test"
npx wrangler d1 execute calendario-db --local --persist-to ".\temp-d1-test" --json --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;"
```

## Aplicativo Expo

```powershell
cd app
npm install
npx expo start
```

Configure a URL da API conforme o exemplo de variáveis de ambiente existente em `app/`. Não coloque credenciais ou tokens privados no repositório. No celular, `localhost` aponta para o próprio aparelho, não para o computador.

## API e autenticação

- O código da API está em `api/src/index.ts`.
- A lógica de autenticação está em `api/src/auth.ts`.
- O banco possui tabelas `users`, `sessions` e `events`; eventos são associados a `user_id`.
- Consulte o código e os testes atuais para os nomes, formatos e respostas exatos dos endpoints de login, registro, logout e eventos. Não use documentação antiga que descreva `user-1` como usuário fixo.

**Pendente de revisão:** expiração e revogação de sessões, proteção das rotas, armazenamento de tokens, CORS, testes de integração e eventual renovação/rotação de tokens.

## Dados legados

Na última inspeção do D1 remoto (15/12/2026), havia **12 eventos associados a `user-1`**, com **0 usuários e 0 sessões**. Os 12 eventos permaneceram após a aplicação da migration `0002`. A atribuição desses eventos a uma conta real **ainda não foi decidida**. Não altere `user_id` sem identificar o proprietário e realizar backup.

## Pendências

- [x] Criar e validar migrations D1 em banco existente e banco novo.
- [x] Aplicar `0002_bootstrap_schema.sql` no D1 remoto e verificar contagens.
- [x] Publicar os commits de migrations no GitHub (`main`, commit `61eea07`).
- [ ] Revisar fluxos de autenticação e segurança das sessões.
- [ ] Confirmar contratos de endpoints no código e documentá-los aqui.
- [ ] Implementar/validar testes de integração com D1 real.
- [ ] Definir o destino dos 12 eventos legados.
- [ ] Avaliar calendário compartilhado, lembretes e builds instaláveis.

## Repositório

[GitHub: JPLedur/calendario-app](https://github.com/JPLedur/calendario-app)
