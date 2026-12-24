---
tipo: us
estado: refinada
pai: ../Sobre.md
---
# US-155 — O Marvin sabe lidar com a janela de contexto, em qualquer ferramenta

**Por quê:** pedido do Josué (23/12/2026): o Marvin deve saber lidar com a janela de contexto, independente do orquestrador pai. Hoje há só a regra do rodapé do `/retomar`, "a sessão já está longa", sem número. Medido neste projeto (sessão principal, Claude Code): turnos acima de 300 mil tokens são 27% dos turnos e **52% do custo**; acima de 400 mil, 16% e 36%. Um turno acima de 400 mil custa perto de 4 vezes um entre 100 e 200 mil.
**Pronto quando:**
1. `marvin --janela`, só leitura, imprime em até 3 linhas o tamanho da janela da **sessão principal**, a faixa e a ação. Lê só o fim da transcrição da sessão atual (`CLAUDE_CODE_SESSION_ID`), nunca "a mais recente", e não chama `computeSpend`.
2. Bordas das faixas testadas; turno de subagente ignorado; `message.id` repetido conta uma vez; logo depois de compactar, diz "sem medida ainda".
3. Fora do Claude Code, sem a variável ou sem o arquivo: diz "sem medida nesta ferramenta" e sai 0. Nunca estima.
4. Nada escrito: árvore e perfil iguais antes e depois. Nada do texto da conversa é impresso ou guardado.
5. A regra mora num lugar só, neutro, fora da pasta do Claude; `/retomar`, `/fechar` e a *Higiene de sessão* apontam para ela. O `AGENTS.md` e o contexto fixo não crescem: troca de texto, não soma.
6. Marcas em `UPDATES`; rodar duas vezes não duplica; `--dry-run` não escreve; `node teste.mjs` verde e a contagem igual nos dois READMEs.
7. No Claude Code, `--janela` lê (nunca escreve) o teto de resumo já configurado, em `modelSettings.<modelo>.autoCompactWindow` do `settings.json` global, e só sugere baixar se estiver acima de 400 mil. Chave ausente ou de outro formato: "não deu para saber", sem chute.
8. Conferido depois, não no fechamento: nas 15 sessões seguintes, o custo acima de 300 mil cai de 52% para 35% ou menos, sem subir o custo por US. Se não cair, a US falhou.

## Faixas (medidas só no Claude Code, neste projeto)
| Janela | Ação | Por quê |
|---|---|---|
| até 200 mil | segue | a sessão já nasce com cerca de 110 mil; trocar aqui quase não reduz |
| 200 a 300 mil | segue; troca só se o assunto mudou | trocar de chat custa uns 10 turnos de releitura e só se paga depois de ~29 |
| acima de 300 mil | termina a etapa, registra na US e propõe chat novo com a primeira frase pronta | a troca se paga em ~8 turnos |
| acima de 400 mil | o mesmo, e não começa etapa nova | a troca se paga em 3 a 4 turnos |

Exceção em qualquer faixa: correção feita e não validada, ou descoberta não escrita. Primeiro registra, depois troca. O aviso nunca interrompe nem bloqueia.

## Não entra
- Tabela com a janela de cada modelo: envelhece, e o custo acompanha o tamanho, não a porcentagem.
- Leitor de Codex, Gemini e agy: na sessão do Codex aberta, os campos vieram zerados; no Gemini o formato não foi conferido.
- O Marvin mudar a configuração de compactação de qualquer ferramenta, resumir ou abrir chat sozinho.
- Devolução curta do subagente (US-140) e pacote de contexto ([US-154](../US-154-pacote-de-contexto-por-atividade/Sobre.md)).

## Fatias
- **0, sem código (dono): feita em 23/12/2026.** O Josué baixou o teto de resumo automático do Opus de 1 milhão para 400 mil; conferido na configuração global do Claude Code.
- **1, esta US:** comando, regra e ponteiros. Cabe em um chat.
- **2, US nova:** aviso automático a cada mensagem (hook `UserPromptSubmit`), mudo abaixo do corte, e a linha por faixa no `--status`.

## Decisões do Josué (23/12/2026: "Ok" às três, como estavam escritas)
- ✅ Baixar o teto de resumo do Opus de 1 milhão para 400 mil? `tl` e a sessão recomendam. Risco: o resumo perde detalhe, então o estado tem de estar na US.
- ✅ **Corte em 300 mil** (a posição do `po`). o `po` avisa a partir de 300 mil; o `tl`, de 400 mil. As faixas acima seguem o `po`, que mediu quando a troca se paga.
- ✅ **Aviso automático na fatia 2, como opção que se liga.** o `po` quer já nesta US, porque sem ele a regra depende de alguém lembrar; o `tl` quer medir antes, porque roda a cada mensagem. Aqui ficou na fatia 2, como opção que se liga.

## Fluxos ligados
- [delegação](../../../../../Contexto/Fluxos/delegacao.md)

## Código tocado
- `marvin.mjs` — `MEM` (413; o bloco `--janela` entra logo depois), ajuda (~238), `AI_GUIDE` (4337), `/retomar` (5246) e `/fechar` (5344) gerados, *Higiene de sessão* (5825), `UPDATES` (6534)
- `teste.mjs` — casos do *Pronto quando*; limpar `CLAUDE_CODE_SESSION_ID` do ambiente
- `README.md` — flag nova e contagem
- `README.pt-BR.md` — idem

