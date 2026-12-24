---
tipo: us
estado: anotada
pai: ../Sobre.md
---
# US-152 — Papel é cargo: os fixos são `scout`, `tl` e `po`; o resto nasce na atividade

**Por quê:** ideia do Josué (23/12/2026): o papel vira um cargo, e a IA e o modelo o ocupam conforme a atividade e a matriz de esforço. No projeto ficam fixos `scout`, `tl` e `po`, com o Marvin coordenando (decisão do Josué em 23/12/2026, que troca o "só `marvin` e `scout`" da primeira anotação); os outros cargos nascem por atividade e contexto, para não pesar em toda sessão. Completa a US-136, que tirou da instalação os agentes do ECC mas manteve os escritos no projeto.
**Pronto quando:** a definir no `/refinar`. Pontos já vistos: medir antes e depois (as descrições de agentes e skills somam 632 tokens por sessão, em 12 arquivos; as dos papéis que sairiam são uma parte pequena disso); onde mora o cargo fora de `.claude/agents`; como passar modelo e esforço na chamada sem cair no desvio de papel que o `--status` acusa; nunca apagar agente que já existe na base de alguém.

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
- **23/12/2026** — anotada a pedido do Josué. Relacionada: US-136. Como nasce e quem aprova um agente novo: [US-157](../US-157-agente-nasce-reescrito/Sobre.md).
- **23/12/2026** — o Josué reforçou: cargo ocupado por uma LLM, ligado à matriz, sem prender ao provedor. **Conferido:** a regra já existe ("Papel define responsabilidade, não fornecedor", `delegacao.md`), mas os seis arquivos de `.claude/agents` fixam o modelo (`po` e `tl` em `opus`, `dev-back`, `qa` e `tdd-guide` em `sonnet`, `scout` em `haiku`) e o glossário só tem a coluna do Claude; os do `.codex/agents` não fixam modelo. A refinar: o cargo pedir um **degrau** neutro (achar, fazer, julgar, mais o esforço) e uma tabela por provedor dizer o modelo. A tela vem primeiro, na US-151.
- **23/12/2026** — ordem no backlog, aprovada pelo Josué: 3ª, junto da US-157: mexem nos mesmos arquivos.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
