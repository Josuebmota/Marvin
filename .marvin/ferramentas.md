---
name: ferramentas
description: Ferramentas opcionais que ESTE projeto usa — e o que cada uma alcança
tags: [referencia]
marvin_montado: "< 2.2.0"
marvin: 3.6.0
---
# Ferramentas opcionais

Registro de "este projeto usa X". O `marvin` detecta e escreve aqui (graphify no PATH
entra como `sim`, sem perguntar; as demais perguntam uma vez); para
mudar, edite a coluna **usa** ou rode `marvin --use=<ferramenta>`. **Alcance** diz
quem consegue ler o que a ferramenta produz — nem tudo é de todo agente.

**Versionar o derivado:** por padrão o grafo (`graphify-out/`) e a página de status
(`.marvin/.status/`) vão para o `.gitignore`. Para versioná-los, rode
`marvin --track=grafo,status` (ou `--untrack=` para voltar): a escolha fica na linha
`versiona:` do cabeçalho deste arquivo e o `marvin` passa a ler dela. Linha que já está no
`.gitignore` o `marvin` avisa, nunca remove.

**Obrigatórias (custo):** graphify e ecc entram como `sim` e o `marvin` instala o
que faltar na máquina, sem flag. Um `não` escrito aqui é respeitado, mas o `marvin` avisa que o
padrão é obrigatório.

