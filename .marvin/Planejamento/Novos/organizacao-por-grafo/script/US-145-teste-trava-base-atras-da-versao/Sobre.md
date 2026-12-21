---
tipo: us
estado: concluida
pai: ../Sobre.md
---
# US-145-teste-trava-base-atras-da-versao

**Por quê:** o Marvin deste repo é um projeto como os outros e precisa ser atualizado a cada versão, mas nada obriga: em 19/12/2026 a base estava carimbada em 3.4.5 com a 3.5.0 já publicada, e só o aviso "base desatualizada" do hook (e o `/retomar`) acusava, depois do fato. Quatro textos ficaram sem entrar (`fechar.md`, `Equipe.md`, `tdd-guide.md`) até eu sincronizar à mão. Decisão do dono (19/12/2026): o Marvin do Marvin deve ser dependência da versão.
**Pronto quando:** _(a refinar)_ proposta: o `teste.mjs` falha se o `marvin:` de `.marvin/ferramentas.md` deste repo for menor que a `version` do `package.json`, com a mensagem dizendo o comando que sincroniza (`node marvin.mjs --no-questions`); a ordem passa a ser subir a versão → sincronizar → testar → commitar; o teste continua hermético (lê só arquivos do repo, sem rede); o passo vai no skill `publicar-no-npm`.
**Não entra:** sincronizar sozinho (o script avisa e o dono roda: invariante 1); reescrever os textos que o `marvin` só avisa (continuam à mão); obrigar projetos de campo.
**Decidido (19/12/2026):** falha também na CI. O `.marvin/ferramentas.md` é versionado, então o clone limpo traz o carimbo commitado e o teste lê o mesmo arquivo nos dois lugares. Sem `.marvin/` (tarball do npm) o teste pula as duas verificações e conta como puladas.
**Origem:** conversa de 19/12/2026. Relacionada: [US-128](../US-128-status-confere-a-base/Sobre.md) (status confere a base, outro assunto).

## Fluxos ligados
_(link para ../../../../../Contexto/Fluxos/<fluxo>.md — fluxo sem nota ganha uma agora)_

## Código tocado
- `teste.mjs` — bloco "US-145" antes do bloco que confere o número de verificações dos READMEs (sem nó no grafo: bloco solto no fim do arquivo, localizado por Grep)
- `.claude/skills/publicar-no-npm/SKILL.md` — passo "Subiu a versão? Sincronize o Marvin do Marvin"
- `README.md`, `README.pt-BR.md` — número de verificações 816 → 818

## Time
Atividade pequena e sem invariante do script: feita direto na sessão principal (regra de custo 8 da [equipe barata](../../../../../Contexto/Arquitetura/equipe-barata.md)); o próprio teste é a verificação.

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| bloco no teste, skill, READMEs | sessão principal | sonnet · médio | só `teste.mjs` e texto; não toca `marvin.mjs` nem `UPDATES` | feita |

## Skills
_(procedimento que vai repetir — proposta aqui, SKILL.md na segunda vez)_

## Rumo
- **19/12/2026** — aberta.
- **19/12/2026** — feita no mesmo dia, direto na sessão principal. O teste ganhou 2 verificações (carimbo legível; base não atrás do `package.json`), os dois READMEs passaram de 816 para 818 e o skill `publicar-no-npm` ganhou o passo de sincronizar. Pergunta da CI respondida: falha também lá, pois o `ferramentas.md` é versionado. Limite: só vale para este repo; projeto de campo continua só com o aviso do hook.

## Evidência
19/12/2026: `node teste.mjs` 818 passaram, 0 falharam. O bloco foi exercitado à parte em quatro situações com `package.json` 3.5.0: carimbo 3.5.0 passa (2/0), carimbo 3.4.5 falha uma verificação (1 passou, 1 falhou), arquivo sem a linha `marvin:` falha as duas, sem `.marvin/ferramentas.md` pula as duas (contadas como puladas). Não passou por `tl`: só toca `teste.mjs` e texto, não `marvin.mjs`.
