---
tipo: us
estado: concluida
pai: ../Sobre.md
name: US-121-skill-so-o-necessario
description: "Issue #13: o agente entrega além do pedido e ninguém lista o excesso (repetiu-se). Uma linha no bloco Escopo mínimo e no /fechar gerados; sem skill carregada sempre."
---
# US-121 — "só o necessário": listar o que passou do pedido (issue #13)

**Por quê:** a [issue #13](https://github.com/Josuebmota/Marvin/issues/13) relata uma sessão num projeto de cliente (.NET, sem nome aqui) em que "como fazemos o teste do caminho feliz?" virou testes de DI, `LogWarning` novo, remoção de `?` em 8 arquivos e tradução de logs; o dono teve de perguntar duas vezes para separar o necessário do resto. O Ponytail é sugestão, não regra, e não vale com convenção escrita.

**Parecer `po` + `tl` (09/12/2026):** **uma ocorrência só, em projeto de cliente.** Já existe em parte: o bloco `## Escopo mínimo` / "Não entra" nos papéis e no ECC ([US-96](../../../ferramentas-opcionais/adaptadores/US-96-ecc-agentes-com-devolucao-e-escopo/Sobre.md), `eccAgent`, L2651), e escopo + "o que NÃO entra" no `/us` (L4257). **O que falta:** só a lista "passou do pedido, com o motivo" no fechamento.

**Mínimo, se aprovado:** texto **genérico** (igual em todo projeto, invariante 4, sem exemplo .NET) em dois lugares já gerados: uma linha no bloco Escopo mínimo ("ao entregar, liste o que passou do pedido e por quê; legado só se o dono mandar") e a seção "passou do pedido" no template do `/fechar` (L4194). Marca em `UPDATES` (`\s+`) e conferir o número de verificações nos 2 READMEs. **Fora:** skill nova carregada em toda sessão (custo fixo) e a regra "1 linha pedido → entrega antes de editar".

**Pronto quando:**
1. O bloco `## Escopo mínimo` que o `eccAgent` anexa tem uma linha genérica: ao entregar, listar o que passou do pedido e por quê.
2. O template do `/fechar` tem a seção "passou do pedido", com o motivo.
3. Marca em `UPDATES` (`desde` = próxima versão, regex com `\s+`) avisa quem já montou; `/fechar` recebe a seção com `--regenerar`, a cópia ECC antiga recebe o aviso com a linha a colar (não existe `--sync`), e rodar duas vezes não duplica.
4. `teste.mjs` cobre presença e idempotência; número de verificações atualizado nos dois READMEs; `tl` lê o diff.

**Não entra:** skill nova carregada em toda sessão; a regra "1 linha pedido → entrega antes de editar"; o caso concreto do projeto de cliente (repo público).

## Perguntas
Nenhuma. A ❓ 1 foi respondida (o excesso repetiu-se); a ❓ 2 segue a regra do repo: o caso de cliente não é copiado.

## Fluxos ligados
[delegacao](../../../../../Contexto/Fluxos/delegacao.md).

## Código tocado
- `marvin.mjs` — `eccAgent` (bloco `## Escopo mínimo`, ~L2795), template do `/fechar` (~L4335) e `UPDATES` (L5437)
- `teste.mjs`; contagem nos 2 READMEs

Grafo (14/12/2026, fresco): `eccAgent` `affected` sem nós; `explain` mostra que chama `eccCost` e liga às US-96 e US-97. Template do `/fechar`: sem nó (texto, localizado por Grep).

## Time
| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| 1 texto das linhas, marca e teste | dev-back | Sonnet · médio | molde da US-96 | feito (14/12) |
| 2 rodar teste.mjs e conferir em arena | qa | Sonnet · baixo | verificação | feito (14/12) |
| 3 ler o diff | tl | Opus · baixo | toca UPDATES e template gerado | feito (14/12) |

## Skills
Nenhuma (a issue pede uma; o parecer recomenda regra no bloco já gerado, sem skill).

## Rumo
- **09/12/2026** — anotada da issue #13; crivo `tl` + `po`: parcialmente coberta pela US-96; falta só o fechamento; espera a ❓ 1.
- **10/12/2026** — crivo `po` na triagem das anotadas: segue `anotada` (uma ocorrência, em projeto de cliente; espera a ❓ 1). Se refinar, o *Pronto quando* ganha: `--sync` duas vezes sem duplicar a linha, e a marca em `UPDATES` avisa quem já montou. Ordem: depois da US-117.
- **14/12/2026** — refinada: o dono confirmou que o excesso se repetiu (❓ 1). Fazer em sequência com a US-126 (mesmo bloco).

- **14/12/2026** — concluída. Implementação delegada ao `agy` (Gemini) a pedido do dono, no lugar do `dev-back` do *Time*. O `tl` reprovou a primeira versão: o aviso mandava apagar a cópia ECC, o que perderia edição de quem a ajustou; agora traz a linha a colar. O *Pronto quando* 3 citava `--sync`, que não existe: corrigido.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
14/12/2026: `node teste.mjs` 761 passaram. `qa`: arena com cópia ECC antiga, `--dry-run` não escreve e segunda rodada não muda a árvore. `tl`: aprovado após a correção do aviso.
