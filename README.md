# Farol

Sistema de chamados (Help Desk) da Codenity. Os clientes abrem chamados com urgência, anexos e colegas em cópia, e acompanham tudo por um chat. A equipe atende com fila, quadro, prioridade calculada, prazos de atendimento (SLA) em horário útil, distribuição automática e respostas rápidas. A gestão acompanha indicadores com exportação em planilha e ajusta as regras sem mexer no código.

Feito sobre a base da Codenity: login com verificação em duas etapas, perfis e permissões, convite por e-mail, auditoria de tudo, marca do cliente na tela de entrada, dados que nunca se perdem (immudb) e tarefas em segundo plano que sobrevivem a quedas (DBOS). As regras do atendimento estão em [`docs/helpdesk.md`](docs/helpdesk.md).

Feito para um agente de IA escrever código em cima: as regras estão em [`AGENTS.md`](AGENTS.md) e os passos em [`docs/receitas.md`](docs/receitas.md).

| Parte | Tecnologia |
|---|---|
| Runtime | Bun 1.4.5 |
| Front | React 19, Vite, Tailwind 4, shadcn/ui (Base UI), TanStack Query, Router e Table |
| Dados | immudb (imutável, com histórico de tudo) |
| Tarefas duráveis | DBOS + Postgres |
| Validação | Zod, compartilhado entre API e front |

## Rodar no seu computador

Precisa de: Bun 1.4.5, o executável do [immudb 1.11.2](https://github.com/codenotary/immudb/releases/tag/v1.11.2) e um Postgres (só para o DBOS).

1. Instale as dependências: `bun install`
2. Copie `.env.example` para `.env` e preencha `IMMUDB_EXE`, `DBOS_SYSTEM_DATABASE_URL`, `ADMIN_EMAIL` e `ADMIN_SENHA`. O banco do DBOS é criado sozinho se o usuário do Postgres puder criar bancos.
3. Para ver os e-mails sem mandar de verdade, use o [Mailpit](https://mailpit.axllent.org/) com `SMTP_HOST=127.0.0.1` e `SMTP_PORTA=1025`.
4. Compile o front uma vez: `bun run build`
5. Suba a API: `bun run dev` (abre em http://127.0.0.1:3400)
6. Para mexer no front com recarga automática, rode também `bun run web`, abra http://127.0.0.1:5176 e use `ORIGEM=http://127.0.0.1:5176` no `.env`
7. Para ligar a urgência por IA, preencha `GROQ_API_KEY`. Sem ela, valem só as regras do sistema.

## Comandos

| Comando | O que faz |
|---|---|
| `bun run dev` | Sobe a API (e o front compilado) recarregando ao salvar |
| `bun run web` | Front com recarga automática (Vite), usando a API da porta 3400 |
| `bun run check` | Checagem de tipos (TypeScript) |
| `bun test` | Testes. Os de ponta a ponta rodam se `IMMUDB_EXE` e `DBOS_SYSTEM_DATABASE_URL` estiverem definidos |
| `bun run build` | Compila o front em `apps/web/dist` |
| `bun run verificar` | Os três acima, em sequência |
| `bun run migrar situacao` | Mostra a versão dos dados; também `aplicar`, `desfazer` e `refazer` (com o sistema no ar) |

## Produção (Docker)

Cada push na `main` passa pelo CI (checagem, testes com immudb e Postgres de verdade, build) e publica a imagem em `ghcr.io/<organização>/farol`. Em seguida, o workflow Deploy leva a versão ao servidor por SSH e volta para a anterior se a nova falhar. Ele só roda depois de cadastrar os segredos `DEPLOY_*`. Veja [`docs/deploy.md`](docs/deploy.md).

## Documentação

- [`AGENTS.md`](AGENTS.md): regras para quem escreve código aqui (pessoas e IA)
- [`docs/helpdesk.md`](docs/helpdesk.md): perfis, ciclo do chamado, prazos, rotinas automáticas e onde fica cada regra
- [`docs/arquitetura.md`](docs/arquitetura.md): como as peças se encaixam e a segurança que já vem pronta
- [`docs/receitas.md`](docs/receitas.md): módulo novo, migração, tarefa durável, e-mail, componente
- [`docs/deploy.md`](docs/deploy.md): colocar no servidor
