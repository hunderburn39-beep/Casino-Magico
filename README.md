# Casino Mágico

Site de casino com **créditos fictícios**: contas de clientes, saldo, depósitos e levantamentos simulados, e um lobby com as slots do Jardim Mágico e o Reactor Rush. Não processa pagamentos reais.

## Arrancar

Precisa de Node.js 22.13 ou mais recente. Não há dependências a instalar.

```bash
CASINO_ADMIN_EMAIL=o-teu@email.pt npm start
# abre http://localhost:3000
```

A conta registada com o email de `CASINO_ADMIN_EMAIL` fica com acesso a `/admin.html`.

| Variável | Para quê | Por omissão |
|---|---|---|
| `PORT` | Porta HTTP | 3000 |
| `CASINO_DB` | Ficheiro SQLite | `data/casino.db` |
| `CASINO_ADMIN_EMAIL` | Email do administrador | — |
| `NODE_ENV=production` | Cookie só por HTTPS | — |

Testes: `npm test` (contas, carteira, idempotência das rondas, corridas no saldo, limites, RTP).

## O que tem

- **Contas**: registo com confirmação +18, palavras-passe com scrypt, sessões em cookie HttpOnly/SameSite, limite de tentativas de login.
- **Carteira**: saldo em cêntimos inteiros e livro-razão com todos os movimentos (depósito, levantamento, aposta, prémio, devolução).
- **Depósitos** (simulados): 5 a 1000 créditos por depósito, teto de 2000 por 24 h e limite pessoal opcional.
- **Levantamentos**: o montante sai do saldo e fica pendente; o admin aprova ou recusa (recusado volta ao saldo); o cliente pode cancelar enquanto está pendente.
- **Jogo responsável**: limite de depósito e pausa (24 h a 6 meses) que bloqueia depósitos e jogo; uma pausa ativa não pode ser encurtada.
- **Admin**: totais, margem da casa, RTP real por jogo, clientes, levantamentos pendentes.

## Jogos

| Jogo | Estado |
|---|---|
| Classic Slot | **Ligado à conta.** Matemática no servidor (`server/games/classic-slot.mjs`), RNG criptográfico, RTP 90,5 %. Cada ronda é idempotente (`roundId`). |
| Faraó Eterno, Reactor Rush, Sugar Rush 1000, Templo do Trovão, Pantanal, Halloween, Jardim Mágico, Raspadinha 100X | **Modo demo**: abrem a versão do GitHub Pages com os créditos próprios do jogo, sem mexer no saldo da conta. |

### Ligar mais um jogo à conta

1. Copiar o motor do jogo para `server/games/<id>.mjs` (os motores do Faraó, Reactor Rush, Halloween, Pantanal e Sugar Rush já funcionam em Node) e expor `play(bet)` → `{ win, ...resultado }`.
2. Acrescentar a rota `POST /api/games/<id>/spin` em `server/server.mjs` com `wallet.playRound`.
3. Copiar o jogo para `public/games/<id>/` e trocar o sorteio local por um pedido à rota, animando o resultado que vem do servidor (ver como foi feito no Classic Slot: `runSpin`, `api`, `refreshBalance`).
4. Mudar `mode` para `'wallet'` em `server/games/catalog.mjs`.

## Dinheiro real

Esta versão é só de créditos fictícios. Para dinheiro real em Portugal é preciso licença do SRIJ, verificação de identidade e idade (KYC), prevenção de branqueamento, um fornecedor de pagamentos e certificação do RNG e dos jogos.
