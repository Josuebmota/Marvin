---
tipo: us
estado: concluida
pai: ../Sobre.md
---
# US-144-painel-vivo-do-projeto

**Por quê:** hoje, para saber o estado do projeto, o dono precisa pedir ao Claude ("como estamos?") ou abrir o `.status/index.html`, que é um arquivo estático gerado de vez em quando e de leitura ruim. Pedido do Josué em 19/12/2026: um painel geral do Marvin, no estilo de um ClickUp (visual bom), integrado ao graphify, que rode como um servidor local e se atualize sozinho, para ele não precisar pedir o status.
**Pronto quando:**
1. Um comando (proposta: `marvin --painel`) sobe um servidor **só local** (127.0.0.1) que serve o painel do projeto atual; abrir o endereço no navegador mostra o estado de agora, sem rodar nenhum outro comando.
2. **Atualiza sozinho:** ao salvar uma nota (`Sobre.md`), mudar o `estado:`, commitar ou reconstruir o grafo, a tela muda em até alguns segundos, sem recarregar a página (observador de arquivos mais empurrão para o navegador). Teste vermelho se o observador for removido.
3. **Visões (a tela é o produto):**
   - **Quadro** por estado (anotada, refinada, ativa, pausada, concluída, cancelada), com cartões de US (número, nome, épico, ilha, papel e etapa do *Time*, dias sem Rumo);
   - **Por épico e feature** (a hierarquia que o `--status` já conhece), com barra de progresso e contagem de concluídas;
   - **Alertas** vindos do `marvin --status` (US parada sem Rumo, ativa com Evidência preenchida, ilhas que colidem no mesmo arquivo, contexto fixo acima do teto, base desatualizada);
   - **Página da US:** *Por quê*, *Pronto quando*, *Time*, *Rumo* e *Evidência* renderizados, com link para o arquivo.
4. **Integrada ao graphify:** na página da US, a vizinhança do *Código tocado* (quem depende do que ela toca e que outras US passam por ali, a mesma informação da seção *Impacto*), lida de `graphify-out/graph.json`; sem grafo, a tela diz "sem grafo" em vez de esconder, e mostra a idade do grafo.
5. **Só leitura nesta US.** O painel não grava nada no projeto (mudar estado continua pelos comandos de hoje).
6. Visual: legível a 1366×768 e a 375, tema claro e escuro, sem dependência de rede (nada de CDN), com um arquivo de estilo próprio. Aprovado pelo `design` na tela, não só por teste.
7. Segurança: escuta só em `127.0.0.1`, rejeita requisição com `Host` de outro nome (anti DNS rebinding), não serve nada fora do diretório do projeto, não expõe `.env`/segredos nem o conteúdo de `memory/` além do índice.
8. Funciona num projeto grande (há projeto de campo com mais de 450 US) sem travar: primeira tela em menos de 2 s medidos, e atualização incremental (não relê tudo a cada mudança).
9. `teste.mjs` ganha as travas (observador, JSON de estado, rota de arquivo fora do projeto, `Host` inválido); a suíte inteira do Marvin verde.

## Não entra
- Editar estado arrastando cartão (escrita): segunda US, depois de provar a leitura.
- Painel multiusuário, hospedado ou acessível pela rede.
- Gráficos de custo por US e consumo de tokens (têm US próprias: 41, 64 e 65).
- Substituir o `marvin --status` do terminal: ele continua, e o painel lê a mesma fonte (um único cálculo, sem segunda cópia da regra).

## ❓ Para o Josué
Nada a responder para começar; as recomendações valem até ele dizer o contrário:
- **Escopo do servidor:** um servidor por projeto, em porta fixa derivada do nome do projeto (o endereço não muda), e depois uma tela inicial que lista os projetos ligados. Recomendado: por projeto primeiro.
- **Escrita:** fica fora desta US (ver *Não entra*).

## Fluxos ligados
- O `marvin --status` e o `.status/index.html` (hoje estático), as US de status em `Manutencao/diagnostico/status` (54, 56, 74, 78, 87, 90, 99, 102, 103) e o grafo de código (`--graphify`, `graphify-out/graph.json`).

