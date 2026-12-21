---
tipo: us
estado: cancelada
pai: ../Sobre.md
---
# US-133-segredos-em-subpastas

**Por quê:** a proteção contra leitura de segredo pode não alcançar subpastas (conferir o que o script gera). Origem: estudo de dois projetos de campo (14/12/2026); achado de agente, ainda não conferido um a um.
**Pronto quando:** conferido o que é gerado hoje; `.env` e credencial protegidos também em subpastas.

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
- **14/12/2026** — anotada a pedido do dono, para a versão depois da 3.4.6.
- **21/12/2026** — **cancelada pelo dono** (crivo `tl`+`po`), com o *Pronto quando* conferido: o `.gitignore` gerado usa padrões sem barra e `**/credentials/`, que valem em qualquer profundidade. O script não gera proteção de leitura, e criá-la seria convenção nova (invariante 3).

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
