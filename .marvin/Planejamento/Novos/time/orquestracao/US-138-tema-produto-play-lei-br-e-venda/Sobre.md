---
tipo: us
estado: cancelada
pai: ../Sobre.md
---
# US-138 — tema produto: Google Play, lei brasileira e caminho de venda

**Por quê:** o nó [produto](../../../../../Contexto/Temas/produto.md) (US-125) só cobre a Apple e diz que a Google Play não foi conferida. Quem constrói app com o Marvin publica também na Play e, no Brasil, responde ao CDC e à LGPD. Três vídeos curtos (16/12/2026) levantaram os itens; parte foi conferida em fonte oficial.

**Pronto quando:**
1. **Três nós novos, soltos em `Contexto/Temas/`** (sem subpasta, para o Glob da triagem achar tudo): `produto-apple.md` (o conteúdo atual, movido sem mudar o texto), `produto-google-play.md` e `produto-venda-brasil.md`. `produto.md` vira índice curto (~0,5 KB) que diz o que cada nó cobre e quando ligar; o caminho não muda, então os links da US-125 continuam valendo.
2. **Cada linha nova no formato do desenho:** `- <afirmação>. Fonte: [título](url), conferida DD/MM/AAAA.`, com a página **reconferida na data em que a linha é escrita** (WebFetch). Fonte que não confirma o texto, ou que não abre (o guia da ANPD é PDF), tira a linha do nó e vai para o *Rumo* como "não conferido"; nada se escreve de memória.
3. **Dispositivo, não só a lei:** Decreto 7.962 arts. 2º e 5º; CDC art. 49; LGPD art. 7º (bases) e art. 8º §2º (prova do consentimento).
4. **Teto de custo da US-125:** cada nó ≤ 1.000 tk (`bytes/4`), medido pelo `qa`; delta 0 no contexto fixo do `--status`; `git grep -n "@.*Temas/" -- AGENTS.md CLAUDE.md .claude/` sem resultado.
5. O aviso "Google Play não conferido" sai; o `conferido:` do frontmatter vira a data da passada; os nós avisam que o texto **não é parecer jurídico** e que regra de loja muda.
6. `marvin --status` sem link quebrado e `node teste.mjs` verde.

**Não entra:** o item do Supabase (é de stack, fora da fronteira do invariante 4; se voltar, generalizado e num tema `seguranca`, em outra US); a lista "por que ninguém paga" (sem fonte; serve de roteiro de revisão, não de regra); qualquer texto no `marvin.mjs` ou distribuição do tema pelo script; subpasta em `Temas/`; outros países e lojas; modelo de política de privacidade ou de banner de cookies; conteúdo de um produto específico.

## Perguntas
- ❓1 **Seguir agora ou deixar anotada?** O `po` recomenda deixar anotada até a primeira US de um projeto real que publique na Play ou venda no Brasil: desde 14/12 nenhuma US ligou `Temas/produto`, o repositório do Marvin não publica app e o script não distribui temas. O `tl` aprova o refino. **O dono mandou refinar (21/12/2026)**, então ela está na fila; a divergência fica registrada, a decisão de executar é do dono.
- ❓2 Onde esse conhecimento vai ser lido de fato? Copiado para o projeto que publica, ou o dono quer abrir a US de distribuir temas pelo script (fora desta)?
- ❓3 A conta da Play é pessoal ou de organização? A regra "12 pessoas por 14 dias" só vale para conta pessoal nova.
- ❓4 Quem vende é CNPJ ou CPF, e a venda é assinatura na loja ou direta pela web? O Decreto 7.962 e o arrependimento de 7 dias pesam diferente em cada caso.

## Fluxos ligados
[conhecimento-por-tema](../../../../../Contexto/Arquitetura/conhecimento-por-tema.md) (desenho e teto), [triagem](../../../../../Contexto/Fluxos/delegacao/triagem.md) (o Glob de `Temas/`), [delegacao](../../../../../Contexto/Fluxos/delegacao.md). Continuação da [US-125](../US-125-conhecimento-por-tipo-de-trabalho/Sobre.md).

## Código tocado
- `.marvin/Contexto/Temas/produto.md`, `produto-apple.md`, `produto-google-play.md`, `produto-venda-brasil.md` — só documentação. Talvez uma linha em `.marvin/Contexto/Arquitetura/conhecimento-por-tema.md` (a medição, que hoje cita só `produto.md`).

Grafo (21/12/2026, fresco): sem símbolo de código; `marvin.mjs` e `teste.mjs` não leem `Contexto/Temas/` (zero ocorrências).

## Time
| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|
| 1 crivo | tl + po | Opus · médio | fronteira do invariante 4 e teto de custo | feito (21/12) |
| 2 reconferir as fontes (WebFetch) e escrever o índice e os 3 nós | sessão principal | Sonnet · médio | leitura de norma com fonte; o `scout` não tem WebFetch e leu errado na US-125 | feito (21/12) |
| 3 medir: bytes/4 por nó, delta 0, grep do `@`, `--status`, teste | qa | Sonnet · baixo | número, não opinião | feito (21/12), pela sessão principal: a medição é um `wc -c` |

Sem `tl` no fim: a US não toca invariante, script, `UPDATES` nem `--release`. O `sec` só entra se, ao reconferir, aparecer texto de lei que precise ser interpretado e não só citado.

## Skills
Nenhuma.

