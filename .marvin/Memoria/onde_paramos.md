---
name: onde-paramos
aliases: ["onde-paramos", "ONDE PARAMOS"]
description: "ÚNICA porta de entrada do Marvin. Só ponteiros para as US em andamento — sempre sobrescrita."
tags: [moc, entrada]
metadata:
  type: project
  atualizado: 2026-12-26
---

# ▶ ONDE PARAMOS

> Esta nota é versionada e **pública**, porque este repositório é público. Ela é uma
> lista de ponteiros: o estado, as decisões e o rumo de cada US moram no `Sobre.md` dela —
> **não aqui**. Esta nota carrega em TODA sessão; o que ela aponta só carrega quando é seguido.
>
> - Concluiu e foi validada → entra em `Releases/<versao>.md` com a evidência, e **sai daqui**.
> - Duas sessões em paralelo editam **linhas diferentes**; nenhuma reescreve a outra.
> - Criar `onde_paramos_<data>.md` **ou uma seção de relato aqui dentro** é o mesmo erro:
>   o histórico já está no `git log`, e o porquê já está no Rumo da US.

**Atualizado:** 26/12/2026

## Em andamento

- [US-159-pasta-da-memoria-com-ponto-ou-espaco](../Planejamento/Manutencao/memoria/junction/US-159-pasta-da-memoria-com-ponto-ou-espaco/Sobre.md) — aberta 23/12/2026; próximo passo: push, para provar em macOS, Linux e Node 22; antes, ler o cuidado no Rumo

- ⚪ [equipe-barata](../Contexto/Arquitetura/equipe-barata.md) — a v3.6.0 tem tag e ainda não está no npm (lá está a 3.5.0, conferido em 22/12/2026). Segue sem conferir: item 5 da US-88 (a partir de 18/11, se há commit de código sem teste)
- ⚪ Do painel, a decidir pelo dono: título de 4 épicos (`codigo`, `memoria`, `ferramentas-opcionais`) e Gemini "configurada" nesta máquina. A confirmar: nota com milhares de `[` trava o `--status`
- ⚪ Próximas, na ordem do dono (26/12/2026):
  1. **Atualizar fácil, versão 3.7.0:** US-159 (push) → [US-166](../Planejamento/Manutencao/diagnostico/atualizacoes/US-166-lembrar-ferramentas-e-abertura-certa/Sobre.md) → [US-162](../Planejamento/Manutencao/diagnostico/atualizacoes/US-162-atualizar-facil/Sobre.md) → US-164
  2. **Contexto e custo:** [US-155](../Planejamento/Novos/time/orquestracao/US-155-janela-de-contexto/Sobre.md), com o par da US-112
  3. **Time:** US-157 com US-152 → US-154
  4. **Painel:** US-156
  5. **Manutenção pequena:** US-153, US-149, US-168, US-163, US-167, US-169
  6. **Auxiliares:** US-165, com as pausadas US-108, US-109 e US-110; a US-114 espera o dono medir o custo pelo `/context`

## Pausadas

- [US-108-freellmapi-gateway-e-termos](../Planejamento/Novos/ferramentas-opcionais/adaptadores/US-108-freellmapi-gateway-e-termos/Sobre.md) — esperando o dono ligar o ZDR no Groq (ver espera no Sobre.md)
