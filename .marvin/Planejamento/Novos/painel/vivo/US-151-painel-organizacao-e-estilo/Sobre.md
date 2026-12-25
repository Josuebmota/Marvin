---
tipo: us
estado: concluida
pai: ../Sobre.md
---
# US-151 — Painel com a organização e o estilo das referências

**Por quê:** a US-144 entregou o painel funcionando, mas o Josué reprovou a tela: a estrutura das referências entrou e a organização e o estilo não. O `design` aprovou por critério técnico, sem comparar com os vídeos.
**Pronto quando:**
1. **Protótipo aprovado pelo Josué** antes de qualquer mudança no `marvin.mjs`: [prototipo.html](prototipo.html), com dados reais, navegável, claro e escuro, a 1366 e a 375.
2. **Início** novo, que responde numa tela: o que anda, o que espera o dono e o que vem depois. Tem trilho de ícones, abertura, cinco blocos de número, faixa de etapas, listas em cartões e coluna "A seguir".
3. **Roadmap, Quadro, Equipe e IAs, Custos, Cérebro, Alertas e página da US** seguem o mesmo estilo, cada tela aprovada no protótipo pelo Josué; nenhuma informação que a US-144 mostra some.
4. Coluna ou bloco vazio não ocupa a tela.
5. As travas da US-144 continuam verdes: só leitura, só `127.0.0.1`, CSP sem estilo nem script embutido, nada de rede, atualização ao vivo sem perder foco nem rolagem, 453 US sem travar.
6. Contraste mínimo de 4,5:1 no texto, nos dois temas; cor nunca é o único sinal.
7. **A tela real é aprovada pelo Josué**, ao lado da referência. Aprovação só do `design` não fecha esta US.

