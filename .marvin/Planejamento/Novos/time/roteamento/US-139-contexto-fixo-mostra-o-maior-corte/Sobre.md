---
tipo: us
estado: concluida
pai: ../Sobre.md
---
# US-139-contexto-fixo-mostra-o-maior-corte

**Por quê:** acima do teto de 6.000 tk de contexto fixo, o `printFixedContext` (`marvin.mjs:529`) imprime o peso de cada fonte na ordem fixa e dá um aviso genérico e um mapa "o que vai para onde" que é igual seja qual for a fonte que pesa. Não diz **por onde começar**. Caso medido em 16/12/2026: dois projetos de campo acima do teto (13,3k e 7,7k tk) e a triagem teve de ser feita à mão. É o item 6 da [issue #14](https://github.com/Josuebmota/Marvin/issues/14), pedido do dono. Ganho: uma triagem manual a menos por projeto acima do teto, e o que destrava o corte de 1,7k a 7,3k tk por sessão nesses dois. Não economiza token por si.

**Pronto quando:**
1. Com o total acima de `FIXED_TK_CEILING`, o `printFixedContext` imprime "maiores cortes" com até 3 fontes **não GLOBAL**, em ordem decrescente de tk, cada uma com os tokens e a ação (tabela abaixo). Isso vale no `--check`, no `--status` e no passo 4b da instalação, que chamam a mesma função.
2. Abaixo do teto a saída fica **idêntica** à de hoje (teste).
3. Nada é escrito no disco; o `--dry-run` não muda.
4. O formato de `fixedContext().linhas` (`nome`, `bytes`, `tk`) e a ordem do array não mudam: a ordenação é feita numa **cópia** dentro do `printFixedContext`. As linhas do `OLD_LAYOUT` continuam.
5. O hook `--status --curto` continua com uma linha só de teto, sem a lista.
6. Teste hermético em `teste.mjs`: (a) `AGENTS.md` acima de ~24.000 bytes lidera a lista com a ação de Fluxos; (b) `~/.claude/CLAUDE.md` falso e grande no HOME de teste **não** entra na lista; (c) abaixo do teto não aparece lista; (d) `--status --curto` segue com uma linha. Número de verificações atualizado nos dois READMEs.

**Ação por fonte (o que a linha de cada fonte diz):**

| Fonte | Ação impressa |
|---|---|
| `AGENTS.md`, `CLAUDE.md` | mover a regra de um assunto para `Contexto/Fluxos` ou `Arquitetura` (à mão) |
| `onde_paramos.md` | deixar só uma linha de ponteiro por US (à mão; a poda automática é a US-130) |
| `MEMORY.md` (índice) | podar o índice (à mão; ferramenta é a US-141) |
| descrições do ECC | `marvin --ecc --remover <id>` (o `<id>` fica literal; a lista de cópias já sai no `--ecc`) |
| descrições do projeto | encurtar o `description:` do agente ou skill (à mão) |
| GLOBAL (`~/.claude/...`) | **fora da lista**; o aviso de L535 já o cobre |

**Não entra:** cortar sozinho (invariante 1); inventar comando de corte que não existe (`--podar` da US-130/US-141); id por cópia do ECC (exigiria `fixedContext` guardar detalhe por arquivo, com risco para os consumidores L2930 e L4809: é outra US se o dono quiser); mexer no hook, no `--html` e no `historico.jsonl`; os itens 1 a 5 e 7 da issue #14; mudar o teto de 6.000; o global do dono.

**Origem:** [issue #14](https://github.com/Josuebmota/Marvin/issues/14) item 6 e conversa de 19/12/2026. Relacionadas, sem fundir: [US-137](../US-137-medir-descricoes-de-agentes-e-skills/Sobre.md) (a medida, esta só a consome), [US-130](../../../organizacao-por-grafo/hierarquia/US-130-fechar-poda-a-nota/Sobre.md), [US-141](../../../organizacao-por-grafo/hierarquia/US-141-memoria-com-tipos-e-poda/Sobre.md) e [US-142](../../../organizacao-por-grafo/script/US-142-sobre-da-us-sem-teto-de-tamanho/Sobre.md) (as ferramentas de corte: esta é o painel, elas são as ferramentas) e a US-136 (`--ecc --remover`). Fazer antes da 130, 141 e 142: mostra qual rende mais.

**❓ Para o dono:**
1. Mover esta US para `organizacao-por-grafo/script` (junto do contexto fixo e do `--check`)? O `po` acha que `time/roteamento` não é a casa (isto não escolhe modelo nem papel). Mover quebra link e a regra é "nada muda de pasta", então fica onde está até você decidir.
2. Quando o maior item é o **GLOBAL** do próprio dono: fora da lista (proposta, o aviso de L535 já o cobre) ou dentro como "seu, global"?

## Fluxos ligados
- [Equipe barata](../../../../../Contexto/Arquitetura/equipe-barata.md) — regra de custo 1: o que carrega em toda sessão é o mínimo.

## Código tocado
- `marvin.mjs` — `printFixedContext` (L529). Chamadores: `printStatus` (L1942, grafo), `--check` (L647) e passo 4b (L3506), estes dois só por Grep. Não mudar o retorno de `fixedContext` (L467), usado em L1261, L1616, L1888, L2930, L4809.
- `teste.mjs` — bloco novo da US-139 (caso da US-137 em L4090 serve de modelo).
- `README.md`, `README.pt-BR.md` — número de verificações.

Grafo (fresco, 19/12/2026 20:07): `printFixedContext` é chamado por `printStatus` e chama `info`, `warn`, `fixedContext`; `affected "fixedContext"` → `computeStatus`, `printFixedContext`, `printStatus`. As chamadas de nível de módulo (L647, L3506) o grafo não vê: Grep.

## Time
Crivo feito em 19/12/2026: `tl` (Opus, médio) aprovou com a condição de escopo acima (lista por fonte, não por id); `po` (Opus, médio) confirmou que é medido, não especulação.

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| implementar a lista em `printFixedContext` e o teste | dev-back | sonnet · médio | uma função e ~15–25 linhas, sem invariante; spec fechada acima | feita (+12 em `marvin.mjs`, +21 em `teste.mjs`) |
| rodar o teste e conferir os 4 casos e o `--status --curto` | qa | sonnet · baixo | verificação mecânica, não edita | feita (822/0; `--check` nos dois projetos de campo) |
| ler o diff | tl | opus · baixo | mudança de código do script exige `tl` no diff (delegacao.md passo 4); escopo pequeno | feita (aprova, sem ajuste bloqueante; não consultou o grafo, leu o código direto) |

## Skills
Nenhuma.

## Impacto

<!-- gerado por `marvin --us` a partir do grafo; regerado a cada run — não edite à mão -->

Toca 3 nó(s) de código em 2 comunidade(s).

**Quem depende do que ela toca** (1, até 2 níveis) — é o que o QA precisa cobrir:
- `printStatus()  marvin.mjs:L1870`

**Outras US no mesmo código** — combine antes, não no merge:
- [US-14-codigo-em-ingles](../../../../Manutencao/codigo/ingles/US-14-codigo-em-ingles/Sobre.md) — 1 nó(s) em comum
- [US-17 — o `marvin` crava a versão com que montou a base](../../../../Manutencao/diagnostico/atualizacoes/US-17-carimbo-de-versao/Sobre.md) — 1 nó(s) em comum
- [US-30 — base mais nova não é rebaixada por um `marvin` mais velho](../../../../Manutencao/diagnostico/atualizacoes/US-30-base-a-frente-nao-rebaixa/Sobre.md) — 2 nó(s) em comum
- [US-35 — o alvo do Makefile casa errado (`tests:` vira `make test`)](../../../../Manutencao/diagnostico/comandos/US-35-makefile-regex/Sobre.md) — 1 nó(s) em comum
- [US-41 — o `--status` conta o custo dos subagentes, por papel](../../../../Manutencao/diagnostico/custo/US-41-custo-dos-subagentes/Sobre.md) — 1 nó(s) em comum
- [US-64 — desvio de papel no `--status`](../../../../Manutencao/diagnostico/custo/US-64-desvio-de-papel-no-status/Sobre.md) — 1 nó(s) em comum
- [US-65 — custo por US](../../../../Manutencao/diagnostico/custo/US-65-custo-por-us/Sobre.md) — 1 nó(s) em comum
- [US-04 — O passo 3 confunde backup com lixo de shell](../../../../Manutencao/diagnostico/passo-3/US-04-backup-nao-e-lixo/Sobre.md) — 1 nó(s) em comum
- [US-102 — número de US sem colisão](../../../../Manutencao/diagnostico/status/US-102-numero-de-us-sem-colisao/Sobre.md) — 1 nó(s) em comum
- [US-54 — ilha sem nome quando o arquivo começa com ponto](../../../../Manutencao/diagnostico/status/US-54-ilha-sem-nome/Sobre.md) — 1 nó(s) em comum
- [US-56 — o contexto fixo é vigiado na abertura de cada sessão](../../../../Manutencao/diagnostico/status/US-56-contexto-vigiado-na-abertura/Sobre.md) — 1 nó(s) em comum
- [US-74 — grafo velho e hook ausente viram alerta](../../../../Manutencao/diagnostico/status/US-74-grafo-velho-vira-alerta/Sobre.md) — 2 nó(s) em comum
- [US-78 — teto por documento e fragmento órfão](../../../../Manutencao/diagnostico/status/US-78-teto-por-documento/Sobre.md) — 2 nó(s) em comum
- [US-87 — o teto isenta US concluída e `Fontes/` vira raiz](../../../../Manutencao/diagnostico/status/US-87-teto-isenta-concluida-e-fontes-raiz/Sobre.md) — 2 nó(s) em comum
- [US-90 — o estado da US não envelhece](../../../../Manutencao/diagnostico/status/US-90-estado-que-nao-envelhece/Sobre.md) — 3 nó(s) em comum
- [US-99 — nota velha no `--status`](../../../../Manutencao/diagnostico/status/US-99-nota-velha-no-status/Sobre.md) — 2 nó(s) em comum
- [US-38 — graphify obrigatório nos projetos gerados](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-38-graphify-obrigatorio/Sobre.md) — 1 nó(s) em comum
- [US-40-linha-fora-da-tabela](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-40-linha-fora-da-tabela/Sobre.md) — 2 nó(s) em comum
- [US-55 — o ponytail instalado em outro projeto não conta como instalado aqui](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-55-ponytail-escopo/Sobre.md) — 1 nó(s) em comum
- [US-66 — o refresh do graphify não apaga nem duplica os nós da base](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-66-graphify-preserva-origem-doc/Sobre.md) — 1 nó(s) em comum
- [US-67 — ponytail desligado aparece como desligado](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-67-ponytail-enabledplugins/Sobre.md) — 1 nó(s) em comum
- [US-70 — o hook pós-commit refaz o lado dos docs do grafo](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-70-hook-refaz-docs-do-grafo/Sobre.md) — 2 nó(s) em comum
- [US-80 — o hook que atualiza o grafo vem ligado por padrão](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-80-hook-do-grafo-por-padrao/Sobre.md) — 2 nó(s) em comum
- [US-82 — o hook do grafo com `core.hooksPath` (husky) não mente](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-82-hook-do-grafo-com-hookspath/Sobre.md) — 2 nó(s) em comum
- [US-13 — Sessão numa git worktree escreve memória num diretório vazio, sem aviso](../../../../Manutencao/memoria/junction/US-13-worktree/Sobre.md) — 1 nó(s) em comum
- … e mais 59

## Rumo
- **19/12/2026** — aberta (anotada).
- **19/12/2026** — refinada. `tl` e `po` em paralelo, sem divergência técnica. Dois pontos ficaram como ❓ do dono (local da US; GLOBAL na lista). Decisões do crivo: lista por fonte e não por id do ECC; ordenar uma cópia; hook fica com uma linha.

- **20/12/2026** — implementada. `dev-back` fez, `qa` e `tl` conferiram. Os dois ❓ do dono seguem em aberto e valem as propostas (US fica em `time/roteamento`; GLOBAL fora da lista). Limites: as ações de `onde_paramos.md`, `MEMORY.md`, ECC e descrições do projeto não têm teste (só a de `AGENTS.md` tem); o `--status` e o passo 4b da instalação chamam a mesma função mas não foram rodados com a lista; ECC e descrições do projeto não apareceram em nenhum dos três `--check`, então o texto delas não foi visto na prática; o caso "total exatamente no teto" é só leitura do código (`>`); o ramo `OLD_LAYOUT` não tem teste.

## Evidência
20/12/2026: `node teste.mjs` 822 passaram, 0 falharam, 0 pulados (818 + 4 do bloco novo); READMEs em 822. `qa`, `--check` só leitura nos dois projetos de campo: o maior projeto, 15.138 tk, listou `onde_paramos.md` 4.811, `AGENTS.md` 4.250 e `MEMORY.md` 1.409; o menor, 8.221 tk, listou `AGENTS.md` 3.721, `onde_paramos.md` 905 e `MEMORY.md` 698; os dois em ordem decrescente, sem linha GLOBAL, ações da tabela. Os totais subiram em relação aos 13,3k e 7,7k de 16/12 (a nota do maior cresceu); este repo (5.753 tk) não imprime a lista. `tl`: aprova.
