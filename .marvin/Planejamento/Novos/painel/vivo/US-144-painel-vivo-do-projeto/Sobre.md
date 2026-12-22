---
tipo: us
estado: refinada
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
| modelo de dados do estado e contrato JSON (uma só fonte com o `--status`) | `tl` | Opus · médio | decisão de rumo; evita segunda cópia da regra de estado | pendente |
| layout do quadro, da hierarquia, dos alertas e da página da US (claro e escuro, 1366 e 375) | `design` | Sonnet · médio | é a reclamação principal: a leitura ruim | pendente |
| servidor local, observador de arquivos, empurrão ao navegador, rotas e segurança | `dev-back` | Sonnet · médio | núcleo técnico | pendente |
| tela do painel | `dev-front` | Sonnet · médio | tela nova | pendente |
| vizinhança do graphify na página da US | `dev-back` | Sonnet · médio | lê `graph.json`; sem grafo diz isso | pendente |
| segurança local (host, caminho, vazamento) | `sec` | Sonnet · médio | servidor que lê arquivos do projeto | pendente |
| matriz: projeto grande, atualização ao salvar, sem grafo, porta ocupada, claro e escuro | `qa` | Sonnet · baixo | evidência | pendente |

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

## Rumo
- **19/12/2026** — aberta e refinada por pedido do Josué (escrita pelo Claude trabalhando em um projeto de campo, sem tocar nos arquivos que outra sessão deixou sem commit neste clone). Origem: "poderíamos ter um painel geral do Marvin, como se fosse um ClickUp, integrado ao graphify, executado como servidor e se auto atualizando, para eu não precisar pedir o status". Fonte observada: esse projeto gera `.marvin/.status/index.html` e `historico.jsonl` a cada comando do `marvin`; a leitura ruim é do HTML estático. Tamanho: mais de um chat; fatiar em 1 estado e JSON, 2 servidor e observador, 3 tela, 4 graphify.
- **22/12/2026** — assumida por pedido do Josué. Saiu do *Em andamento* da nota: está refinada, na fila, sem execução. Referências visuais anotadas; épico e feature ganharam *Por quê* e *Pronto quando*.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
