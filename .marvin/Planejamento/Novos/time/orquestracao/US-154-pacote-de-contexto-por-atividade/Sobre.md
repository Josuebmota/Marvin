---
tipo: us
estado: anotada
pai: ../Sobre.md
---
# US-154 — O que cada agente recebe e o que devolve

**Por quê:** hoje quem decide o que ler é a ferramenta pai. O `AGENTS.md` serve para qualquer uma, mas os rituais do projeto moram na pasta do Claude, e cada IA acionada (US-124) recebe o que o pai lembrou de mandar. O Marvin deveria entregar o mesmo pacote a qualquer ferramenta. Na volta falta o outro lado: quando a etapa termina não há formato, e o coordenador paga o relato longo em toda requisição seguinte.
**Pronto quando:** a definir no `/refinar`. Ideias: um comando (`marvin --contexto <US>`) que devolve a US, o cargo, o tema, o código vizinho no grafo e as regras que valem ali; um momento para ensinar um contexto uma vez, guardando a regra e quando usá-la; teto de tamanho do pacote desde o começo, com medição antes e depois.

**A volta (herdada da [US-140](../US-140-devolucao-curta-do-subagente/Sobre.md)):** no máximo ~5 linhas com o que mudou (`git diff --stat`), o check rodado e o resultado, o que não foi feito e o que ficou sem prova; o `qa` e o `tl` continuam lendo o diff, não o relato. Antes de refinar, medir o tamanho do relato em 2–3 sessões reais. Se der número, estende o "Ao entregar" do bloco "Escopo mínimo", com marca em `UPDATES`; toca o invariante 4, então o dono confirma. **Não entra:** impor formato a agente que o projeto escreveu à mão; medir custo (é a US-29).

**Depende de:** US-152

## Fluxos ligados
_(link para ../../../../../Contexto/Fluxos/<fluxo>.md — fluxo sem nota ganha uma agora)_

## Código tocado
_(crase com o caminho a partir da raiz, e a função depois de um traço — é o que liga a US ao grafo)_

## Time
_(uma linha por etapa. Papéis: base tl · po · dev-front · dev-back · qa · scout; mais design/dba/sec/infra se a atividade pede, e o que ela não usa não entra. Modelo: a partida está no Equipe.md, o degrau mais barato que serve; subir exige motivo. Quem decide, tl/po, não é quem executa. Papel = agente do `.claude/agents`, com a skill da etapa depois do `·` quando houver. Etapa sem modelo trava a execução.)_

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|

## Skills
_(procedimento que vai repetir — proposta aqui, SKILL.md na segunda vez)_

## Rumo
- **23/12/2026** — aberta.
- **23/12/2026** — anotada com o sim do Josué. Nasceu de uma leitura errada do Claude: o pedido dele era sobre a janela ([US-155](../US-155-janela-de-contexto/Sobre.md)). Ligada à [US-152](../US-152-cargo-nasce-na-atividade/Sobre.md): o cargo iria dentro do pacote.
- **23/12/2026** — juntada com a US-140, com o sim do Josué. Ordem no backlog: 4ª, depois da US-157 e da US-152, porque o cargo vai dentro do pacote.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
