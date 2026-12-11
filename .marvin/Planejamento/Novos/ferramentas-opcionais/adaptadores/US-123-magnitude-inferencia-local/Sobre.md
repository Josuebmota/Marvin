---
tipo: us
estado: anotada
pai: ../Sobre.md
---
# US-123 — Magnitude (inferência local de modelos abertos) como alternativa ao FreeLLMAPI

**Por quê:** o dono (11/12/2026) achou que o [Magnitude](https://github.com/magnitudedev/magnitude) ajuda, depois de ver um reel de skills do Claude (o reel não o cita; ele veio de um link que o dono mandou). **Fonte lida em 11/12/2026 só no README, via `gh api`:** motor de inferência aberto (Apache-2.0; 17 mil stars; último push em 11/12/2026; não arquivado) que roda modelos abertos em GGUF na máquina do usuário, espalhando-os entre GPU, RAM e SSD; sem custo de token, "prompts, arquivos e modelos ficam na máquina"; conecta ao Claude Code, Codex, OpenCode e Cline por um clique e expõe uma API compatível com OpenAI. **Não é** a ferramenta de teste de navegador de mesmo nome. **Leitura minha, não do README:** é a alternativa local aos planos gratuitos de terceiros do FreeLLMAPI ([US-108](../US-108-freellmapi-gateway-e-termos/Sobre.md), pausada porque o ZDR do Groq está pendente), e como nada sai da máquina a questão de termos por provedor some. Confiança **baixa**, não medido.
**Pronto quando:** _(rascunho, o `/refinar` fecha)_
1. **Fonte lida e datada, além do README:** documentação de instalação e de modelos suportados, o que o instalador faz (`curl | sh` e `irm | iex`, **não rodado**), licenças dos modelos, o que o "um clique" escreve na configuração do agente (escreve em disco do usuário?). Cada fato com "conferido em <data>"; o que a fonte não diz fica "não conferido".
2. **Hardware do dono:** o modelo mínimo útil cabe na máquina dele? Medir VRAM, RAM e SSD livres e a velocidade (tokens/s) num modelo aberto de código, só depois do item 1 e com o dono instalando.
3. **Par medido** antes de qualquer `sim`: a mesma etapa de implementação com spec fechada, num modelo local via Magnitude × Haiku, mesmo esforço, `qa` e `tl` cegos ao modelo; aceite, retrabalho, tokens e minutos lado a lado; n declarado. Pode reaproveitar o par da [US-112](../../../time/roteamento/US-112-par-medido-haiku-vs-sonnet/Sobre.md). Critério numérico de reabertura na linha do `ferramentas.md`.
4. **Registro:** linha `magnitude` no `.marvin/ferramentas.md`, `usa: não`, até 600 caracteres, "confiança baixa: não medido", critério de reabertura numérico, no molde de `graft`, `serena` e `rtk`.

**Não entra:** instalar ou rodar o Magnitude por conta do Marvin (o dono instala); escrever na configuração dos agentes do dono; trocar o FreeLLMAPI ou cancelar US-108, 109 e 110 antes do resultado; tornar obrigatório; código no `marvin.mjs` (só registro até o par); os projetos 3D do reel (Teardown, Blueprint, Cutaway, Guizang Game): os repositórios deram 404 nos caminhos mostrados no vídeo, sem fonte para ler.

## Perguntas
- ❓ 1. Qual a configuração da máquina do dono (GPU e VRAM, RAM, disco livre)? Sem isso não dá para dizer se o item 2 é viável.
- ❓ 2. O Magnitude **substitui** o FreeLLMAPI (e a US-108 vira cancelada) ou **soma** (local primeiro, planos gratuitos depois)? Só o dono decide, depois do par.
**Pronto quando:** _(critério verificável)_

## Fluxos ligados
[delegacao](../../../../../Contexto/Fluxos/delegacao.md). Relacionadas: [US-108](../US-108-freellmapi-gateway-e-termos/Sobre.md), [US-109](../US-109-freellmapi-fallback-por-cota/Sobre.md), [US-110](../US-110-freellmapi-mcp-par-medido/Sobre.md), [US-112](../../../time/roteamento/US-112-par-medido-haiku-vs-sonnet/Sobre.md).

## Código tocado
_(a preencher no `/refinar`)_ Por ora só `.marvin/ferramentas.md` — linha nova, sem código no `marvin.mjs`.

## Time
_(a preencher no `/refinar`)_

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|

## Skills
Nenhuma por enquanto.

## Rumo
- **11/12/2026** — anotada a pedido do dono ("Sim, anotar"). Origem: o reel `Dgv9y5Jx6ff` (10/10 skills do Claude, visto pelo vidIQ em 11/12/2026, 10 créditos; o local e o Google falharam por falta de `yt-dlp` e login do Instagram), onde o dono sugeriu o Magnitude por um link do GitHub. Do reel, o **Unslop** (`heydamir/unslop`, redesenhar tela com cara de IA) e o **Mobile Testers** (`pierridotite/mobile-agents`) ainda não viraram US: aguardam o dono. Falta para virar `refinada`: ❓ 1 e 2, *Código tocado*, *Time*.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
