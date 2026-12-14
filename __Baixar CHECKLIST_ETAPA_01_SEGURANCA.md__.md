# Checklist de Validação: Etapa 1

**Projeto:** Calendário App  
**Repositório:** `JPLedur/calendario-app`  
**Etapa:** Proteção da API e isolamento entre usuários  
**Status:** Pendente de validação

**Objetivo:** Garantir que cada usuário autenticado consiga acessar, criar, editar e excluir somente seus próprios eventos, impedindo acessos indevidos por manipulação de requisições ou tokens.

## 1. Autenticação das requisições

- [X] Todas as rotas `/events` exigem autenticação.
- [X] Requisições sem token retornam HTTP 401.
- [X] Tokens inválidos retornam HTTP 401.
- [X] Tokens expirados retornam HTTP 401.
- [X] Tokens revogados após logout retornam HTTP 401.
- [X] O token é extraído do cabeçalho `Authorization: Bearer`.
- [X] A API verifica a sessão no banco D1.
- [X] O `user_id` é obtido exclusivamente da sessão autenticada.
- [X] O identificador fixo `user-1` foi completamente removido da lógica de produção.

**Critério de aprovação:** Nenhuma operação protegida pode ser executada sem uma sessão válida.

## 2. Proteção das operações de eventos

### GET /events

- [X] Retorna somente eventos pertencentes ao usuário autenticado.
- [X] Não permite consultar eventos de outra conta.
- [X] Utiliza `user_id` na condição SQL.
- [X] Não aceita identificadores de outros usuários como forma de contornar a autorização.

### POST /events

- [X] Cria eventos associados ao usuário autenticado.
- [X] Ignora ou rejeita um `user_id` enviado pelo cliente.
- [X] Não permite criar eventos diretamente na conta de outra pessoa.
- [X] Retorna HTTP 201 após a criação bem-sucedida.

### PUT /events/:id

- [X] Permite editar eventos pertencentes ao usuário autenticado.
- [X] Bloqueia alterações em eventos de outros usuários.
- [X] Utiliza `WHERE id = ? AND user_id = ?` na atualização.
- [X] Retorna HTTP 404 quando o evento não existe ou não pertence ao usuário.
- [X] Não modifica registros quando a autorização falha.

### PATCH /events/:id

- [X] Verificar se a rota está implementada.
- [X] Caso exista, aplicar as mesmas regras de autorização do PUT.
- [X] Caso não exista, documentar que PATCH não é suportado.

### DELETE /events/:id

- [X] Permite excluir eventos do próprio usuário.
- [X] Impede a exclusão de eventos pertencentes a outra conta.
- [X] Utiliza `WHERE id = ? AND user_id = ?`.
- [X] Retorna HTTP 204 após exclusão bem-sucedida.
- [X] Retorna HTTP 404 para eventos inexistentes ou de outra conta.

**Critério de aprovação:** Nenhuma operação pode modificar ou expor eventos pertencentes a outro usuário.

## 3. Testes automatizados com Vitest e D1

Criar duas contas independentes para executar os testes.

| ID | Cenário | Resultado esperado | Status |
|---|---|---|---|
| T01 | Requisição sem token | 401 | Pendente |
| T02 | Token inválido | 401 | Pendente |
| T03 | Token expirado | 401 | Pendente |
| T04 | Token revogado | 401 | Pendente |
| T05 | Usuário A cria evento | 201 | Pendente |
| T06 | Usuário A consulta seus eventos | 200 | Pendente |
| T07 | Usuário B consulta seus eventos | Não recebe eventos de A | Pendente |
| T08 | Usuário B tenta editar evento de A | 404 | Pendente |
| T09 | Usuário B tenta excluir evento de A | 404 | Pendente |
| T10 | Usuário A edita seu evento | 200 | Pendente |
| T11 | Usuário A exclui seu evento | 204 | Pendente |
| T12 | POST com `user_id` adulterado | Não altera a propriedade | Pendente |
| T13 | PUT com `user_id` adulterado | Não altera a propriedade | Pendente |
| T14 | Logout seguido de reutilização do token | 401 | Pendente |
| T15 | Acesso simultâneo de duas contas | Dados permanecem isolados | Pendente |

