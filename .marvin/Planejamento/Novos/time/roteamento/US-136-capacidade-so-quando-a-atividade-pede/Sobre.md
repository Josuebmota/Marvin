---
tipo: us
estado: pausada
espera: US-137 (medir) e decisões do dono ❓ abaixo
desde: 15/12/2026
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

## ❓ Decisões do dono (bloqueiam a fatia B)
1. Sob demanda vira o padrão da instalação nova (muda o "obrigatório" de 16/10) ou fica opt-in?
2. Fundir `tl` e `po` num `marvin`? O `po` e o `tl` recomendam **não** (segundo olhar independente, e a fusão não economiza token medido).
3. "Base só com `scout` e `marvin`": vale para este repo ou para os projetos gerados? (O script já não escreve `tl`/`po`: invariante 4.)
4. Parci e Morfeu: o humano apaga e anota `ecc fora:`, ou o Marvin oferece remoção com backup?
5. Cópia sob demanda por comando do script (`marvin --ecc <id>`, segue a matriz) ou à mão pela LLM na triagem? Recomendado: o comando.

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
- **15/12/2026** — pausada: US-137 (medir) e decisões do dono ❓ abaixo

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
