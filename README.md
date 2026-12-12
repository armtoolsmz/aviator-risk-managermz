# Aviator Risk Manager v2.16.0

Extensão Manifest V3 para Google Chrome (e browsers Chromium como Edge, Brave e Opera) focada em **gestão de banca, controlo de perdas e prevenção de apostas impulsivas** no Aviator da PremierBet Moçambique.

## Funcionalidades principais

- **Painel Lateral fixo (`Side Panel`)**: fica visível à direita sem fechar ao clicar nos botões de aposta e sem tapar o jogo.
- **Leitura automática em tempo real**: saldo real (`MZN`), última variação, total jogado e histórico de multiplicadores.
- **Metas e limites automáticos (personalizáveis)**:
  - **Meta (`Stop-Win`)**: 50% da banca actual por padrão (editável com `✎`).
  - **Limite de Perda (`Stop-Loss`)**: 10% da banca actual por padrão (aviso aos 5%).
- **Sistema anti-impulso**:
  - Detecta ritmo acelerado, escalada de perdas e 3+ / 5+ perdas seguidas.
  - Ecrã de pausa desfocado (`blur`) com contagem decrescente e **3 dicas dinâmicas de conservação por perfil** (`1. Cedo`, `2. Médio`, `3. Altas`).
- **Aviso passivo de aposta acima do limite** (apenas leitura - não bloqueia nem altera botões da PremierBet).
- **Controlo de tempo**: temporizador de sessão e tempo total jogado hoje, com alertas de pausa (1h / 2h / 3h+).
- **Dashboard completo**: estatísticas descritivas (20/50/100 rondas), gráficos, histórico de sessões, **Relatório Diário** e exportação **CSV**.
- **Celebração ao atingir a meta**: confetes leves e resumo de lucro ao terminar a sessão.
- **100% silenciosa** e **100% local**.

## Como instalar (grátis)

1. Descarregue e extraia o ficheiro **`aviator-risk-manager-v2.16.0.zip`**.
2. Abra o Google Chrome e aceda a `chrome://extensions`.
3. Active **Modo de programador** (canto superior direito).
4. Clique em **Carregar sem compactação** e seleccione a pasta extraída.
5. Abra `https://www.premierbet.co.mz/virtuals/game/aviator-291195`, recarregue com **F5** e clique no ícone da extensão para abrir o Painel Lateral.

> Também pode ser carregada em **Microsoft Edge** (`edge://extensions`), **Brave** (`brave://extensions`) e **Opera** (`opera://extensions`).

## Privacidade e transparência

- Todos os dados são armazenados **localmente** no seu browser através de `chrome.storage.local`.
- **Não** recolhe senhas, cookies, tokens ou dados pessoais.
- **Não** envia dados para servidores externos.
- **Não** executa apostas, depósitos ou levantamentos automáticos.
- **Aviso importante**: cada ronda do Aviator é aleatória e independente. As estatísticas mostram apenas resultados anteriores e não devem ser interpretadas como previsões.
