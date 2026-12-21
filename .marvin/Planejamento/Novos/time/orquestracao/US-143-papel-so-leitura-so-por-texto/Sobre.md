---
tipo: us
estado: cancelada
pai: ../Sobre.md
---
# US-143-papel-so-leitura-so-por-texto

**Por quê:** `qa`, `scout`, `tl` e `po` são descritos como só leitura ("não edita código"), mas o frontmatter dá `Bash` aos quatro e `Agent` ao `tl` e ao `po` (`.claude/agents/*.md`, campo `tools`). "Só leitura" é regra escrita, não permissão: um desses papéis consegue gravar arquivo pelo shell ou abrir outro subagente, e o isolamento de quem lê e quem escreve vira confiança. Ainda não vi isso acontecer; é lacuna de desenho, não bug medido.
**Pronto quando:** _(a refinar, depende de ❓)_ decidir, papel por papel, o que cada um precisa de fato (o `qa` precisa de `Bash` para rodar o teste; o `scout` provavelmente não) e registrar no glossário a ferramenta mínima por papel; se couber, o `--check` avisa papel "só leitura" com `Edit`/`Write` ou com `Agent` sem motivo escrito.
**Não entra:** mudar agente que o projeto escreveu à mão sem o dono (invariante 4); bloquear `Bash` do `qa`.
**❓** O `tl` e o `po` precisam do `Agent` (chamar o `scout`)? Só o dono responde.
**Origem:** conversa de 19/12/2026, lido nos agentes deste repo; não conferi os agentes dos projetos de campo.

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
- **19/12/2026** — aberta.

- **21/12/2026** — **cancelada pelo dono** (crivo `tl`+`po`). `qa`, `tl`, `po` e `scout` precisam do `Bash` (grafo, `git`, teste), que já permite gravar; um aviso sobre `Edit`/`Write` não pegaria nada hoje. Sem incidente. A ❓ do `Agent` fica sem efeito: nada muda nos agentes.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
