---
tipo: us
estado: concluida
pai: ../Sobre.md
---
# US-147 — `--worktrees` mostra ramos juntados e o resumo da abertura cobra a limpeza (recorte da issue #15)

**Por quê:** a [issue #15](https://github.com/Josuebmota/Marvin/issues/15) (22/12/2026, projeto de campo com ~370 US) mediu o resíduo: ~47 worktrees e ~500 ramos já juntados na `main`, e o `--worktrees` com 47 worktrees no Windows não imprimiu nada em 100 s. O Marvin só **avisa**: o `--worktrees` (US-124) olha worktrees e não ramos, e o resumo de abertura nunca lembra dele. Com agentes em paralelo e merge fora do `/fechar`, ninguém roda o comando. Pedido do dono: um gatilho que cobre, sem nunca apagar nada sozinho.

**Pronto quando:**
1. **Progresso no `--worktrees`.** Cada worktree é impressa ao ser classificada (hoje o cabeçalho e tudo mais só saem depois do laço, `marvin.mjs:2286`). Medição anotada no *Rumo*: tempo com ~50 worktrees num repositório de teste, em repouso. Só se o tempo passar do teto da ❓3 entra otimização além do progresso.
2. **Ramos já juntados no `--worktrees`.** Grupo novo "ramos já juntados (N)" com `git branch -d "<ramo>"` impresso para cada um, no máximo 20 linhas e depois "e mais N". Ficam fora: o ramo atual, o principal, o de uma worktree viva e nome com caractere que o shell interpreta (mesma regra `unquotable`, :2267). Nunca `-D`, nunca ramo remoto. Squash-merge aparece como não juntado (falso negativo seguro).
3. **Lembrete com teto no resumo de abertura.** Com 10 ou mais worktrees fora da principal, ou 20 ou mais ramos já juntados, o `--status --curto` imprime **uma** linha com `marvin --worktrees`; abaixo do teto, nada. Usa só `git worktree list` e `git branch --merged` (nada de `git status` por worktree no hook) e continua saindo 0.
4. **Só leitura e idempotente:** o `--worktrees` e o `--curto` não escrevem nem apagam nada; `git branch` e `git worktree list` ficam iguais antes e depois (verificado no teste).
5. **`teste.mjs` com um caso por critério** (ramos juntados vs não juntado, progresso, lembrete nos dois lados do teto, saída 0), a contagem de verificações bate nos dois READMEs e a ajuda descreve o novo grupo; `node teste.mjs` verde.

**Não entra:**
- **`--higiene` com saída != 0 (item 1 da issue):** o `--status` já detecta quase tudo e já sai 1 para `concluida` na nota; falta quem rode o portão, e isso é a ❓1. O `tl` avisou dois riscos: falhar no `_(uma frase)_` quebra todo commit que abre uma US (o `--us` escreve esse texto, :2423; **este repositório falha hoje**) e contraria a US-99; "depende de US concluída" é texto livre, não é certo. Fica para uma US própria depois da ❓1.
- **Resumo de estados derivado e reescrito (item 2):** o resumo por fase é um arquivo que o projeto de campo inventou, o Marvin já deriva o progresso no `--status` e no `--html`, e um bloco reescrito por worktree dá conflito justamente com agentes em paralelo (`tl` e `po` concordam).
- **`/fechar` oferecer a limpeza (item 5):** divergência abaixo; fora desta US. Mexer no template exige marca nova na `UPDATES`.
- Instalar hook, apagar qualquer coisa, gate por idade da nota, ramo remoto.

## Perguntas
- ❓1 **Quem roda um portão de higiene?** (a) você liga `marvin --status` (ou um `--higiene`) no pre-push/CI do projeto; (b) o Marvin instala um pre-push opt-in. Sem resposta, o item 1 da issue não paga e fica de fora.
- ❓2 Teto do lembrete: proposta **10 worktrees ou 20 ramos juntados**. Confirma ou muda?
- ❓3 Quantos segundos o `--worktrees` pode levar com ~50 worktrees em repouso antes de contar como lento? Proposta: 10 s.
- ❓4 Item 5 (`/fechar`): **divergência** — o `tl` mantém como US própria (texto do template + marca `UPDATES`), o `po` descarta (a própria issue diz que o merge acontece fora do `/fechar`, e a US-103 foi cancelada porque texto no `/fechar` não é lido quando ninguém roda o `/fechar`). Ficou fora; se quiser, abro como anotada.
- ❓5 No projeto de campo, o "próximo passo ainda no texto de exemplo" era o `_(uma frase)_` que o `--us` escreve, ou o texto do template da nota? Se for o do template, o `--status` ainda não pega.

## Fluxos ligados
[delegacao](../../../../../Contexto/Fluxos/delegacao.md), [triagem](../../../../../Contexto/Fluxos/delegacao/triagem.md). Irmãs: [US-124](../../../time/orquestracao/US-124-multi-llm-a-partir-da-ferramenta-pai/Sobre.md) (nasceu o `--worktrees`), [US-128](../US-128-status-confere-a-base/Sobre.md) (`--status` confere a base), [US-122](../US-122-melhorias-uso-com-muitas-us-em-paralelo/Sobre.md) (issue #14).

## Código tocado
- `marvin.mjs` — bloco `--worktrees` (:2253-2298), `printStatus` no modo `--curto` (:1936-1961), texto de ajuda (:240)
- `teste.mjs` — perto dos casos da US-99 (:1624) e da US-124 (:1739)
- `README.md`, `README.pt-BR.md` — a opção e a contagem de verificações (hoje 854)

Grafo (22/12/2026, fresco): `printStatus` grau 20, ligado a US-42, 73, 74, 78 e 82; `computeStatus` grau 28; `affected` vazio nos dois (chamador de nível de módulo, mesma limitação da US-128); os blocos `--worktrees` e `--fechar` são código de nível de módulo, **sem nó**; fallback: Grep. Hook de abertura: template :4850-4864, não muda (a linha nova sai do script), então **sem mexer na `UPDATES`**.

## Time
| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| 1 crivo | tl + po | Opus · médio | risco em hook de toda sessão e escopo (a issue tem 6 itens) | feito (22/12) |
| 2 progresso, ramos juntados e lembrete, nessa ordem, mesmo bloco | dev-back | Sonnet · médio | edição guiada num bloco existente, com ceiling e regras de segurança já definidos | feito (22/12) |
| 3 medir: tempo com ~50 worktrees, `teste.mjs`, contagem nos READMEs | qa | Sonnet · baixo | número, não opinião | feito (22/12) |
| 4 ler o diff | tl | Opus · baixo | a linha nova roda em toda abertura de sessão: custo de git e saída 0 sem base | feito (22/12), aprovado |

O `tl` do crivo dividiu em cinco US (a–e); o `po` em quatro. Aqui foram juntados os itens 6, 3 e 4 numa só porque mexem no mesmo bloco e dependem um do outro (progresso → ramos → contagem do lembrete); se estourar um chat, a divisão natural é 147a (progresso) e 147b (ramos + lembrete).

## Skills
Nenhuma.

## Impacto

<!-- gerado por `marvin --us` a partir do grafo; regerado a cada run — não edite à mão -->

Toca 3 nó(s) de código em 2 comunidade(s).

Nada depende do que ela toca — folha do grafo.

**Outras US no mesmo código** — combine antes, não no merge:
- [US-14-codigo-em-ingles](../../../../Manutencao/codigo/ingles/US-14-codigo-em-ingles/Sobre.md) — 2 nó(s) em comum
- [US-17 — o `marvin` crava a versão com que montou a base](../../../../Manutencao/diagnostico/atualizacoes/US-17-carimbo-de-versao/Sobre.md) — 2 nó(s) em comum
- [US-30 — base mais nova não é rebaixada por um `marvin` mais velho](../../../../Manutencao/diagnostico/atualizacoes/US-30-base-a-frente-nao-rebaixa/Sobre.md) — 3 nó(s) em comum
- [US-35 — o alvo do Makefile casa errado (`tests:` vira `make test`)](../../../../Manutencao/diagnostico/comandos/US-35-makefile-regex/Sobre.md) — 2 nó(s) em comum
- [US-41 — o `--status` conta o custo dos subagentes, por papel](../../../../Manutencao/diagnostico/custo/US-41-custo-dos-subagentes/Sobre.md) — 1 nó(s) em comum
- [US-64 — desvio de papel no `--status`](../../../../Manutencao/diagnostico/custo/US-64-desvio-de-papel-no-status/Sobre.md) — 1 nó(s) em comum
- [US-65 — custo por US](../../../../Manutencao/diagnostico/custo/US-65-custo-por-us/Sobre.md) — 1 nó(s) em comum
- [US-04 — O passo 3 confunde backup com lixo de shell](../../../../Manutencao/diagnostico/passo-3/US-04-backup-nao-e-lixo/Sobre.md) — 2 nó(s) em comum
- [US-102 — número de US sem colisão](../../../../Manutencao/diagnostico/status/US-102-numero-de-us-sem-colisao/Sobre.md) — 2 nó(s) em comum
- [US-54 — ilha sem nome quando o arquivo começa com ponto](../../../../Manutencao/diagnostico/status/US-54-ilha-sem-nome/Sobre.md) — 1 nó(s) em comum
- [US-56 — o contexto fixo é vigiado na abertura de cada sessão](../../../../Manutencao/diagnostico/status/US-56-contexto-vigiado-na-abertura/Sobre.md) — 1 nó(s) em comum
- [US-74 — grafo velho e hook ausente viram alerta](../../../../Manutencao/diagnostico/status/US-74-grafo-velho-vira-alerta/Sobre.md) — 1 nó(s) em comum
- [US-78 — teto por documento e fragmento órfão](../../../../Manutencao/diagnostico/status/US-78-teto-por-documento/Sobre.md) — 2 nó(s) em comum
- [US-87 — o teto isenta US concluída e `Fontes/` vira raiz](../../../../Manutencao/diagnostico/status/US-87-teto-isenta-concluida-e-fontes-raiz/Sobre.md) — 2 nó(s) em comum
- [US-90 — o estado da US não envelhece](../../../../Manutencao/diagnostico/status/US-90-estado-que-nao-envelhece/Sobre.md) — 3 nó(s) em comum
- [US-99 — nota velha no `--status`](../../../../Manutencao/diagnostico/status/US-99-nota-velha-no-status/Sobre.md) — 2 nó(s) em comum
- [US-38 — graphify obrigatório nos projetos gerados](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-38-graphify-obrigatorio/Sobre.md) — 2 nó(s) em comum
- [US-40-linha-fora-da-tabela](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-40-linha-fora-da-tabela/Sobre.md) — 3 nó(s) em comum
- [US-43 — o grafo como rota de busca, só depois da medição](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-43-grafo-rota-de-busca/Sobre.md) — 1 nó(s) em comum
- [US-55 — o ponytail instalado em outro projeto não conta como instalado aqui](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-55-ponytail-escopo/Sobre.md) — 1 nó(s) em comum
- [US-66 — o refresh do graphify não apaga nem duplica os nós da base](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-66-graphify-preserva-origem-doc/Sobre.md) — 2 nó(s) em comum
- [US-67 — ponytail desligado aparece como desligado](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-67-ponytail-enabledplugins/Sobre.md) — 1 nó(s) em comum
- [US-70 — o hook pós-commit refaz o lado dos docs do grafo](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-70-hook-refaz-docs-do-grafo/Sobre.md) — 3 nó(s) em comum
- [US-80 — o hook que atualiza o grafo vem ligado por padrão](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-80-hook-do-grafo-por-padrao/Sobre.md) — 3 nó(s) em comum
- [US-82 — o hook do grafo com `core.hooksPath` (husky) não mente](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-82-hook-do-grafo-com-hookspath/Sobre.md) — 2 nó(s) em comum
- … e mais 69

## Rumo
- **22/12/2026** — anotada da issue #15 (aberta pelo dono). Dor medida num projeto de campo com ~370 US.
- **22/12/2026** — refinada a pedido do dono ("Sim, anote e refine"). `tl` e `po`: concordam em estacionar o resumo derivado (item 2) e em medir/consertar o `--worktrees` primeiro (item 6: o `tl` achou a causa — saída presa até o fim do laço, git em série —, o `po` queria só medir; o progresso é barato e entrou junto da medição). Divergem no item 5 (`/fechar`): `tl` mantém, `po` descarta; fica fora e a ❓4 está aberta. O item 1 (`--higiene`) fica fora até a ❓1. Achado do `tl`: este repositório hoje falharia num portão que reprovasse o placeholder `_(uma frase)_` (a nota tem um, da US-144).
- **22/12/2026** — executada a pedido do dono ("Executar agora"), com os tetos propostos (❓2: 10 worktrees ou 20 ramos; ❓3: 10 s). `dev-back` (Sonnet·médio) fez o progresso `[i/N]`, o grupo de ramos juntados (`git branch -d`, máx. 20 e "e mais N") e a linha do `--curto`; constantes `MERGED_LIST_CEILING`, `WORKTREES_REMINDER_CEILING`, `MERGED_REMINDER_CEILING`; helpers `gitRead`, `QUOTABLE`, `worktreeList`, `mergedBranches`; bloco de teste 9w10 com 14 verificações. `UPDATES` e templates intactos. **Desvio aprovado pelo `tl`:** `--worktrees` num repositório sem worktree extra agora também imprime os ramos juntados (o lembrete do `--curto` pode mandar rodar o comando por causa dos ramos).
- **22/12/2026** — `qa`, repositório descartável com 50 worktrees extras e 30 ramos juntados: `--worktrees` **13,6 s** no total, cabeçalho em 1,5 s e uma linha `[i/N]` a cada 0,2–0,4 s (progresso real); `--status --curto` **1,78 s**, linha de lembrete apareceu, saída 0; `git branch` e `git worktree list` iguais antes e depois. **O tempo total passou dos 10 s propostos na ❓3**: pelo critério da US, a otimização além do progresso só entra se o dono confirmar esse teto; fica a ❓3 aberta e nenhum código foi mexido. `tl` (Opus·baixo): **aprovado**, sem bloqueio; não rodou `graphify affected` por símbolo (diff lido direto; símbolos novos só usados por `--worktrees` e `--status --curto`). Sugestões dele, fora do escopo: `timeout` no `execFileSync` do `gitRead` (um git travado prenderia a abertura da sessão; afeta também o `--worktrees`) e a verificação (d) do 9w10 não compara o estado antes/depois (a (c) cobre a leitura pura pelo mesmo caminho).

## Evidência
22/12/2026: `node teste.mjs` 868 passaram, 0 falhas (854 + 14 do bloco 9w10). Medição do `qa` com 50 worktrees e 30 ramos juntados: `--worktrees` 13,6 s com progresso, `--status --curto` 1,78 s com a linha de lembrete, saída 0. `tl` aprovou o diff.
