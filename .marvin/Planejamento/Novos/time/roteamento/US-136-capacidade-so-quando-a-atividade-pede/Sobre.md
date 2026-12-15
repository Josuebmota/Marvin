---
tipo: us
estado: concluida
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

## Parecer do refino (15/12/2026)

Dois fatos que mudam o plano:
- O `--check` não conta as descrições de agentes e skills; o "antes e depois" não tem régua. Vira a [US-137](../US-137-medir-descricoes-de-agentes-e-skills/Sobre.md), primeiro.
- O Claude Code carrega todo `.md` de `.claude/agents` ao abrir; não há filtro por sessão. "Carregar só o que o *Time* lista" só vale se o arquivo **não estiver lá**: sob demanda = copiar na triagem, nunca remover sozinho.

Fatias: **A** = US-137 (medir). **B** = sob demanda: a instalação deixa de copiar o ECC e a triagem traz o item (`tl`: modo `ecc: sob demanda` no `ferramentas.md`; `po`: comando `marvin --ecc <id>`; o `--status` deixa de acusar "faltando"; texto do glossário e `UPDATES` com `desde`). **C** = projetos já instalados: só um aviso no passo 10, sem apagar.
Não entra: hook que liga e desliga arquivos por sessão; instalar o `impeccable`; apagar cópias do Parci e do Morfeu; fundir `tl` e `po`.
Código tocado de B: `marvin.mjs` — `ECC_PLAN` (L1950), `ECC_OUT` (L528), bloco de cópia do ECC (L4565), bloco "base desatualizada" do `--status` (L2102), `eccAgent` (L2769), `UPDATES`; `teste.mjs`; os dois READMEs.

## Medida real (15/12/2026, US-137, `--check` só leitura)
| projeto de campo | descrições do ECC | descrições do projeto | contexto fixo total |
|---|---|---|---|
| A (multi-repo) | 958 tk (21 arquivos) | 1.125 tk (16) | 13.098 tk |
| B | 282 tk (6 arquivos) | 43 tk (1) | 7.861 tk |

Leitura: a regra de parada do `po` (ECC abaixo de ~300 tk, a fatia B não segue) **passa em A e para em B**. Em A o ECC é ~46% das descrições (958 de 2.083 tk), e só ~7% do contexto fixo; o resto do peso está em `AGENTS.md`, `onde_paramos.md`, índice de memória e no `CLAUDE.md` global. Corrige o que se dizia antes: não são ~2.100 tk de ECC, são ~960. A medida é um piso (não conta agentes e skills globais nem de plugins).

## Decisões do dono (as cinco fechadas em 15/12/2026; a fatia B está liberada)
1. ✅ **Decidido pelo dono (15/12/2026): sob demanda vira o padrão da instalação nova** (muda o "obrigatório" de 16/10; o texto do glossário, `ferramentas.md` e os READMEs precisam acompanhar).
2. ✅ **Decidido pelo dono (15/12/2026): NÃO fundir `tl` e `po`** (segundo olhar independente). Consequência na 3: a base dos dois lados passa a ser `scout`, `tl` e `po`; não existe agente `marvin`.
3. ✅ **Decidido pelo dono (15/12/2026): a base mínima vale para os dois** (este repo e os projetos gerados). Com a 2 fechada em "não fundir", a base é `scout`, `tl` e `po`; o resto vem sob demanda (`marvin --ecc <id>`).
4. ✅ **Decidido pelo dono (15/12/2026): o Marvin pode remover as cópias ECC já instaladas, sem backup** ("desnecessário": o catálogo recria a cópia). Cuidado que fica no desenho, por causa do invariante 1: remover só o que tem a marca `# origem: ECC` (agente) ou id existente no catálogo (skill), e anotar `ecc fora: <id>` para o `marvin` não copiar de novo. Arquivo com edição local que o catálogo não recria (ex.: acrescentado à mão) o Marvin lista e pergunta antes. Remoção só com pedido explícito (`marvin --ecc --remover` ou equivalente), nunca no passo 10 automático (a fatia C continua só aviso).
5. ✅ **Decidido pelo dono (15/12/2026): cópia sob demanda pelo comando do script `marvin --ecc <id>`** (segue a matriz de `model`/`effort`; reaproveita `eccAgent()`).

