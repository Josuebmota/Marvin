---
tipo: us
estado: concluida
pai: ../Sobre.md
---
# US-160 — A concha no painel e as abas do Escritório

**Por quê:** pedido do dono (25/12/2026): o Marvin precisa de um símbolo, o `docs/logo.svg` não serve, e "Esperando você" e "Onde parou" mostram as mesmas pessoas.
**Pronto quando:** 
1. A concha aprovada aparece no trilho do painel e na aba do navegador (desenho próprio para 16 px), no claro e no escuro, sem arquivo externo e dentro da CSP atual.
2. O Escritório tem duas abas: "Esperando você" e "Agora". O endereço antigo de "Onde parou" abre "Esperando você", sem tela vazia.
3. Nada do que "Onde parou" mostrava se perde: a etapa vai para a linha da pessoa em "Quem está aqui" (no balão ela não cabia em 390 px), "O que pode andar junto" vai para o Quadro, e as pausadas continuam no Quadro.
4. O `teste.mjs` cobre os três itens.

**Não entra:** personagem do Escritório com cara de concha; cor nova no painel; o README (US-161).

## Fluxos ligados
_(link para ../../../../../Contexto/Fluxos/<fluxo>.md — fluxo sem nota ganha uma agora)_

## Código tocado
- `marvin.mjs` — `TABS`, `TAB_LINE`, `officeRows`, `togetherItems`, `parseRoute`, a marca do trilho e o `/favicon.ico`
- `docs/logo.svg`

## Time
_(uma linha por etapa. Papéis: base tl · po · dev-front · dev-back · qa · scout; mais design/dba/sec/infra se a atividade pede, e o que ela não usa não entra. Modelo: a partida está no Equipe.md, o degrau mais barato que serve; subir exige motivo. Quem decide, tl/po, não é quem executa. Papel = agente do `.claude/agents`, com a skill da etapa depois do `·` quando houver. Etapa sem modelo trava a execução.)_

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| símbolo: referência, busca de parecidos, desenho | sessão principal | Opus · médio | decisão visual do dono | feito |
| painel, aba e testes | dev-back | Sonnet · alto | rota antiga e CSP | feito |
| conferir as telas | qa | Sonnet · médio | claro, escuro e celular | feito |
| ler o diff | tl | Opus · médio | CSP e rota | feito |

## Skills
_(procedimento que vai repetir — proposta aqui, SKILL.md na segunda vez)_

## Rumo
- **25/12/2026** — aberta. **Decisão do dono: a concha**, entre três desenhos próprios (concha, eremita, tatu-bola), depois de escolher a direção por referências. Aprovada a versão refinada: casca de cima levantada de um lado, um olho maior que o outro.
- **Descartado:** tartaruga (parecia cogumelo de videogame); nervuras em M (virava o boné do Mario); vermelho com amarelo (cores da Shell, que também é uma concha em leque).
- **Busca de parecidos (na internet, não em registro de marca):** nenhuma ferramenta de programação com concha de olhos. Concha azul com olhos é comum em banco de imagens; a pose é o que separa a nossa.
- **Proposto ao dono, sem objeção até agora:** ficar com duas abas no Escritório.
- Começa depois da US-159, que mexe no mesmo arquivo.
- **25/12/2026** — no painel de verdade: concha no trilho e na aba do navegador, duas abas, etapa na linha de quem espera, "O que pode andar junto" no Quadro. Em "Esperando você", quem não tem pedido aparece como "Sem pedido para você" (antes "Na copa", que parecia parado).
- No celular o trilho já escondia a marca: lá a concha só aparece no ícone da aba.
- **25/12/2026** — o dono aprovou as telas ("Aprovo tudo"). Concluída.

## Evidência
- 25/12/2026: `node teste.mjs` inteiro no repositório: 1306 passaram, 0 falhas, 5 pulados (total 1311). O `qa` conferiu clique, teclado, rota antiga e CSP em 1440, 768 e 390 px. Telas aprovadas pelo dono em 25/12/2026. Commit `2fbfd49`.
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
