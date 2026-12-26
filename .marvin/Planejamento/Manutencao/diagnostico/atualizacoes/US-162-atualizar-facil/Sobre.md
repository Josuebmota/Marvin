---
tipo: us
estado: refinada
pai: ../Sobre.md
---
# US-162 — O `marvin` atualiza sozinho o que ninguém editou

**Por quê:** pedido do dono (25/12/2026): a atualização de versão nos projetos precisa ser "realmente boa, e fácil de fazer". Medido em 26/12: projeto montado na 3.0.0 e **nunca editado** recebe 34 avisos para resolver à mão; depois do `--regenerar` sobram 4, e a abertura manda usar o `/retomar`, que não os resolve. Em 10 bases reais, 91 de 126 textos gerados não têm nenhuma linha do dono.
**Pronto quando:**
1. Projeto nunca editado, montado em 2.10.0, 3.0.0 e 3.4.6, com uma rodada de `marvin`: 0 avisos de "missing", 0 "linhas suas" e nenhum aviso na abertura seguinte.
2. Uma linha acrescentada, trocada ou **apagada** pelo dono: o arquivo fica byte a byte igual e aparece uma vez no resumo, com o que falta.
3. Título do `CLAUDE.md` e stack do `agents/README.md` mudados à mão continuam como estavam. No `ferramentas.md` só muda o trecho explicativo.
4. Toda troca tem cópia conferida antes; uma que não bate para a rodada sem trocar nada. As cópias não aparecem no `git status`.
5. Arquivo citado em `não atualizar:` não é tocado; o resumo ensina a linha e mostra a cópia para voltar atrás.
6. Depois de `git stash` ou de queda no meio, a rodada seguinte termina. Marvin mais velho que a base não troca nada; texto novo com o mesmo número de versão chega.
7. A abertura só cita o que o `/retomar` resolve e traz o comando exato; provado com base anterior à 3.4.1 e com global velha junto de clone novo. Base à frente do Marvin instalado diz a versão necessária.
8. O `--dry-run` lista as mesmas trocas e avisos da rodada real. A segunda rodada não muda nada nem cria cópia. Arquivo CRLF continua CRLF.
9. O resumo final tem até 3 linhas: o que entrou, o que é do dono, onde está a cópia.
10. O `/retomar` avisa quando há versão nova no npm e mostra o comando; sem rede, segue calado.
11. O `teste.mjs` falha se o texto atual de um arquivo gerado não estiver na lista de impressões.

**Não entra:** `AGENTS.md`, notas, US, `Contexto/Sobre.md`, agentes e skills; juntar texto em arquivo editado ([US-167](../US-167-texto-novo-pronto-para-aceitar/Sobre.md)); atualizar todos os projetos de uma vez; o Marvin instalar a si mesmo; comando de desfazer.

**Depende de:** US-166

## Fluxos ligados
- [Montagem](../../../../../Contexto/Fluxos/montagem.md)

## Código tocado
- `marvin.mjs` — `writeIfMissing` (5604) e os blocos de escrita (6426, 6542, 6606 a 6834, 7392), `UPDATES` e a impressão dos avisos (7939 a 8239), `REGENERAR` (5549 e 8244), `staleBase` (2623), a linha da abertura (2685) e o texto do `/retomar` (6614)
- `teste.mjs` — 3621, 3645 a 3672 e casos novos
- `AGENTS.md` — adendo ao invariante 2
- `docs/atualizar.pt-BR.md` e `docs/upgrading.md`

## Time
| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| medir quantos textos batem exato nas bases reais, só leitura, sem citar nome | qa | Sonnet · médio | os 91 foram contados por linha, que não vê linha apagada | pendente |
| gerar a lista de impressões e implementar, com teste antes | dev-back | Sonnet · alto | reescreve arquivo no disco dos outros | pendente |
| 22 versões atualizadas, edições de propósito, queda, stash, execuções juntas | qa | Sonnet · médio | partida | pendente |
| ler o diff | tl | Opus · alto | muda o invariante 2 e sobrescreve arquivo | pendente |

