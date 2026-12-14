---
tipo: us
estado: refinada
pai: ../Sobre.md
---
# US-126 — regra curta de depuração: achar a causa antes de corrigir

**Por quê:** na comparação com o Superpowers (14/12/2026), o Marvin cobre planejamento, delegação, revisão e evidência, mas **não se achou**, nos textos que ele gera, um procedimento de depuração. `systematic-debugging` já estava marcada como base de referência em [ferramentas.md](../../../../../ferramentas.md).
**Pronto quando:**
1. O bloco anexado pelo `eccAgent` ganha uma regra genérica de 1 a 2 linhas: reproduzir, achar a causa, corrigir na origem, deixar um teste.
2. A cópia ECC já existente é conferida: se não for reprocessada, o aviso da `UPDATES` diz como receber a regra (marca com `\s+`).
3. `teste.mjs` confirma que a regra é gerada, que a marca casa e que rodar duas vezes não duplica; contagem nos dois READMEs.

**Não entra:** instalar o Superpowers (medido: +31% de custo com o mesmo resultado); escrever o corpo do `dev-back` à mão pelo script.

## Perguntas
Nenhuma. A ❓ 1 foi respondida: houve retrabalho por corrigir o sintoma e não a causa.

## Fluxos ligados
[delegacao](../../../../../Contexto/Fluxos/delegacao.md). Fonte: [relatório dos reels](../../../../../Contexto/Fontes/reels-2026-12-14.md).

## Código tocado
- `marvin.mjs` — `eccAgent` (~L2791-2800) e `UPDATES` (L5437)
- `teste.mjs`; contagem nos 2 READMEs

Grafo (14/12/2026, fresco): `eccAgent` `affected` sem nós; `explain` chama `eccCost`, liga às US-96 e US-97. Grep por depura, reproduz, sintoma, causa raiz e debug: nenhuma regra equivalente.

## Time
| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| 1 implementar a regra, a marca e o teste | dev-back | Sonnet · baixo | padrão da US-96 | pendente |
| 2 rodar teste.mjs e conferir o que ele não cobre | qa | Sonnet · baixo | verificação | pendente |
| 3 ler o diff | tl | Opus · médio | UPDATES e disco de terceiros | pendente |

## Skills
Nenhuma por enquanto.

## Rumo
- **14/12/2026** — anotada a pedido do dono ("Sim, anota e commita"), da comparação com o Superpowers.
- **14/12/2026** — refinada: o dono confirmou retrabalho por corrigir sintoma. Local escolhido pelo `tl`: bloco do `eccAgent` (não a linha do glossário); limite: papel escrito à mão não recebe a regra.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
