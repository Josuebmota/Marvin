---
tipo: us
estado: cancelada
pai: ../Sobre.md
---
# US-140-devolucao-curta-do-subagente

**Por quê:** os agentes têm o bloco "Devolução" só para o caso de **parar** ("etapa mais difícil que o Time previu", [US-96](../../../ferramentas-opcionais/adaptadores/US-96-ecc-agentes-com-devolucao-e-escopo/Sobre.md)). Quando a etapa **termina**, não há formato: o subagente devolve o relato que quiser, e o coordenador paga esse texto em toda requisição seguinte da sessão. Isolar o contexto só rende se o que volta for curto e checável.
**Pronto quando:** _(a refinar)_ proposta: um bloco único nos agentes que executam, com no máximo ~5 linhas: o que mudou (`git diff --stat`), o check rodado e o resultado, o que **não** foi feito, e o que ficou sem prova; o `qa` e o `tl` continuam lendo o diff, não o relato.
**Não entra:** impor formato a agente que o projeto escreveu à mão (invariante 4); medir custo (é a US-29).
**Origem:** conversa de 19/12/2026. Ainda não conferi quanto relato longo custou numa sessão real: antes de refinar, medir em 2–3 US recentes.

## Fluxos ligados
_(link para ../../../../../Contexto/Fluxos/<fluxo>.md — fluxo sem nota ganha uma agora)_

## Código tocado
_(crase com o caminho a partir da raiz, e a função depois de um traço — é o que liga a US ao grafo)_

## Time
_(uma linha por etapa. Papéis: base tl · po · dev-front · dev-back · qa · scout; mais design/dba/sec/infra se a atividade pede, e o que ela não usa não entra. Modelo: a partida está no Equipe.md, o degrau mais barato que serve; subir exige motivo. Quem decide, tl/po, não é quem executa. Papel = agente do `.claude/agents`, com a skill da etapa depois do `·` quando houver. Etapa sem modelo trava a execução.)_

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|

## Skills
_(procedimento que vai repetir — proposta aqui, SKILL.md na segunda vez)_

## Rumo
- **19/12/2026** — aberta.

- **21/12/2026** — crivo `tl`+`po`: fica anotada. Antes de refinar, medir o tamanho do relato em 2–3 sessões reais. Se der número: estender o "Ao entregar" do "Escopo mínimo" (cópia do ECC, README dos agentes e agentes daqui), com marca em `UPDATES`; toca o invariante 4, então o dono confirma e o `AGENTS.md` muda junto.
- **23/12/2026** — **cancelada por fusão**, com o sim do Josué: o que o agente recebe e o que ele devolve viram uma US só, a [US-154](../US-154-pacote-de-contexto-por-atividade/Sobre.md), que herda este texto.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
