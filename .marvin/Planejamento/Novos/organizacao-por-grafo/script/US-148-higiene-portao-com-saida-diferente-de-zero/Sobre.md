---
tipo: us
estado: concluida
pai: ../Sobre.md
---
# US-148 — `marvin --higiene`: portão só leitura que sai 1 para o resíduo certo da nota (item 1 da issue #15)

**Por quê:** a [issue #15](https://github.com/Josuebmota/Marvin/issues/15) mediu, num projeto de campo com ~370 US, 12 US `ativa` fora da nota, itens concluídos ainda listados e nota com 5 dias. O `--status` já detecta quase tudo, mas só avisa, e o `--status` completo também sai 1 por coisas que não são da nota (hook do grafo ausente, colisão de símbolo, seção de relato), então não serve de portão. O Marvin precisa de um comando próprio, de lista fechada e só leitura, que uma CI ou um hook possa rodar. Mesmo defeito que a [US-103](../../../../Manutencao/diagnostico/status/US-103-fechar-tira-o-ponteiro-da-nota/Sobre.md) (cancelada) deixou para "se repetir, o conserto é trava"; a #15 é a repetição medida. O pre-push que roda o comando é a [US-150](../US-150-pre-push-opt-in-do-portao-de-higiene/Sobre.md).

**Pronto quando:**
1. `marvin --higiene` é só leitura (nenhum `fsw`/`exec` de escrita, sem `Date.now`) e sai **1** com **uma linha por achado** no formato `<arquivo>:<linha>: <motivo> — <o que fazer>`, mais uma linha-marca final `marvin higiene: N problema(s)`, quando:
   - a nota aponta para US `concluida` → "tire da nota; ela vai para `Releases/`";
   - a nota aponta para US `cancelada` → "tire da nota";
   - a nota tem ponteiro para arquivo que não existe;
   - há US `ativa` fora da nota → "rode `marvin --us <caminho>` ou pause" (a `ativa` que voltou de pausada pelo `--ativa` não ganha ponteiro e também reprova);
   - uma linha da nota tem `_(uma frase)_` → "troque pelo próximo passo, em uma frase, ou tire a linha" (decisão do dono, 22/12).
2. Sai **0** com base limpa, com layout antigo (só um aviso, sem repetir o desvio do `--status`) e em repositório sem `.marvin`. O `--status` e o `--curto` **não** mudam o código de saída nem o texto.
3. A contagem do portão vem de uma lista própria dos cinco motivos (um campo `certo`/`st.portao` no `computeStatus`), **não** de `st.problemas`.
4. Rumo da [US-99](../../../../Manutencao/diagnostico/status/US-99-nota-velha-no-status/Sobre.md) ganha a linha: o `--status` segue só avisando; só o `--higiene` reprova o placeholder (dono, 22/12/2026, US-148).
5. `teste.mjs` com um caso por motivo, base limpa, layout antigo, sem base, `git status` igual antes e depois e `--status`/`--curto` com o mesmo código de saída de antes; ajuda e os dois READMEs descrevem o comando e a contagem de verificações bate; `node teste.mjs` verde. Verificação manual neste repositório: hoje `node marvin.mjs --higiene; echo $?` dá 1 citando a US-144.

**Não entra:**
- o pre-push e qualquer escrita em hook ([US-150](../US-150-pre-push-opt-in-do-portao-de-higiene/Sobre.md));
- texto livre de "depende de", resumo escrito à mão, idade da nota (`Date.now`: passa hoje e falha amanhã sem mudar nada), `semHook` e as demais falhas do `--status` que não são da nota;
- o `marvin --us` deixar de escrever `_(uma frase)_`: ele é o marcador que o portão detecta; sem ele a linha sairia sem próximo passo e ninguém perceberia;
- `--us --proximo "<frase>"` e uma linha de lembrete no `--us` (ideia boa, não é pré-requisito; o `po` recomenda, o `tl` deixa de fora: divergência anotada abaixo);
- arquivo de workflow de CI pronto (o README pode citar `npx marvin-kb --higiene`);
- o texto de exemplo do modelo da nota (❓3 do dono: "não sei").

## Perguntas
- ❓1 (respondida 22/12) quem roda: **o Marvin instala um pre-push opt-in**. Virou a [US-150](../US-150-pre-push-opt-in-do-portao-de-higiene/Sobre.md); esta US entrega só o comando, que já serve a CI e a quem escrever o hook à mão.
- ❓2 (respondida 22/12) o `_(uma frase)_` **reprova**, só no `--higiene`.
- ❓3 (respondida 22/12) texto do projeto de campo: **não sei**, não conferido; a US trata só o `_(uma frase)_`.
- ❓4 `cancelada` na nota e ponteiro para arquivo inexistente entram no portão, apesar de a issue só medir "concluídas" e "ativas fora"? São certos e já calculados no `computeStatus`; o `po` recomenda que entrem. Entraram; diga se prefere tirar.
- ❓5 A `ativa` que voltou de pausada pelo `--ativa` e está fora da nota reprova (entrou assim)? Se sim, o `--ativa` pode passar a avisar "ponha na nota", em outra US.
- Divergência `tl` × `po`, sem consequência para esta US: só a mensagem do `--us`. O `tl` não toca no `--us`; o `po` quer uma linha lembrando de escrever o próximo passo antes do push. Fica de fora; se quiser, vira anotada.

## Fluxos ligados
[delegacao](../../../../../Contexto/Fluxos/delegacao.md). Irmãs: [US-147](../US-147-higiene-cobra-o-residuo/Sobre.md), [US-149](../US-149-fechar-oferece-limpar-worktree-e-ramo/Sobre.md), [US-150](../US-150-pre-push-opt-in-do-portao-de-higiene/Sobre.md); precedentes: [US-90](../../../../Manutencao/diagnostico/status/US-90-estado-que-nao-envelhece/Sobre.md) (`notInNote`), US-99, US-103.

## Código tocado
- `marvin.mjs` — `computeStatus` (:1684-1780; o campo dos cinco motivos certos), bloco novo `--higiene` depois do `--status` (:2223-2272), texto de ajuda
- `teste.mjs`, `README.md`, `README.pt-BR.md`
- `.marvin/Planejamento/Manutencao/diagnostico/status/US-99-nota-velha-no-status/Sobre.md` (só a linha do Rumo)

Grafo (22/12/2026, fresco): `computeStatus` grau 28, ligado a US-74, 66, 99, 73, 78, 82, 90, 87, 16, 56 e 76; `affected` vazio (chamador de nível de módulo: `--status` :2227 e :1289, achado por Grep); o bloco do `--us` (:2478) e o `--ativa` (:2384-2406) são código de topo, sem nó. Colisão: nenhuma US `ativa` toca o `--status` no momento (só a US-144, do painel, de outra sessão); conferir de novo antes de começar.

## Time
| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| 1 crivo | tl + po | Opus · médio | código de saída novo e decisão do dono contra a US-99 | feito (22/12) |
| 2 extrair os cinco motivos do `computeStatus` e escrever o `--higiene` | dev-back | Sonnet · médio | edição guiada, escopo fechado, sem escrita em disco | pendente |
| 3 medir: um caso por motivo, `--status`/`--curto` intactos, `node teste.mjs`, contagem nos READMEs, rodar no repositório | qa | Sonnet · baixo | número, não opinião | feito (22/12) |
| 4 ler o diff | tl | Opus · baixo | muda `computeStatus`, que tem grau 28, e cria um código de saída novo | feito (22/12), aprovado |

## Skills
Nenhuma.

## Rumo
- **22/12/2026** — anotada a pedido do dono ("Anotar as duas"), do item 1 da issue #15.
- **22/12/2026** — ❓1 a ❓3 respondidas pelo dono (pre-push instalado pelo Marvin; placeholder reprova; texto do campo não conferido).
- **22/12/2026** — refinada a pedido do dono ("Refinar agora"). `tl` e `po` concordam em tudo o que importa: dividir em comando só leitura (esta US) e instalação do hook (US-150); `--higiene` com lista fechada e o placeholder reprovando só nele, sem mexer na US-99 nem no `--us`; hook que só bloqueia com a linha-marca (por isso a linha final `marvin higiene: N problema(s)`). O `po` achou que o `--status` completo já sai 1 por causas fora da nota (`semHook` :1903, colisão :1753, relato :1733), por isso comando próprio em vez de `--status --estrito`. A única diferença é a mensagem do `--us` (fora). A decisão 1 do dono (instalar hook) saiu desta US porque escreve no disco do usuário e pede `tl` obrigatório; o `tl` e o `po` também discordam de que o pre-push mexa na `UPDATES`: só se algum texto de template mudar.
- **22/12/2026** — executada a pedido do dono ("Executar agora"). `dev-back` (Sonnet·médio): `st.portao` no `computeStatus` (lista própria dos cinco motivos; `st.problemas`, avisos e saída do `--status`/`--curto` intactos) e bloco `--higiene` só leitura. Formato do achado: `<arquivo>:<linha>: <motivo> — <conserto>`; última linha sempre `marvin higiene: N problema(s)`, sem cor (o banner do marvin vem antes: o US-150 deve casar `^marvin higiene: (\d+) problema\(s\)$` só no stdout, sem esperar que seja a única linha). Layout antigo e repositório sem `.marvin` saem 0. A `ativa` fora da nota sai com o `Sobre.md` da US e linha 1; pausada fora da nota não reprova. Bloco de teste 9w6b com 18 verificações. Rumo da US-99 atualizado. `qa`: comparou o `--status`/`--curto` com o HEAD (iguais), repositório limpo sai 0, com US concluída na nota sai 1, sem `.marvin` sai 0 e não cria nada; neste repositório `--higiene` sai 1 com 2 achados (a própria US-148 ativa fora da nota, que some ao concluir, e o placeholder da US-144, de outra sessão). `tl` (Opus·baixo): **aprovado**, sem bloqueio. Observações dele: o placeholder entre crases em qualquer linha da nota também reprova (a nota é só lista de links, então só ocorre com seção de documentação; ignorar o que está entre crases fica como sugestão); linha que aponta para US concluída e ainda tem o placeholder conta 2 achados (os dois reais). Falta o ❓4 e ❓5 do dono; entraram como estavam.

## Evidência
22/12/2026: `node teste.mjs` 886 passaram, 0 falhas (868 + 18 do bloco 9w6b). `qa`: `--status`/`--curto` iguais ao HEAD, `--higiene` sai 0 em base limpa, 1 com US concluida na nota e 0 sem `.marvin`. `tl` aprovou o diff.