## Referência
[Day Planner](https://smartduke.studio/templates/day-planner) ([demonstração](https://smartduke.studio/demo/day-planner)), indicada pelo Josué em 23/12/2026: vale a **organização e o estilo**, não o conteúdo. Produto pago: não se copia código, ilustração nem texto. As três da [US-144](../US-144-painel-vivo-do-projeto/Sobre.md) continuam como apoio.

| No Day Planner | No painel do Marvin |
|---|---|
| Trilho de ícones, com anel de progresso no pé | Início, Quadro, Épicos, Alertas, tema; o anel é o contexto fixo |
| Abertura colorida com saudação, três números e mostrador | Situação numa frase; alertas, contexto e grafo; mostrador com um arco por etapa da US em andamento. Desenho próprio |
| Cinco blocos coloridos com número grande | Em andamento, Na fila, Pausadas, Esperando você, Concluídas |
| "Your day": faixa de tempo com blocos | "Etapas": uma linha por US ativa ou na fila, um bloco por etapa do *Time*, na cor do papel |
| "Needs attention" | "Esperando você": a pergunta ou a ação, na coluna fixa, e a tela com todas |
| "Habits": cartões coloridos, um quadrinho por dia | Épicos com US aberta, um quadrinho por US; os prontos ficam em outra tela |
| "Coming up next" fixo à direita | "A seguir": próximo passo, fila e o que espera o dono |
| Título em serifa, texto em sem serifa | Igual, só com fontes do sistema (sem rede) |

## Não entra
- Editar pela tela (concluir, arrastar, anotar): continua só leitura.
- Cronômetro, humor e aviso que salta: enfeite sem dado por trás. O Escritório entra por pedido do dono, e cada personagem tem dado real por trás.
- Fonte embutida no `marvin.mjs`.
- "Ritmo" (concluídas por semana): estava na primeira versão do protótipo e saiu. A data do último Rumo não é a da conclusão (a US-99 contava nesta semana por causa de uma nota). Volta se houver data de conclusão gravada.
- Lista "Abertas" no Início: repetia o Quadro.

## Telas, alinhadas uma a uma com o Josué
Pedido de 23/12/2026: a direção agradou; faltam roadmap, IAs, custo e o cérebro do graphify. A ordem é prototipar uma tela, acertar com ele e só então passar à próxima.

| Tela | Responde | De onde sai | Situação |
|---|---|---|---|
| Início | o que anda, o que espera o dono, o que vem depois | `/api/estado` | direção aceita ("tá ficando legal"), aberta a ajuste |
| **Roadmap** (Gantt) | onde cada épico e US está, quem segura quem | início pelo Rumo, conclusão e versões pelo git; `depende` de `readNode` | aceito pelo Josué na segunda versão (a primeira foi reprovada) |
| Quadro | todas as US por estado | `/api/estado` | protótipo pronto, a alinhar |
| Equipe e IAs | quantas IAs há, qual papel usa qual modelo e esforço | *Time* das US, `Equipe.md`, `.claude/agents/`, `mapa-capacidades.md`, `.local/disponibilidade.json` | aceito pelo Josué |
| Custos | quanto custou, por dia, modelo, papel e US | `computeSpend` e `ladderOf`, que o `--status` já usa | aceito pelo Josué, com valor de exemplo |
| Escritório | quem está trabalhando agora, em que e quem espera o dono | transcrições locais da sessão e dos subagentes; etapa atual do *Time* | **protótipo em alinhamento**, com simulação |
| Cérebro | a rede do graphify, como no HTML do `--status` | o grafo do graphify e os links das notas | aceito pelo Josué (24/12/2026): [cerebro.html](cerebro.html) |
| Alertas e página da US | saúde da base; a US inteira | como na US-144 | protótipo pronto, a alinhar |

- A tela **Épicos** sai do trilho: a lista vive no Roadmap, e a página de cada épico continua.
- **Roadmap, referência:** a Timeline do Kanbo, no [primeiro vídeo](https://www.instagram.com/p/DhFwoVbpNTo/) mandado pelo Josué, com apoio do [Gantt do ClickUp](https://clickup.com/features/gantt-chart-view) e da [Timeline do Linear](https://linear.app/docs/timeline). Copia-se a anatomia: grade de dias e semanas, faixa por grupo, **uma barra por US** com data e progresso dentro, linha de hoje, marcos, fio curto do fim de uma ao começo da outra, chaves de Dependências e de 2 ou 4 semanas.
- **Roadmap, datas:** barra cheia é data real. A conclusão sai do git (commit que gravou `estado: concluida`; as 120 têm data; a leitura levou 4 s e precisa de cache). Barra tracejada é **previsão**: 2 dias por US, porque 3 em cada 4 terminaram em até 2 dias, uma depois da outra pela dependência, supondo que o dono destrave hoje. A tela diz isso.
- **Equipe e IAs, referência:** a tela "Team" do mesmo vídeo do Kanbo: cartão roxo grande e três menores, carga por pessoa em barra empilhada, órbita e gráfico ao lado. Aqui a pessoa é o papel, a barra são as etapas do *Time* por épico, os quadradinhos dos dias viram o esforço, e a órbita são os modelos. A tabela de IAs segue a do [AI Gateway da Vercel](https://vercel.com/ai-gateway/models): uma linha por modelo, atributos em colunas.
- **Custos, referência:** o [Money Planner](https://smartduke.studio/demo/money-planner), do mesmo estúdio do Day Planner: frase com o número, cartão azul com anel, linha com barras por dia, rosca com lista, coluna de lançamentos. O conteúdo segue a [lista da Metabase](https://www.metabase.com/dashboards/llm-spend-overview) (total e tendência, por dia, por modelo, por time, comparação) e a rosca por modelo do [Langfuse](https://langfuse.com/docs/observability/features/token-and-cost-tracking). Fica de fora o orçamento: o Marvin não tem esse dado.
- **Custos, honestidade:** o valor é o que os tokens custariam na API pela tabela datada do script; quem usa assinatura não paga isso. Turno sem US identificada aparece como "sem US", nunca rateado.
- **Escritório, referência:** o [Habblaud](https://habblaud.com/en), indicado pelo Josué: planta vista de cima em pixel art, uma sala por projeto, personagem com balão do que está fazendo, mão levantada quando precisa do dono, painel lateral com a lista e registro de atividade embaixo. Aqui são três salas por área (Comando, Oficina, Laboratório) e a copa para quem está livre; **a planta é montada na hora**, com uma mesa e um lugar na copa para cada pessoa, e o prédio cresce para baixo quando chega alguém (pedido do Josué; conferido com 14, 22 e 30); a primeira versão tinha uma sala por papel e o Josué achou dividido demais.
- **Escritório, nomes (pedido do Josué):** cada papel tem nome de gente, com o cargo ao lado: Marvin (sessão principal), Téo (po), Lívia (tl), Caio (dev-back), Nina (dev-front), Duda (design), Íris (dba), Davi (infra), Rafa (qa), Beto (scout), Alma (sec), Bia (tdd-guide). Nome é rótulo de tela: agentes e *Time* continuam com o papel. Papel que o Marvin não conhece aparece com o próprio nome.
- **Escritório, alcance:** é por projeto, como o resto do painel: cada projeto com Marvin mostra a própria equipe. Um prédio com todos os projetos, um andar para cada, seria outra US, junto da tela que lista os projetos ligados (adiada na US-144).
- **Escritório, dado:** viável ao vivo. A transcrição da sessão é gravada em segundos, e a de cada subagente traz o papel (`agentType`). O painel mostra só papel, tipo de ação (lendo, editando, rodando teste) e há quanto tempo; **nunca** o texto da conversa, o comando nem o caminho. Sem ninguém ativo, mostra a etapa atual de cada US. Só vale para o Claude Code nesta máquina.
- **Escritório, arte (decisão do Josué, 23/12/2026):** usa os desenhos do Habblaud, que é MIT, com crédito na tela e o texto da licença junto das figuras. Os desenhos são código puro; foram gerados uma vez em três PNG (65 KB no total: pisos e paredes, móveis, e 22 personagens com 28 quadros cada), em vez de levar 400 KB de código. Nome e logotipo dele não entram. Na implementação, o aviso MIT vai junto no `marvin.mjs`, e o script ganha cerca de 90 KB. Só leitura: responder ou aprovar pela tela fica fora.
- **Contexto fixo:** o anel do trilho era um número solto e o Josué não entendeu. Ganhou o nome "contexto" e o clique abre o que ocupa espaço e o que cortar.
- Dependência entre épicos é derivada: um épico precisa de outro quando uma US dele depende de uma US do outro. Hoje são 42 dependências entre US e 12 ligações entre épicos.
- **Custo e IAs não vão para arquivo versionado:** este repositório é público. O protótipo dessas telas usa número de exemplo; o painel real lê o dado local.
- O custo deixou a US-144 de fora do painel por ser mais da metade do tempo de cálculo: aqui ele carrega depois, só ao abrir a tela.
- **Cérebro, referências (24/12/2026), para o Josué escolher antes de qualquer desenho.** Vistas em imagem; só a ideia, desenho próprio.
  1. *Constelação:* [Stellar Graph 3D](https://community.obsidian.md/plugins/stellar-graph). Cada épico é um núcleo colorido que brilha, com as US, notas e funções em volta. Combina com o escuro espacial já aprovado. Recomendada, em 2D e com a vizinhança ao clicar.
  2. *Bolhas:* [Visualizing a Codebase, do GitHub Next](https://githubnext.com/projects/repo-visualization/). Círculos dentro de círculos, tamanho e cor com significado. Mostra bem o que é grande; mostra mal as ligações.
  3. *Vizinhança:* o [grafo local do Obsidian](https://obsidian.md/help/plugins/graph). Um item e só o que se liga a ele. Responde "o que isto toca"; não dá visão do todo.
  O grafo de hoje tem 2.324 nós, 6.071 ligações e 242 grupos: mostrar tudo de uma vez não se lê, então as três precisam juntar por épico.

## Plano: cargo e paralelismo no Escritório (aprovado pelo Josué em 23/12/2026)
O Josué pediu o plano antes de mexer; aprovado e aplicado no protótipo no mesmo dia.

1. **Cargo:** etiqueta embaixo do nome, na cor do papel, em todo personagem.
2. **Alcance escrito na tela:** o nome do projeto. Só as US, decisões e sessões dele; nada de outros projetos do Claude.
3. **"Ao mesmo tempo"** (o que aconteceu): uma faixa por pessoa numa linha do tempo, com a referência da Timeline do Kanbo. Barras na mesma altura do tempo são trabalho em paralelo. Mostra quantos agora e o pico. Janela de 1 hora, com opção "hoje". O dado é o primeiro e o último horário gravado de cada sessão e subagente.
4. **"Pode andar junto"** (o que daria para fazer): usa as ilhas que o `--status` já calcula, sem segunda regra. Três grupos: podem andar juntas; mesma ilha, uma por vez; espera outra terminar.
5. **Sem informação não é livre:** US sem *Código tocado* escrito vai para "não dá para saber". O rascunho errou nisso: pôs a US-140 e a US-149 como livres sem ter essa informação.
6. **Risco à vista:** duas pessoas ativas na mesma ilha ao mesmo tempo ganham um aviso.

Medido em 23/12/2026: 362 subagentes neste projeto, pico de 14 juntos; em 62% do tempo com subagente ativo havia dois ou mais.

### Completado em 23/12/2026, a pedido do Josué
7. **Em que cada um trabalha:** o balão e a faixa trazem a US ("Editando · US-151"). A US sai do pedido feito ao agente (86% dos 449 pedidos deste projeto citam uma); sem citação, "sem US", nunca chute. Filtro por US nas faixas: escolher uma mostra só quem está nela.
8. **Histórico do dia** (o "My day" e o "timelapse" do Habblaud):
   - *Meu dia:* tempo trabalhando, tempo esperando você, e as maiores esperas;
   - *Atividade:* a lista completa, com filtro por pessoa e por US, e volta para dias anteriores;
   - *Rever o dia:* um controle deslizante que repete o dia no prédio.
   Sai das transcrições que já existem; o painel não grava arquivo de histórico.
9. **Conversa entre agentes:** clicar num agente mostra de quem veio a tarefa, para que US, há quanto tempo e se já devolveu. No mapa, quem recebe tarefa sai da mesa do Marvin e quem termina volta até ela. Só quem, quando e a US; o texto do pedido fica fora.
   Como é hoje: a principal chama (449 vezes) e o agente devolve; nenhum subagente chamou outro, embora `tl` e `po` tenham a ferramenta; 57 recados foram a agente já aberto.
10. **Agentes do ECC:** entram pela porta quando o *Time* pede e sentam na sala da área: revisores no Laboratório, quem constrói na Oficina. **Sem etiqueta "ECC"** (o Josué, 23/12/2026: o cargo dele não é ECC, porque ao entrar ele é reescrito para o projeto); a origem fica na linha *História* do cartão da pessoa. O catálogo local tem 67; só aparece quem foi copiado para o projeto ou trabalhou no dia. Papel sem personagem próprio recebe um gerado pelo nome, sempre o mesmo.

11. **O clique responde "o que ele quer"** (pedido do Josué, com print): um cartão ao lado do personagem traz a pergunta ou a ação por extenso, a US e o que destrava. Só leitura; responder é a [US-156](../US-156-responder-pela-tela/Sobre.md).

12. **Três abas, por pergunta** (aprovadas pelo Josué, que não entendeu "Ao vivo" e "Etapas das US"): **Esperando você** (a primeira, com o número), **Agora** e **Onde parou**. A primeira põe ao lado do prédio a lista de decisões: ação ou pergunta, a recomendação escrita na US ou "nenhuma escrita", e o que destrava, com a que destrava mais em cima. Nas outras duas, uma faixa avisa quantas esperam.
13. **Quem chega:** papel desconhecido vai para o Laboratório se o nome fala de revisão, teste ou segurança, e para a Oficina nos outros casos; ganha nome e aparência fixos, tirados do próprio nome do papel. Acima de 18 pessoas, o balão mostra só a US.
    **A sala vem definida no nascimento** (o Josué, 23/12/2026): a proposta que ele aprova já diz a sala, Oficina para quem constrói e Laboratório para quem confere. Adivinhar pelo nome é só do protótipo. **O Comando é fixo:** Josué, Marvin, `po` e `tl`.
    **Agente base não é "escrito para este projeto"** (correção do Josué, 23/12/2026): os papéis do glossário são a base do Marvin; só quem nasce depois, inspirado no ECC, é próprio do projeto.
    **Skills e hierarquia (o Josué deu o sim em 23/12/2026; desenhado, falta ele aprovar a tela).** Em *Equipe e IAs*, "Quem chama quem": Josué → Marvin → *Decidem* (`po`, `tl`), *Oficina* e *Laboratório*. Borda cheia = fixo em todo projeto (Marvin, `po`, `tl`, `scout`, decisão da US-157); tracejada = entra quando a atividade pede. Embaixo, as skills em cartões, com origem e uso. No Escritório, a estante do Comando abre a mesma lista, e o cartão da pessoa ganha a linha *Skills*.
    **Referência:** [Paperclip](https://docs.paperclip.ing/guides/org/org-structure), organograma de IAs como empresa: três tamanhos de cartão, personagem, nome, cargo, modelo e esforço; skill com origem e quantos usam. Só a anatomia, nada foi copiado.
    **Conferido em 23/12/2026 em 432 registros locais, sem repetição:** `/retomar` 34, `/refinar` 22, `/us` 9, `/fechar` 8, `publicar-no-npm` 6, `/continuar` 3, `adaptador-de-ferramenta` 1, `impeccable` 0. Nenhuma chamada partiu de subagente: nenhum agente tem a ferramenta `Skill`. Dar essa ferramenta à equipe é assunto da US-157, não do painel.
    ***Equipe* e *IAs* em duas abas** (o Josué deu o sim em 23/12/2026; desenhadas, falta ele aprovar as telas; ideia dele: o `po` é um cargo ocupado por uma LLM, pela matriz de esforço; prender o cargo ao modelo dificulta trocar o provedor pai).
    - ***Equipe* não cita marca:** cargo, do que cuida e o **degrau** que ele pede (*achar*, *fazer* ou *julgar*, mais o esforço). "Quem ocupa agora" aparece à parte, como crachá trocável. Ficam aqui o organograma, a carga e as skills.
    - ***IAs* mostra quem ocupa:** o **provedor pai** no centro (a ferramenta em que o Josué abre a sessão) e os **auxiliares** em volta. Cada linha diz como se conecta, o que pode fazer e se foi testado: Codex por `codex exec`, só leitura, segunda revisão, opcional; Gemini por `agy`, segunda revisão, opcional; OpenCode testado uma vez, `usa: não` (US-124). Auxiliar devolve ao pai e não fala com outro auxiliar.
    - **A matriz liga as duas abas:** linhas = degraus, colunas = provedores, célula = modelo que ocupa. Botão "E se o pai fosse o Codex?" mostra os mesmos cargos com outros ocupantes. É posição de partida, não equivalência (regra do [IA.md](../../../../../Contexto/IA.md)); o que não foi testado aparece como "a confirmar".
    - **Trocar o pai não é automático:** ele abre a outra ferramenta e o novo pai lê o *Time* (handoff da US-20).
    **Etiquetas do Habblaud que servem aqui** (pedido do Josué, 23/12/2026; conferidas no código `overlay.ts`, no README e nas imagens; desenhadas com o sim dele):
    - *Adotar:* letra colorida antes do nome (lá é a conta; aqui, o provedor), **cheia** para o pai e **vazada** para o auxiliar, com o nome por extenso (lá `CODEX`, `GROK`) onde couber; ícone no balão pela ação (lendo, editando, terminal, teste, pesquisando, delegando); etiqueta inteira âmbar em quem espera o Josué; balão "Entregando: ..." com o pacote quando a pessoa leva o resultado a quem chamou; `×2` e o relógio em quem espera um comando; contador de pessoas na placa da sala; barra de etapas (3/5) no cartão.
    - *Diferente de lá:* `SUB` não entra, porque o cargo já diz isso. **Moedas, rivalidades e bordões entram** (o Josué quis): uma moeda por etapa concluída no *Time*, dado real (`tl` 69, `dev-back` 69, `qa` 66); bordões, traços e rivais são brincadeira, com texto nosso. Ficam no cartão da pessoa e na aba *Placar* do dia.
    - *Depois:* confete ou nuvem de chuva quando o teste passa ou falha, e a luz da sala vazia (já temos).
    **Orca avaliado como referência** (pergunta do Josué, 23/12/2026; [repositório](https://github.com/stablyai/orca), MIT; [orquestração](https://orca.dev/docs/cli/orchestration)). Lido na documentação, nada instalado nem testado. Ele executa (cada agente na sua cópia do projeto, Claude, Codex e outros, com `--agent`, `--model` e `--effort` por tarefa); não tem cargo, critério de pronto nem escolha por custo, que são do Marvin. Serviria de caminho entre pai e auxiliar, e o estado em JSON poderia alimentar o Escritório. **Contra:** a orquestração é experimental, exige o app aberto, envia dados de uso (dá para desligar), e os 12 hooks dele saíram da máquina do dono em 15/10. Só entraria como ferramenta opcional, depois de um par medido (a lição da US-124).
    **Painel lateral** (ideia do Josué, aprovada em 23/12/2026; desenhado, falta ele aprovar a tela; referência: a gaveta de detalhes do Habblaud): clicar numa US, em qualquer tela, numa pessoa da Equipe ou numa skill abre o detalhe à direita, sem sair de onde está. Dentro dele dá para seguir de uma US para a pessoa e voltar; `Esc` fecha; "Abrir inteira" leva à página da US. No celular ele sobe de baixo.
    **Ideias propostas, sem decisão do Josué**: resumo "enquanto você esteve fora", alarme no prédio quando os testes do GitHub falham, busca rápida com `/`.
    **Modo escuro refeito** (o Josué, 23/12/2026: "acho que não tá combinando"). Era quase preto, com cartões neon e colunas marrom e vinho. Agora é o anoitecer do claro: mesmo lavanda, mais fundo (`#1c1e33`, cartão `#282b45`), e cada tom é o pastel misturado ao cartão. O prédio segue a noite do Habblaud: sala com gente quente, sala vazia azul, rua com luminária. O Day Planner não tem versão escura para comparar. **Reprovado no mesmo dia** ("ainda tá muito feio") e substituído pelo de baixo.
    **Modo escuro espacial** (pedido do Josué, 23/12/2026: "pode ser um black, tipo cor do céu, meio que espacial"; **aprovado por ele no mesmo dia**). Referências: [Reflect](https://reflect.app) (preto, planeta com brilho, órbitas) e [Linear](https://linear.app/changelog/2026-03-12-ui-refresh) (superfície neutra e quieta); só a ideia, desenho próprio. Fundo `#050508`, cartão `#0e0e15`. A abertura troca as colinas por um planeta visto da órbita, com o mesmo laranja e violeta do pôr do sol do claro. Cor só no ícone, na barra e na etapa atual. Vai para o painel real junto com Início e Escritório.
    **Cores com significado** (pedido dele, 23/12/2026): [estudo e tabela](cores.md). **O dia do Escritório agora é real:** ele viu a lista de exemplo e achou que os agentes estavam trabalhando. O protótipo passou a reviver 22/12/2026, tirado dos registros deste projeto (papel, ação, US e hora, sem texto). A *Atividade* conta a história por US, com as esperas por ele no meio. Ao vivo de verdade é a [US-158](../US-158-atividade-real/Sobre.md).
14. **Copa em cantos** (o Josué achou feia a fileira de mesinhas repetidas): café, estar, pingue-pongue, mesa grande, pufes e leitura, com corredor livre no meio. Quando a equipe cresce, os cantos se repetem em lados trocados; cada pessoa livre tem o seu lugar.
15. **Personagem é só desenho:** gente nova no prédio não cria arquivo em `.claude/agents` nem entra no contexto do Claude. Quais papéis ficam fixos é a US-152.

No protótipo, "Agora" e o dia são exemplo, com relógio acelerado; "Esperando você", "Onde parou" e "O que pode andar junto" usam dado real. No painel real, o texto do pedido ao agente e o da conversa não aparecem; o cartão mostra só o que está escrito na US.

### Responder pela tela: [US-156](../US-156-responder-pela-tela/Sobre.md)
Muda a regra "só leitura" da US-144, então não entra aqui. Duas etapas, nesta ordem:
- **A. Responder as perguntas (❓) das US.** A resposta é gravada no `Sobre.md`, com data, e o agente lê na próxima vez. Não depende de hook nem de sessão aberta, e vale para qualquer ferramenta.
- **B. Aprovar pedido de permissão e responder pergunta ao vivo.** Como no Habblaud, pelo hook `PermissionRequest` do Claude Code: o pedido aparece na tela e no terminal, e vale quem responder primeiro. A tela mostra o comando inteiro antes do botão; sem resposta, volta para o terminal. Regra de negar continua valendo.

Antes de qualquer escrita, o painel precisa de senha por execução: hoje outro programa da máquina consegue ler o painel, e com a etapa B conseguiria aprovar comando. O `sec` revisa antes do código.

**Fica fora:** vários projetos no mesmo prédio; disparar trabalho pela tela; amizade, apostas e festa do Habblaud.

## Decisões do protótipo
- **"Esperando você" tem uma conta só:** US com pergunta aberta, ou pausada cuja `espera:` não é outra US. O mesmo número na abertura, no bloco, na lateral e na tela.
- **Tema:** abre no claro; o botão alterna claro, escuro e automático, e a escolha fica guardada.
- **Contrato:** `/api/estado` ganha a data da pausa (`desde:`) e o texto da primeira pergunta. O resto já existe.
- **Papel tem cor fixa**, sempre com o nome escrito.

## O que não pode se perder da US-144
- **Quadro:** próximo passo, ordem da fila, parada, alertas e Evidência preenchida no cartão, feature e ilha, caixa de estado inválido, "mostrar mais" até o fim das pilhas.
- **Épicos:** grupo "Sem épico", título da feature, distribuição por estado.
- **Alertas:** título por tipo, separação por nível, links das US, aviso de "sem grafo" e "calculando". A bolha não conta os de nível informação.
- **Página da US:** perguntas, próximo passo, depende de, símbolos tocados, dependentes, "não existe no disco", abrir arquivo, Rumo com os 5 últimos e "ver anteriores".
- **Estados:** calculando (nunca "tudo certo" antes do cálculo), sem git, sem grafo, grafo ilegível, projeto vazio, nada andando, ativa sem *Time*, etapa reprovada, sem conexão, erro 500. "Ao vivo" segue a conexão real.
- **Atualização ao vivo:** reconciliar por chave também na coluna lateral; foco, rolagem e blocos abertos preservados. Rotas pela chave, não pelo índice.

## Fatias
1. Casca (`panelHtml`, cores, trilho, faixas de aviso, tema), com as telas atuais funcionando dentro, e as travas novas: um único `innerHTML`, nenhum `setAttribute('style'`, todo id usado existe no HTML.
2. Início e coluna lateral, com todos os estados.
3. Roadmap, Quadro, Alertas e "Esperando você".
4. Equipe e IAs, Custos e Cérebro, com o cálculo pesado sob demanda.
5. Página da US, limpeza do CSS morto, contagem nos READMEs, matriz do `qa` e a tela real para o Josué.

Antes da fatia 1, a correção da US-77 (branches no Linux e no macOS), já pronta no `marvin.mjs`, vai em commit separado.

## ❓ Para o Josué
- _(sem pergunta aberta)_ O Escritório foi aceito em 23/12/2026: "Pode levar".

## Fluxos ligados
- [delegação](../../../../../Contexto/Fluxos/delegacao.md)

## Código tocado
- `marvin.mjs` — `panelHtml`
- `marvin.mjs` — `panelCss`
- `marvin.mjs` — `panelClient`
- `teste.mjs` — travas da tela

## Time
| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| estudar a referência | sessão principal | — | já tem o contexto e a queixa | feito |
| protótipo navegável | sessão principal | — | decide a direção com o dono | feito |
| crítica do protótipo | design | Sonnet · médio | compara com a referência, não só com critério técnico | feito |
| utilidade: número repetido ou enganoso | po | Sonnet · médio | o Início tem de responder numa tela | feito |
| viabilidade no `marvin.mjs` | tl | Opus · médio | toca o cliente do painel e as travas da US-144 | feito |
| aprovar Início, Escritório e o escuro | dono | — | foi o passo que faltou na US-144 | feito |
| especificar o porte dessas telas | tl + po | Opus · alto | junta dado real, canvas e as travas da US-144 | feito |
| A. dados novos no servidor | dev-back | Sonnet · médio | contrato fechado pelo tl | feito |
| B. casca, Início e gaveta | dev-front | Sonnet · alto | é a tela que o dono já reprovou uma vez | feito |
| C. Escritório | dev-front | Sonnet · alto | canvas, estados e reconciliação juntos | feito |
| especificar as telas que faltam (Quadro, Alertas, US, épico, Equipe, IAs, Roadmap, Custos, Contexto) | tl + po | Opus · alto | dado real, sem valor de exemplo | feito |
| D1. dados das telas que faltam | dev-back | Sonnet · alto | mexe no cálculo de custo do `--status` | feito |
| D2. Quadro, Alertas, US, épicos e "você" | dev-front | Sonnet · alto | mesmo motivo da B | feito |
| D3. Contexto, Equipe e IAs | dev-front | Sonnet · alto | idem | feito |
| D4. Roadmap | dev-front | Sonnet · alto | idem | feito |
| D5. Custos | dev-front | Sonnet · alto | idem | feito |
| Cérebro: referência e protótipo | sessão principal | — | decide a direção com o dono, como nas outras telas | feito |
| aprovar o Cérebro | dono | — | nenhuma tela vai para o painel sem o sim dele | feito |
| especificar o porte do Cérebro | tl | Opus · alto | dado novo no servidor, canvas e as travas da US-144 | feito |
| E. Cérebro no painel | dev-back | Sonnet · alto | mesmo motivo da C; não há agente dev-front | feito |
| ler o diff do Cérebro | tl | Opus · médio | rota nova que lê notas do disco | feito |
| ver as telas reais | dono | — | é a aprovação que fecha a US | feito |
| conferir o Cérebro ao vivo | qa | Sonnet · médio | matriz de navegador | feito |
| conferir ao vivo, 453 US, 1366 e 375 | qa | Sonnet · médio | matriz de navegador | feito |
| ler o diff | tl | Opus · médio | quem decide não executa | feito |

Grafo (23/12/2026, posterior ao último commit): `panelHtml`, `panelCss`, `panelState`, `panelUs` → `startPanel`; `panelClient` sem dependente no grafo, mas `startPanel` o usa por `toString()` (visto pela leitura).

Porte (23/12/2026): `panelState`, `panelUs`, `panelHtml`, `panelCss`, `computeStatus` → só `startPanel`; `feedActivity` e `activityReader` sem nó (US-158 sem commit), por leitura.

Telas que faltam: `computeSpend` → `buildStatus`, `computeStatus` (alcança o `--status`); `buildStatus` → `computeStatus`, `startPanel`; `fixedContext` → `buildStatus`, `computeStatus`, `printFixedContext`, `printStatus` (só leitura); `panelTeam`, `usSignals` sem nó, por leitura.

## Skills
Nenhuma proposta ainda.

## Rumo
- **23/12/2026** — aberta por pedido do Josué, que reprovou o visual da US-144 e indicou o Day Planner. Ordem dada por ele: planejamento com protótipo primeiro, implementação depois.
- **23/12/2026** — protótipo na segunda versão. A primeira foi criticada por `design`, `po` e `tl` antes de ir ao dono, e mudou: a abertura parecia banner genérico (agora é paisagem própria, clara de dia e escura à noite), o que espera o dono só aparecia depois de rolar (foi para a coluna fixa) e havia números repetidos ou enganosos (saíram). Contraste de 4,5:1 e largura conferidos por script em 9 telas, dois temas, 1366 e 375, sem falha. Falta o sim do Josué.
- **23/12/2026** — o Josué gostou da direção e pediu mais: roadmap em Gantt com dependências entre épicos e US, definição e quantidade de IAs, custo e o cérebro do graphify, alinhando tela por tela. Mapa de telas acima; o Roadmap é a primeira. Achado do protótipo: a US-108 segura a 109, a 110 e a 114.
- **23/12/2026** — o Josué reprovou a primeira versão do Gantt ("horrível"; "precisa de referências"). Foi desenhada sem referência, e o vídeo que ele já tinha mandado trazia uma Timeline. Refeita sobre ela. Regra para as próximas telas: referência escolhida e anotada aqui **antes** do desenho.
- **23/12/2026** — Roadmap aceito ("Seguir para Equipe e IAs"). Referências da tela seguinte anotadas acima antes do protótipo.
- **23/12/2026** — protótipo de Equipe e IAs pronto. Carga, papéis e modelos saem do *Time* das US; a lista de IAs sai do mapa versionado, não da declaração local, que é privada. No painel real, "IAs disponíveis" vem da declaração da máquina. Achado: o mapa de capacidades descreve Opus e Sonnet 5.5, e a versão 5.6 já rodou aqui.

- **23/12/2026** — Equipe e IAs aceita ("Seguir para Custos"). Referências de Custos anotadas acima antes do protótipo.
- **23/12/2026** — protótipo de Custos pronto, com valor de exemplo marcado na tela. O Josué pediu mais uma aba, o Escritório, "para ver os carinhas trabalhando", com o Habblaud de referência; conferido que o dado ao vivo existe.
- **23/12/2026** — Escritório no protótipo, com a arte do Habblaud: uma sala por papel, copa para quem está livre, mão levantada para quem espera o dono, e as visões "Ao vivo" (simulada aqui) e "Etapas das US" (dado real). Segunda versão no mesmo dia: menos salas, nomes, e a lista só com quem está ativo. Terceira versão, com o plano aprovado: cargo na etiqueta, faixas de paralelismo por US, o que pode andar junto, meu dia, atividade, rever o dia, visitante do ECC e o cartão com o pedido. Ideias do Josué anotadas à parte: [US-152](../../../time/orquestracao/US-152-cargo-nasce-na-atividade/Sobre.md) e [US-153](../../../../Manutencao/diagnostico/status/US-153-particionar-documento-grande/Sobre.md).
- **23/12/2026** — o Josué autorizou levar **Início e Escritório** para o painel real ("Pode levar"), sem esperar as outras telas. Quadro, Épicos e Alertas entram na casca nova com tudo o que já mostram; as telas ainda não aprovadas não aparecem no menu. Nada de atividade simulada. No mesmo dia ele reprovou o modo escuro, que foi refeito em preto espacial.
- **23/12/2026** — especificação do porte fechada por `tl` e `po`. **Fica diferente do protótipo:** *Meu dia* e *Rever o dia* não entram agora (o painel guarda um intervalo por registro, não o histórico do dia; montar isso custaria quase 1 segundo de leitura e pede US própria), e somem as simulações. A coluna "A seguir" fica só no Início. Quem "respondeu" não levanta a mão; só anima quem o registro mostra trabalhando.
- **23/12/2026** — o Josué viu o painel real com só o Início novo: "por que não está igual ao protótipo? o protótipo está muito melhor". Causa: a sessão levou só Início e Escritório e deixou de fora telas que ele já tinha aceitado (Roadmap, Equipe e IAs, Custos), e o Quadro ficou com o desenho antigo. **Direção: o painel real fica igual ao protótipo em todas as telas**, com dado real. O Cérebro continua sem desenho.
- **23/12/2026** — especificadas as telas que faltam, em cinco entregas. **O total de custo do `--status` vai subir:** hoje ele deixa de fora os agentes chamados por workflow; painel e `--status` passam a usar a mesma conta. A chave "E se o pai fosse o Codex?" não simula: só destaca a coluna, e só com a tabela de degraus escrita no `IA.md`.
- **23/12/2026** — pausa para reiniciar a máquina. No painel real, com a suíte verde (1.117): Início, Escritório, Quadro, Alertas, US, épicos, "você", Equipe, IAs e Contexto. Roadmap escrito e corrigido uma vez, **falta a segunda revisão e a suíte**. Custos não começou. Cérebro: referências em busca, para o dono escolher entre três direções. Especificações, fontes do protótipo e `shard.mjs` (suíte em partes) estão na pasta vizinha do repositório, `Marvin-us151-trabalho`.
- **24/12/2026** — o que estava no disco foi para o commit `ed1ea11`, sem push. Foi um commit só, a pedido do Josué; a correção da US-77 e a nova conta de custo, que a especificação queria separadas, entraram nele.
- **24/12/2026** — **Roadmap e Custos no painel real, sem commit ainda.** O `tl` aceitou os dois; as 5 correções do Roadmap e as de Custos foram feitas depois da leitura dele, e o último acréscimo em Custos foi lido pela sessão principal, não pelo `tl`. Quem escreveu foi o agente `dev-back`, porque não há arquivo de `dev-front`. Suíte em partes, numa cópia: 1151 passaram, 0 falharam, 3 pulados (total 1156).
- **Muda a especificação (seção 6):** "Desde o começo da medição" só aparece quando é verdade; nos outros casos o título diz "Nada gasto no período anterior" ou "Sem período anterior completo para comparar". Custos não se atualiza sozinha com a tela aberta, e o pé diz a hora da medição.
- **Limites conhecidos:** com 4 semanas, o texto "espera a US-n" de barra perto da borda sai cortado; o total de 90 dias só bate com o `--status` se não houver gasto mais antigo; só conferido no Edge, no Windows.
- **Falta:** o Josué ver as telas; escolher a direção do Cérebro entre as três anotadas em *Telas*; a matriz do `qa`.
- Grafo (24/12/2026, posterior ao `ed1ea11`, não cobre o que está sem commit): `roadmapData` e `releaseDates` → `startPanel`; `forecast`, `roadHead`, `epicSpans`, `spendView` e `viewCosts` sem nó; usados Grep e leitura.
- **24/12/2026** — Roadmap e Custos no commit `5712b98`, sem push, depois da suíte direta verde. **O `qa` conferiu as 12 telas** (claro, escuro, 1366, 375, teclado, 453 US) e achou 3 defeitos, já corrigidos e **sem commit**: contraste das iniciais na barra âmbar do Roadmap; foco que pulava para outra US na Carga quando a lista mudava ao vivo; nome do épico que sumia no celular. Nada da US-144 se perdeu.
- **24/12/2026** — o Josué escolheu a **Constelação** para o Cérebro, em 2D, com épicos como núcleos e a vizinhança ao clicar. Protótipo com dado real em [cerebro.html](cerebro.html): 584 estrelas (uma por US, nota ou função) e 1.433 ligações. Três níveis: tudo, épico, item. No item, à esquerda quem aponta para ele e à direita para onde ele aponta. O painel ao lado traz o mesmo em lista, para o teclado.
- **Achado:** boa parte das citações do grafo vem da lista "Outras US no mesmo código", que o Marvin gera. O protótipo a deixa de fora; no painel real o servidor tem de fazer o mesmo, senão toda US parece ligada a dezenas.
- **24/12/2026** — o Josué aprovou a Constelação para o painel real.
- **24/12/2026** — **Cérebro no painel real** (`#/cerebro`, rota `GET /api/cerebro`), comparado com o protótipo em imagem. Neste repositório: 590 estrelas e 1.415 ligações; nenhum par do protótipo se perdeu (nele, par repetido contava duas vezes). Vale para qualquer projeto: código dividido por pasta, teto com o corte escrito no pé, sem grafo e sem git.
  - **O `tl` bloqueou três vezes, tudo corrigido e conferido por ele:** título de nota ignorada pelo git aparecia por atalho de pasta (junction) dentro do projeto; épico com duas cores quando a lista mudava ao vivo; a primeira correção prendia o servidor por 2 s com 2.850 pastas (agora, cerca de 55 ms).
  - **O `qa` achou 3 defeitos de tela, corrigidos:** "Mostrar mais" pulava para o fim, nomes sobre a trilha entre 700 e 980 px, item selecionado sumia com o filtro.
  - **Limites aceitos:** não vê mudança no `core.excludesFile` global, nem no `.gitignore` de pasta em que tudo já está ignorado; nota de fora da base é relida ao abrir a tela.
  - **Sem explicação:** uma vez o mapa ficou no núcleo anterior depois de `Esc` e busca; não se repetiu em 3 tentativas.
  - **Não verificado:** leitor de tela, toque em aparelho, outro navegador, macOS e Linux.
  - **À parte, a confirmar:** relato de que uma nota com 200 mil `[` seguidos trava o `--status` por mais de 60 s (regex de link em `docsGraph` e `buildStatus`), já antes desta US. O `tl` sugere US própria, pequena.
  - **Falta:** o Josué ver as telas reais (Roadmap, Custos e Cérebro) e decidir o título dos épicos `codigo`, `memoria` e os dois `ferramentas-opcionais`, que no protótipo apareciam corrigidos à mão.
- **25/12/2026** — o Josué viu a tela IAs e apontou uma contradição: auxiliar com "2 pares medidos" e, na tabela, os modelos dele "sem medição". Causa: o mapa de capacidades não foi atualizado depois dos pares da US-72 (GPT-6 Luna) e da US-91 (Gemini 3.8 Flash). Corrigido no mapa, no `IA.md` e na tela, que agora lê "N pares medidos" da linha do modelo. "uso não confirmado" era texto fixo e não acompanha mais auxiliar medido. **Falta decidir:** o Gemini está declarado como "não configurada" nesta máquina, embora os pares tenham rodado nela.
- **25/12/2026** — **o Josué aprovou as telas reais; concluída.** O que sobrou foi para a nota de entrada: título de quatro épicos, declaração do Gemini nesta máquina e o `--status` lento com nota anormal.

## Evidência
- **Aprovação (itens 1, 3 e 7):** protótipos e telas reais aprovados pelo Josué; as reais em 25/12/2026.
- **Suíte (item 5):** `node teste.mjs` direto no repositório, Windows, 25/12/2026: 1218 passaram, 0 falhas, 3 pulados; total 1221, igual aos dois READMEs.
- **`qa` (itens 2, 4, 5 e 6):** todas as telas em claro e escuro, 1366 e 375, teclado, contraste e 453 US; defeitos achados e corrigidos (Rumo de 24/12).
- **`tl`:** Cérebro, Roadmap e Custos aceitos. O último ajuste de Custos e a correção da tela IAs foram lidos pela sessão principal, não por ele.
- **Commits:** `ed1ea11`, `5712b98`, `09d02a2`, `ab9ef49` e `c5cac3f`.
- **Não verificado:** leitor de tela, toque em aparelho, navegador além do Edge, macOS e Linux.