## Código tocado
- `marvin.mjs` — novo comando `--painel` e a leitura única do estado do projeto (a mesma que o `--status` usa)
- `teste.mjs` — as travas do item 9

## Time
| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| modelo de dados do estado e contrato JSON (uma só fonte com o `--status`) | `tl` | Opus · médio | decisão de rumo; evita segunda cópia da regra de estado | feito |
| layout do quadro, da hierarquia, dos alertas e da página da US (claro e escuro, 1366 e 375) | `design` | Sonnet · médio | é a reclamação principal: a leitura ruim | feito |
| revisão da superfície local antes do código | `sec` | Sonnet · médio | servidor que lê arquivos do projeto; furo no contrato custa menos que no código | feito |
| fonte única: `computeStatus` fatiado, cache de leitura, alertas com tipo | `dev-back` | Sonnet · médio | spec fechada pelo contrato; o `tl` lê antes da etapa seguinte | feito |
| servidor local, observador, empurrão ao navegador, rotas, segurança e vizinhança do grafo | `dev-back` | Sonnet · médio | núcleo técnico | feito |
| tela do painel | `dev-front` | Sonnet · médio | tela nova | feito |
| segurança local no código (host, caminho, vazamento) | `sec` | Sonnet · médio | confere o que o parecer exigiu | feito |
| matriz: projeto grande, atualização ao salvar, sem grafo, porta ocupada, claro e escuro | `qa` | Sonnet · médio | sobe: a matriz cresceu (navegador, 453 US, worktree) | feito |
| aprovar a tela no painel real | `design` | Sonnet · médio | o item 6 pede aprovação na tela, não só por teste | feito |
| ler o diff final | `tl` | Opus · médio | toca o `marvin.mjs`; quem decide não é quem executa | feito |

Grafo (22/12/2026, fresco: extraído 33 s depois do último commit): `computeStatus` e `writeStatusHtml` sem dependente (o grafo não vê chamada no nível do módulo; pela leitura, os blocos `--status` e `--higiene` chamam o primeiro); `loadGraph`, `usImpact`, `touchedByUS`, `planningNodes` → `computeStatus`; `readNode` → `computeStatus`, `planningNodes`; `docsGraph` → `computeStatus`, `mergeDocs`, `touchedByUS`, `writeStatusHtml`.

## Skills
Nenhuma proposta ainda.

## Referências visuais
Três vídeos curtos mandados pelo Josué em 22/12/2026. São inspiração: não se copia código nem desenho de template de terceiro. Não mudam o *Pronto quando*.

