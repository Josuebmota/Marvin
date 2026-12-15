---
tipo: us
estado: concluida
pai: ../Sobre.md
---
# US-137-medir-descricoes-de-agentes-e-skills

**Por quê:** o `--check` mede o contexto fixo mas não conta as descrições de `.claude/agents` e `.claude/skills`, que entram em toda sessão (no Parci, ~2.100 tk, medidos por fora). Sem esse número não dá para saber quanto o ECC pesa nem se a [US-136](../US-136-capacidade-so-quando-a-atividade-pede/Sobre.md) vale a pena. Fatia A da US-136, parecer do `po` e do `tl` de 15/12/2026.
**Pronto quando:**
- `fixedContext()` soma, por origem, a `name` + `description` do frontmatter de cada `.claude/agents/*.md` e `.claude/skills/*/SKILL.md` (o corpo não conta: carrega só sob demanda). Duas linhas no `--check`/`--status`: "do ECC" (arquivo com a marca `# origem: ECC`) e "do projeto".
- `teste.mjs`: fixture com 3 agentes (1 com a marca do ECC) e 2 skills; o total é a soma das descrições; corpo grande não muda o número; sem `.claude/` não aparece linha nem erro.
- O número real do Parci e do Morfeu (sem nome no commit público) fica anotado na *Evidência* da US-136.
- Número de verificações atualizado nos dois READMEs; `node teste.mjs` verde.
- Regra de parada do `po`: se o ECC pesar menos de ~300 tk, a US-136b não segue.

**Não entra:** copiar ou apagar agente; modo sob demanda; mexer no `ECC_PLAN`; fundir `tl` e `po`.

## Fluxos ligados
[delegação](../../../../../Contexto/Fluxos/delegacao.md) · [equipe barata](../../../../../Contexto/Arquitetura/equipe-barata.md)

## Código tocado
- `marvin.mjs` — `fixedContext` (L455; `graphify affected`: `computeStatus` L1614, `printFixedContext` L488, `printStatus` L1893) · `printFixedContext`
- `teste.mjs` — casos do contexto fixo
- `README.md` e `README.pt-BR.md` — número de verificações

## Time
_(uma linha por etapa. Papéis: base tl · po · dev-front · dev-back · qa · scout; mais design/dba/sec/infra se a atividade pede, e o que ela não usa não entra. Modelo: a partida está no Equipe.md, o degrau mais barato que serve; subir exige motivo. Quem decide, tl/po, não é quem executa. Papel = agente do `.claude/agents`, com a skill da etapa depois do `·` quando houver. Etapa sem modelo trava a execução.)_

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| implementar a soma e o teste | dev-back | Sonnet · médio | escopo fechado em `fixedContext` e `teste.mjs` | pendente |
| verificar com fixture e rodar a suíte | qa | Sonnet · baixo | evidência do número, sem editar código | pendente |
| ler o diff | tl | Opus · médio | mexe no núcleo `marvin.mjs`; tl no diff, sempre | pendente |

Grafo: fresco (graph.json mais novo que o último commit). `fixedContext`: nó em L455, comunidade `computeStatus`, 3 dependentes acima.

## Skills
_(procedimento que vai repetir — proposta aqui, SKILL.md na segunda vez)_

## Impacto

<!-- gerado por `marvin --us` a partir do grafo; regerado a cada run — não edite à mão -->

Toca 3 nó(s) de código em 2 comunidade(s).

