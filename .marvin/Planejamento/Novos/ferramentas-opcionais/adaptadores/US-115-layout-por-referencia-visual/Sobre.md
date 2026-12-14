---
tipo: us
estado: anotada
pai: ../Sobre.md
name: US-115-layout-por-referencia-visual
description: "Anotada: o Marvin dá suporte a montar um site a partir de uma referência visual (landing longa de fintech)? Hoje há papéis, Playwright e Impeccable oferecido, mas nenhum método de referência → layout, e direção visual nunca foi medida."
---
# US-115 — layout a partir de uma referência visual

**Por quê:** o dono (12/11/2026) mostrou um site de referência (landing institucional longa de uma fintech) e perguntou se o Marvin daria suporte a gerar um site assim, e pediu para guardar **a abordagem de layout** como possibilidade do Marvin. Resposta da conversa: **em parte**. Existem os papéis (`dev-front` e `design`, no [Equipe.md](../../../../../Contexto/Equipe.md)), o Playwright como evidência quando há front web (`HAS_WEB_FRONT`) e o Impeccable detectado e oferecido ([US-106](../US-106-impeccable-oferta-no-optional-tools/Sobre.md)), mas `usa: não`. **Falta** o método "referência → seções → tokens → implementação → comparação", e a **direção visual nunca foi medida**: o único par do Impeccable ([US-104](../US-104-impeccable-opcional/Sobre.md)) foi de motion e deu empate; a ❓4 de lá (direção visual × acabamento) segue aberta.

**Anatomia da referência** (lida só como texto extraído por `WebFetch`, **sem CSS**: cores, fontes e animações **não verificados**; precisa de captura renderizada). Serve de exemplo do que o método tem de decompor:
- cabeçalho fixo com âncoras, seletor de idioma e dois botões; hero com selo, H1, dois CTAs, prova social e um **card de simulação interativo** (cotação, tarifa, contador de 30 s);
- faixa de cidades em ticker; "como funciona" em 3 passos numerados; produto com maquete de painel; cards por público; página de vendas em duas colunas com card de "recibo";
- preço em 3 indicadores grandes; **tabela comparativa** com a coluna da marca destacada; segurança em grade 2×2; depoimentos; **linha do tempo regulatória** com lista paginada ("01 / 12");
- diretoria, guias, FAQ em acordeão, CTA final, rodapé jurídico longo e botão flutuante de WhatsApp.
Padrões recorrentes: cards com ícone ou imagem, badges de status, numeração, blocos de aviso com fundo próprio. Nada exige backend: é landing estática com um widget.

**Pronto quando:** _(rascunho, o `/refinar` fecha)_
1. **Método escrito** em `Contexto/Fluxos/layout-por-referencia.md` (genérico, sem stack nem caminho, invariante 4): capturar a referência renderizada (desktop e mobile, com o Playwright, e o CSS computado só para ler tokens), quebrar em seções, fixar tokens (cor, tipo, espaçamento), implementar seção por seção (`design` para estado e acessibilidade, `dev-front` para o componente), comparar por captura a cada seção, e fechar com `qa` + Playwright.
2. **Decisão sobre medir:** o método vale sem par? Ou um **par de direção visual** (ECC `frontend-design-direction`, `design-system`, `frontend-a11y` × Impeccable `critique`/`audit`) reabre a linha `impeccable` do [ferramentas.md](../../../../../ferramentas.md) com critério numérico (custo ≤ +10%, aceite igual ou melhor)?
3. Se o par rodar: a tarefa é uma landing pequena a partir de uma referência, aceite escondido e captura por estado.

**Não entra:** clonar pixel a pixel um site de terceiro; copiar texto, imagem, marca ou o conteúdo regulatório da referência; código de landing no repo do Marvin (o `package.json` nunca terá `dependencies` nem front); mexer no `ECC_PLAN` para instalar skills de front (outra US, só depois de medir); instalar o Impeccable pelo usuário; nenhum agente ganha linha mandando usá-lo.

## Perguntas
- ❓ 1. Método sem medição primeiro (item 1) ou já o par de direção visual (itens 2 e 3)? Proposta: item 1 antes, porque custa um arquivo e o par só decide o `usa` do Impeccable.
- ❓ 2. Qual projeto seu serve de campo do par (com front e landing)? O Parci já tem landing e o Impeccable instalado ([US-104](../US-104-impeccable-opcional/Sobre.md)).
- ❓ 3. Vale registrar a URL da referência na US? **Não gravei:** o repo é público; fica com o dono.

## Fluxos ligados
_(a preencher no `/refinar`)_ O fluxo novo seria `layout-por-referencia.md`; hoje: [delegacao](../../../../../Contexto/Fluxos/delegacao.md).

## Código tocado
_(a preencher no `/refinar`)_ Se só o método (item 1): nenhum código, só um nó em `Contexto/Fluxos/`. Se virar oferta ou instalação de skill: `marvin.mjs` — `OPTIONAL_TOOLS`, `ECC_PLAN`.

## Time
_(a preencher no `/refinar`)_

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|

## Skills
Nenhuma por enquanto. Candidatas, só se o par rodar: `impeccable` (já oferecido), `frontend-design-direction`, `design-system`, `frontend-a11y` (catálogo do ECC, não instaladas).

## Rumo
- **12/11/2026** — anotada a pedido do dono ("US anotada"), depois da pergunta "o Marvin daria suporte a gerar um site como esse" e de ele querer guardar a abordagem de layout nas possibilidades do Marvin. Não existe um "glossário de possibilidades" no repo; o `Equipe.md` é glossário de papéis (genérico, só papéis), então a opção escolhida foi a US anotada. Falta para virar `refinada`: ❓ 1 a 3, *Código tocado* pelo grafo, *Time*.
- **10/12/2026** — crivo `tl` + `po`, segue `anotada`. `po`: pedida uma vez e a direção visual nunca foi medida; método sem medição é especulação; funde a ❓ 2 com a ❓4 da US-104 e a ❓2 da US-117 (mesmo projeto de campo, o Parci); última da fila. `tl`: o item 1 não toca código (só uma linha em `.marvin/Contexto/Sobre.md`, seção Fluxos). **Ressalva:** em `Contexto/Fluxos/` o método não chega aos projetos montados (o README gerado diz que a pasta é do produto, e o Marvin não tem front); sugestão: pôr em `Contexto/Arquitetura/` e declarar "referência interna, não validada". Levar o método aos projetos montados seria outra US (template, marca em `UPDATES`, invariante 4). Esperando as ❓ 1 a 3.
- **14/12/2026** — o dono quer que o Marvin "aprenda a ser um front melhor": [emilkowalski/skills](https://github.com/emilkowalski/skills) (MIT; `animate`, `break-ui`, `fix-layout-shift`, `mobile-native`, `pick-ui-library`, entre outras) entra como **um braço do próximo par de design** ([relatório](../../../../../Contexto/Fontes/reels-2026-12-14.md)). Aceite verificável escrito antes; comparação visual às cegas pelo dono. Instalação e custo de contexto: não conferidos.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
