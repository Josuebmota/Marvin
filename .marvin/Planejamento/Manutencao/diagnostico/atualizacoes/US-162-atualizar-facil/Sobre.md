---
tipo: us
estado: anotada
pai: ../Sobre.md
---
# US-162 — Atualizar o Marvin de um projeto com um comando só

**Por quê:** pedido do dono (25/12/2026): a atualização de versão nos projetos precisa ser "realmente boa, e fácil de fazer". Hoje são peças soltas: rodar `marvin` de novo cria o que falta e só avisa o resto, para ajustar à mão; o `--regenerar` refaz alguns arquivos, mas é preciso saber que ele existe; o `/retomar` sincroniza só quando a sessão abre por ele.
**Pronto quando:** a definir no `/refinar`. Direção: um comando só, que mostra o que muda antes de mudar, atualiza sozinho o que o Marvin gerou e o dono não editou, guarda cópia e deixa voltar atrás, e no que o dono editou mostra o trecho novo pronto para aceitar, sem sobrescrever.

**Depende de:** US-159

## Fluxos ligados
_(link para ../../../../../Contexto/Fluxos/<fluxo>.md — fluxo sem nota ganha uma agora)_

## Código tocado
- `marvin.mjs` — `UPDATES` (passo 10), `REGENERAR` (passo 4b), o carimbo de versão

## Time
_(uma linha por etapa. Papéis: base tl · po · dev-front · dev-back · qa · scout; mais design/dba/sec/infra se a atividade pede, e o que ela não usa não entra. Modelo: a partida está no Equipe.md, o degrau mais barato que serve; subir exige motivo. Quem decide, tl/po, não é quem executa. Papel = agente do `.claude/agents`, com a skill da etapa depois do `·` quando houver. Etapa sem modelo trava a execução.)_

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|

## Skills
_(procedimento que vai repetir — proposta aqui, SKILL.md na segunda vez)_

## Rumo
- **25/12/2026** — aberta e anotada. Já existe e deve ser reaproveitado: [US-17](../US-17-carimbo-de-versao/Sobre.md) (carimbo), [US-30](../US-30-base-a-frente-nao-rebaixa/Sobre.md) (não rebaixa), US-58 (`--regenerar`, com cópia conferida) e US-62 (`/retomar` sincroniza).
- **A medir no refino:** quantos avisos aparecem ao atualizar um projeto antigo de verdade, e quantos deles são arquivo que o dono nunca editou. Perguntar ao dono qual atualização deu trabalho: vira o primeiro caso.
- **Achados na leitura do código, ainda sem teste (25/12/2026):** o Marvin não grava as ferramentas escolhidas, então atualizar sem repetir `--tools` assume `claude` e pode criar um `CLAUDE.md` indevido; o aviso de abertura fica preso ao arquivo que montou o projeto, e quem montou por `npx` pode seguir na versão antiga.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