| ferramenta | usa | alcance | data |
|---|---|---|---|
| graphify | sim | saída JSON/markdown em graphify-out/ — qualquer agente lê; só o hook é do Claude, e não é usado. **Neste repo, obrigatório na triagem desde 2026-10-08.** Instalação à parte (`uv tool install graphifyy`), não é npm. Ausente na sessão em nuvem: aí a triagem registra "grafo ausente" | 2026-09-15 |
| ponytail | não | **Medido em 2 pares (US-68 e [US-93](Planejamento/Novos/ferramentas-opcionais/adaptadores/US-93-ponytail-segundo-par/Sobre.md)); o dono aceitou o `não` em 31/10/2026:** custo +22% e −9% (soma +8%, empate técnico), diff menor 2 de 2, aceite igual ou pior 2 de 2 (borda cortada). A atitude de escopo mínimo virou regra escrita (`Equipe.md` e os papéis). Escada de simplicidade para quem IMPLEMENTA — plugin com hooks no Claude Code/Codex/Copilot CLI (install próprio em cada um; aqui só o do Claude é detectado). **Medido na [US-68](Planejamento/Novos/ferramentas-opcionais/adaptadores/US-68-ponytail-medido/Sobre.md) (n=1, Sonnet · médio):** $1,090 com × $0,896 sem (+22%), testes verdes nos dois. Mesmo resultado, gastando mais. Detalhe: nota abaixo. Reabre com um par que mostre ganho | 2026-10-23 |
| ecc | sim | **Fonte do time (US-60/69):** **ECC sob demanda (US-136, 15/12/2026, padrão):** a instalação não copia nada; `marvin --ecc` lista o que o projeto usa e `marvin --ecc <id>` copia um agente ou skill (67 agentes no marketplace, MIT) com `model`/`effort` pela matriz; a linha `ecc modo: tudo` abaixo da tabela volta a copiar por stack; `ecc fora:` abaixo da tabela exclui id. Fora disso: skills/comandos/agentes de execução (US-48, só escopo de projeto). Ganho medido: nenhum — mesma tarefa no Sonnet, $0,214 sem × $0,213 com. Detalhe: nota abaixo. Reabre com um par que mostre ganho | 2026-10-15 |
| superpowers | não | **Catálogo de referência, não instalação:** 3 das 15 skills (MIT) servem de base: `verification-before-completion` (o `qa`), `systematic-debugging` (defeito), `writing-skills` (skill na 2ª execução). As outras repetem `/refinar`/`/us` ou encarecem. Mesma tarefa no Sonnet: **$0,280 e 8 turnos** com ele × $0,214 e 4 sem (+31%), testes verdes nos dois: mesmo resultado, gastando mais. Medição e custo fixo: nota abaixo da tabela. Reabre com um par que mostre ganho | 2026-10-15 |
| graft | não | **Relato do fornecedor, não medição:** mapa do código consultado em toda busca do agente (reel de 21/10: −42% tokens, −46% chamadas, −60% tempo, sem tarefa nem modelo de comparação). Forma de carregar não confirmada. É a pergunta da [US-43](Planejamento/Manutencao/ferramentas-opcionais/adaptadores/US-43-grafo-rota-de-busca/Sobre.md) (cancelada 15/10). Reabre a US-43 com caso real ou par medido | 2026-10-21 |
| impeccable | não | **Medido em 1 par ([US-104](Planejamento/Novos/ferramentas-opcionais/adaptadores/US-104-impeccable-opcional/Sobre.md)); o dono manteve `não` em 04/11/2026:** kit de design e front (24 comandos). Mesma tarefa de motion no Parci (Sonnet · médio): aceite 7/7 nos dois, tokens 120,5k × 122,9k com o ECC `motion-*` (−2%), diff maior. Empate, sem ganho. Custo fixo: ~0,3k tk por sessão (`/context`). Não testou direção visual (`critique`, `audit`). O Marvin só detecta e oferece (US-106); *live*/*Apply* fora. Reabre com um par de acabamento/direção visual | 2026-11-04 |
| serena | não | **1 par ([US-107a](Planejamento/Novos/ferramentas-opcionais/adaptadores/US-107a-ler-fonte-e-custo-fixo-da-serena/Sobre.md)); dono: `não`:** MCP stdio, LSP, GPL-3.0. "Onde `finalidadeEfetiva` é usada" no Parci: com ela 8 de 9 usos, sem ela 9 de 9. Tokens e custo fixo: não medidos. Reabre com par em tokens, aceite igual e custo ≤ +10% | 2026-11-04 |
| rtk | não | **Relato do fornecedor, não medição (60–90% da saída de comando; o README avisa que não é corte de custo).** Proxy em Rust; o hook global (`rtk init -g`, sem modo por projeto no Claude Code) reescreve o **comando** Bash; Read, Grep e Glob não passam. Teto no Marvin: Bash = 12,1% do contexto (3 sessões do OvenorGroup), abaixo de 15%. Ordem com a trava da US-88: não conferido. Reabrir com ≥ 15% medido e par com tokens ≥ 10% menores, aceite igual ou melhor. Apache-2.0 (engine BUSL) | 2026-12-10 |
| context-mode | não | **Relato do fornecedor, não medição (99% em saída grande, bench próprio).** Plugin com MCP e hooks (PreToolUse nega Read/WebFetch grandes; PostToolUse troca saída > 4 KB por trechos). A ferramenta MCP `ctx_execute` roda comando fora do Bash: pode escapar da trava da US-88 (inferência; só rodando). Licença ELv2, não é open source. Reabrir só com o teto do RTK ≥ 15% e par medido (tokens ≥ 10% menores, aceite igual ou melhor) | 2026-12-10 |
| headroom | não | **Relato do fornecedor, não medição (20% em código, 60–95% em JSON; a doc admite amostras sintéticas).** Biblioteca, MCP ou proxy local (`ANTHROPIC_BASE_URL`); guarda o original em SQLite local (30 min). O beacon anônimo vem **ligado** por padrão. Entra só como biblioteca ou MCP; proxy depois da US-109. Reabrir com par medido (tokens ≥ 10% menores, aceite igual ou melhor). Apache-2.0 | 2026-12-10 |
| last30days | não | **Não medido.** Skill (MIT) que pesquisa os últimos 30 dias em redes e fóruns. Grava `~/.config/last30days/.env`, instala CLIs (yt-dlp e outros) e tem hook `Stop`; pesquisas em `LAST30DAYS_MEMORY_DIR` (padrão não conferido); cookie do X só com consentimento; sem telemetria declarada; com chave de LLM no ambiente, tópico e trechos vão ao provedor. SKILL.md de 32 KB. Fontes lidas em 14/12. Reabrir com par na mesma pesquisa: aceite igual ou melhor e tokens ≥ 10% menores | 2026-12-14 |
| cli-anything | não | **Não medido.** Plugin (Apache-2.0) que gera linha de comando para programas; o `cli-hub` instala de pip, npm ou brew, instaladores de terceiros não conferidos. Telemetria não declarada; o harness Exa conta uso por header. Skills de 4 a 49 KB. Hooks: não conferido. Fontes lidas em 14/12. Reabrir com par num caso real: aceite igual ou melhor e tokens ≥ 10% menores | 2026-12-14 |
| magnitude | não | **Confiança baixa: não medido.** Motor Apache-2.0 que roda modelos GGUF locais (licença própria de cada um), sem custo de token. "Connect" reescreve `~/.claude/settings.json` e, sem login, atende pedidos de modelo Claude com o local; desconectar restaura. Instalador (`curl\|sh`), telemetria e hardware mínimo: não conferidos. Na máquina do dono há 4 GB de VRAM. Fontes lidas em 14/12. Reabrir com par contra o Haiku: aceite igual e tempo ≤ 2× | 2026-12-14 |
| claude-mem | não | **Relato da página, não medição.** Memória entre sessões (Apache-2.0): hooks em cada ferramenta, processo em segundo plano com chamadas de IA, SQLite fora do repositório, telemetria ligada por padrão. Fica a ideia de aprovar regra sugerida ([US-135](Planejamento/Novos/organizacao-por-grafo/hierarquia/US-135-regra-sugerida-com-aprovacao/Sobre.md)). Fontes lidas em 14/12 | 2026-12-14 |
| claude-video-vision | não | **Não medido.** Plugin (MIT) com MCP para assistir vídeo; roda `npx` em `@latest`; o áudio vai ao Google ou à OpenAI, ou fica local. O dono já tem o skill `watch`. Fontes lidas em 14/12 | 2026-12-14 |
| gsap-skills | não | **Não medido.** Skills (MIT) de uso do GSAP, só texto. Serve a projeto com animação web, não ao Marvin. Reabrir numa US de motion que use GSAP. Fontes lidas em 14/12 | 2026-12-14 |
| motion-skills | não | **Não medido.** Skills (MIT) de motion e vídeo, sincronizadas diariamente sem versão fixa; MCP de nuvem pago é opcional. Serve a projeto de vídeo, não ao Marvin. Fontes lidas em 14/12 | 2026-12-14 |
| watch | não | só Claude Code — plugin de análise de vídeo instalado pelo dono; o marvin só detecta e registra, não instala nem configura. O motor local vê quadros e transcrição sem o vídeo sair da máquina; o Google recebe o vídeo. **Ordem dos motores (edite aqui):** local; se falhar, Google; usando os que existirem. Vídeo privado ou de cliente: só o motor local. Confiança baixa, não medido | 2026-12-20 |
| pen.dev | não | **Não medido; o Marvin não detecta nem instala (US-117, dono: só o registro).** Editor vetorial (`.pen`) com MCP `pencil` e CLI `@pen.dev/cli`; o app escreve a config MCP do cliente. Free: 5 dias/mês de agente; Pro US$ 16/usuário/mês. Falta o par contra Impeccable `critique` num front real. Fonte: docs.pen.dev e pen.dev/pricing | 2026-12-21 |

ecc fora: build-error-resolver, code-reviewer, typescript-reviewer

**Ponytail (US-68):** ponytail 5.2.0 ativo no `dev-back`, mesma tarefa: $1,090 com × $0,896 sem (+22%), 2 turnos nos dois, testes verdes nos dois, aceite escondido 5/5 sem × 5/5 com ressalva (o `--check` ainda avisa skill excluída por `ecc fora:`). Diff menor (+35/−3 × +49/−11) não compensou.

**ECC (US-48/69):** custo fixo medido sem UI: ECC inteiro +2,0k tk/sessão; mínimo (`tdd-workflow`, `build-fix`, `security-scan`) +23 tk. Mesma tarefa (slugify + testes): 4 turnos nos dois, testes verdes nos dois. Tem `/model-route`, mas avulso e sem esforço.

**Graft:** repositório e forma de carregar (MCP, hook ou CLI) não confirmados; os números são do próprio projeto. Bate na decisão "consulta, nunca hook". Reabre a US-43 com um caso real em que o Grep errou o "onde está X", ou com um par medido no molde da US-48.

**Superpowers (US-48, reabriu a US-25):** plugin de skills de processo, versão 6.4.1 do marketplace oficial, só escopo de projeto, desinstalado depois. `verification-before-completion` é evidência antes de afirmar; `subagent-driven-development` custa 1 implementador + 2 revisores por tarefa. Custo fixo medido sem UI: +2,05k tk/sessão. Mesma tarefa no Sonnet: 8 × 7 casos de teste (com × sem).

## Movido do `AGENTS.md` (US-51, 15/10/2026)

> O `AGENTS.md` carrega em toda sessão; este trecho só é lido quando o assunto aparece.

**Ponytail** (confiança **baixa** — plugin instalado e README lido, não medido): escada de simplicidade que faz o agente parar no primeiro degrau que resolve (não existir → reutilizar → stdlib → …). Vale para quem **implementa**. Ele **não substitui**: os invariantes do `AGENTS.md`, o `tl` lendo diff, o `po` questionando requisito, nem o `teste.mjs` — o "um check" dele é o piso, não o teto. Quais papéis o carregam: `.claude/agents/README.md`. Ativo nesta máquina = `~/.claude/.ponytail-active`; instalado sem ativo não faz nada.

**Graphify** instala-se à parte (`uv tool install graphifyy`); **não** é dependência npm, o `package.json` continua sem `dependencies`. Neste repo é obrigatório na triagem — regra completa em `Contexto/Fluxos/delegacao.md`.

hook de higiene: ligado — escolha do dono; para desligar: marvin --no-higiene-hook