## Fluxos ligados
_(link para ../../../../../Contexto/Fluxos/<fluxo>.md — fluxo sem nota ganha uma agora)_

## Fatia B — Pronto quando (15/12/2026)
- **Modo.** Linha solta no `ferramentas.md`, tolerante como `ecc fora:`: `ecc modo: sob demanda` ou `ecc modo: tudo`. **Linha ausente = sob demanda** (padrão). `tudo` é o comportamento antigo (copia por stack na instalação).
- **Instalação em sob demanda:** o bloco de cópia do ECC não copia agente nem skill; escreve uma linha dizendo que o catálogo está pronto e que `marvin --ecc` lista e `marvin --ecc <id>` copia. Nada já instalado é tocado ou removido. A skill citada no AGENTS.md (US-63) que o catálogo tem vira só aviso com o comando.
- **`marvin --ecc` (sem id):** só leitura. Lista o que o plano do projeto (`ECC_PLAN`) sugere, com `model · effort` da matriz, se já está copiado e se está em `ecc fora:`.
- **`marvin --ecc <id>[,<id>]`:** copia do catálogo; agente passa por `eccAgent()` (matriz + blocos Devolução/Escopo mínimo), skill por `cpSync`. Idempotente: destino existente não é tocado. Id em `ecc fora:` ou fora do catálogo: aviso e segue. Catálogo ausente: aviso e exit 0. Respeita `--dry-run` (toda escrita por `fsw`).
- **`--status`:** em sob demanda não acusa "agente/skill do ECC faltando"; em `tudo` fica como hoje.
- **`UPDATES`:** entrada com `desde: '3.5.0'` para o texto novo do `ferramentas.md` (modo e comando), e `ecc modo:` documentado no template do registro, no glossário e nos dois READMEs.
- **Teste:** `teste.mjs` cobre sob demanda (não copia), `tudo` (copia como antes), `--ecc` lista, `--ecc <id>` copia agente e skill, idempotência, id em `ecc fora:`, dry-run, catálogo ausente. Os testes antigos que esperavam cópia na instalação passam a declarar `ecc modo: tudo`.
- **Não entra (fica para a fatia C):** `marvin --ecc --remover` e o aviso no passo 10 para projetos já instalados; fonte `impeccable`; qualquer remoção.

## Código tocado
- `marvin.mjs` — `ECC_OUT` (L558; o modo nasce ao lado), `ECC_PLAN` (L1980, só leitura), bloco "base desatualizada" do `--status` (L2134), `eccAgent` (L2799), bloco de cópia do ECC (L4595), `--help` (L183), alcance da ferramenta `ecc` (L2938), `UPDATES` (L5473), template do `ferramentas.md`
- `teste.mjs`
- `README.md`, `README.pt-BR.md`

Grafo: `graph.json` fresco (08:23:13, commit 08:23:05). `graphify affected` em `ECC_PLAN`, `ECC_OUT` e `eccAgent`: sem nó (constantes e arrow functions de módulo não entram no grafo); `eccCost` → só `eccAgent` (L2802). Fallback: Grep nas linhas acima.

## Time
| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| implementar a fatia B | dev-back | sonnet · médio | escopo fechado acima; mexe em `marvin.mjs`, `teste.mjs` e READMEs | a fazer |
| conferir teste e lacunas | qa | sonnet · baixo | roda `node teste.mjs` e confere o que o teste não cobre (dry-run, idempotência, catálogo ausente) | a fazer |
| ler o diff | tl | opus · médio | muda padrão de instalação, escreve no disco de quem usa e mexe em `UPDATES` (entra por risco, 15/10) | a fazer |

## Skills
_(procedimento que vai repetir — proposta aqui, SKILL.md na segunda vez)_

