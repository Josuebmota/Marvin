---
tipo: us
estado: concluida
pai: ../Sobre.md
---
# US-158 — O painel mostra a atividade real dos agentes

**Por quê:** pedido do Josué (23/12/2026): ele viu a lista *Atividade* do protótipo da [US-151](../US-151-painel-organizacao-e-estilo/Sobre.md) e achou que os agentes estavam trabalhando de verdade. Era exemplo. "Podemos já implementar isso para ficar real?" A fonte já existe: os registros do Claude Code deste projeto, que o custo do `--status` lê.
**Pronto quando:**
1. `marvin --painel` mostra quem trabalhou e quem está trabalhando agora: papel, ação (lendo, procurando, editando, testando, pesquisando, comandando), US quando houver, início, fim e duração. Vale para a sessão principal, os subagentes e os agentes de workflow.
2. Atualiza sozinho, sem recarregar e sem subir a versão do estado das notas (os testes da US-144 sobre `versao` continuam valendo).
3. **Só este projeto:** lê apenas a pasta de registros derivada da raiz deste repositório. Sessão de outro projeto nunca aparece, e a tela diz de que pasta é, sem mostrar caminho pessoal.
4. **Nada de conteúdo:** não saem no JSON nem na tela o texto do pedido, da resposta, do comando ou do resultado, nome de arquivo, id de sessão nem custo.
5. Não inventa: sem registro (outra ferramenta, projeto novo), diz que não há; quando não dá para saber se terminou, diz "sem sinal há X min", nunca "trabalhando".
6. Leve: registro grande não trava a tela; leitura incremental, com teto de janela e de linhas. Nada é escrito no disco. Zero dependência.
7. Mesmas defesas da US-144 (só `127.0.0.1`, `Host`, origem, `GET`), com testes; os dois READMEs acompanham.

**Não entra:** a cara nova do painel (fatias da US-151), o prédio, responder pela tela (US-156), registros do Codex e do Gemini, sessões abertas em worktree ou subpasta (têm outra pasta de registro; a tela avisa).

## Fluxos ligados
_(link para ../../../../../Contexto/Fluxos/<fluxo>.md — fluxo sem nota ganha uma agora)_

## Código tocado
- `marvin.mjs` — `startPanel`, `panelSignature`, `panelHtml`, `panelCss`, `panelClient`, uma função nova que lê os registros, `--help`
- `teste.mjs`
- `README.md`, `README.pt-BR.md`

## Time
| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| contrato, limites e escopo | tl + po | Opus · médio | passa a ler fora da pasta do projeto | feito |
| implementar com testes | dev-back | Sonnet · alto | sinal alto: lê fora do projeto e roda dentro do servidor | feito |
| conferir com registro real e hostil | qa | Sonnet · médio | matriz de casos, vazamento e desempenho | feito |
| ler o diff | tl | Opus · médio | quem decide não executa | feito |
| ver a tela de verdade | dono | — | foi o passo que faltou na US-144 | feito |

## Skills
_(procedimento que vai repetir — proposta aqui, SKILL.md na segunda vez)_

## Impacto

<!-- gerado por `marvin --us` a partir do grafo; regerado a cada run — não edite à mão -->

Toca 3 nó(s) de código em 2 comunidade(s).

