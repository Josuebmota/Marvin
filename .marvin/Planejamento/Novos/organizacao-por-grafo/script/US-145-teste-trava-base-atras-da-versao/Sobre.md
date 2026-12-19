---
tipo: us
estado: anotada
pai: ../Sobre.md
---
# US-145-teste-trava-base-atras-da-versao

**Por quê:** o Marvin deste repo é um projeto como os outros e precisa ser atualizado a cada versão, mas nada obriga: em 19/12/2026 a base estava carimbada em 3.4.5 com a 3.5.0 já publicada, e só o aviso "base desatualizada" do hook (e o `/retomar`) acusava, depois do fato. Quatro textos ficaram sem entrar (`fechar.md`, `Equipe.md`, `tdd-guide.md`) até eu sincronizar à mão. Decisão do dono (19/12/2026): o Marvin do Marvin deve ser dependência da versão.
**Pronto quando:** _(a refinar)_ proposta: o `teste.mjs` falha se o `marvin:` de `.marvin/ferramentas.md` deste repo for menor que a `version` do `package.json`, com a mensagem dizendo o comando que sincroniza (`node marvin.mjs --no-questions`); a ordem passa a ser subir a versão → sincronizar → testar → commitar; o teste continua hermético (lê só arquivos do repo, sem rede); o passo vai no skill `publicar-no-npm`.
**Não entra:** sincronizar sozinho (o script avisa e o dono roda: invariante 1); reescrever os textos que o `marvin` só avisa (continuam à mão); obrigar projetos de campo.
**❓** Falhar o teste da CI também (clone limpo sem a base sincronizada)? Se o `ferramentas.md` é versionado, sim; confirmar antes de refinar.
**Origem:** conversa de 19/12/2026. Relacionada: [US-128](../US-128-status-confere-a-base/Sobre.md) (status confere a base, outro assunto).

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

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
