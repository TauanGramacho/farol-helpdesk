# Regras do atendimento

## Perfis

| Perfil | O que faz |
|---|---|
| Solicitante | Pessoa do cliente. Abre chamados, conversa com a equipe, põe colegas do mesmo cliente em cópia, confirma a solução, avalia e reabre. Vê só os chamados dele e os que acompanha em cópia. Não vê urgência detectada, prioridade nem anotações internas. |
| Atendente | Equipe interna. Vê a fila de todos os clientes, responde, muda status, prioridade, responsável, classificação e marca duplicados. Pode abrir chamado em nome de um solicitante. |
| Gestor | Tudo do atendente, mais indicadores, exportação em planilha, base de conhecimento, respostas rápidas, mensagens automáticas e prazos do ciclo. |
| Administrador | Tudo do gestor, mais clientes, usuários, equipes, categorias, prazos de atendimento (SLA), horário útil, feriados, distribuição, auditoria e segurança. |

As permissões ficam em `packages/shared/src/perfis.ts`.

## Ciclo do chamado

| Status | Pode ir para |
|---|---|
| Aberto | Em triagem, Em atendimento, Aguardando solicitante, Aguardando terceiro, Resolvido |
| Em triagem | Em atendimento, Aguardando solicitante, Aguardando terceiro, Resolvido |
| Em atendimento | Aguardando solicitante, Aguardando terceiro, Resolvido |
| Aguardando solicitante | Em atendimento, Aguardando terceiro, Resolvido |
| Aguardando terceiro | Em atendimento, Aguardando solicitante, Resolvido |
| Resolvido | Em atendimento, Encerrado |
| Encerrado | Em atendimento (reabertura) |

- A primeira resposta da equipe a um chamado Aberto ou Em triagem leva para Em atendimento e marca o primeiro atendimento.
- Resposta do solicitante a um chamado Aguardando solicitante ou Resolvido volta para Em atendimento.
- O solicitante confirma a solução (Resolvido → Encerrado) ou reabre um encerrado com um motivo.
- Arquivado não pode ser alterado, respondido, reaberto nem avaliado.
- O número é curto e por cliente: sigla do cliente e sequência (`PM-001`).

## Urgência, prioridade e classificação

- O solicitante informa a urgência (ou não informa). O sistema detecta outra pelas palavras do texto.
- A prioridade é a média das duas, arredondada para cima. Se a detectada for Crítica, a prioridade é pelo menos Alta.
- Tipo, categoria e subcategoria são completados pelas regras quando o solicitante não escolhe.
- Com `GROQ_API_KEY` no `.env`, um workflow do DBOS refaz a detecção e a classificação por IA em segundo plano, sem passar por cima do que a equipe já ajustou.
- As regras ficam em `packages/shared/src/chamados.ts` e a IA em `apps/api/src/ia.ts`.

## Prazos de atendimento (SLA)

- Cada regra tem cliente, projeto e prioridade. A mais específica vence: cliente e projeto, depois só cliente, depois a geral.
- Primeiro atendimento e resolução em minutos. A resolução pode ficar sem prazo.
- Contagem em horário útil (expediente, dias da semana e feriados, no horário de Brasília) ou em horas corridas.
- Com 80% do prazo usado, o chamado fica "perto do limite". Ao estourar, gestores e o responsável recebem aviso no sistema e por e-mail.

## Distribuição

1. As regras da Gestão valem primeiro, na ordem (cliente e prioridade → pessoa).
2. Sem regra, com a distribuição automática ligada, vai para o atendente ativo da equipe da categoria com menos chamados em aberto, respeitando os clientes que ele atende.
3. Se ninguém da equipe puder, vale qualquer atendente que atenda o cliente.

## Rotina automática

Um workflow agendado do DBOS roda a cada minuto (`apps/api/src/tarefas/chamados.ts`):

| O quê | Quando |
|---|---|
| Mensagem de abertura no chat | Minutos configurados sem resposta da equipe |
| Lembrete de confirmação (chat e e-mail) | Dias configurados antes do encerramento |
| Encerramento automático e pedido de avaliação | 15 dias resolvido sem resposta |
| Fim do prazo para avaliar | 7 dias depois de encerrado |
| Arquivamento | 30 dias depois de encerrado |
| Avisos de prazo | Ao chegar perto do limite e ao estourar |

Os dias e os textos mudam na Gestão. Nos textos, `{nome}`, `{numero}` e `{assunto}` viram o primeiro nome do solicitante, o número e o assunto.

## Anexos

- Até 10 arquivos por mensagem e 100 MB no total. Imagem, PDF, texto, planilha, documento, apresentação e vídeo, com conferência da assinatura do arquivo.
- Print colado com Ctrl+V vira anexo.
- Ficam em `dados/arquivos/anexos/<chamado>` e só são entregues para quem pode ver o chamado.

## Dados

| Chave no immudb | Conteúdo |
|---|---|
| `helpdesk/chamado/<id>` | Chamado com histórico, anexos e avaliação |
| `helpdesk/sequencia/<cliente>` | Último número usado pelo cliente |
| `helpdesk/config/<nome>` | Equipes, categorias, SLA, horário, distribuição, mensagens e prazos |
| `helpdesk/artigo/<id>` | Base de conhecimento, global ou de um cliente |
| `helpdesk/resposta/<id>` | Respostas rápidas da equipe |
| `helpdesk/notificacao/<pessoa>/<quando>/<id>` | Notificações no sistema |

Toda mudança feita por pessoa entra na auditoria, que pode ser buscada por texto.
