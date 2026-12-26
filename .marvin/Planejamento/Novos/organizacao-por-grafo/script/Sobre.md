---
tipo: feature
estado: ativa
pai: ../Sobre.md
---
# O script gera, mede e consulta o layout por grafo

**Por quê:** sem o script, a organização é uma convenção que só este repositório segue.
**Pronto quando:** as duas US abaixo estão em release.

## Filhos
- [US-01 — layout por grafo no script](US-01-layout-por-grafo/Sobre.md)
- [US-02 — `marvin --status`](US-02-status/Sobre.md)
- [US-05-release](US-05-release/Sobre.md)
- [US-06-hook-sessao](US-06-hook-sessao/Sobre.md)
- [US-07-status-html](US-07-status-html/Sobre.md)
- [US-08-tokens-gastos](US-08-tokens-gastos/Sobre.md)
- [US-09-rede-e-auto-update](US-09-rede-e-auto-update/Sobre.md)
- [US-10-grafo-a-nosso-favor](US-10-grafo-a-nosso-favor/Sobre.md)
- [US-15-status-html-legivel](US-15-status-html-legivel/Sobre.md)
- [US-16-refinar-e-ilhas](US-16-refinar-e-ilhas/Sobre.md)
- [US-18-simbolo-nao-derruba-o-arquivo](US-18-simbolo-nao-derruba-o-arquivo/Sobre.md)
- [US-36-painel-perguntas-decisoes-roadmap](US-36-painel-perguntas-decisoes-roadmap/Sobre.md)
- [US-52-anotada-no-status](US-52-anotada-no-status/Sobre.md)
- [US-73-estado-pausada](US-73-estado-pausada/Sobre.md)
- [US-75-impacto-com-teto](US-75-impacto-com-teto/Sobre.md)
- [US-76-visao-do-dono](US-76-visao-do-dono/Sobre.md)
- [US-77-visao-do-dono-epicos](US-77-visao-do-dono-epicos/Sobre.md)
- [US-79-pausar](US-79-pausar/Sobre.md)
- [US-81-anotacao-vira-us-anotada](US-81-anotacao-vira-us-anotada/Sobre.md)
- [US-83-us-aceita-caminho-do-sobre](US-83-us-aceita-caminho-do-sobre/Sobre.md)
- [US-85-anotadas-no-status-do-terminal](US-85-anotadas-no-status-do-terminal/Sobre.md)
- [US-118-arquivar-us-concluida-e-estado-que-envelhece](US-118-arquivar-us-concluida-e-estado-que-envelhece/Sobre.md)
- [US-122-melhorias-uso-com-muitas-us-em-paralelo](US-122-melhorias-uso-com-muitas-us-em-paralelo/Sobre.md)
- [US-128-status-confere-a-base](US-128-status-confere-a-base/Sobre.md)
- [US-129-papel-velho-ou-por-preencher](US-129-papel-velho-ou-por-preencher/Sobre.md)
- [US-132-temporarios-esquecidos](US-132-temporarios-esquecidos/Sobre.md)
- [US-133-segredos-em-subpastas](US-133-segredos-em-subpastas/Sobre.md)
- [US-134-segundo-marvin-em-subrepo](US-134-segundo-marvin-em-subrepo/Sobre.md)
- [US-142-sobre-da-us-sem-teto-de-tamanho](US-142-sobre-da-us-sem-teto-de-tamanho/Sobre.md)
- [US-145-teste-trava-base-atras-da-versao](US-145-teste-trava-base-atras-da-versao/Sobre.md)
- [US-146-release-aceita-sem-evidencia-justificada](US-146-release-aceita-sem-evidencia-justificada/Sobre.md)
- [US-147-higiene-cobra-o-residuo](US-147-higiene-cobra-o-residuo/Sobre.md)
- [US-148-higiene-portao-com-saida-diferente-de-zero](US-148-higiene-portao-com-saida-diferente-de-zero/Sobre.md)
- [US-149-fechar-oferece-limpar-worktree-e-ramo](US-149-fechar-oferece-limpar-worktree-e-ramo/Sobre.md)
- [US-150-pre-push-opt-in-do-portao-de-higiene](US-150-pre-push-opt-in-do-portao-de-higiene/Sobre.md)
- [US-168-fila-na-ordem-do-dono](US-168-fila-na-ordem-do-dono/Sobre.md)

## Rumo
- **10/09/2026** — aberta.
- **19/09/2026** — ideia: roadmap no `--status`. **Autorar** (ordenar/priorizar): descartado —
  invariante 4, e `Fontes/Externas.md` já diz que a ferramenta externa vence para roadmap.
  **Renderizar**: sem dado nos nós (nenhum `ordem:`; `treeHtml` ordena por `readdirSync`).
  Medido no Parci: `Roadmap.md` com 12 épicos × 8 nós, 3 em comum, 4 dias depois de escrito —
  a cópia já descolou, mas ninguém foi mordido. Zino resolve dentro do nó. **Esperar a segunda
  mordida.** Gatilho: uma sessão perder decisão que só estava no roadmap, ou o segundo projeto
  também criar roadmap separado dos nós. Aí a US é `ordem:` opcional no Epic, e só isso.
