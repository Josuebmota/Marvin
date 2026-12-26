---
tipo: us
estado: anotada
pai: ../Sobre.md
---
# US-169 — O `--help` diz a verdade e o `--graphify-label` avisa quando não faz nada

**Por quê:** achado ao conferir o README contra o código (US-161). `--graphify-label` só age quando o grafo é construído na mesma rodada; com um mapa já pronto não faz nada e não avisa. E o `--help` diz que o `--status` só conta as anotadas, mas ele também lista.
**Pronto quando:** a definir no `/refinar`. Direção: corrigir as frases; avisar em uma linha, com o comando certo, quando a opção não tiver efeito.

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
- **26/12/2026** — anotada ao fechar a sessão. Os dois pontos acima foram conferidos na leitura do código. **A conferir:** o `--help` do `--fechar` não diz que a US concluída hoje também conta, e o do `--no-questions` não cita o ponytail.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
