---
tipo: us
estado: concluida
pai: ../Sobre.md
name: US-120-nota-forcar-hierarquizacao
description: "O `--status --curto` passa a dizer o que pausar quando a nota onde_paramos passa de um teto de itens, e acusa pausada fora da seção Pausadas; o script não escreve na nota."
---
# US-120 — nota `onde_paramos`: do aviso de tamanho ao aviso acionável

**Por quê:** a [issue #12](https://github.com/Josuebmota/Marvin/issues/12) mediu no heim-development (Marvin 3.4.5) a nota com **46 itens, 12 KB, ~3,1k tokens em toda sessão**; hoje o aviso só diz o tamanho (`NOTE_CEILING`, L419/486/1766) e foi preciso pausar 34 US e apagar 34 linhas por script. O `--pausar` mexe só no `Sobre.md` (L2056–2095).

**Pronto quando:**
1. Nota com mais linhas de US que o teto (constante nova ao lado de `NOTE_CEILING`) → o `--status --curto` lista as **candidatas a pausar** com o comando pronto (`marvin --us <caminho> --pausar "<motivo>"`).
2. US `pausada` linkada na nota **fora** da seção "Pausadas" → aviso, para o estado e a nota não divergirem sem ninguém ver.
3. **Nada é escrito** na nota (o script só lê). `teste.mjs` com a trava de cada item.

**Não entra:** o `--pausar` apagar a linha (escrita nova no arquivo do humano; contradiz a [US-73](../../script/US-73-estado-pausada/Sobre.md), que fixou a pausada aparecendo na nota); `--nota --enxugar` em lote; índice gerado por Feature (escreveria no `Sobre.md` da Feature, que é do humano, e o `--status` já agrupa por Epic, L1657).

## Perguntas
- ❓ 1. **Divergência `tl` × `po`:** o `tl` aceita o `--pausar` remover e o `--ativa` devolver a linha (com conferência antes−depois = 1, `Sobre.md` antes da nota, CRLF, segunda execução no-op); o `po` recusa, porque é escrita nova no arquivo do humano e desfaz a ❓ 1 da US-73. Saiu a versão do `po` (só aviso). Quer a remoção automática mesmo assim? Abre outra US, com `tl` no diff.
- ❓ 2. Teto de itens: 15 (o da issue)? O heim tinha 46 e a nota bem formada daqui tem ~2.
- ❓ 3. O aviso "pausada fora de Pausadas" vale também para o layout antigo (`08_Memoria/`, sem ponteiro por US)? Proposta: pular.

## Fluxos ligados
[organizacao-por-grafo](../../../../../Contexto/Arquitetura/organizacao-por-grafo.md) (a nota aponta, o nó guarda).

## Código tocado
- `marvin.mjs` — `printStatus`, `computeStatus` (aviso em L1766; `NOTE_CEILING` L419)
- `teste.mjs` — casos novos

## Time
Grafo (09/12/2026, fresco): `printFixedContext` → `printStatus`; `computeStatus` grau 27, tocado pelas US-16, 56, 73, 74, 76, 78, 87, 90 e 99 (muitos vizinhos: o `qa` confere regressão do `--status`). Sobrepõe a linha L1764–1766 com o item (6) da [US-122](../../script/US-122-melhorias-uso-com-muitas-us-em-paralelo/Sobre.md): **120 antes de 122**. Só leitura, sem `UPDATES`; toca só núcleo, então `tl` no diff (regra da ilha).

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| 1 aviso com candidatas e comando pronto | dev-back | Sonnet · médio | lógica de leitura em função grande (`computeStatus`), exige notar o que já existe | pendente |
| 2 aviso de pausada fora da seção + testes | dev-back | Sonnet · baixo | caso delimitado, regra do item 2 explícita | pendente |
| 3 ler o diff (núcleo: `tl` sempre) | tl | Opus · baixo | `marvin.mjs` é arquivo de núcleo; só leitura de aviso, então esforço baixo | pendente |
| conferir | qa | Sonnet · médio | `computeStatus` tem 27 de grau: regressão do `--status` e `--curto`, nada escrito na nota | pendente |

## Skills
Nenhuma.

## Impacto

<!-- gerado por `marvin --us` a partir do grafo; regerado a cada run — não edite à mão -->

Toca 2 nó(s) de código em 2 comunidade(s).

Nada depende do que ela toca — folha do grafo.

**Outras US no mesmo código** — combine antes, não no merge:
- [US-14-codigo-em-ingles](../../../../Manutencao/codigo/ingles/US-14-codigo-em-ingles/Sobre.md) — 1 nó(s) em comum
- [US-17 — o `marvin` crava a versão com que montou a base](../../../../Manutencao/diagnostico/atualizacoes/US-17-carimbo-de-versao/Sobre.md) — 1 nó(s) em comum
- [US-30 — base mais nova não é rebaixada por um `marvin` mais velho](../../../../Manutencao/diagnostico/atualizacoes/US-30-base-a-frente-nao-rebaixa/Sobre.md) — 1 nó(s) em comum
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
- [US-87 — o teto isenta US concluída e `Fontes/` vira raiz](../../../../Manutencao/diagnostico/status/US-87-teto-isenta-concluida-e-fontes-raiz/Sobre.md) — 1 nó(s) em comum
- [US-90 — o estado da US não envelhece](../../../../Manutencao/diagnostico/status/US-90-estado-que-nao-envelhece/Sobre.md) — 2 nó(s) em comum
- [US-99 — nota velha no `--status`](../../../../Manutencao/diagnostico/status/US-99-nota-velha-no-status/Sobre.md) — 1 nó(s) em comum
- [US-38 — graphify obrigatório nos projetos gerados](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-38-graphify-obrigatorio/Sobre.md) — 1 nó(s) em comum
- [US-40-linha-fora-da-tabela](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-40-linha-fora-da-tabela/Sobre.md) — 1 nó(s) em comum
- [US-55 — o ponytail instalado em outro projeto não conta como instalado aqui](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-55-ponytail-escopo/Sobre.md) — 1 nó(s) em comum
- [US-66 — o refresh do graphify não apaga nem duplica os nós da base](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-66-graphify-preserva-origem-doc/Sobre.md) — 1 nó(s) em comum
- [US-67 — ponytail desligado aparece como desligado](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-67-ponytail-enabledplugins/Sobre.md) — 1 nó(s) em comum
- [US-70 — o hook pós-commit refaz o lado dos docs do grafo](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-70-hook-refaz-docs-do-grafo/Sobre.md) — 1 nó(s) em comum
- [US-80 — o hook que atualiza o grafo vem ligado por padrão](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-80-hook-do-grafo-por-padrao/Sobre.md) — 1 nó(s) em comum
- [US-82 — o hook do grafo com `core.hooksPath` (husky) não mente](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-82-hook-do-grafo-com-hookspath/Sobre.md) — 2 nó(s) em comum
- [US-13 — Sessão numa git worktree escreve memória num diretório vazio, sem aviso](../../../../Manutencao/memoria/junction/US-13-worktree/Sobre.md) — 1 nó(s) em comum
- … e mais 49

## Rumo
- **09/12/2026** — implementada: `NOTE_ITEMS_CEILING = 15` e aviso de pausada fora da seção Pausadas em `computeStatus` (só leitura, nada escrito na nota); ❓2 = 15 e ❓3 = layout antigo pulado (não tem ponteiros), ❓1 ficou como versão do `po` (só aviso). `qa` e `tl` aprovaram; o `tl` notou que pausada em "Travado" também avisa, e é o desejado pela US-73.
- **09/12/2026** — anotada da issue #12 e refinada na mesma sessão; escopo cortado pelo `po` (aviso, sem escrita) e a escrita automática ficou na ❓ 1 por causa da divergência.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->

- `node teste.mjs`: 735 passaram (eram 727); 8 casos novos no bloco 9w7 (teto 15 vs 16, comando `--pausar`, nota intacta byte a byte, pausada dentro e fora de Pausadas, exit code igual). Commit desta sessão.
