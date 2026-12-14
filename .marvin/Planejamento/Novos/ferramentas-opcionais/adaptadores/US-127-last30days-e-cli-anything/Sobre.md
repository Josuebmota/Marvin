---
tipo: us
estado: concluida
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
| 1 ler as fontes e datar | scout | Haiku · baixo | recuperação delimitada | feito |
| 2 escrever as duas linhas | sessão principal | Sonnet · baixo | texto curto | feito |
| 3 conferir 600 caracteres e reabertura | po | Sonnet · baixo | aceite de documento | feito |

## Skills
Nenhuma por enquanto.

## Impacto

<!-- gerado por `marvin --us` a partir do grafo; regerado a cada run — não edite à mão -->

Toca 1 nó(s) de código em 0 comunidade(s).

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
- [US-113 — o `watch` (analisar vídeo) como ferramenta opcional do Marvin](../US-113-watch-como-ferramenta-opcional/Sobre.md) — 1 nó(s) em comum
- [US-114 — O Marvin sugere o Understand-Anything (oferta sob demanda)](../US-114-understand-anything-opcional/Sobre.md) — 1 nó(s) em comum
- [US-116a — RTK, Context Mode e Headroom: registro, leitura e teto do ganho](../US-116a-registro-e-leitura-rtk-context-mode-headroom/Sobre.md) — 1 nó(s) em comum
- [US-117 — pen.dev como ferramenta opcional de design](../US-117-pen-dev-design-opcional/Sobre.md) — 1 nó(s) em comum
- [US-123 — Magnitude (inferência local de modelos abertos) como alternativa ao FreeLLMAPI](../US-123-magnitude-inferencia-local/Sobre.md) — 1 nó(s) em comum
- [US-25 — avaliar Superpowers e Claude Octopus contra o fluxo do Marvin](../US-25-avaliar-superpowers-e-octopus/Sobre.md) — 1 nó(s) em comum
- [US-48 — Superpowers e ECC como ferramentas de execução da equipe](../US-48-superpowers-e-ecc/Sobre.md) — 1 nó(s) em comum
- [US-68 — ponytail ligado e medido](../US-68-ponytail-medido/Sobre.md) — 1 nó(s) em comum
- [US-93 — ponytail: segundo par medido](../US-93-ponytail-segundo-par/Sobre.md) — 1 nó(s) em comum
- [US-50 — o Marvin instala as ferramentas por projeto](../../curadoria/US-50-marvin-plugin-e-curador/Sobre.md) — 1 nó(s) em comum

## Rumo
- **14/12/2026** — anotada a pedido do dono ("Sim, anota e commita"), da pesquisa dos 4 reels.
- **14/12/2026** — refinada só para o registro, por decisão do dono. Divergência no crivo: o `tl` a dava como pronta para registro; o `po` a mantinha anotada enquanto a ❓ 1 não fosse respondida.
- **14/12/2026** — registrada: as duas entram `usa: não`, não medidas. Nada instalado nem rodado.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
Linhas `last30days` e `cli-anything` no [ferramentas.md](../../../../../ferramentas.md). Fontes lidas em 14/12 via `gh api` pelo `scout` (README, docs/setup, licença, dados do repositório); o que a fonte não diz está como "não conferido". Aceite conferido pelo `po`, com ajustes aplicados.
