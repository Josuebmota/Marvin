---
tipo: us
estado: anotada
pai: ../Sobre.md
---
# US-113 — o `watch` (analisar vídeo) como ferramenta opcional do Marvin

**Por quê:** o dono (09/11/2026) usa o plugin `watch` (claude-video 0.3.2) para analisar vídeos e reels, e quer a cadeia de motores escrita onde qualquer projeto montado pelo Marvin a herde, em vez de só no `~/.claude/CLAUDE.md` dele. Hoje nada disso existe no Marvin. Capacidade, não ferramenta de custo: não pede par medido, só detecção e oferta, no molde do Impeccable ([US-106](../US-106-impeccable-oferta-no-optional-tools/Sobre.md)).
**Pronto quando:** _(rascunho, o `/refinar` fecha)_
1. Linha `watch` no `.marvin/ferramentas.md`: `usa`, alcance (o que o motor local e o Gemini conseguem ver), e a **ordem dos motores como linha editável por projeto**, condicional ("local; se falhar, Google; se falhar, vidIQ, **quando existirem**"; o vidIQ e a chave do Gemini não podem ser presumidos em quem instalar o Marvin).
2. Detecção no `OPTIONAL_TOOLS` do `marvin.mjs` (plugin presente ou não) e um parágrafo curto no `AGENTS.md` gerado: "para analisar vídeo use o `watch`; a ordem está no `ferramentas.md`". Entrada em `UPDATES` (desde a versão que sair).
3. `node teste.mjs` cobre a detecção (PATH ou plugin simulado) e a idempotência; `tl` lê o diff.

**Não entra:** o Marvin escrever em `~/.config/watch/.env`, chave de API ou configuração da máquina do usuário (é escrever no disco de alguém, e a ordem pessoal do dono fica no `~/.claude/CLAUDE.md` dele); tornar obrigatório; instalar o plugin ou o WhisperX (download de 1,5 GB, é decisão do usuário); o vidIQ como dependência; avaliar o projeto "Colibri" do reel (descartado pelo dono, 09/11/2026: o modelo ocupa 370 GB de disco).

## Perguntas
- ❓ 1. O vidIQ entra no registro genérico ou fica só na sua preferência pessoal? Proposta do refino anterior: só pessoal, porque depende da conta de cada um.

## Fluxos ligados
_(a preencher no `/refinar`)_ Hoje: [delegacao](../../../../../Contexto/Fluxos/delegacao.md).

## Código tocado
_(a preencher no `/refinar`)_ Candidatos: `marvin.mjs` — `OPTIONAL_TOOLS`; `.marvin/ferramentas.md`.

## Time
_(a preencher no `/refinar`)_

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|

## Skills
Nenhuma por enquanto.

## Rumo
- **09/11/2026** — anotada a pedido do dono ("ss", depois de eu propor a divisão: o registro genérico no Marvin, a ordem pessoal no CLAUDE.md global). Origem: conversa sobre o reel analisado com o motor local depois de três 503 do Gemini; o dono definiu a ordem local → Google → vidIQ e `WATCH_ENGINE="local"` já foi ligado no `.env` dele. Falta para virar `refinada`: *Código tocado* (símbolos do `OPTIONAL_TOOLS` pelo grafo), *Time*, ❓ 1.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