Grafo (25/12/2026, fresco): `staleBase` ← `startPanel` (o alerta do painel muda junto); `REGENERAR` e `writeIfMissing` sem dependentes.

## Skills
_(procedimento que vai repetir — proposta aqui, SKILL.md na segunda vez)_

## Impacto

<!-- gerado por `marvin --us` a partir do grafo; regerado a cada run — não edite à mão -->

Toca 4 nó(s) de código em 3 comunidade(s).

Nada depende do que ela toca — folha do grafo.

**Outras US no mesmo código** — combine antes, não no merge:
- [US-14-codigo-em-ingles](../../../codigo/ingles/US-14-codigo-em-ingles/Sobre.md) — 2 nó(s) em comum
- [US-166 — O Marvin lembra as ferramentas e a abertura chama o Marvin certo](../US-166-lembrar-ferramentas-e-abertura-certa/Sobre.md) — 1 nó(s) em comum
- [US-17 — o `marvin` crava a versão com que montou a base](../US-17-carimbo-de-versao/Sobre.md) — 1 nó(s) em comum
- [US-27 — atualizar a base do Marvin com o que o próprio Marvin gera](../US-27-atualizar-a-base-do-marvin/Sobre.md) — 1 nó(s) em comum
- [US-30 — base mais nova não é rebaixada por um `marvin` mais velho](../US-30-base-a-frente-nao-rebaixa/Sobre.md) — 1 nó(s) em comum
- [US-35 — o alvo do Makefile casa errado (`tests:` vira `make test`)](../../comandos/US-35-makefile-regex/Sobre.md) — 1 nó(s) em comum
- [US-41 — o `--status` conta o custo dos subagentes, por papel](../../custo/US-41-custo-dos-subagentes/Sobre.md) — 1 nó(s) em comum
- [US-64 — desvio de papel no `--status`](../../custo/US-64-desvio-de-papel-no-status/Sobre.md) — 1 nó(s) em comum
- [US-65 — custo por US](../../custo/US-65-custo-por-us/Sobre.md) — 1 nó(s) em comum
- [US-04 — O passo 3 confunde backup com lixo de shell](../../passo-3/US-04-backup-nao-e-lixo/Sobre.md) — 1 nó(s) em comum
- [US-102 — número de US sem colisão](../../status/US-102-numero-de-us-sem-colisao/Sobre.md) — 1 nó(s) em comum
- [US-54 — ilha sem nome quando o arquivo começa com ponto](../../status/US-54-ilha-sem-nome/Sobre.md) — 1 nó(s) em comum
- [US-56 — o contexto fixo é vigiado na abertura de cada sessão](../../status/US-56-contexto-vigiado-na-abertura/Sobre.md) — 1 nó(s) em comum
- [US-74 — grafo velho e hook ausente viram alerta](../../status/US-74-grafo-velho-vira-alerta/Sobre.md) — 1 nó(s) em comum
- [US-78 — teto por documento e fragmento órfão](../../status/US-78-teto-por-documento/Sobre.md) — 1 nó(s) em comum
- [US-87 — o teto isenta US concluída e `Fontes/` vira raiz](../../status/US-87-teto-isenta-concluida-e-fontes-raiz/Sobre.md) — 1 nó(s) em comum
- [US-90 — o estado da US não envelhece](../../status/US-90-estado-que-nao-envelhece/Sobre.md) — 1 nó(s) em comum
- [US-99 — nota velha no `--status`](../../status/US-99-nota-velha-no-status/Sobre.md) — 1 nó(s) em comum
- [US-38 — graphify obrigatório nos projetos gerados](../../../ferramentas-opcionais/adaptadores/US-38-graphify-obrigatorio/Sobre.md) — 2 nó(s) em comum
- [US-40-linha-fora-da-tabela](../../../ferramentas-opcionais/adaptadores/US-40-linha-fora-da-tabela/Sobre.md) — 1 nó(s) em comum
- [US-43 — o grafo como rota de busca, só depois da medição](../../../ferramentas-opcionais/adaptadores/US-43-grafo-rota-de-busca/Sobre.md) — 1 nó(s) em comum
- [US-55 — o ponytail instalado em outro projeto não conta como instalado aqui](../../../ferramentas-opcionais/adaptadores/US-55-ponytail-escopo/Sobre.md) — 1 nó(s) em comum
- [US-66 — o refresh do graphify não apaga nem duplica os nós da base](../../../ferramentas-opcionais/adaptadores/US-66-graphify-preserva-origem-doc/Sobre.md) — 1 nó(s) em comum
- [US-67 — ponytail desligado aparece como desligado](../../../ferramentas-opcionais/adaptadores/US-67-ponytail-enabledplugins/Sobre.md) — 1 nó(s) em comum
- [US-70 — o hook pós-commit refaz o lado dos docs do grafo](../../../ferramentas-opcionais/adaptadores/US-70-hook-refaz-docs-do-grafo/Sobre.md) — 1 nó(s) em comum
- … e mais 75

