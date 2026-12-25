---
tipo: us
estado: refinada
pai: ../Sobre.md
---
# US-161 — README curto, com o detalhe em docs/

**Por quê:** pedido do dono (25/12/2026): "melhor nosso readme". Hoje são cerca de 9 mil palavras por língua, explicadas antes de mostrar, e o painel não aparece em imagem.
**Pronto quando:** 
1. A abertura mostra, nesta ordem: a concha, o que o Marvin faz, o comando e o painel em imagem.
2. O README fica com até 1.500 palavras por língua; o detalhe vai para `docs/`, com link, e nenhuma informação ainda válida se perde. O que estiver desatualizado é corrigido, não copiado.
3. Português e inglês dizem a mesma coisa; o dono aprova o português antes da tradução.
4. As imagens usam projeto fictício: nenhum custo real, caminho pessoal ou nome de cliente.
5. A contagem de testes continua conferida pelo `teste.mjs`, e todo link interno abre.

**Não entra:** site, vídeo, mudar o que o Marvin faz.

## Fluxos ligados
_(link para ../../../../../Contexto/Fluxos/<fluxo>.md — fluxo sem nota ganha uma agora)_

## Código tocado
- `README.md`
- `README.pt-BR.md`
- `docs/logo.svg`

## Time
_(uma linha por etapa. Papéis: base tl · po · dev-front · dev-back · qa · scout; mais design/dba/sec/infra se a atividade pede, e o que ela não usa não entra. Modelo: a partida está no Equipe.md, o degrau mais barato que serve; subir exige motivo. Quem decide, tl/po, não é quem executa. Papel = agente do `.claude/agents`, com a skill da etapa depois do `·` quando houver. Etapa sem modelo trava a execução.)_

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| rascunho em português, fora do repositório | sessão principal, por subagente | Sonnet · alto | reorganizar sem perder regra | em andamento |
| aprovar o rascunho | dono | — | texto público | pendente |
| tradução e imagens | dev-back | Sonnet · médio | partida | pendente |
| conferir links, perda de conteúdo e as duas línguas | qa | Sonnet · médio | 18 mil palavras mudam de lugar | pendente |

## Skills
_(procedimento que vai repetir — proposta aqui, SKILL.md na segunda vez)_

## Rumo
- **25/12/2026** — aberta. Abertura curta com a concha e o painel; o detalhe vai para `docs/`. Começa pelo rascunho, fora do repositório; entra no projeto depois da [US-160](../US-160-concha-e-abas-do-escritorio/Sobre.md).
- **Achado:** a seção de upgrade diz que "não existe arquivo de versão", mas o carimbo existe desde a [US-17](../../../../Manutencao/diagnostico/atualizacoes/US-17-carimbo-de-versao/Sobre.md).

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
