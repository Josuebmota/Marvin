---
tipo: us
estado: concluida
pai: ../Sobre.md
name: US-122-melhorias-uso-com-muitas-us-em-paralelo
description: "Da issue #14 (7 melhorias) entra só o `--prontas`: lista as US refinadas sem dependência aberta e `Depende de:` estruturado. O resto fica anotado ou descartado, com o motivo."
---
# US-122 — `marvin --prontas` (recorte da issue #14)

**Por quê:** a [issue #14](https://github.com/Josuebmota/Marvin/issues/14) (09/12/2026, projeto com ~230 US, ~115 refinadas) trouxe 7 melhorias; só a primeira tem dor **medida**: para escolher o que rodar em paralelo foi preciso escrever um script que lê o texto livre de "Depende de". As ilhas (`ilhasOf`, L695) agrupam por arquivo, mas não dizem o que já pode começar.

**Pronto quando:**
1. `marvin --prontas`: lista as refinadas **sem dependência aberta**, as que esperam **exatamente uma** US (com o nome dela) e, por US, "libera quando X fechar".
2. Aceita `Depende de:` estruturado (lista de ids) além do texto livre; o texto livre continua lido como hoje.
3. Só leitura; `teste.mjs` com uma US sem dependência, uma que espera uma e uma com ciclo/id inexistente. Se o `Sobre.md` gerado ganhar a linha `Depende de:`, marca em `UPDATES` (`desde: '<versão>'`, regex com `\s+`).

**Não entra** (e por quê, pareceres `tl` + `po`):
- (2) `--leva N` — as ilhas já agrupam por arquivo; só vale se o `--prontas` não bastar. **Anotar de novo** se for o caso.
- (3) `--check-time` — o inventário de IA declarado não prova acesso (AGENTS.md); especulativo.
- (5) lint do Rumo contraditório — uma ocorrência e heurística frágil (estado "oposto"). Fica só o link de nota quebrado, já coberto no ponteiro (L1567).
- (6) top-3 do contexto fixo — o `--status` completo já lista cada linha (L480); no máximo uma frase no `--curto`, junto da [US-120](../../hierarquia/US-120-nota-forcar-hierarquizacao/Sobre.md).
- (7) `--worktrees` — `.claude/worktrees` é convenção do Claude Code (invariante 3) e `git worktree list/prune` já resolve; no máximo um lembrete no `/fechar`.

## Perguntas
- ❓ 1. **Divergência `tl` × `po`:** o `tl` dividia em 122a (itens 5 e 6), 122b (1 e 2), 122c (3), 122d (4), 122e (7); o `po` só aceita o 1, mais o item 4 como bug a reproduzir. Saiu o recorte do `po` (a regra do repo é só resolver o medido). Quer abrir as outras como anotadas, ou deixar a issue #14 aberta como lista?
- ❓ 2. **Item 4 (agente de Postgres que a sincronização acrescentou sem o projeto usar):** parece falso positivo da detecção por dependência `pg` no manifest (L1893–1916). Falta reproduzir; se confirmar, vira US de Manutenção/diagnóstico. Você tem o `package.json` desse projeto à mão?
- ❓ 3. O aviso "base desatualizada" já sai no `--curto` do hook (L2038); chegar depois da primeira resposta é ordem no `/retomar` (L4079). Mexer na ordem do `/retomar` entra aqui ou numa US de manutenção?

## Fluxos ligados
[organizacao-por-grafo](../../../../../Contexto/Arquitetura/organizacao-por-grafo.md).

## Código tocado
- `marvin.mjs` — `readNode` (L640), `ilhasOf` (L695), `computeStatus`
- `teste.mjs` — casos novos

## Time
Grafo (09/12/2026, fresco): `ilhasOf` → `computeStatus`; `readNode` → `computeStatus` + `planningNodes`. `computeStatus` tem grau 27 (US-16, 56, 73, 74, 76, 78, 87, 90, 99): conferir regressão. Se o template gerado mudar, `UPDATES` e `tl` no diff.

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| 1 `--prontas` e `Depende de:` estruturado + testes | dev-back | Sonnet · médio | função nova de leitura sobre estruturas existentes, com casos de borda (ciclo, id inexistente) | pendente |
| 2 ler o diff (núcleo: `tl` sempre; `UPDATES` se o template mudar) | tl | Opus · baixo | arquivo de núcleo; `--prontas` é só leitura | pendente |
| conferir | qa | Sonnet · médio | regressão do `--status`/ilhas e as três situações do item 3 | pendente |

## Skills
Nenhuma.

## Impacto

<!-- gerado por `marvin --us` a partir do grafo; regerado a cada run — não edite à mão -->

Toca 2 nó(s) de código em 2 comunidade(s).

**Quem depende do que ela toca** (2, até 2 níveis) — é o que o QA precisa cobrir:
- `computeStatus()  marvin.mjs:L1553`
- `planningNodes()  marvin.mjs:L720`

**Outras US no mesmo código** — combine antes, não no merge:
- [US-14-codigo-em-ingles](../../../../Manutencao/codigo/ingles/US-14-codigo-em-ingles/Sobre.md) — 1 nó(s) em comum
- [US-17 — o `marvin` crava a versão com que montou a base](../../../../Manutencao/diagnostico/atualizacoes/US-17-carimbo-de-versao/Sobre.md) — 1 nó(s) em comum
- [US-30 — base mais nova não é rebaixada por um `marvin` mais velho](../../../../Manutencao/diagnostico/atualizacoes/US-30-base-a-frente-nao-rebaixa/Sobre.md) — 1 nó(s) em comum
- [US-35 — o alvo do Makefile casa errado (`tests:` vira `make test`)](../../../../Manutencao/diagnostico/comandos/US-35-makefile-regex/Sobre.md) — 1 nó(s) em comum
- [US-41 — o `--status` conta o custo dos subagentes, por papel](../../../../Manutencao/diagnostico/custo/US-41-custo-dos-subagentes/Sobre.md) — 1 nó(s) em comum
- [US-64 — desvio de papel no `--status`](../../../../Manutencao/diagnostico/custo/US-64-desvio-de-papel-no-status/Sobre.md) — 2 nó(s) em comum
- [US-65 — custo por US](../../../../Manutencao/diagnostico/custo/US-65-custo-por-us/Sobre.md) — 1 nó(s) em comum
- [US-04 — O passo 3 confunde backup com lixo de shell](../../../../Manutencao/diagnostico/passo-3/US-04-backup-nao-e-lixo/Sobre.md) — 1 nó(s) em comum
- [US-102 — número de US sem colisão](../../../../Manutencao/diagnostico/status/US-102-numero-de-us-sem-colisao/Sobre.md) — 1 nó(s) em comum
- [US-54 — ilha sem nome quando o arquivo começa com ponto](../../../../Manutencao/diagnostico/status/US-54-ilha-sem-nome/Sobre.md) — 1 nó(s) em comum
- [US-56 — o contexto fixo é vigiado na abertura de cada sessão](../../../../Manutencao/diagnostico/status/US-56-contexto-vigiado-na-abertura/Sobre.md) — 2 nó(s) em comum
- [US-74 — grafo velho e hook ausente viram alerta](../../../../Manutencao/diagnostico/status/US-74-grafo-velho-vira-alerta/Sobre.md) — 2 nó(s) em comum
- [US-78 — teto por documento e fragmento órfão](../../../../Manutencao/diagnostico/status/US-78-teto-por-documento/Sobre.md) — 2 nó(s) em comum
- [US-87 — o teto isenta US concluída e `Fontes/` vira raiz](../../../../Manutencao/diagnostico/status/US-87-teto-isenta-concluida-e-fontes-raiz/Sobre.md) — 2 nó(s) em comum
- [US-90 — o estado da US não envelhece](../../../../Manutencao/diagnostico/status/US-90-estado-que-nao-envelhece/Sobre.md) — 2 nó(s) em comum
- [US-99 — nota velha no `--status`](../../../../Manutencao/diagnostico/status/US-99-nota-velha-no-status/Sobre.md) — 2 nó(s) em comum
- [US-38 — graphify obrigatório nos projetos gerados](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-38-graphify-obrigatorio/Sobre.md) — 1 nó(s) em comum
- [US-40-linha-fora-da-tabela](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-40-linha-fora-da-tabela/Sobre.md) — 1 nó(s) em comum
- [US-55 — o ponytail instalado em outro projeto não conta como instalado aqui](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-55-ponytail-escopo/Sobre.md) — 1 nó(s) em comum
- [US-66 — o refresh do graphify não apaga nem duplica os nós da base](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-66-graphify-preserva-origem-doc/Sobre.md) — 2 nó(s) em comum
- [US-67 — ponytail desligado aparece como desligado](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-67-ponytail-enabledplugins/Sobre.md) — 1 nó(s) em comum
- [US-70 — o hook pós-commit refaz o lado dos docs do grafo](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-70-hook-refaz-docs-do-grafo/Sobre.md) — 1 nó(s) em comum
- [US-80 — o hook que atualiza o grafo vem ligado por padrão](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-80-hook-do-grafo-por-padrao/Sobre.md) — 1 nó(s) em comum
- [US-82 — o hook do grafo com `core.hooksPath` (husky) não mente](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-82-hook-do-grafo-com-hookspath/Sobre.md) — 2 nó(s) em comum
- [US-13 — Sessão numa git worktree escreve memória num diretório vazio, sem aviso](../../../../Manutencao/memoria/junction/US-13-worktree/Sobre.md) — 1 nó(s) em comum
- … e mais 49

## Rumo
- **09/12/2026** — implementado só o `--prontas` (recorte do `po`): `readNode` ganhou `id` e `depende`; `prontasOf` classifica as refinadas em livres, esperam uma, esperam várias e inválidas (ciclo, id inexistente); `ativa` não entra nas listas mas conta como dependência aberta; formato estruturado `**Depende de:** US-x, US-y` e texto livre lido só quando o id vem logo depois de depende de/espera/depois da/bloqueada por. Template e `UPDATES` intocados. `qa` e `tl` aprovaram; o `--prontas` achou uma frase ambígua no Rumo da US-117 ("antes de … US-115" lido como dependência), reescrita. ❓1 a ❓3 seguem abertas para o dono (outras seis melhorias da issue #14).
- **09/12/2026** — anotada da issue #14 e refinada só no item 1; os outros seis ficaram fora com o motivo acima. A issue continua aberta no GitHub (não comentei nem fechei).

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->

- `node teste.mjs`: 742 passaram (eram 735); bloco 9w8 com 7 casos (livre, espera uma, espera duas, ciclo, id inexistente, ativa fora das listas, nota e Sobre.md intactos). `--prontas` rodado neste repo e conferido pelo `qa` contra os Sobre.md reais.