## Rumo
- **25/12/2026** — aberta e anotada. Reaproveita [US-17](../US-17-carimbo-de-versao/Sobre.md), [US-30](../US-30-base-a-frente-nao-rebaixa/Sobre.md), US-58 (`--regenerar`) e US-62 (`/retomar` sincroniza).
- **26/12/2026** — refinada com `po`, `tl` e uma crítica independente. Sem comando novo: é o próprio `marvin`, que o `/retomar` já roda.
- **Como saber que ninguém editou:** impressão digital do conteúdo, comparada com uma lista dentro do `marvin.mjs` com os textos já publicados. São cerca de 60 impressões para 22 versões e 82 commits. O que não bater conta como do dono e não é tocado. No `CLAUDE.md` e no `agents/README.md`, os trechos que variam por projeto ficam fora da prova e são levados do arquivo velho para o novo.
- **Descartado:** arquivo de registro `gerados.json` (provado: depois de `git stash` ou queda, congela o guia em silêncio); trava pelo número da versão (quem usa o clone não receberia); comparar só linhas (não vê o que o dono apagou).
- Carimbo recente não prova conteúdo em dia: uma base real diz 3.5.0 e tem 17 seções faltando.
- Projetos pela instalação global só recebem isso depois de publicar no npm.
- **Decisão do dono (26/12/2026), invariante 2:** aprovado. Passa a ser "arquivo existente não é sobrescrito, **exceto** texto gerado pelo Marvin, provado intacto e com cópia conferida", e atualiza direto, sem perguntar a cada vez. O `AGENTS.md` muda junto com o código desta US, não antes.
- **Decisão do dono (26/12/2026), npm:** aprovado. O `/retomar` consulta o npm e diz que saiu Marvin novo, com o comando; em silêncio se falhar. Nunca na abertura.
- **Decisão do dono (26/12/2026), fila:** a US-166 e esta passam na frente da US-155, porque a 155, a 157 e a 164 mudam texto gerado e virariam mais avisos nos projetos.
- **Para repetir as medições** (pasta `Marvin-us162-trabalho`, ao lado do repositório; perfil falso): `lab.mjs A<n>` conta os avisos por versão, `real.mjs` compara textos por linha, só leitura, e `tl/commits.mjs` gera as impressões dos textos antigos.
- **Medido na crítica:** hoje o `--regenerar --dry-run` numa base 3.0.0 lista 32 avisos e a rodada real 3, porque o ensaio lê o disco ainda velho. É a origem do item 8. A cópia de segurança também entra no git do projeto (8 arquivos numa rodada): é a origem do item 4.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