Nada depende do que ela toca — folha do grafo.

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
- [US-74 — grafo velho e hook ausente viram alerta](../../../../Manutencao/diagnostico/status/US-74-grafo-velho-vira-alerta/Sobre.md) — 1 nó(s) em comum
- [US-78 — teto por documento e fragmento órfão](../../../../Manutencao/diagnostico/status/US-78-teto-por-documento/Sobre.md) — 1 nó(s) em comum
- [US-87 — o teto isenta US concluída e `Fontes/` vira raiz](../../../../Manutencao/diagnostico/status/US-87-teto-isenta-concluida-e-fontes-raiz/Sobre.md) — 2 nó(s) em comum
- [US-90 — o estado da US não envelhece](../../../../Manutencao/diagnostico/status/US-90-estado-que-nao-envelhece/Sobre.md) — 2 nó(s) em comum
- [US-99 — nota velha no `--status`](../../../../Manutencao/diagnostico/status/US-99-nota-velha-no-status/Sobre.md) — 2 nó(s) em comum
- [US-38 — graphify obrigatório nos projetos gerados](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-38-graphify-obrigatorio/Sobre.md) — 1 nó(s) em comum
- [US-40-linha-fora-da-tabela](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-40-linha-fora-da-tabela/Sobre.md) — 2 nó(s) em comum
- [US-55 — o ponytail instalado em outro projeto não conta como instalado aqui](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-55-ponytail-escopo/Sobre.md) — 1 nó(s) em comum
- [US-66 — o refresh do graphify não apaga nem duplica os nós da base](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-66-graphify-preserva-origem-doc/Sobre.md) — 1 nó(s) em comum
- [US-67 — ponytail desligado aparece como desligado](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-67-ponytail-enabledplugins/Sobre.md) — 1 nó(s) em comum
- [US-70 — o hook pós-commit refaz o lado dos docs do grafo](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-70-hook-refaz-docs-do-grafo/Sobre.md) — 2 nó(s) em comum
- [US-80 — o hook que atualiza o grafo vem ligado por padrão](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-80-hook-do-grafo-por-padrao/Sobre.md) — 2 nó(s) em comum
- [US-82 — o hook do grafo com `core.hooksPath` (husky) não mente](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-82-hook-do-grafo-com-hookspath/Sobre.md) — 1 nó(s) em comum
- [US-13 — Sessão numa git worktree escreve memória num diretório vazio, sem aviso](../../../../Manutencao/memoria/junction/US-13-worktree/Sobre.md) — 1 nó(s) em comum
- … e mais 69

## Rumo
- **23/12/2026** — aberta.
- **23/12/2026** — volta a ativa
- **23/12/2026** — implementada: `GET /api/atividade`, evento `atividade` à parte do estado das notas e a seção *Atividade* no Quadro atual. Três rodadas de revisão (`tl`, `qa`, ataque). **Pegaram:** pasta errada em projeto com ponto ou espaço no caminho; US com letra caindo na US-mãe; agente de workflow com o início do lançamento (até 47 min exibidos para menos de 1 de trabalho); pedido com caminho repetido travando a leitura por 7 s; início depois do fim com o relógio atrasado. Tudo com teste que falha sem a correção.
- **Decidido onde `tl` e `po` divergiam:** vale o mais restrito. "Trabalhando" só com sinal há menos de 2 min; a sessão principal "respondeu", nunca "terminou"; papel fora da lista aparece como "outro".
- **Limites conhecidos:** sessão principal que espera um agente em primeiro plano por mais de 2 min aparece "sem sinal"; pedido só com imagem não abre turno; última linha acima de 4 MB some da lista; o formato dos registros é interno do Claude Code e pode mudar; não rodou em Linux nem macOS.
- **Achado à parte:** o Claude Code troca todo caractere que não é letra nem número no nome da pasta; o Marvin (`MEM`) troca só `:`, `\` e `/`. Em projeto com ponto, espaço ou `_` no caminho, a memória e o custo olham a pasta errada. O painel já lê as duas; o resto pede US própria.
- Grafo: símbolos novos sem nó, porque nada foi commitado; `startPanel` sem dependente; `panelSignature` só é usada por `startPanel`.
- **25/12/2026** — o Josué aprovou a tela; concluída.

## Evidência
- `node teste.mjs` no código final, Windows, 23/12/2026: saída 0, contagem 1026 igual à dos dois READMEs.
- `tl`: aceito, sem bloqueio. Painel aberto neste repositório mostrou a sessão principal e o `tl` trabalhando na hora.
- Tela aprovada pelo Josué em 25/12/2026. Commit `ed1ea11`; na suíte de 25/12 (total 1221), sem falhas.
