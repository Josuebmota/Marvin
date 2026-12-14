---
tipo: us
estado: concluida
pai: ../Sobre.md
---
# US-123 — Magnitude (inferência local de modelos abertos) como alternativa ao FreeLLMAPI

**Por quê:** o dono (11/12/2026) achou que o [Magnitude](https://github.com/magnitudedev/magnitude) ajuda, depois de ver um reel de skills do Claude (o reel não o cita; ele veio de um link que o dono mandou). **Fonte lida em 11/12/2026 só no README, via `gh api`:** motor de inferência aberto (Apache-2.0; 17 mil stars; último push em 11/12/2026; não arquivado) que roda modelos abertos em GGUF na máquina do usuário, espalhando-os entre GPU, RAM e SSD; sem custo de token, "prompts, arquivos e modelos ficam na máquina"; conecta ao Claude Code, Codex, OpenCode e Cline por um clique e expõe uma API compatível com OpenAI. **Não é** a ferramenta de teste de navegador de mesmo nome. **Leitura minha, não do README:** é a alternativa local aos planos gratuitos de terceiros do FreeLLMAPI ([US-108](../US-108-freellmapi-gateway-e-termos/Sobre.md), pausada porque o ZDR do Groq está pendente), e como nada sai da máquina a questão de termos por provedor some. Confiança **baixa**, não medido.
**Pronto quando:**
1. Fonte lida além do README e datada: instalação, modelos, licenças, o que o instalador e o "um clique" escrevem no disco; o que a fonte não diz fica "não conferido".
2. Linha `magnitude` em `.marvin/ferramentas.md`, `usa: não`, até 600 caracteres, "confiança baixa: não medido", critério numérico de reabertura.

**Não entra:** instalar ou rodar; medir velocidade no hardware e fazer o par contra o Haiku (outra US); mexer em US-108, 109 e 110; código no `marvin.mjs`; os projetos 3D do reel.

## Perguntas
- ❓ 2. Substitui ou soma o FreeLLMAPI? Só depois de um par; não bloqueia esta US.

Hardware do dono, lido em 14/12/2026: RTX 3050 Laptop com 4 GB de VRAM, 32 GB de RAM, 213 GB livres em D: e 33 GB em C:.

## Fluxos ligados
[delegacao](../../../../../Contexto/Fluxos/delegacao.md). Relacionadas: [US-108](../US-108-freellmapi-gateway-e-termos/Sobre.md), [US-109](../US-109-freellmapi-fallback-por-cota/Sobre.md), [US-110](../US-110-freellmapi-mcp-par-medido/Sobre.md), [US-112](../../../time/roteamento/US-112-par-medido-haiku-vs-sonnet/Sobre.md).

## Código tocado
- `.marvin/ferramentas.md` — linha nova, no molde de `graft`. Nenhum código.

## Time
| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| 1 ler a fonte e datar | scout | Haiku · baixo | recuperação delimitada | feito |
| 2 escrever a linha | sessão principal | Sonnet · baixo | texto curto | feito |
| 3 conferir 600 caracteres e reabertura | po | Sonnet · baixo | aceite de documento | feito |

## Skills
Nenhuma por enquanto.

## Rumo
- **11/12/2026** — anotada a pedido do dono ("Sim, anotar"). Origem: o reel `Dgv9y5Jx6ff` (10/10 skills do Claude, visto pelo vidIQ em 11/12/2026, 10 créditos; o local e o Google falharam por falta de `yt-dlp` e login do Instagram), onde o dono sugeriu o Magnitude por um link do GitHub. Do reel, o **Unslop** (`heydamir/unslop`, redesenhar tela com cara de IA) e o **Mobile Testers** (`pierridotite/mobile-agents`) ainda não viraram US: aguardam o dono. Falta para virar `refinada`: ❓ 1 e 2, *Código tocado*, *Time*.
- **14/12/2026** — refinada só para o registro: o hardware foi lido da máquina (era a ❓ 1, que o `po` dava como bloqueio). Com 4 GB de VRAM o modelo local tende a ser pequeno ou lento: não medido.
- **14/12/2026** — registrada: `usa: não`, confiança baixa. Nada instalado nem rodado.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
Linha `magnitude` no [ferramentas.md](../../../../../ferramentas.md). Lidos em 14/12 via `gh api`, além do README: instalação da CLI, integração com Claude Code, modelos, hardware e licença. Não conferidos: conteúdo do instalador, telemetria, requisitos mínimos, licença de cada modelo. Aceite conferido pelo `po`, com ajustes aplicados.
