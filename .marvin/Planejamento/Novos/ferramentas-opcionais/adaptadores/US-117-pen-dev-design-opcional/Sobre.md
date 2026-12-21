---
tipo: us
estado: concluida
pai: ../Sobre.md
name: US-117-pen-dev-design-opcional
description: "pen.dev (editor de design vetorial local-first, MCP e CLI) oferecido como ferramenta opcional de design, ao lado do Impeccable: sem instalar, `usa: não` até um par medido."
---
# US-117 — pen.dev como ferramenta opcional de design

**Por quê:** o dono (09/12/2026) quer o pen.dev (antes pencil.dev) **como opção**, nunca obrigatório, principalmente em design, para tirar a "cara de IA" junto com o Impeccable. Papéis diferentes: o pen.dev é a **tela de desenho** (arquivos `.pen`, app desktop ou extensão de IDE, CLI headless, e um cliente MCP externo se conecta ao app aberto; plano Free com MCP ilimitado e 5 dias/mês de agente hospedado, Pro US$ 16/usuário/mês; fonte: docs.pen.dev e /pricing, lidos em 09/12/2026, **só a página inicial, instalação e AI Integration; CLI e formato `.pen` não abriram**). O que dá gosto e crítica é o Impeccable (`critique`/`audit`), hoje `usa: não` depois do empate da [US-104](../US-104-impeccable-opcional/Sobre.md). Nada está medido para o pen.dev.

**Pronto quando:**
1. **Antes de escrever:** ler em docs.pen.dev a CLI, o formato `.pen` e como o MCP é exposto, e anotar na US o nome do binário/pasta que a detecção usaria. Sem isso a detecção não entra (invariante 3: confiança baixa sai com aviso, e adaptador que não carrega falha em silêncio).
2. Linha `pen.dev` no `.marvin/ferramentas.md` (`usa: não`, alcance, custo, **plano pago a partir do Pro** e o que falta medir), no molde da linha `impeccable`, ≤ 600 caracteres.
3. Entrada no `OPTIONAL_TOOLS` do `marvin.mjs`: detecta presença, pergunta uma vez (com TTY) e grava a resposta; **não instala nada**, não escreve configuração do pen.dev nem MCP no disco do usuário. Idempotente (`existsSync`).
4. `node teste.mjs` cobre a detecção (presente/ausente simulado) e a segunda execução sem duplicar; `usa: sim` **só** numa US de par, separada.

**Não entra:** instalar o app ou a CLI; registrar o MCP no template do projeto; qualquer linha mandando um agente usá-lo; `usa: sim` sem par medido; clonar site de terceiro (o método de referência é da [US-115](../US-115-layout-por-referencia-visual/Sobre.md)).

## Perguntas
- ❓ 1. **Divergência `tl` × `po`:** o `tl` põe a oferta no `OPTIONAL_TOOLS` (entrega tudo em 1 chat, mesma ilha da [US-114](../US-114-understand-anything-opcional/Sobre.md)); o `po` quer só a linha no `ferramentas.md` com `usa: não`, **sem detecção**, e o par dentro da US-115. Desta refinada saiu a versão do `tl` porque você pediu "como opção"; se preferir só o registro, o item 3 sai.
- ❓ 2. Existe um projeto seu com front real para o par (pen.dev + Impeccable `critique` contra nenhum dos dois)? Sem ele, `usa` fica `não` e o par nunca roda. O Parci já tem Impeccable instalado (US-104).
- ❓ 3. O pen.dev é pago acima do Free: aceita medir no plano Free (5 dias/mês) ou o par exige o Pro?

## Fluxos ligados
[delegacao](../../../../../Contexto/Fluxos/delegacao.md). O fluxo de design continua na [US-115](../US-115-layout-por-referencia-visual/Sobre.md) (método referência → seções → tokens).

## Código tocado
- `marvin.mjs` — `OPTIONAL_TOOLS` (L2746; ligado às US-48, 71 e 114 pelo grafo)
- `.marvin/ferramentas.md` — linha nova

## Time
Grafo (09/12/2026, fresco): `OPTIONAL_TOOLS` sem dependente; `explain` liga às US-48, 71 e 114. Dividir a ilha com a US-114: uma por vez. Sem `tl` na execução: não toca invariante nem `UPDATES`, e a oferta só grava a resposta; se o item 3 mexer em template gerado, entra `UPDATES` e o `tl` lê o diff.

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| 1 ler docs.pen.dev (CLI, `.pen`, MCP) e responder o item 1 | sessão principal | Sonnet · médio | exige rede, que o `scout` não tem; o julgamento é notar o que a doc não diz, então não desce a Haiku | pendente |
| 2 linha no `ferramentas.md` e entrada no `OPTIONAL_TOOLS` | dev-back | Sonnet · médio | molde pronto (`impeccable`, US-106), mudança mecânica em array | pendente |
| 3 teste de detecção e idempotência | dev-back | Sonnet · baixo | caso simples, no molde dos testes de oferta existentes | pendente |
| conferir | qa | Sonnet · baixo | linha ≤ 600 caracteres, nenhum caminho pessoal, `usa: não` gravado, segunda execução sem duplicar | pendente |

