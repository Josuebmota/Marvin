---
tipo: us
estado: anotada
pai: ../Sobre.md
name: US-121-skill-so-o-necessario
description: "Issue #13: o agente entregou além do pedido e ninguém listou o excesso. Mínimo possível: uma linha 'passou do pedido' no bloco Escopo mínimo e no /fechar gerados; sem skill carregada sempre."
---
# US-121 — "só o necessário": listar o que passou do pedido (issue #13)

**Por quê:** a [issue #13](https://github.com/Josuebmota/Marvin/issues/13) relata uma sessão num projeto de cliente (.NET, sem nome aqui) em que "como fazemos o teste do caminho feliz?" virou testes de DI, `LogWarning` novo, remoção de `?` em 8 arquivos e tradução de logs; o dono teve de perguntar duas vezes para separar o necessário do resto. O Ponytail é sugestão, não regra, e não vale com convenção escrita.

**Parecer `po` + `tl` (09/12/2026):** **uma ocorrência só, em projeto de cliente.** Já existe em parte: o bloco `## Escopo mínimo` / "Não entra" nos papéis e no ECC ([US-96](../../../ferramentas-opcionais/adaptadores/US-96-ecc-agentes-com-devolucao-e-escopo/Sobre.md), `eccAgent`, L2651), e escopo + "o que NÃO entra" no `/us` (L4257). **O que falta:** só a lista "passou do pedido, com o motivo" no fechamento.

**Mínimo, se aprovado:** texto **genérico** (igual em todo projeto, invariante 4, sem exemplo .NET) em dois lugares já gerados: uma linha no bloco Escopo mínimo ("ao entregar, liste o que passou do pedido e por quê; legado só se o dono mandar") e a seção "passou do pedido" no template do `/fechar` (L4194). Marca em `UPDATES` (`\s+`) e conferir o número de verificações nos 2 READMEs. **Fora:** skill nova carregada em toda sessão (custo fixo) e a regra "1 linha pedido → entrega antes de editar".

**Pronto quando:** _(rascunho)_ o bloco gerado e o `/fechar` têm a linha; `--sync` a leva aos agentes; `teste.mjs` cobre a presença e a idempotência; `tl` lê o diff (`UPDATES`).

## Perguntas
- ❓ 1. O excesso já mordeu uma **segunda vez**, em outro projeto? Se não, fica anotada (regra do repo: só resolve o medido). Se sim, vira refinada, `dev-back` Sonnet · médio, `qa` Sonnet · baixo, `tl` Opus · baixo.
- ❓ 2. A issue vem de um projeto de cliente: concorda em eu **não** copiar o caso concreto para o texto da US nem para os templates (repo público)?

## Fluxos ligados
[delegacao](../../../../../Contexto/Fluxos/delegacao.md).

## Código tocado
_(a preencher se refinar)_ `marvin.mjs` — `eccAgent` (L2651) e o template do `/fechar` (L4194).

## Time
_(a preencher se refinar)_

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|

## Skills
Nenhuma (a issue pede uma; o parecer recomenda regra no bloco já gerado, sem skill).

## Rumo
- **09/12/2026** — anotada da issue #13; crivo `tl` + `po`: parcialmente coberta pela US-96; falta só o fechamento; espera a ❓ 1.
- **10/12/2026** — crivo `po` na triagem das anotadas: segue `anotada` (uma ocorrência, em projeto de cliente; espera a ❓ 1). Se refinar, o *Pronto quando* ganha: `--sync` duas vezes sem duplicar a linha, e a marca em `UPDATES` avisa quem já montou. Ordem: depois da US-117.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