- [quadro de tarefas](https://www.instagram.com/p/DhFwoVbpNTo/) (buildindex.dev): colunas por estado com contagem; cartão com id, etiquetas, progresso em segmentos e data que muda de cor quando atrasa; lista lateral com barra de progresso; coluna de concluídas empilhada, que abre no clique; visão de carga por pessoa.
- [planejador pessoal](https://www.instagram.com/p/DhF6uGgRwJs/) (smartduke.studio): menu lateral só de ícones, abas, tema escuro em um clique, linha do tempo com marcador de agora, cartões de número grande com barra.
- [painel de hábitos](https://www.instagram.com/p/DhHeUdahCTd/) (codewithimrannn): visual calmo, mapa de consistência por semana, notas com filtro em etiquetas.

Páginas dos produtos, ambas pagas (só para olhar): [Day Planner](https://smartduke.studio/templates/day-planner) e [Softhour Planner](https://softhourplanner.app/). Do primeiro vale a coluna "a seguir" ao lado do resumo do dia: no painel, o próximo passo de cada US ativa e a fila.

**Para o `design`, dentro do que já está pedido:** o cartão mostra as etapas do *Time* como segmentos; concluídas e canceladas nascem empilhadas (há projeto com centenas); US parada sem Rumo ganha a cor de atraso; a hierarquia por épico vira a lista lateral com progresso.
**Candidatos, só com o sim do Josué:** mapa de consistência (US concluídas por semana, lido do git) e visão por papel (etapas pendentes de cada um).
**Fica de fora:** enfeite de jogo (árvore, roleta, troféu), assistente que aplica plano (é escrita) e animação por biblioteca (o Marvin não tem dependência).

## Impacto

<!-- gerado por `marvin --us` a partir do grafo; regerado a cada run — não edite à mão -->

Toca 2 nó(s) de código em 2 comunidade(s).

Nada depende do que ela toca — folha do grafo.

**Outras US no mesmo código** — combine antes, não no merge:
- [US-14-codigo-em-ingles](../../../../Manutencao/codigo/ingles/US-14-codigo-em-ingles/Sobre.md) — 2 nó(s) em comum
- [US-17 — o `marvin` crava a versão com que montou a base](../../../../Manutencao/diagnostico/atualizacoes/US-17-carimbo-de-versao/Sobre.md) — 2 nó(s) em comum
- [US-30 — base mais nova não é rebaixada por um `marvin` mais velho](../../../../Manutencao/diagnostico/atualizacoes/US-30-base-a-frente-nao-rebaixa/Sobre.md) — 2 nó(s) em comum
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
- [US-87 — o teto isenta US concluída e `Fontes/` vira raiz](../../../../Manutencao/diagnostico/status/US-87-teto-isenta-concluida-e-fontes-raiz/Sobre.md) — 1 nó(s) em comum
- [US-90 — o estado da US não envelhece](../../../../Manutencao/diagnostico/status/US-90-estado-que-nao-envelhece/Sobre.md) — 2 nó(s) em comum
- [US-99 — nota velha no `--status`](../../../../Manutencao/diagnostico/status/US-99-nota-velha-no-status/Sobre.md) — 1 nó(s) em comum
- [US-38 — graphify obrigatório nos projetos gerados](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-38-graphify-obrigatorio/Sobre.md) — 2 nó(s) em comum
- [US-40-linha-fora-da-tabela](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-40-linha-fora-da-tabela/Sobre.md) — 2 nó(s) em comum
- [US-43 — o grafo como rota de busca, só depois da medição](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-43-grafo-rota-de-busca/Sobre.md) — 1 nó(s) em comum
- [US-55 — o ponytail instalado em outro projeto não conta como instalado aqui](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-55-ponytail-escopo/Sobre.md) — 1 nó(s) em comum
- [US-66 — o refresh do graphify não apaga nem duplica os nós da base](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-66-graphify-preserva-origem-doc/Sobre.md) — 2 nó(s) em comum
- [US-67 — ponytail desligado aparece como desligado](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-67-ponytail-enabledplugins/Sobre.md) — 1 nó(s) em comum
- [US-70 — o hook pós-commit refaz o lado dos docs do grafo](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-70-hook-refaz-docs-do-grafo/Sobre.md) — 2 nó(s) em comum
- [US-80 — o hook que atualiza o grafo vem ligado por padrão](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-80-hook-do-grafo-por-padrao/Sobre.md) — 2 nó(s) em comum
- [US-82 — o hook do grafo com `core.hooksPath` (husky) não mente](../../../../Manutencao/ferramentas-opcionais/adaptadores/US-82-hook-do-grafo-com-hookspath/Sobre.md) — 2 nó(s) em comum
- … e mais 69

## Rumo
- **19/12/2026** — aberta e refinada por pedido do Josué (escrita pelo Claude trabalhando em um projeto de campo, sem tocar nos arquivos que outra sessão deixou sem commit neste clone). Origem: "poderíamos ter um painel geral do Marvin, como se fosse um ClickUp, integrado ao graphify, executado como servidor e se auto atualizando, para eu não precisar pedir o status". Fonte observada: esse projeto gera `.marvin/.status/index.html` e `historico.jsonl` a cada comando do `marvin`; a leitura ruim é do HTML estático. Tamanho: mais de um chat; fatiar em 1 estado e JSON, 2 servidor e observador, 3 tela, 4 graphify.
- **22/12/2026** — assumida por pedido do Josué. Saiu do *Em andamento* da nota: está refinada, na fila, sem execução. Referências visuais anotadas; épico e feature ganharam *Por quê* e *Pronto quando*.
- **22/12/2026** — volta a ativa. Decisão fechada por `tl`, `design` e `sec` (só leitura, sem código). O que ficou decidido:
  - **Uma fonte:** `computeStatus({ gastos, grafo, base })`; o painel pula o custo, que é mais da metade do tempo (`--status` mediu de 8,7 a 11,6 s neste repo). Cache de leitura por data e tamanho; sem argumento, a saída do `--status` não muda.
  - **Observador:** consulta por assinatura a cada 1,5 s, só com tela aberta, em vez de `fs.watch` (o node 18 no Linux não observa pasta inteira). Num projeto sintético de 453 US, varrer as notas custou de 50 a 145 ms.
  - **Porta:** fixa, derivada do nome da pasta; ocupada por outro programa, avisa e sai, nunca troca sozinho. `--porta=<n>` muda à mão.
  - **Estilo:** rota própria `/painel.css`, com o texto dentro do `marvin.mjs` ("um arquivo só" se mantém, US-95).
  - **Riscos aceitos:** outro processo da mesma máquina lê o painel (não há senha); segredo colado dentro de uma nota aparece na tela.
- **22/12/2026** — implementada: `marvin --painel` e `--porta=<n>`. A conferência reprovou a primeira versão, e a sessão principal corrigiu:
  - `qa`: com 453 US a subida levava 5,1 s (mediana) e a tela parcial nunca chegava. Os ancestrais agora são calculados uma vez por nota, e o cálculo completo só começa depois da primeira resposta.
  - `tl`: um ciclo no `pai:` (`./Sobre.md` no lugar de `../Sobre.md`) travava o servidor de vez. O defeito já existia no `--status`, que também não terminava; corrigido nos dois.
  - `tl` e `sec`: cálculo que falha na subida respondia 200 vazio; agora é 500 com mensagem e nova tentativa.
  - `sec`: nenhum bloqueio. Aceito: respostas de erro geradas pelo próprio node (pedido HTTP malformado) saem sem os cabeçalhos do painel, sem levar dado do projeto.
  - `tl`, na releitura: o ciclo que inclui o épico ainda derrubava o `--status --html`; corrigido, com trava. Aprovou a versão seguinte.
  - `design`: aprovou a tela a 1366 e 375, claro e escuro; quatro retoques aplicados (toque de 44 px nos alertas, código sem quebra na tabela, "só canceladas" no lugar de "0 de 0", idade sem quebra). A sombra de rolagem na tabela ficou de fora.
  - Fora desta US: na nota, um ponteiro sem descrição engole a linha seguinte (a regex de ponteiros atravessa a quebra de linha). Defeito anterior.

## Evidência
Windows, node 22.19, em 22/12/2026. Sem commit no momento do registro.

- **Suíte:** `node teste.mjs`: 972 passaram, 0 falhas, 2 pulados. O número está nos dois READMEs (974). Pulados no Windows: symlink de arquivo e SIGINT.
- **Uma fonte (itens 1 e 3):** `--status` e `index.html` idênticos aos do commit `60c1903` com 453 US; `--curto`, `--higiene` e `--prontas` também, conferidos antes dos últimos ajustes, que não tocam neles.
- **Atualiza sozinho (item 2):** nota, estado, commit e grafo chegam à tela em 1,3 a 3,7 s (151 US). A trava do observador fica vermelha sem ele.
- **Só leitura (item 5):** hash de 755 arquivos igual antes e depois.
- **Tela (item 6):** aprovada pelo `design` no painel real, a 1366 e 375, claro e escuro.
- **Segurança (item 7):** `sec` sem bloqueio; 1,49 milhão de casos hostis de Markdown sem violação.
- **Projeto grande (item 8), 453 US sintéticas:** primeira resposta de 1,14 a 1,30 s depois do comando (6 rodadas) e cartões na tela 0,23 s depois de abrir a página; editar uma nota relê 1 arquivo.
- **Travas (item 9):** 47 do painel; as quatro das correções falham no código anterior.
- **Não verificado:** Linux e macOS (o CI roda no push), projeto de campo real com mais de 450 US, leitor de tela, Firefox e Safari.