## Skills
Nenhuma. Candidata só se o par rodar: `impeccable` (já oferecido).

## Impacto

<!-- gerado por `marvin --us` a partir do grafo; regerado a cada run — não edite à mão -->

Toca 2 nó(s) de código em 1 comunidade(s).

Nada depende do que ela toca — folha do grafo.

**Outras US no mesmo código** — combine antes, não no merge:
- [US-84 — quebrar o `delegacao.md` e ligar os órfãos](../../../../Manutencao/publicacao/contexto-fixo/US-84-quebrar-delegacao-e-ligar-orfaos/Sobre.md) — 1 nó(s) em comum
- [US-104 — Impeccable como ferramenta opcional](../US-104-impeccable-opcional/Sobre.md) — 1 nó(s) em comum
- [US-105 — Motion para sites](../US-105-motion-para-sites/Sobre.md) — 1 nó(s) em comum
- [US-106 — O Marvin oferece o Impeccable (entrada no `OPTIONAL_TOOLS`)](../US-106-impeccable-oferta-no-optional-tools/Sobre.md) — 1 nó(s) em comum
- [US-107a — ler a fonte e medir o custo fixo da Serena](../US-107a-ler-fonte-e-custo-fixo-da-serena/Sobre.md) — 1 nó(s) em comum
- [US-107b — o par com e sem a Serena](../US-107b-par-com-e-sem-serena/Sobre.md) — 1 nó(s) em comum
- [US-108 — FreeLLMAPI: subir o gateway e ler os termos de cada provedor](../US-108-freellmapi-gateway-e-termos/Sobre.md) — 1 nó(s) em comum
- [US-110 — FreeLLMAPI via MCP: o par com e sem](../US-110-freellmapi-mcp-par-medido/Sobre.md) — 1 nó(s) em comum
- [US-114 — O Marvin sugere o Understand-Anything (oferta sob demanda)](../US-114-understand-anything-opcional/Sobre.md) — 2 nó(s) em comum
- [US-116a — RTK, Context Mode e Headroom: registro, leitura e teto do ganho](../US-116a-registro-e-leitura-rtk-context-mode-headroom/Sobre.md) — 1 nó(s) em comum
- [US-25 — avaliar Superpowers e Claude Octopus contra o fluxo do Marvin](../US-25-avaliar-superpowers-e-octopus/Sobre.md) — 1 nó(s) em comum
- [US-48 — Superpowers e ECC como ferramentas de execução da equipe](../US-48-superpowers-e-ecc/Sobre.md) — 2 nó(s) em comum
- [US-68 — ponytail ligado e medido](../US-68-ponytail-medido/Sobre.md) — 1 nó(s) em comum
- [US-93 — ponytail: segundo par medido](../US-93-ponytail-segundo-par/Sobre.md) — 1 nó(s) em comum
- [US-50 — o Marvin instala as ferramentas por projeto](../../curadoria/US-50-marvin-plugin-e-curador/Sobre.md) — 1 nó(s) em comum
- [US-71 — o ponytail sai do obrigatório](../../curadoria/US-71-ponytail-sai-do-obrigatorio/Sobre.md) — 1 nó(s) em comum

## Rumo
- **09/12/2026** — anotada e refinada na mesma sessão a pedido do dono ("pacote de atuação opcional, principalmente em design, para tirar a cara de IA com o Impeccable"). Crivo `tl` + `po` em paralelo; divergência na ❓ 1. Ordem: depois da US-114 (mesma ilha). Um par de direção visual, o da US-115, só vem depois desta.

- **21/12/2026** — o dono decidiu a ❓1: **só o registro** (a versão do `po`). Caem os itens 3 e 4 do *Pronto quando* (detecção, oferta e teste) e o `marvin.mjs` não muda. Item 1, lido em docs.pen.dev e pen.dev/pricing em 21/12/2026 (por subagente, páginas não abertas aqui): CLI `@pen.dev/cli`, comando `pen` (`pen version`), sessão em `~/.pencil/session-cli.json`; extensão `highagency.pencildev`; servidor MCP `pencil`, registrado pelo app ou extensão; `.pen` baseado em JSON, com comentários aceitos. **Não documentado:** caminho do app de desktop em Windows e Linux, pasta de config e comando do servidor MCP. ❓2 e ❓3 ficam para uma US de par.

## Evidência
21/12/2026: linha `pen.dev` | não em `.marvin/ferramentas.md`, 369 caracteres (teto 600), sem caminho pessoal. Só documentação.
