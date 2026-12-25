# Base e memória

[Voltar ao README](../README.pt-BR.md) · [English](knowledge-base.md)

## O problema

Cada ferramenta de IA quer o contexto do projeto num formato: `CLAUDE.md`, `.cursor/rules/`,
`CONVENTIONS.md`, `AGENT.md`, `AGENTS.md`. Quem usa mais de uma acaba com o mesmo conteúdo em
vários lugares, e as cópias divergem. Uma delas passa a mentir, e o agente confia nela.

Além disso, a memória do agente costuma ficar na pasta do usuário, fora do repositório. Não vai
para o git, não tem backup e some se a máquina morrer.

## Como resolve

**Uma fonte, vários ponteiros.** O conteúdo que dura mora no `AGENTS.md`, um formato que Codex
e opencode já leem sozinhos. Para as outras, um arquivo curto aponta para ele. O `CLAUDE.md` acrescenta só o que é próprio do Claude Code (modelo por atividade, memória
e, com graphify, como usar o mapa do código).

**Memória dentro do repositório.**

```
~/.claude/projects/<caminho>/memory  ──atalho──►  .marvin/Memoria/
```

A ferramenta escreve no caminho padrão dela e os arquivos nascem no repositório, em markdown
puro. Se você trocar de ferramenta, os arquivos ficam. Só o carregamento automático some.

O nome `<caminho>` é o que o Claude Code dá: o caminho do projeto com tudo que não é letra sem
acento nem número trocado por `-`. Até a 3.6.0 o Marvin errava esse nome em pasta com ponto,
espaço, `_` ou acento, e a memória não chegava ao repositório. Nesses projetos,
rode de novo uma versão mais nova que a 3.6.0: ela liga a pasta certa. Caminho com mais de 200 caracteres é cortado e ganha um código
no fim. Dois caminhos como `a.b` e `a-b` dão o mesmo nome: se o outro projeto ainda existe e já
grava nessa pasta, o Marvin não liga a memória e manda renomear uma das duas.

A memória pode guardar decisão de produto e dado sensível. Use em repositório privado, ou
confira o que entra no git.

## O que ele cria

```
<projeto>/
├── AGENTS.md                   fonte de verdade, o conteúdo que dura
├── CLAUDE.md                   ponteiro (só com claude)
├── .cursor/rules/projeto.mdc   ponteiro (só com cursor)
├── .claude/
│   ├── settings.json           modelo da sessão e aviso de abertura
│   ├── agents/README.md        como escrever a equipe
│   ├── skills/README.md        skill, agente ou comando: como escolher
│   └── commands/               retomar, us, refinar, continuar, fechar
└── .marvin/                    a base de notas, organizada como um grafo
    ├── ferramentas.md          registro das ferramentas e da versão do Marvin
    ├── Contexto/               o que o projeto É
    │   ├── Sobre.md            nota raiz, liga aos fluxos
    │   ├── Equipe.md           glossário dos papéis
    │   ├── IA.md               como escolher modelo e ferramenta
    │   ├── Fluxos/             um .md por fluxo, criado quando o fluxo é analisado
    │   ├── Arquitetura/        como foi projetado; decisão estrutural mora aqui
    │   └── Design/             só quando há front
    ├── Planejamento/           o que está sendo FEITO: <Epic>/<Feature>/<US>/Sobre.md
    │   ├── Manutencao/
    │   └── Novos/
    ├── Fontes/                 apoio; Externas.md diz o que vive fora do repositório
    ├── Releases/               <versao>.md, o que subiu, com a prova
    └── Memoria/
        └── onde_paramos.md     única porta de entrada: só ponteiros para as tarefas ativas
```

A pasta `.claude/` e o atalho em `~/.claude/projects/` são criados com qualquer lista de
`--tools`. Se o projeto já tem `.claude/settings.json`, o Marvin não mexe nos hooks dele: imprime o
trecho para você colar. Sem o trecho não há aviso de abertura.

Há dois eixos: o que o projeto **é** (`Contexto/`) e o que está sendo **feito** nele
(`Planejamento/`). **US** é uma tarefa (vem de "user story"). Epic e Feature são os grupos
acima dela. Cada nível é um `Sobre.md` com `estado` no cabeçalho, link para o pai e uma seção
**Rumo**, com uma entrada a cada mudança de direção.

A decisão mora na nota que a tomou: a da tarefa na tarefa, a de estrutura em `Arquitetura/`.
Nada muda de pasta ao concluir. A tarefa ganha `estado: concluida`, a prova de que ficou pronta
e uma linha em `Releases/`. Com o [graphify](graphify.pt-BR.md), os links das notas entram no
mesmo grafo do código, e `graphify affected "<função>"` responde que tarefas e que código
dependem dela.

O `AGENTS.md` gerado manda atualizar o `Sobre.md` da tarefa antes do commit que muda o estado do
projeto (e a nota, se uma tarefa abriu ou fechou). A nota é sobrescrita; o histórico é o
`git log`.

O `Planejamento/README.md` gerado traz a regra que se repete antes de qualquer tarefa: mapear o
que ela toca, propor a equipe (`tl` de líder técnico, `po` de dono do produto, `dev-front`,
`dev-back`, `qa`, `scout` para busca, e `design`, `dba`, `sec`, `infra` quando a tarefa pede),
propor as skills que vão se repetir e acrescentar nos agentes o que a tarefa ensinou, sem
reescrever o que já valia. O `AGENTS.md` só lembra que a regra existe.

## Onde a base fica

O script procura uma base que já exista pelos **sinais** dela (`Memoria/`, `08_Memoria/` ou
`.obsidian/`), não pelo nome da pasta.

