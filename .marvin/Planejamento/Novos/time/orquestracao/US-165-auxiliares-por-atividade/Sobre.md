---
tipo: us
estado: anotada
pai: ../Sobre.md
---
# US-165 — Os auxiliares entram pela atividade, não só quando a cota acaba

**Por quê:** o Josué (23/12/2026), sobre o FreeLLMAPI: não deveria ser só quando a cota acaba; poderia ser "uma alternativa do pai e auxiliares". Faltava o Ollama, os outros modelos não foram medidos, e o Gemini tem vários e é bom para pesquisa.
**Pronto quando:** a definir no `/refinar`. Direção do dono:
- Lista de auxiliares completa: Codex, Gemini, OpenCode, **FreeLLMAPI** e **Ollama**, cada um com o que pode fazer, o que recebe e se foi medido.
- A escolha é por atividade (pesquisar, revisar, resumir, programar), com o menor custo que entrega; falta de cota é só um dos motivos.
- Medir antes de recomendar, um par por atividade. Primeiro candidato: **pesquisa com o Gemini**.
- Vale a regra da [US-108](../../../ferramentas-opcionais/adaptadores/US-108-freellmapi-gateway-e-termos/Sobre.md): código privado não vai a quem não teve os termos lidos; nunca código de cliente.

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
- **25/12/2026** — era a US-160; o número foi dado de novo por engano à [concha e abas do Escritório](../../../painel/vivo/US-160-concha-e-abas-do-escritorio/Sobre.md), que já está no código e nos commits.
- **23/12/2026** — aberta das respostas do Josué. **O que já foi medido:** Gemini só como revisor de diff, em 2 pares, ficou opcional ([US-91](../../roteamento/US-91-gemini-na-equipe/Sobre.md)); `gemini-3.8-flash` pelo OpenCode programando, 1 vez, não entregou ([US-124](../US-124-multi-llm-a-partir-da-ferramenta-pai/Sobre.md)). **Nunca medidos:** Gemini em pesquisa, os Gemini 4, Ollama e FreeLLMAPI. Conferido na máquina: o `agy` lista famílias do Gemini 4 com níveis de esforço; o Ollama está instalado com um modelo só, `qwen2.5:3b` (1,9 GB). Aberto para o refino: juntar aqui as US-109 e US-110, que tratam do mesmo por um canal só.
- **26/12/2026** — ordem no backlog (organização pedida pelo dono): último bloco, com as pausadas US-108, US-109 e US-110, que tratam do mesmo assunto.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
