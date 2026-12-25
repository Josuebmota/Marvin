# Disponibilidade de IA e glossário

Foco definido pelo usuário: **Claude, Codex/OpenAI, MiniMax, DeepSeek, Gemini, Grok e
Jev**. Novas inclusões dependem de confirmação humana. A política completa está no
[fluxo de delegação](Fluxos/delegacao.md); não carregar todo o glossário em cada sessão.

## Inventário local

`../.local/disponibilidade.json` guarda somente declarações de ferramenta executora,
opções disponíveis, modalidade de acesso e configuração informada. Ignore específico;
nenhuma credencial ou prova de execução. Ausente significa **não informado**.
Onboarding pergunta uma vez; sem TTY/`--no-questions`, usar flags ou deixar pendente.
Edite o JSON local para alterar escolhas e reconfirme antes de usar. Assinatura no
cliente oficial, API e execução local não são intercambiáveis. `--tools` escolhe
adaptadores; `--executor` declara a sessão; nenhum conecta fornecedores.

## Pesquisa e escolha por atividade

Atividade/domínio → papéis → skills → capacidades → modelo/ferramenta/esforço elegíveis.
Na triagem, consulte o [mapa de capacidades](mapa-capacidades.md) para os papéis e
modelos já documentados; lacunas ou informação vencida voltam à pesquisa sob demanda.
Uma opção capaz pode assumir vários papéis. Ter todas não exige usar todas; skill e
plugin instalados não provam acesso, modelo concreto ou delegação nativa.
Registre escolha e configuração solicitada/aplicada na US; verifique pelo risco.
Sem capacidade ou integração, informe a lacuna e execute só as etapas possíveis.
Não há migração automática de sessão por quota nem economia medida.
A escolha visa o mesmo resultado com o menor gasto: parta da opção elegível mais barata.
O degrau sobe só com motivo registrado no Time da US. Se o `tl` já decidiu,
quem executa não precisa do modelo do `tl`.
Teto de 2 subidas por etapa (o esforço conta como subida): a subida repete a etapa com o
erro do check, e no teto a etapa volta para o dono, sem subir mais.

## Entradas do glossário

Reutilizar [Pesquisa de capacidades da US-19](../Planejamento/Novos/time/roteamento/US-19-papel-modelo-esforco/Sobre.md#pesquisa-de-capacidades--05102026),
com fontes datadas, controles e limitações. Fonte documentada, acesso declarado e
execução testada são estados diferentes. Uso real acrescenta evidência, preservando
resultados anteriores; fontes da API não comprovam suporte no executor.

**Analogia informal do dono (09/10/2026):** entre três opções selecionadas de cada
fornecedor, Luna ↔ Sonnet, Sol ↔ Opus e Astra ↔ Fable ajudam a lembrar a posição
relativa na lista. Os pares não afirmam equivalência de capacidade, desempenho,
custo ou esforço. Para escolher, use a atividade, as capacidades documentadas no
[mapa](mapa-capacidades.md) e a disponibilidade confirmada.

**Gemini (Antigravity CLI, US-91):** modelos e controles observados em 30/10/2026 no
[mapa](mapa-capacidades.md); o Flash tem 2 pares medidos em revisão (31/10) e o Argon, nenhum. Sem par de posição com Claude ou GPT. A
ponte opcional (`agy` com o pedido por stdin, só revisão) está em [controles](Fluxos/delegacao/controles.md).

## Auxiliares

Quem o pai pode chamar. O painel lê esta tabela (US-151); a escolha por atividade e o que falta medir estão na
[US-165](../Planejamento/Novos/time/orquestracao/US-165-auxiliares-por-atividade/Sobre.md).

| Auxiliar | Comando | Papel | Situação |
|---|---|---|---|
| Codex | `codex exec` | Segunda revisão de um diff. Só lê, não edita. | opcional, 2 pares medidos |
| Gemini | `agy` | Segunda revisão de um diff; pesquisa, a medir. | opcional, 2 pares medidos |
| OpenCode | `opencode run` | Leva a tarefa a outros modelos. | testado 1 vez: não usar |
| Ollama | `ollama run` | Modelo local, nada sai da máquina. | não medido |
| FreeLLMAPI | gateway local | Vários provedores num endereço só. | não medido |

Jev é estudado para decisões estruturadas, sem geração de texto. MiniMax exige
conferência de modelo e acesso próprios para vídeo; conexão ao chat não os comprova.
