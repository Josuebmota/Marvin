---
tipo: us
estado: anotada
pai: ../Sobre.md
---
# US-157 — Agente e skill nascem reescritos para o projeto, com o sim do dono

**Por quê:** ideia do Josué (23/12/2026): quem vem do ECC é **reescrito com as palavras do projeto** e deixa de ser "do ECC"; vale para agente e para skill. O Marvin percebe a falta no começo da atividade, propõe, e o arquivo só nasce com o sim dele. É por isso que cada projeto tem agentes diferentes. Hoje a regra é a contrária: o glossário, o `/us` e o `/refinar` mandam copiar e "só escrever do zero se o ECC não tiver". Caso conferido: o `tdd-guide` daqui manda rodar `test:coverage` e cobrar 80% de cobertura, que não existem neste projeto (a cópia do Codex também).
**Pronto quando:** a fechar no `/refinar`; as decisões do dono já estão tomadas. Proposta:
- A proposta chega ao dono **uma vez por atividade**, junto com o *Time*: nome, sala (Oficina ou Laboratório), para que serve, por que ninguém atual serve, ferramentas, modelo e esforço, inspirado em quê, **o que saiu do original e por quê**, e o texto inteiro, curto.
- Sem o sim, nenhum arquivo nasce em `.claude/`. No `/continuar`, sem o dono, segue com quem já existe ou trava e registra.
- Nome próprio, que não existe no catálogo; comandos e caminhos reais do projeto; blocos *Devolução* e *Escopo mínimo*.
- O histórico é uma linha que o script não confunde com cópia (`# inspirado em: ECC/<id> (MIT)`, nunca `# origem: ECC`) mais a data da aprovação no *Rumo*.
- Substituir alguém é uma ação só: o novo aprovado, o antigo removido com o sim, o id em `ecc fora:` e o nome trocado no *Time*, no Claude e no Codex.
- O `tl` lê antes do dono só se o agente edita ou roda comando. Segurança e banco: conferir que a reescrita não perdeu a defesa do original.

**Não entra:** o script gerar o corpo; reescrever em lote; apagar cópia já instalada; aprovar pelo painel (é a US-156); mudar quem é fixo (é a US-152).

## Decisões do dono (fechadas em 23/12/2026)
1. ✅ **Quem é fixo:** `scout`, `tl` e `po`, com o Marvin (sessão principal) coordenando. Confirma a US-136.
2. ✅ **Quando pode nascer:** o sim do Josué basta, já na primeira vez, para agente e para skill. O pedido diz por que ninguém atual serve, para não criar papel repetido.
3. ✅ **Cópia direta (`marvin --ecc <id>`, `ecc modo: tudo`):** o comando continua, mas deixa de ser o caminho recomendado.
4. ✅ **`tdd-guide`:** aposentar no Claude e no Codex e levar as armadilhas de teste para o `dev-back`. O piloto da reescrita é a próxima atividade que precisar mesmo de alguém novo.

## Fatias
0. Aposentar o `tdd-guide` (`.claude` e `.codex`), com as armadilhas no `dev-back` antes de remover.
1. Piloto sem código, na próxima atividade que pedir alguém novo: propor, aprovar, usar na mesma sessão e medir contra a cópia.
2. Textos do glossário, `/us`, `/refinar`, `/continuar`, mensagens do `--ecc`, invariante 4 e os dois READMEs, com as marcas do `UPDATES`.
3. Proteção: o script reconhecer a skill do projeto mesmo se o catálogo ganhar outra com o mesmo nome (hoje a reconhece só pelo id).

## Conferido
- Pela documentação do Claude Code, agente e skill novos valem na mesma sessão, sem reiniciar. **Falta testar de verdade.**
- Sempre no contexto ficam só nome e descrição; o corpo entra quando é chamado.
- Agente sem a marca `# origem: ECC` já é tratado como do projeto e o `--remover` não o apaga. Skill com id do catálogo conta como cópia, e só sai com o nome e `--forcar`.
- O catálogo é MIT. Texto reescrito com a origem citada é a opção prudente; não é parecer jurídico.
- Achado à parte: o `qa.md` diz que o aborto da migração de memória não tem teste, mas o `teste.mjs` tem (bloco 5b).

## Fluxos ligados
_(link para ../../../../../Contexto/Fluxos/<fluxo>.md — fluxo sem nota ganha uma agora)_

## Código tocado
- `marvin.mjs` — `eccState`, `eccCopies`, `eccPut`, o comando `--ecc`, os textos do glossário, do `/us` e do `/refinar`, `UPDATES`
- `teste.mjs`
- `README.md`, `README.pt-BR.md`, `AGENTS.md` (invariante 4)

## Time
_(uma linha por etapa. Papéis: base tl · po · dev-front · dev-back · qa · scout; mais design/dba/sec/infra se a atividade pede, e o que ela não usa não entra. Modelo: a partida está no Equipe.md, o degrau mais barato que serve; subir exige motivo. Quem decide, tl/po, não é quem executa. Papel = agente do `.claude/agents`, com a skill da etapa depois do `·` quando houver. Etapa sem modelo trava a execução.)_

| etapa | papel | modelo · esforço | motivo | estado |
|---|---|---|---|---|

## Skills
_(procedimento que vai repetir — proposta aqui, SKILL.md na segunda vez)_

## Rumo
- **23/12/2026** — aberta.
- **23/12/2026** — plano escrito com `tl`, `po`, a documentação do Claude Code e dois revisores (só leitura). Os revisores derrubaram: a proteção da skill ser bloqueio (basta nome próprio), a proposta virar arquivo na US (fica no chat) e o `tdd-guide` como primeiro caso. Relacionadas: US-136, US-152, US-154, US-156.
- **23/12/2026** — o Josué fechou as quatro decisões. Falta o `/refinar` (o *Time* por etapa) antes de implementar.
- **23/12/2026** — ordem no backlog, aprovada pelo Josué: 3ª, junto da US-152: mexem nos mesmos arquivos.

## Evidência
<!-- preenchido ao concluir: PR, teste, print, link. Vazio = não concluiu. -->
