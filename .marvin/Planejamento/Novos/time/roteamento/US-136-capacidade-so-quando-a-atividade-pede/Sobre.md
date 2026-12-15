---
tipo: us
estado: anotada
pai: ../Sobre.md
---
# US-136-capacidade-so-quando-a-atividade-pede

**Por quê:** hoje o Marvin copia na instalação, por stack, os agentes e skills do ECC para `.claude/`, e as descrições de todos entram em toda sessão (no Parci: ~2.100 tokens, com 22 agentes e 15 skills) mesmo quando a atividade não usa quase nenhum. A ideia do dono (14/12/2026): a capacidade só entra quando a atividade pede, e a sessão não calcula nem carrega tudo ao abrir.
**Pronto quando:** a definir no `/refinar`. O que o dono descreveu:
- **Instalar só quando pedir:** a base nasce só com o `scout` e o `marvin`; o resto é trazido na triagem da atividade (ou do Epic, se fizer sentido) e registrado no *Time* da US.
- **A fonte pode ser qualquer uma:** ECC, `impeccable`, outra. Exemplo do dono: o `impeccable` só fica ligado na atividade de front, não no projeto inteiro.
- **Ao abrir a sessão não se calcula tudo:** a sessão lê o *Time* da atividade em curso e carrega só o que ele lista.
- **A escolha usa a matriz de esforço e as IAs disponíveis** (`disponibilidade.json`), como a régua da US-92 já pede ao `tl`.
- **Pontos abertos para o refino:** (1) como carregar só na atividade sem remover arquivo de quem já tem a base (invariante 1: não destruir; a instalação nunca apaga agente existente); (2) `tl` e `po` seguem separados (segundo olhar independente) ou o dono quer fundir num só `marvin`; (3) o que fazer com os agentes que o ECC já copiou em projetos instalados (Parci, Morfeu); (4) medir antes e depois o custo fixo com `marvin --check`.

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
- **15/12/2026** — aberta.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
