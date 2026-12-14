---
tipo: us
estado: concluida
pai: ../Sobre.md
name: US-115-layout-por-referencia-visual
description: "Método escrito para montar layout a partir de uma referência visual, como referência interna não validada; sem código e sem par de design."
---
# US-115 — layout a partir de uma referência visual

**Por quê:** o dono (12/11/2026) mostrou um site de referência (landing institucional longa de uma fintech) e perguntou se o Marvin daria suporte a gerar um site assim, e pediu para guardar **a abordagem de layout** como possibilidade do Marvin. Resposta da conversa: **em parte**. Existem os papéis (`dev-front` e `design`, no [Equipe.md](../../../../../Contexto/Equipe.md)), o Playwright como evidência quando há front web (`HAS_WEB_FRONT`) e o Impeccable detectado e oferecido ([US-106](../US-106-impeccable-oferta-no-optional-tools/Sobre.md)), mas `usa: não`. **Falta** o método "referência → seções → tokens → implementação → comparação", e a **direção visual nunca foi medida**: o único par do Impeccable ([US-104](../US-104-impeccable-opcional/Sobre.md)) foi de motion e deu empate; a ❓4 de lá (direção visual × acabamento) segue aberta.

**Anatomia da referência** (lida só como texto extraído por `WebFetch`, **sem CSS**: cores, fontes e animações **não verificados**; precisa de captura renderizada). Serve de exemplo do que o método tem de decompor:
- cabeçalho fixo com âncoras, seletor de idioma e dois botões; hero com selo, H1, dois CTAs, prova social e um **card de simulação interativo** (cotação, tarifa, contador de 30 s);
- faixa de cidades em ticker; "como funciona" em 3 passos numerados; produto com maquete de painel; cards por público; página de vendas em duas colunas com card de "recibo";
- preço em 3 indicadores grandes; **tabela comparativa** com a coluna da marca destacada; segurança em grade 2×2; depoimentos; **linha do tempo regulatória** com lista paginada ("01 / 12");
- diretoria, guias, FAQ em acordeão, CTA final, rodapé jurídico longo e botão flutuante de WhatsApp.
Padrões recorrentes: cards com ícone ou imagem, badges de status, numeração, blocos de aviso com fundo próprio. Nada exige backend: é landing estática com um widget.

**Pronto quando:**
1. `.marvin/Contexto/Arquitetura/layout-por-referencia.md` descreve o método (genérico, sem stack nem caminho): capturar a referência renderizada em desktop e mobile, quebrar em seções, fixar tokens, implementar seção por seção, comparar por captura, fechar com `qa`.
2. O nó se declara "referência interna, não validada" e ganha uma linha na seção Fluxos de `.marvin/Contexto/Sobre.md`.
3. Sem URL, texto, imagem ou marca da referência (repo público).

**Não entra:** par de design (Impeccable, ECC, emilkowalski/skills); clonar site de terceiro; código de landing; `ECC_PLAN`; levar o método aos projetos montados.

## Perguntas
Nenhuma para o método. ❓ 2 (projeto de campo) e ❓ 3 (URL) só valem se o par for aberto, em outra US.

## Fluxos ligados
_(a preencher no `/refinar`)_ O fluxo novo seria `layout-por-referencia.md`; hoje: [delegacao](../../../../../Contexto/Fluxos/delegacao.md).

## Código tocado
- `.marvin/Contexto/Arquitetura/layout-por-referencia.md` (novo) e `.marvin/Contexto/Sobre.md` (uma linha). Nenhum código.

Grafo (14/12/2026): sem símbolo de código.

## Time
| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| 1 escrever o método e o link | sessão principal | Sonnet · médio | um nó de referência | feito (14/12) |
| 2 conferir que é genérico e sem dado da referência | po | Sonnet · baixo | aceite de documento | feito (14/12) |

## Skills
Nenhuma por enquanto. Candidatas, só se o par rodar: `impeccable` (já oferecido), `frontend-design-direction`, `design-system`, `frontend-a11y` (catálogo do ECC, não instaladas).

## Rumo
- **12/11/2026** — anotada a pedido do dono ("US anotada"), depois da pergunta "o Marvin daria suporte a gerar um site como esse" e de ele querer guardar a abordagem de layout nas possibilidades do Marvin. Não existe um "glossário de possibilidades" no repo; o `Equipe.md` é glossário de papéis (genérico, só papéis), então a opção escolhida foi a US anotada. Falta para virar `refinada`: ❓ 1 a 3, *Código tocado* pelo grafo, *Time*.
- **10/12/2026** — crivo `tl` + `po`, segue `anotada`. `po`: pedida uma vez e a direção visual nunca foi medida; método sem medição é especulação; funde a ❓ 2 com a ❓4 da US-104 e a ❓2 da US-117 (mesmo projeto de campo, o Parci); última da fila. `tl`: o item 1 não toca código (só uma linha em `.marvin/Contexto/Sobre.md`, seção Fluxos). **Ressalva:** em `Contexto/Fluxos/` o método não chega aos projetos montados (o README gerado diz que a pasta é do produto, e o Marvin não tem front); sugestão: pôr em `Contexto/Arquitetura/` e declarar "referência interna, não validada". Levar o método aos projetos montados seria outra US (template, marca em `UPDATES`, invariante 4). Esperando as ❓ 1 a 3.
- **14/12/2026** — o dono quer que o Marvin "aprenda a ser um front melhor": [emilkowalski/skills](https://github.com/emilkowalski/skills) (MIT; `animate`, `break-ui`, `fix-layout-shift`, `mobile-native`, `pick-ui-library`, entre outras) entra como **um braço do próximo par de design** ([relatório](../../../../../Contexto/Fontes/reels-2026-12-14.md)). Aceite verificável escrito antes; comparação visual às cegas pelo dono. Instalação e custo de contexto: não conferidos.
- **14/12/2026** — refinada: o dono escolheu o método escrito antes do par. O `po` considerou método sem medição especulação (10/12) e o colocava por último na fila.

- **14/12/2026** — concluída. O nó foi escrito pelo `agy` (Gemini) a pedido do dono, no lugar da sessão principal. O método segue sem medição: o par de design é outra US.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
14/12/2026: [layout-por-referencia](../../../../../Contexto/Arquitetura/layout-por-referencia.md) e linha em `Contexto/Sobre.md`; `po` aprovou os três itens.