## Candidatos conferidos em 16/12/2026 (reconferir ao escrever)
- Play, conta pessoal nova: teste fechado com 12 pessoas por 14 dias seguidos antes da produção; conta de organização não entra. [Fonte](https://support.google.com/googleplay/android-developer/answer/14151465)
- Play: exclusão de conta no app e por link na web. [Fonte](https://support.google.com/googleplay/android-developer/answer/13327111)
- Play: política de privacidade em endereço público e dentro do app; declaração de dados inclui o que vai para IA de terceiro. [Fonte](https://support.google.com/googleplay/android-developer/answer/13316080)
- Play: app que gera conteúdo com IA tem como denunciar dentro do app. [Fonte](https://support.google.com/googleplay/android-developer/answer/13985936)
- Play: assinatura com cancelamento online fácil; plano anual não aparece como preço por mês em destaque. [Fonte](https://support.google.com/googleplay/android-developer/answer/9900533)
- Play: sem "nº 1" ou posição de ranking em título, ícone ou imagens. [Fonte](https://support.google.com/googleplay/android-developer/answer/9898842)
- Play: acesso a todas as fotos só se o seletor do sistema não bastar. [Fonte](https://support.google.com/googleplay/android-developer/answer/12579724)
- Brasil, venda online: identificação do fornecedor (CNPJ ou CPF, endereço, contato) em destaque, encargos no preço, meio de cancelar e de se arrepender em 7 dias. [Decreto 7.962](https://www.planalto.gov.br/ccivil_03/_ato2011-2014/2013/decreto/d7962.htm), [CDC art. 49](https://www.planalto.gov.br/ccivil_03/leis/l8078compilado.htm)
- Brasil, dados: consentimento é uma das bases, não a única; quando for a base, guardar prova (data e versão). Coletar só o necessário. [LGPD](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm)
- Brasil, cookies: publicidade e perfil pedem consentimento; o necessário não; audiência agregada pode usar legítimo interesse. [Guia da ANPD](https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/guia-orientativo-cookies-e-protecao-de-dados-pessoais.pdf/@@display-file/file)
- Segurança (**fora do nó**, ver *Não entra*): banco exposto ao cliente com regra por linha ligada; chave secreta nunca no front. [Fonte](https://supabase.com/docs/guides/api/api-keys)

## Rumo
- **16/12/2026** — anotada a pedido do dono. Vídeos: https://www.instagram.com/p/Dg-nICXoVZb/ · https://www.instagram.com/p/Dgz7WsYBx27/ · https://www.instagram.com/p/Dg3axl7I-ng/
- **21/12/2026** — refinada a pedido do dono ("Sim, refinar"). `tl`: aprova, com a divisão em três nós soltos (os 10 itens somam ~1.420 tk com o nó atual, estoura o teto de ~1.000 tk por nó) e o item do Supabase fora. `po`: **divergência** — recomenda deixar anotada até existir uma US real que publique na Play ou venda no Brasil (nenhum uso do tema desde 14/12, nenhum caso medido em que a falta custou algo); o argumento a favor é que as URLs já estão levantadas e reconferir é barato. Vale a escolha do dono de refinar; a execução fica na fila e a ❓1 segue aberta. Achado do `po`: a US faltava na lista de filhos da feature (corrigido).
- **21/12/2026** — executada a pedido do dono ("Executar agora"; ❓1 resolvida: seguir). Fontes reconferidas via agente `web-fetch` (a sessão não tem WebFetch). Quatro desvios do texto candidato, todos por a página não confirmar: (1) Play 14151465 só trata de conta pessoal, então a isenção da conta de organização **saiu**; (2) 13316080 diz que as exigências valem para integrações de IA de terceiros, não que a declaração de dados lista a IA; escrito como a página diz; (3) 9900533 lista como violação o plano anual com preço mensal em destaque; (4) 9898842 proíbe ranking, não "melhor" sozinho. **Não conferido, fora dos nós:** guia da ANPD sobre cookies (PDF não abriu como texto, página pai deu 404; o `Read` do PDF exige `pdftoppm`, ausente); reabrir quando houver o guia em texto. Decreto 7.962 art. 2º: CPF/CNPJ "quando houver" e "entrega ou seguros" (não "frete"), escrito assim. `produto-apple.md` = texto antigo movido, só o cabeçalho trocado; seu `conferido:` fica 14/12/2026 porque as linhas da Apple não foram reconferidas. Tamanhos (bytes/4): índice ~184 tk, apple ~735, google-play ~649, venda-brasil ~557, todos ≤ 1.000; `git grep "@.*Temas/"` vazio. ❓2–❓4 seguem abertas e não bloqueiam. O texto do índice passou de ~0,5 KB (737 B).
- **22/12/2026** — **cancelada pelo dono.** Motivo: o dono avisa o Marvin do projeto quando um app vai para a loja ou para a venda, e esse Marvin consulta a fonte oficial na hora; um tema parado aqui não é lido e envelhece (o script não distribui temas, nenhuma US ligou `Temas/produto` desde 14/12). Os três nós escritos em 21/12 (`produto-apple`, `produto-google-play`, `produto-venda-brasil`) e o índice **não entram** no repositório; `produto.md` fica como na US-125. ❓2 a ❓4 deixam de valer. Fontes que não confirmaram o texto candidato, para o caso de alguém retomar: conta de organização na Play (página só trata de conta pessoal), declaração de dados e IA de terceiro, ranking vs "melhor"; guia da ANPD sobre cookies nunca foi conferido (PDF ilegível, página pai 404).