| Situação | Resultado |
|---|---|
| Projeto novo | cria `.marvin/` |
| Já existe base em `.docs/`, `Docs/` ou `docs/` | reaproveita, não duplica |
| Existe `Docs/` que é documentação do produto, não base | cria `.marvin/` ao lado e avisa que não tocou em `Docs/` |

O nome `.marvin` diz de quem é a pasta. Em código de cliente, empregador ou time, a base é seu
material de trabalho, não parte da entrega. Um nome genérico como `.docs` convidava a commitar
junto com o produto. Projetos montados em `.docs` por versão antiga continuam funcionando, sem
migração. Se o `Docs/` do projeto já é onde o conhecimento vive, juntar é melhor que separar:
duas bases que não se enxergam é o pior caso.

**Uma base por árvore de pastas.** Se a pasta não tem base e uma pasta acima já tem base do
Marvin, a instalação para com código 1, antes de escrever qualquer coisa, e manda rodar lá. A
exceção é o worktree do git, que instala normalmente; o submódulo segue a regra. Uma base na sua
pasta de usuário é ignorada nessa conferência.

## Mover ou renomear a pasta do projeto

O atalho de memória continua apontando para o caminho antigo, e o agente cria uma pasta real e
vazia no caminho novo. Nada avisa no momento: o agente escreve memória e nada chega ao
repositório. Depois de mover, rode:

```bash
marvin --check
```

Ele só lê, e termina com código diferente de zero se algo estiver errado. Serve em hook, em
integração contínua ou num alias. Também lista atalhos órfãos, de projetos que mudaram de
lugar. No Claude Code, o aviso de abertura da sessão também acusa memória desligada.

Para consertar, rode `marvin`: a pasta vazia no lugar do atalho é removida e o atalho é
recriado. Se houver notas dentro dela, são copiadas para o repositório e o Marvin confere se todas
chegaram antes de apagar. Se as duas pastas têm uma nota com o mesmo nome e textos diferentes, as
duas ficam: a do perfil entra como `<nome>.perfil.md`, e o Marvin diz quais são para você juntar.

Se a migração for interrompida no meio, nenhuma nota se perde: a pasta continua no lugar ou fica
ao lado com o nome `memory-saindo-<número>`, o `--check` avisa e a próxima execução termina o
trabalho. A exceção é quando a pasta do Claude Code também é de outro projeto ou está ligada a
outro lugar: aí o Marvin só avisa, para você comparar à mão.

### Renomear a pasta da base

Só renomeie (por exemplo `Docs` para `.marvin`) se a pasta for 100% do Marvin. Depois é preciso
refazer o atalho, senão ele fica órfão. No PowerShell:

```powershell
# remove SÓ o link, nunca o conteúdo
[System.IO.Directory]::Delete("$env:USERPROFILE\.claude\projects\<caminho>\memory", $false)
git mv Docs .marvin
New-Item -ItemType Junction -Path "$env:USERPROFILE\.claude\projects\<caminho>\memory" `
         -Target "$PWD\.marvin\Memoria"
```

Atualize também as referências a `Docs/` no `AGENTS.md`, no arquivo da ferramenta, no
`retomar.md` e nas notas de memória. É normal projeto antigo ficar em `Docs/` e projeto novo em
`.marvin/`.

## Agente, skill ou comando

| | Onde o texto carrega | Quem usa |
|---|---|---|
| **Agente** | contexto próprio, sem a sua conversa | é chamado e trabalha isolado |
| **Skill** | contexto atual | quem invoca |
| **Comando** | contexto atual | você dispara |

- Fato que o subagente precisa saber: vai no `.md` do agente.
- Procedimento que dois ou mais papéis executam: vira skill.
- Coisa que você dispara: comando.

Um subagente não vê a sua conversa nem o que outro agente fez. No Claude Code atual ele recebe o
`CLAUDE.md` e o `AGENTS.md`; agentes prontos como o Explore e o Plan não recebem, e outras
ferramentas podem ser diferentes. O texto de uma skill ele só lê se tiver a ferramenta `Skill` na
lista dele, ou se a skill estiver no campo `skills:` do agente. Por isso, o fato crítico do papel
fica escrito no `.md` do agente. O que não se repete é procedimento.

Skill nova só depois de o procedimento ter rodado **duas vezes**. A descrição de toda skill
carrega em toda sessão.

## O que ele não escreve

Ele não escreve os agentes nem o conteúdo do `AGENTS.md`. Isso exige conhecer as armadilhas do
projeto, e agente genérico é pior que agente nenhum. O [PROMPT.md](../PROMPT.md) guia essa
parte. Um agente ajuda quando traz a armadilha concreta escrita dentro dele: "você é um dev
sênior de React" não vale nada; "`conta.saldo` é o saldo de abertura, não o exibido" evita
defeito. Para skill vale o mesmo: o script cria a pasta e o guia, nenhuma skill própria. A
exceção são agentes e skills copiados do [catálogo ECC](ferramentas.pt-BR.md), sob pedido.

O `.claude/agents/README.md` gerado nomeia as linguagens encontradas e diz quantos papéis elas
pedem: um por fronteira num repositório com várias linguagens ou num monorepo. Com uma fronteira
só, `dev-front` e `dev-back` podem ser um `dev`. A mesma sugestão aparece no terminal enquanto o
projeto não tem nenhum agente. Sub-repositórios ignorados pela raiz e sem arquivo de stack (como
`package.json` ou `go.mod`) só entram nessa conta quando o graphify está em uso.

O que ele escreve sobre a equipe é o glossário genérico, `.marvin/Contexto/Equipe.md` (papel,
quando entra, o que não faz e o modelo de partida), lido só na triagem de uma tarefa.