## Time
| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| faixas, escopo e desenho | tl + po | Opus · médio | julgamento; feito no refino | feito |
| comando, textos gerados, `UPDATES` e testes | dev-back | Sonnet · médio | `UPDATES` e template já quebraram antes | pendente |
| verificar: duas sessões, sem variável, após compactar, nada escrito | qa | Sonnet · baixo | casos listados no *Pronto quando* | pendente |
| ler o diff | tl | Opus · baixo | mexe em `UPDATES` e em texto gerado; diff pequeno | pendente |
| medir de novo após 15 sessões | scout | Haiku · baixo | repetir a mesma conta | pendente |

Grafo (23/12/2026, fresco): `computeSpend` → `buildStatus`, `computeStatus`, e por isso não é tocado; `MEM`, `AI_GUIDE` e `UPDATES` sem nó (constantes), localizados por busca.

## Skills
Nenhuma proposta ainda.

## Impacto

<!-- gerado por `marvin --us` a partir do grafo; regerado a cada run — não edite à mão -->

Toca 4 nó(s) de código em 2 comunidade(s).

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
- [US-87 — o teto isenta US concluída e `Fontes/` vira raiz](../../../../Manutencao/diagnostico/status/US-87-teto-isenta-concluida-e-fontes-raiz/Sobre.md) — 3 nó(s) em comum
- [US-90 — o estado da US não envelhece](../../../../Manutencao/diagnostico/status/US-90-estado-que-nao-envelhece/Sobre.md) — 3 nó(s) em comum
- [US-99 — nota velha no `--status`](../../../../Manutencao/diagnostico/status/US-99-nota-velha-no-status/Sobre.md) — 2 nó(s) em comum
- [US-38 — graphify obrigatório nos projetos gerados](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-38-graphify-obrigatorio/Sobre.md) — 1 nó(s) em comum
- [US-40-linha-fora-da-tabela](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-40-linha-fora-da-tabela/Sobre.md) — 2 nó(s) em comum
- [US-55 — o ponytail instalado em outro projeto não conta como instalado aqui](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-55-ponytail-escopo/Sobre.md) — 1 nó(s) em comum
- [US-66 — o refresh do graphify não apaga nem duplica os nós da base](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-66-graphify-preserva-origem-doc/Sobre.md) — 1 nó(s) em comum
- [US-67 — ponytail desligado aparece como desligado](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-67-ponytail-enabledplugins/Sobre.md) — 1 nó(s) em comum
- [US-70 — o hook pós-commit refaz o lado dos docs do grafo](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-70-hook-refaz-docs-do-grafo/Sobre.md) — 2 nó(s) em comum
- [US-80 — o hook que atualiza o grafo vem ligado por padrão](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-80-hook-do-grafo-por-padrao/Sobre.md) — 3 nó(s) em comum
- [US-82 — o hook do grafo com `core.hooksPath` (husky) não mente](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-82-hook-do-grafo-com-hookspath/Sobre.md) — 1 nó(s) em comum
- [US-13 — Sessão numa git worktree escreve memória num diretório vazio, sem aviso](../../../../Manutencao/memoria/junction/US-13-worktree/Sobre.md) — 2 nó(s) em comum
- … e mais 67

## Rumo
- **23/12/2026** — aberta.
- **23/12/2026** — anotada a pedido do Josué. A medir no refino: se as faixas valem para Codex e Gemini, e quanto uma troca de chat custa em releitura. Relacionadas: US-06 (hook de sessão), US-37 (sessões curtas) e US-140 (devolução curta).
- **23/12/2026** — refinada com `tl` e `po`. Descobertas: a sessão já nasce com ~110 mil tokens, e só ~5% disso é do Marvin (merece US própria); as 21 compactações foram todas automáticas; o teto do Opus está em 1 milhão. Durante o refino o `tl` rodou `marvin --version`, flag que não existe, e o script fez a montagem completa: nada versionado mudou. Flag desconhecida deveria ser recusada (US própria).
- **23/12/2026** — ordem no backlog, aprovada pelo Josué: 2ª, a que mais economiza. Faltam as três respostas dele.
- **23/12/2026** — o Josué respondeu "Ok" às três perguntas. O teto do resumo ainda não foi mudado na máquina dele. No mesmo recado, sobre a US-149, ele disse que não usa o `/fechar` porque nada obriga: é argumento a favor de fazer a fatia 2 logo depois da 1.
- **23/12/2026** — o Josué baixou o teto e perguntou por que o Marvin não percebeu sozinho. Dá para perceber: o valor fica no `settings.json` global. Virou o item 7 do *Pronto quando*. A chave foi vista nesta máquina, não na documentação: conferir antes de implementar.
- **23/12/2026** — a etapa do `dev-back` roda **duas vezes**, Haiku · alto e Sonnet · alto, cada uma no seu worktree do mesmo commit: é o par da [US-112](../../roteamento/US-112-par-medido-haiku-vs-sonnet/Sobre.md). `qa` e `tl` leem sem saber quem fez; só a aceita entra. Vem depois da US-159.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
