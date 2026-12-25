# Junction quebrada — o diagnóstico e a receita manual

> A armadilha mais citada deste projeto: mover ou renomear a pasta quebra a memória
> **em silêncio**, e parece perda de dado. Movido de `onde_paramos.md` em 09/09/2026 —
> é procedimento, não estado corrente.

**O caminho normal virou o próprio script:** `marvin --check` diagnostica e sai != 0;
`marvin` conserta. A receita abaixo é o fallback para quando o problema é na junction
**de outro projeto**, ou quando o marvin não está à mão.

**Mover a pasta do projeto quebra a memória de um jeito que parece perda de dado.** A
  junction antiga continua apontando para o caminho velho, e no caminho novo o Claude Code
  cria um `memory/` **vazio de verdade** — abre a sessão, a memória parece ter sumido, e
  nada avisa. O conteúdo está intacto em `.marvin/Memoria` (`08_Memoria` no layout antigo); o que falta é só a junction.

  **O script agora resolve isso sozinho:** `marvin --check` diagnostica e sai com código
  != 0; `marvin` normal conserta, removendo o diretório vazio e recriando o link. O
  comando manual abaixo continua valendo para quando o problema for na junction **de outro
  projeto**, ou quando o `marvin` não estiver à mão:

  ```powershell
  $novo = "<caminho-do-projeto>"; $chave = ($novo -creplace '[^a-zA-Z0-9]','-'); $link = "$env:USERPROFILE\.claude\projects\$chave\memory"; if (Test-Path $link) { $i = Get-Item $link -Force; if ($i.Attributes -band [IO.FileAttributes]::ReparsePoint) { [System.IO.Directory]::Delete($link, $false) } else { Remove-Item $link -Force } }; New-Item -ItemType Junction -Path $link -Target "$novo\.marvin\08_Memoria" | Out-Null; Get-ChildItem $link -Filter *.md
  ```

  **Caminho com mais de 200 caracteres: a receita não vale** (o nome da pasta ganha um hash); rode o `marvin`.

  Remove **só o link** se for junction, apaga o diretório vazio se for diretório, recria e
  lista as notas. Vale limpar a junction órfã do caminho antigo também — ela sobrevive
  apontando para o vazio. Se a última linha não listar `onde_paramos.md`, pare e confira
  `.marvin/Memoria` (ou `08_Memoria`, no layout antigo) antes de mexer em mais nada.

## Movido do `AGENTS.md` (US-51, 15/10/2026)

> O `AGENTS.md` carrega em toda sessão; este trecho só é lido quando o assunto aparece.

- **`rm -rf` num junction pode seguir o link e apagar o destino.** `fs.symlinkSync(alvo, caminho, 'junction')` não precisa de admin; para remover só o link, use `[System.IO.Directory]::Delete(p, $false)` no PowerShell.
- **Renomear a pasta do vault quebra a junction em silêncio.** Ela continua apontando para o caminho antigo; nada avisa, e no caminho novo o Claude Code cria um diretório vazio de verdade. `marvin --check` diagnostica (sai != 0) e o `marvin` normal conserta: diretório vazio no lugar do link é removido e a junction recriada. Com notas dentro, elas são copiadas e conferidas antes — o invariante 1 vale igual.
- **Junction que aponta para pasta que não existe mais é REPONTADA** desde o 1.1.1 — é o caso de quem renomeia o vault. Quando o outro alvo EXISTE, ela continua intocada: aí é montagem de outra pessoa, e desfazer não é decisão do script.
- **O caminho da memória é derivado do `cwd`** (todo caractere que não é letra ASCII nem número vira `-`; acima de 200, corta e junta um hash). Rodar de um subdiretório monta a junction no lugar errado.
- **Git worktree é outro `cwd`**: tem memória própria, que anda com o branch. Sem rodar `marvin` lá, o Claude Code cria um diretório real e vazio — o hook `--status --curto` acusa "memória DESLIGADA" (US-13, 15/09).
