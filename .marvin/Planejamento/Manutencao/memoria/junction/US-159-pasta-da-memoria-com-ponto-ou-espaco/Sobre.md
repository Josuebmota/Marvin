---
tipo: us
estado: ativa
pai: ../Sobre.md
---
# US-159 — A memória e o custo certos em pasta com ponto, espaço ou `_`

**Por quê:** o Marvin calcula a pasta do Claude Code trocando só `:`, `\` e `/` por `-`. O Claude Code troca todo caractere que não é letra nem número. Em projeto com ponto, espaço ou `_` no caminho, a ligação da memória e o custo do `--status` usam a pasta errada, **sem aviso**: o agente escreve num lugar e o repositório não recebe.
**Pronto quando:**
1. Em projeto com ponto, espaço, `_` ou acento no caminho, `marvin` cria a ligação na pasta que o Claude Code usa. A regra fica num lugar só do `marvin.mjs`; ligação, `--check`, `--status`, painel e textos gerados usam a mesma.
2. Quem tem a ligação na pasta errada roda `marvin` e fica com a certa. A antiga só sai depois de a nova ser conferida, só o link, e só se apontar para a memória deste projeto.
3. **Nenhuma nota é sobrescrita:** mesmo nome com conteúdo diferente guarda as duas (`X.perfil.md`), e o `marvin` diz quais são. Vale para todo projeto.
4. `marvin --check` acusa a ligação na pasta errada, manda rodar `marvin`, sai != 0 e não escreve nada. O hook de abertura também avisa.
5. O custo do `--status` soma as sessões da pasta certa e da antiga, sem contar nada duas vezes nem somar o gasto de outro projeto.
6. Caminho só com letras, números e `-` não muda: mesma pasta, mesmos textos. Rodar duas vezes não muda nada, e o `--dry-run` anuncia cada passo.
7. O `teste.mjs` cobre os casos, com HOME falso, nos três sistemas do CI.

**Não entra:** a memória em worktree e em subpasta de repositório (outra causa: ali o Claude Code usa a pasta da raiz do git; pede US própria); consertar outros projetos do perfil; dois projetos que o próprio Claude Code põe na mesma pasta (`a.b` e `a-b`): o Marvin não toca no do outro e avisa; opção para escolher a pasta.

## Fluxos ligados
_(link para ../../../../../Contexto/Fluxos/<fluxo>.md — fluxo sem nota ganha uma agora)_

## Código tocado
- `marvin.mjs` — `MEM` e quem a usa; `logDirs`, `computeSpend`, `UPDATES`
- `teste.mjs`

## Time
_(uma linha por etapa. Papéis: base tl · po · dev-front · dev-back · qa · scout; mais design/dba/sec/infra se a atividade pede, e o que ela não usa não entra. Modelo: a partida está no Equipe.md, o degrau mais barato que serve; subir exige motivo. Quem decide, tl/po, não é quem executa. Papel = agente do `.claude/agents`, com a skill da etapa depois do `·` quando houver. Etapa sem modelo trava a execução.)_

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| escopo | po | Opus · médio | perda silenciosa de nota | feito |
| regra real e desenho da migração | tl | Opus · alto | remove pasta no perfil de alguém (invariante 1) | feito |
| implementar com testes | dev-back | Sonnet · alto | 11 casos de migração, e 11 correções da conferência | feito |
| repetir os casos com HOME falso e com o Claude Code real | qa | Sonnet · médio | única prova da regra | feito |
| ler o diff e tentar perder uma nota, em duas rodadas | tl | Opus · médio e alto | invariantes 1 e 2, `UPDATES` | feito |
| seis ajustes sem perda de nota, junto com a US-160 | dev-back | Sonnet · alto | uma suíte só para os dois | feito |
| tirar a pasta do caminho antes de apagar; nome temporário curto | dev-back | Sonnet · alto | duas execuções juntas podiam apagar nota já copiada | feito |
| nome próprio por execução na pasta que sai | dev-back | Sonnet · alto | três execuções juntas | feito |
| ler o diff final | tl | Opus · médio | remove pasta no perfil de alguém | feito |
| tirar do teste a corrida com a manutenção do Git | dev-back | Sonnet · médio | a suíte cai no macOS antes de chegar à US-159 | feito |
| conferir a correção e a suíte inteira | qa | Sonnet · médio | a falha é intermitente, precisa de critério que não dependa de sorte | feito |
| provar em macOS, Linux e Node 22, no CI | qa | Sonnet · baixo | só roda depois do push | pendente |

Grafo (25/12/2026): `MEM` sem dependente (é constante; usos achados por busca); `logDirs` ← `activityReader`, `spendReader`.

## Skills
_(procedimento que vai repetir — proposta aqui, SKILL.md na segunda vez)_

## Impacto

<!-- gerado por `marvin --us` a partir do grafo; regerado a cada run — não edite à mão -->

Toca 2 nó(s) de código em 2 comunidade(s).

Nada depende do que ela toca — folha do grafo.

**Outras US no mesmo código** — combine antes, não no merge:
- [US-14-codigo-em-ingles](../../../codigo/ingles/US-14-codigo-em-ingles/Sobre.md) — 1 nó(s) em comum
- [US-17 — o `marvin` crava a versão com que montou a base](../../../diagnostico/atualizacoes/US-17-carimbo-de-versao/Sobre.md) — 1 nó(s) em comum
- [US-30 — base mais nova não é rebaixada por um `marvin` mais velho](../../../diagnostico/atualizacoes/US-30-base-a-frente-nao-rebaixa/Sobre.md) — 1 nó(s) em comum
- [US-35 — o alvo do Makefile casa errado (`tests:` vira `make test`)](../../../diagnostico/comandos/US-35-makefile-regex/Sobre.md) — 1 nó(s) em comum
- [US-41 — o `--status` conta o custo dos subagentes, por papel](../../../diagnostico/custo/US-41-custo-dos-subagentes/Sobre.md) — 1 nó(s) em comum
- [US-64 — desvio de papel no `--status`](../../../diagnostico/custo/US-64-desvio-de-papel-no-status/Sobre.md) — 1 nó(s) em comum
- [US-65 — custo por US](../../../diagnostico/custo/US-65-custo-por-us/Sobre.md) — 1 nó(s) em comum
- [US-04 — O passo 3 confunde backup com lixo de shell](../../../diagnostico/passo-3/US-04-backup-nao-e-lixo/Sobre.md) — 1 nó(s) em comum
- [US-102 — número de US sem colisão](../../../diagnostico/status/US-102-numero-de-us-sem-colisao/Sobre.md) — 1 nó(s) em comum
- [US-54 — ilha sem nome quando o arquivo começa com ponto](../../../diagnostico/status/US-54-ilha-sem-nome/Sobre.md) — 1 nó(s) em comum
- [US-56 — o contexto fixo é vigiado na abertura de cada sessão](../../../diagnostico/status/US-56-contexto-vigiado-na-abertura/Sobre.md) — 1 nó(s) em comum
- [US-74 — grafo velho e hook ausente viram alerta](../../../diagnostico/status/US-74-grafo-velho-vira-alerta/Sobre.md) — 1 nó(s) em comum
- [US-78 — teto por documento e fragmento órfão](../../../diagnostico/status/US-78-teto-por-documento/Sobre.md) — 1 nó(s) em comum
- [US-87 — o teto isenta US concluída e `Fontes/` vira raiz](../../../diagnostico/status/US-87-teto-isenta-concluida-e-fontes-raiz/Sobre.md) — 1 nó(s) em comum
- [US-90 — o estado da US não envelhece](../../../diagnostico/status/US-90-estado-que-nao-envelhece/Sobre.md) — 1 nó(s) em comum
- [US-99 — nota velha no `--status`](../../../diagnostico/status/US-99-nota-velha-no-status/Sobre.md) — 1 nó(s) em comum
- [US-38 — graphify obrigatório nos projetos gerados](../../../ferramentas-opcionais/adaptadores/US-38-graphify-obrigatorio/Sobre.md) — 1 nó(s) em comum
- [US-40-linha-fora-da-tabela](../../../ferramentas-opcionais/adaptadores/US-40-linha-fora-da-tabela/Sobre.md) — 1 nó(s) em comum
- [US-55 — o ponytail instalado em outro projeto não conta como instalado aqui](../../../ferramentas-opcionais/adaptadores/US-55-ponytail-escopo/Sobre.md) — 1 nó(s) em comum
- [US-66 — o refresh do graphify não apaga nem duplica os nós da base](../../../ferramentas-opcionais/adaptadores/US-66-graphify-preserva-origem-doc/Sobre.md) — 1 nó(s) em comum
- [US-67 — ponytail desligado aparece como desligado](../../../ferramentas-opcionais/adaptadores/US-67-ponytail-enabledplugins/Sobre.md) — 1 nó(s) em comum
- [US-70 — o hook pós-commit refaz o lado dos docs do grafo](../../../ferramentas-opcionais/adaptadores/US-70-hook-refaz-docs-do-grafo/Sobre.md) — 1 nó(s) em comum
- [US-80 — o hook que atualiza o grafo vem ligado por padrão](../../../ferramentas-opcionais/adaptadores/US-80-hook-do-grafo-por-padrao/Sobre.md) — 1 nó(s) em comum
- [US-82 — o hook do grafo com `core.hooksPath` (husky) não mente](../../../ferramentas-opcionais/adaptadores/US-82-hook-do-grafo-com-hookspath/Sobre.md) — 1 nó(s) em comum
- [US-13 — Sessão numa git worktree escreve memória num diretório vazio, sem aviso](../US-13-worktree/Sobre.md) — 2 nó(s) em comum
- … e mais 68

## Rumo
- **23/12/2026** — achada na US-158. O Josué pôs como a **próxima da fila**, antes da US-155 ("Sim, vira a próxima"). Falta refinar: escreve no disco de alguém, então o `tl` entra.
- **25/12/2026** — triagem. **Regra confirmada** no Claude Code 2.1.332 (Windows), com HOME falso: todo caractere fora de `a-z`, `A-Z` e `0-9` vira `-`; nome acima de 200 é cortado e ganha um hash. Das 110 pastas desta máquina em que as duas regras divergem, as 110 seguem essa.
- **Defeito achado na triagem, que já existe hoje:** a migração copia por cima, e uma nota do perfil com o mesmo nome apaga a do repositório, com saída 0. Entrou como item 3 e vem primeiro.
- **Decidido sem o dono, a confirmar:** guardar as duas notas em conflito; parar e avisar se a pasta tem registro de outro projeto que ainda existe.
- **A anotar:** US própria para worktree e subpasta. A ligação que a US-13 cria na worktree não é lida pelo Claude Code atual.
- **25/12/2026** — **a primeira conferência bloqueou.** No Windows com Node 22, o `fs.cpSync` corrompe caminho com acento: copiava as notas para uma pasta vizinha de nome errado, ou derrubava o processo sem mensagem. O defeito é do Node e a versão publicada também o tem; o CI não pegava porque só usa Node 18. Trocado por cópia própria, também no `--ecc`, e o CI ganhou um job Windows com Node 22.
- Corrigidos junto: projeto aberto por link ligava a memória ao link, e não ao projeto; subpasta do projeto era tratada como outro projeto (erro da especificação); a tela Custos passa a usar a mesma regra do `--status` e soma sessão de pasta renomeada.
- **Segunda conferência: aceita.** 17 pontos de interrupção, execuções simultâneas e arquivos presos, nenhuma nota perdida. Sete pontos menores: seis entram com a [US-160](../../../../Novos/painel/vivo/US-160-concha-e-abas-do-escritorio/Sobre.md). O sétimo fica registrado: com o painel aberto, se a pasta de um projeto vizinho some, a tela Custos só a soma depois de reiniciar.
- **Defeito antigo achado na última conferência:** duas execuções simultâneas no mesmo projeto podem apagar notas já copiadas. Uma cria a ligação enquanto a outra ainda apaga a pasta por caminho, e o apagar passa pela ligação. Reproduzido também no código anterior; sem pausa forçada, 9 vezes em 264 num teste e nenhuma em 421 no outro. Correção: renomear a pasta do perfil antes de apagar.
- **Corrigido:** a pasta do perfil é renomeada, conferida de novo e só então apagada. Duas execuções juntas: nenhuma perda. Com três, e pausa forçada em pontos exatos, o nome fixo da pasta ainda podia ser reaproveitado; sem pausa, 70 rodadas sem perda. Fechado com nome próprio por execução: no mesmo teste, o código anterior perdeu nota em 8 de 8 rodadas e o novo em nenhuma. Nota de nome longo também voltou a migrar.
- **Limites registrados, sem perda:** programa com uma nota aberta impede a migração até fechar; o `--dry-run` não soma a sobra de uma queda com a pasta nova; nome com extensão gigante em conflito aborta.
- **Limites aceitos:** programa que já tinha a nota aberta e grava depois da segunda conferência ainda pode perder essa gravação; com a memória ligada e uma sobra de outro projeto, o `--check` sai 1 até alguém resolver à mão.
- Grafo no diff final: `asideFolders` e `foreignCwds` sem dependentes no `affected`, embora o código os chame; usos conferidos por Grep.
- **Falta provar:** macOS, Linux e o job novo só rodam no CI, depois do push. Worktree e subpasta: [US-163](../US-163-memoria-em-worktree-e-subpasta/Sobre.md).
- **26/12/2026** — sem mudança de código. **Cuidado com o push:** ele leva junto o README novo, que descreve o que ainda não está no npm. Recomendação, sem decisão do dono: enviar a `main` só com a 3.7.0 pronta; se quiser o CI antes, enviar um ramo separado.

## Evidência
- 25/12/2026: `node teste.mjs` inteiro no repositório: 1279 passaram, 0 falhas, 5 pulados (total 1284). Depois das correções da última conferência: 1315 passaram, 0 falhas, 5 pulados (total 1320). Com o nome próprio por execução: 1320 passaram, 0 falhas, 5 pulados (total 1325). O nome da pasta bateu com o do Claude Code 2.1.332 em todos os casos testados.
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
