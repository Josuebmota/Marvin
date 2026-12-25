# Atualizar um projeto já montado

[Voltar ao README](../README.pt-BR.md) · [English](upgrading.md)

## Passo a passo

**1. Atualize o Marvin.**

```bash
npm i -g marvin-kb@latest
```

Sem instalação global, use `npx marvin-kb@latest` no lugar de `marvin` nos passos abaixo.

**2. Veja o que vai mudar e rode, na raiz do projeto.**

```bash
marvin --dry-run
marvin
```

Passe o mesmo `--tools` da instalação. Sem ele vale `claude`, e um `CLAUDE.md` é criado se não
existir.

**3. Leia os avisos do final.** Cada um diz o arquivo e a parte que falta; a maioria diz também desde qual versão.

**4. Se quiser o texto novo dos comandos e guias, regenere.**

```bash
marvin --regenerar --dry-run
marvin --regenerar
```

## O que acontece com os seus arquivos

O Marvin só cria um arquivo de texto quando ele não existe. O efeito colateral é que um arquivo
que já existe fica na versão que o criou. Por isso, ao rodar de novo, ele confere se os arquivos
gerados têm as partes que versões novas acrescentaram e **avisa** o que falta. Ele não reescreve
o texto: o arquivo é seu e pode ter sido editado de propósito.

Algumas coisas são ajustadas sozinhas, todas de forma que rodar duas vezes não muda nada de
novo: o carimbo de versão e as linhas do registro em `.marvin/ferramentas.md`, as linhas de
`graphify-out/` e `.marvin/.status/` que faltem no `.gitignore`, `"model": "sonnet"` num
`settings.json` sem `model`, o atalho de memória e um `post-commit` antigo escrito pelo próprio
Marvin.

Para ver o texto atual de um bloco que falta, monte um projeto limpo numa pasta descartável:

```bash
mkdir marvin-ref
cd marvin-ref
marvin --no-git
```

Crie a pasta fora de um projeto que já tenha base, senão o Marvin para. Isso também cria o atalho de memória dessa pasta em `~/.claude/projects/`.

## `--regenerar`

Recria estes arquivos com o texto da versão atual:

- `.claude/commands/`: `retomar`, `us`, `fechar`, `refinar`, `continuar`;
- `Planejamento/README.md` e o glossário da equipe (`Contexto/Equipe.md`);
- `.claude/agents/README.md`.

Antes de tocar em cada um, copia para `.marvin/99_Backup/regenerar-<versão>/` e confere a cópia
byte a byte. Se uma não conferir, para sem remover nada. Aqui `.marvin/` é a pasta da base; em
projeto antigo ela pode ser `Docs/` ou `.docs/`. No fim lista as linhas suas que o texto
novo não tem. Não toca em `AGENTS.md`, `CLAUDE.md`, na nota de memória, nas tarefas, nos agentes
nem no resto de `Contexto/`.

Para voltar atrás, copie o arquivo da pasta de backup para o lugar de origem. No backup, os nomes
de pasta perdem o ponto do começo (`.claude/` vira `claude/`).

## O carimbo de versão

O `.marvin/ferramentas.md` guarda duas linhas: `marvin_montado:` (escrita uma vez) e `marvin:`
(a última passada). A lista de avisos mostra com qual versão a base foi montada e qual está
rodando. Um Marvin mais antigo que a base não rebaixa o carimbo e pede para você atualizar. Essa
proteção só existe nas versões que já a trazem.

Ao abrir a sessão, o aviso `base desatualizada` diz o motivo:

| Motivo | Como resolver |
|---|---|
| `Marvin <novo> > base <antigo>`: o Marvin é mais novo que o carimbo | rodar o Marvin no projeto |
| `N seções novas`: faltam partes em arquivos que já existem | `marvin --regenerar`, nos arquivos que ele recria, ou editar o arquivo à mão. Só rodar de novo não resolve |
| agentes ou skills do ECC faltando: só com `ecc modo: tudo` | rodar o Marvin no projeto |

## No Claude Code

Quando o resumo de abertura diz `base desatualizada`, o `/retomar` roda
`npx marvin-kb --no-questions` no projeto antes de oferecer as opções e conta o que entrou. O
`npx` pode usar uma versão diferente da instalada. Se o seu `retomar.md` é antigo e não faz isso,
o passo 3 avisa, e o `--regenerar` resolve.

O aviso de abertura chama o mesmo arquivo do Marvin que montou o projeto. Se a montagem foi feita
por `npx`, ele aponta para o cache do npx e pode continuar rodando a versão antiga. Com
instalação global isso não acontece. Para trocar, edite o comando em `.claude/settings.json`.

Se o projeto já tinha `.claude/settings.json`, o Marvin não mexe nos hooks dele: imprime o trecho
para você colar (só acrescenta `"model": "sonnet"` se não houver `model`). Sem o trecho não há
aviso de abertura.

## Formato muito antigo

Base com `08_Memoria/` ou `10_Decisoes/`: rode `marvin --migrar`. Ele copia tudo para
`99_Backup/antes-do-grafo`, confere, move e reescreve os caminhos. O que exige julgamento é
listado no fim.
