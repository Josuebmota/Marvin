---
tipo: us
estado: refinada
pai: ../Sobre.md
---
# US-127 — last30days e CLI-Anything como ferramentas opcionais

**Por quê:** saíram do reel 3 (14/12/2026). `mvanhorn/last30days-skill` (MIT) pesquisa os últimos 30 dias em redes e fóruns; `HKUDS/CLI-Anything` (Apache-2.0) gera linha de comando para programas, para o agente usar. Lidos só o começo do README e os dados do repositório.
**Pronto quando:**
1. Fonte lida além do começo do README e datada, dos dois: o que grava no disco (o `last30days` salva pesquisas fora do projeto e pode usar login do usuário), para onde manda dados, licença e custo de contexto; o que a fonte não diz fica "não conferido".
2. Duas linhas em `.marvin/ferramentas.md` (`last30days` e `cli-anything`), `usa: não`, até 600 caracteres cada, "não medido", com critério numérico de reabertura que exige par medido.

**Não entra:** instalar ou rodar qualquer um dos dois; o par medido (outra US); código no `marvin.mjs`.

## Perguntas
- ❓ 1. Qual dos dois se usaria de fato primeiro? Só decide qual par medir depois; não bloqueia o registro.

## Fluxos ligados
[delegacao](../../../../../Contexto/Fluxos/delegacao.md). Fonte: [relatório dos reels](../../../../../Contexto/Fontes/reels-2026-12-14.md).

## Código tocado
- `.marvin/ferramentas.md`: duas linhas novas, no molde de `graft`. Nenhum código (grafo: sem nó, só markdown).

## Time
| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| 1 ler as fontes e datar | scout | Haiku · baixo | recuperação delimitada | pendente |
| 2 escrever as duas linhas | sessão principal | Sonnet · baixo | texto curto | pendente |
| 3 conferir 600 caracteres e reabertura | po | Sonnet · baixo | aceite de documento | pendente |

## Skills
Nenhuma por enquanto.

## Rumo
- **14/12/2026** — anotada a pedido do dono ("Sim, anota e commita"), da pesquisa dos 4 reels.
- **14/12/2026** — refinada só para o registro, por decisão do dono. Divergência no crivo: o `tl` a dava como pronta para registro; o `po` a mantinha anotada enquanto a ❓ 1 não fosse respondida.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