## Rumo
- **15/12/2026** — aberta.
- **15/12/2026** — pausada: US-137 (medir) e decisões do dono ❓ abaixo
- **15/12/2026** — volta a ativa
- **15/12/2026** — fatia B codada, no working tree, **sem commit**: `dev-back` (Sonnet·médio) implementou; `qa` confirmou 786/0, sem rodada manual (modo auto negou a arena); `tl` (Opus) APROVA COM AJUSTES. Bloqueio B1 corrigido por mim (o bloco `--ecc` rodava depois do 0a de disponibilidade e, com TTY, perguntaria e gravaria `disponibilidade.json`; movido para antes, `marvin.mjs` ~L2737, e o teste do `--ecc` passou a exigir que a listagem não imprima o aviso de disponibilidade). Ajustes A2/A3/A4 feitos (READMEs, invariante 4 do `AGENTS.md`, `ferramentas.md` deste repo). 786 verdes depois de tudo.
  - **Sobras sem bloqueio (anotadas):** A1 `--ecc <id> --dry-run` sai sem imprimir o plano; `--ecc --dry-run <id>` cai na listagem sem avisar (id depois de flag é ignorado); A5 a 2ª entrada do `UPDATES` (glossário) sem teste próprio; os testes antigos de cópia agora rodam com `ecc modo: tudo` pré-gravado, então não exercitam o registro nascendo com o catálogo.
  - **Sem prova (nem teste nem rodada manual):** `--ecc` com TTY, instalação rodada duas vezes à mão, `ferramentas.md` com CRLF real.
  - **Falta:** fatia C (`marvin --ecc --remover` e o aviso do passo 10 para projetos já instalados), commit, e `--release` (3.5.0, onde as entradas do `UPDATES` com `desde: '3.5.0'` passam a valer). O `.marvin/ferramentas.md` deste repo e a própria base mostram "base desatualizada" até o `/retomar` sincronizar.

- **15/12/2026** — fatia B commitada e enviada (`526ef05`).
- **15/12/2026** — fatia C codada, no working tree, **sem commit**: `marvin --ecc --remover <ids>|--todos [--forcar]`, seção "copiado do ECC neste projeto" na lista do `--ecc`, linha `info` na instalação. `dev-back` (Sonnet·médio), `qa` (816/0 e rodada manual com HOME falso: dry-run e CRLF ok) e `tl` (Opus): primeira leitura APROVA COM AJUSTES, segunda APROVA. Ajustes que bloqueavam, já feitos: B1 link **acima** do destino (`.claude` ou `.claude/<agents|skills>` como junction para fora → estado `link`, nunca removido); B2 `--forcar` só por id nomeado, `--todos` nunca remove cópia `edited` (skill do projeto com nome igual ao do catálogo não é apagada em lote). Extras: estado `unreadable` nunca removido; falha ao gravar `ecc fora:` vira `err` com os ids e exit 1; id normalizado para minúsculas.
  - **Limite conhecido e aceito (decisão minha, 15/12):** a comparação do agente é exata contra o que `eccAgent` gera hoje. Cópia feita antes de 14/12 (sem a linha "Ao depurar", ou com linha acrescentada à mão) cai em `edited` e só sai por id com `--forcar`; `--todos` quase não pega nada nos projetos de campo. Se o dono quiser que `--todos` pegue essas, o ajuste é aceitar as caudas históricas conhecidas na comparação (proposto pelo `tl`, não feito para não complicar o código).
  - **Sem prova:** `unreadable` e a falha de escrita do `ecc fora:` (sem jeito portátil de provocar); teste de link só roda onde o SO cria junction/symlink; `--ecc` com TTY; CRLF vindo de editor de verdade; remoção real fora da fixture (nenhuma cópia dos projetos de campo foi tocada).
  - **Falta:** commit da fatia C, `--release` 3.5.0 (as entradas `desde: '3.5.0'` do `UPDATES` passam a valer) e, depois, instalar nos projetos de campo; remover as cópias ECC de lá é decisão do dono por id.

## Evidência
- ECC sob demanda como padrão (fatias B e C): commits `526ef05` e `e16c937`, pushed; `node teste.mjs` 816/0; `qa` e `tl` aprovaram (o `tl` na segunda leitura).
- **Fatia B** (`marvin --ecc [<id>]`, `ecc modo:`, UPDATES `desde 3.5.0`): `526ef05`, 786/0.
- **Fatia C** (`marvin --ecc --remover`, lista das cópias, aviso na instalação): `e16c937`, 816/0. Limites e o que ficou sem prova: Rumo desta US.