**Importante:** Os testes devem utilizar o D1 local, não apenas mocks das consultas SQL.

## 4. Integridade do banco de dados

- [ ] Todos os eventos possuem um `user_id` válido.
- [ ] Nenhuma operação altera o proprietário de um evento indevidamente.
- [ ] As consultas SQL utilizam parâmetros com `prepare()` e `bind()`.
- [ ] As consultas de atualização verificam a quantidade de registros alterados.
- [ ] As exclusões verificam a quantidade de registros afetados.
- [ ] Falhas do D1 não são interpretadas como operações bem-sucedidas.
- [ ] Os testes não modificam o banco de produção.

## 5. Testes de regressão

- [ ] Os 23 testes anteriormente informados continuam passando.
- [ ] Os novos testes de autorização passam.
- [ ] O cadastro continua funcionando.
- [ ] O login continua funcionando.
- [ ] O logout continua funcionando.
- [ ] A criação de eventos continua funcionando.
- [ ] A edição de eventos continua funcionando.
- [ ] A exclusão de eventos continua funcionando.
- [ ] Nenhuma alteração comprometeu o funcionamento do calendário.

### Comandos de validação

No terminal do Cursor, dentro da pasta `api`:

```powershell
cd api
npx vitest run
npm run
npx tsc --noEmit
```

## 6. Critérios para aprovação da etapa

- [ ] Todas as rotas de eventos estão protegidas.
- [ ] Nenhuma conta consegue acessar eventos de outra.
- [ ] Todos os testes de segurança passam.
- [ ] Os testes anteriores continuam funcionando.
- [ ] O TypeScript não apresenta erros.
- [ ] Não houve alterações não autorizadas no banco de produção.
- [ ] O Cursor apresentou um relatório das alterações realizadas.

**Regra:** Qualquer falha que permita acesso ou modificação de eventos de outra conta bloqueia a aprovação.

## 7. Instrução final para o Cursor

> Realize uma auditoria completa da Etapa 1 do Calendário App, utilizando este checklist de proteção da API e isolamento entre usuários.
>
> Verifique todas as rotas de eventos, a autenticação por token, a autorização baseada no usuário da sessão e a integridade das consultas SQL.
>
> Execute os testes automatizados existentes e crie os testes adicionais necessários para validar os 15 cenários apresentados.
>
> Utilize o Cloudflare D1 local para testar as operações reais do banco de dados.
>
> Não execute alterações no banco remoto nem publique a API.
>
> Ao finalizar, apresente:
>
> 1. Quantidade total de testes executados.
> 2. Quantidade de testes aprovados e reprovados.
> 3. Problemas encontrados e corrigidos.
> 4. Arquivos modificados.
> 5. Rotas verificadas e respectivos resultados.
> 6. Possíveis vulnerabilidades ainda existentes.
> 7. Confirmação de que nenhum usuário consegue acessar eventos de outra conta.
> 8. Parecer final: **APROVADO, APROVADO COM RESSALVAS ou REPROVADO**.
>
> Não marque testes como aprovados sem executá-los. Diferencie verificações estáticas de testes efetivamente executados.

## 8. Próximas etapas do projeto

| Etapa | Desenvolvimento | Status |
|---|---|---|
| 1 | Proteção da API e isolamento de usuários | Em validação |
| 2 | Segurança dos tokens e prevenção contra roubo | Pendente |
| 3 | Validação dos dados recebidos pela API | Pendente |
| 4 | Documentação e testes criptográficos | Pendente |
| 5 | Migrations do Cloudflare D1 | Pendente |

**Observação:** Este documento é um checklist de execução, não um relatório de testes já realizados.