**Quem depende do que ela toca** (3, até 2 níveis) — é o que o QA precisa cobrir:
- `computeStatus()  marvin.mjs:L1609`
- `printFixedContext()  marvin.mjs:L487`
-   `printStatus()  marvin.mjs:L1821`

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
- [US-56 — o contexto fixo é vigiado na abertura de cada sessão](../../../../Manutencao/diagnostico/status/US-56-contexto-vigiado-na-abertura/Sobre.md) — 2 nó(s) em comum
- [US-74 — grafo velho e hook ausente viram alerta](../../../../Manutencao/diagnostico/status/US-74-grafo-velho-vira-alerta/Sobre.md) — 3 nó(s) em comum
- [US-78 — teto por documento e fragmento órfão](../../../../Manutencao/diagnostico/status/US-78-teto-por-documento/Sobre.md) — 3 nó(s) em comum
- [US-87 — o teto isenta US concluída e `Fontes/` vira raiz](../../../../Manutencao/diagnostico/status/US-87-teto-isenta-concluida-e-fontes-raiz/Sobre.md) — 3 nó(s) em comum
- [US-90 — o estado da US não envelhece](../../../../Manutencao/diagnostico/status/US-90-estado-que-nao-envelhece/Sobre.md) — 4 nó(s) em comum
- [US-99 — nota velha no `--status`](../../../../Manutencao/diagnostico/status/US-99-nota-velha-no-status/Sobre.md) — 3 nó(s) em comum
- [US-38 — graphify obrigatório nos projetos gerados](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-38-graphify-obrigatorio/Sobre.md) — 1 nó(s) em comum
- [US-40-linha-fora-da-tabela](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-40-linha-fora-da-tabela/Sobre.md) — 2 nó(s) em comum
- [US-55 — o ponytail instalado em outro projeto não conta como instalado aqui](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-55-ponytail-escopo/Sobre.md) — 1 nó(s) em comum
- [US-66 — o refresh do graphify não apaga nem duplica os nós da base](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-66-graphify-preserva-origem-doc/Sobre.md) — 2 nó(s) em comum
- [US-67 — ponytail desligado aparece como desligado](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-67-ponytail-enabledplugins/Sobre.md) — 1 nó(s) em comum
- [US-70 — o hook pós-commit refaz o lado dos docs do grafo](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-70-hook-refaz-docs-do-grafo/Sobre.md) — 2 nó(s) em comum
- [US-80 — o hook que atualiza o grafo vem ligado por padrão](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-80-hook-do-grafo-por-padrao/Sobre.md) — 2 nó(s) em comum
- [US-82 — o hook do grafo com `core.hooksPath` (husky) não mente](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-82-hook-do-grafo-com-hookspath/Sobre.md) — 3 nó(s) em comum
- [US-13 — Sessão numa git worktree escreve memória num diretório vazio, sem aviso](../../../../Manutencao/memoria/junction/US-13-worktree/Sobre.md) — 1 nó(s) em comum
- … e mais 55

## Rumo
- **15/12/2026** — aberta e refinada como fatia A da US-136 (crivo `tl` + `po`).
- **15/12/2026** — implementada (`dev-back`, `marvin.mjs` L485–514 e `teste.mjs`, 766 verificações verdes); `qa` e `tl` leram o diff e aprovaram, sem bloqueio. Falta: o número real do Parci e do Morfeu (só leitura) na *Evidência* da US-136, e a regra de parada do `po` (ECC abaixo de ~300 tk, a US-136b não segue). O teste manual de borda (frontmatter sem fechamento, arquivo vazio, skill sem `SKILL.md`) não rodou: o comando foi bloqueado; o `tl` leu o parser e diz que falha em silêncio.
- **15/12/2026** — teste de borda rodado à mão (frontmatter sem fechamento, arquivo vazio, skill sem `SKILL.md`): sem erro; só os 2 arquivos válidos contados (8 tk); projeto sem `.claude/` não imprime linha nem erro. Números reais medidos com `--check` (só leitura) e anotados na US-136. Concluída.
- **Limites conhecidos (`tl`):** (1) sem o clone do ECC na máquina, toda skill copiada conta como "do projeto" (agente não: usa a marca); (2) skill própria com o mesmo id de uma do catálogo conta como "do ECC"; (3) só entra o `.claude/` do projeto, não `~/.claude/agents|skills` nem plugins: a medida é um piso; (4) subpasta de `agents/` não é lida e arquivo sem frontmatter é pulado em silêncio; (5) bytes ÷ 4, como o resto da régua; (6) sugestão para a US-136b: o aviso do teto não diz o que fazer quando o peso vem das descrições.

## Evidência
`node teste.mjs`: 766 passaram (761 + 5 novos); `marvin.mjs` L485–514, `teste.mjs`, os dois READMEs; `qa` e `tl` aprovaram o diff; borda rodada à mão; medida real na [US-136](../US-136-capacidade-so-quando-a-atividade-pede/Sobre.md).
