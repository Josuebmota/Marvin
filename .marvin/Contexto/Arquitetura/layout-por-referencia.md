---
pai: ../Sobre.md
---
# Layout a partir de uma referência visual

> Origem: [US-115](../../Planejamento/Novos/ferramentas-opcionais/adaptadores/US-115-layout-por-referencia-visual/Sobre.md), 14/12/2026.
> **Estado:** referência interna, não validada. Regime: acrescenta, nunca sobrescreve.
> Método genérico para construir uma interface tomando uma referência visual como guia de
> estrutura e ritmo — nunca para clonar conteúdo, identidade ou ativos de terceiros.

## Etapas

1. **Capturar a referência renderizada.** Obter capturas de tela reais em desktop e mobile
   (página inteira e dobras principais). Leitura só de texto extraído perde hierarquia,
   paleta, tipografia, espaçamento, contraste e movimento; não basta para derivar layout.
2. **Quebrar em seções e padrões.** Decompor a tela em blocos ordenados (cabeçalho, abertura,
   blocos de conteúdo, áreas interativas, rodapé) e listar os padrões recorrentes
   (cartões, selos, tabelas, listas, avisos, controles), indicando o que é estático e o que
   exige estado ou interação.
3. **Fixar tokens antes de codar.** Definir com `design` o conjunto enxuto de decisões
   visuais para o produto-alvo: escala tipográfica, paleta e papéis de cor, espaçamento,
   grade, raios, bordas, sombras e estados (foco, erro, vazio, carregamento). Não copiar
   marca nem texto da referência.
4. **Implementar seção por seção.** Construir com `dev-front` uma seção por vez usando os
   tokens fixados, cobrindo desktop e mobile desde o início e reutilizando os padrões
   mapeados em vez de criar variações avulsas.
5. **Comparar por captura.** Gerar capturas renderizadas do que foi implementado nas mesmas
   larguras de desktop e mobile e confrontar lado a lado com o mapa de seções e os tokens:
   alinhamento, proporção, quebra de linha, contraste, estouro horizontal e estados interativos.
6. **Fechar com `qa`.** Conferir critérios de pronto da atividade, navegação por teclado,
   contraste, ausência de quebra entre larguras e registro das capturas como evidência antes
   de concluir.

## Limites e papel

- **Referência, não cópia:** aproveita composição, densidade e ritmo visual; conteúdo,
  identidade visual, ilustrações e texto são sempre do projeto-alvo.
- **Papéis:** `design` fecha decomposição, tokens e estados; `dev-front` implementa cada
  seção; `qa` valida por evidência visual e funcional sem corrigir o próprio achado.
- **Escopo deste nó:** documentação interna apenas; não é distribuído pelo script para
  outros projetos e ainda não passou por medição em campo.
