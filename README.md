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
| `DATABASE_URL` | Ligação Postgres (Render Postgres ou Neon): guarda uma cópia da base e repõe-na no arranque, para contas e saldos sobreviverem a reinícios e deploys. No Render é preenchida pelo `render.yaml` a partir de `casino-magico-db`. | — (só disco local) |

Testes: `npm test` (contas, carteira, idempotência das rondas, corridas no saldo, limites, RTP).

## O que tem

- **Contas**: registo com confirmação +18, palavras-passe com scrypt, sessões em cookie HttpOnly/SameSite, limite de tentativas de login.
- **Carteira**: saldo em cêntimos inteiros e livro-razão com todos os movimentos (depósito, levantamento, aposta, prémio, devolução).
- **Depósitos** (simulados): 5 a 1000 créditos por depósito, teto de 2000 por 24 h e limite pessoal opcional.
- **Levantamentos**: o montante sai do saldo e fica pendente; o admin aprova ou recusa (recusado volta ao saldo); o cliente pode cancelar enquanto está pendente.
- **Jogo responsável**: limite de depósito e pausa (24 h a 6 meses) que bloqueia depósitos e jogo; uma pausa ativa não pode ser encurtada.
- **Admin**: totais, margem da casa, RTP real por jogo, clientes, levantamentos pendentes.

## Jogos

Todos os jogos usam o saldo da conta. Cada aposta e cada prémio ficam no livro-razão, e o sorteio é feito no servidor (`server/games/`). O cliente recebe o resultado e anima-o com o código original do jogo.

| Jogo | Motor no servidor | Retorno (simulado) |
|---|---|---|
| Classic Slot | `classic-slot.mjs` (matemática original) | 90,5% |
| Faraó Eterno | `farao.mjs`: motor, sessão e cofre originais; **cofre partilhado** por todos os jogadores, nível 85–95% no Admin | segundo o cofre |
| Reactor Rush | `reactor.mjs`: motor original + reserva da casa (94%) partilhada | ≤ 94% |
| Sugar Rush 1000 | `sugar.mjs`: foguetes calibrados (base 0,017 → 0,007; Free Spins 0,017 → 0,0144) + reserva 94% | ≤ 94% (o motor original dava ~3300%) |
| Halloween | `halloween.mjs`: Magic 7 → 5,25, Caldeirão 4 → 2,6 | ~83% sem travar tambores, ~98% travando os bons (original 106–114%) |
| Templo do Trovão | `templo.mjs`: PTLogic/PTBonus originais, sem alterações | ~94–95% |
| Pantanal | `pantanal.mjs`: motor do APK com dificuldade, acumulados, bónus e dobrar | ~78% |
| Jardim Mágico | `jardim.mjs`: DemoBank original; **cofre partilhado** | ≤ ~50% a longo prazo (48% das apostas vão para o cofre) |
| Raspadinha 100X | `raspadinha.mjs`: tiragens e fundos partilhados (60%) | ~60% |

Notas:
- Os bónus de escolha (Pantanal: morangos, caldeirão; Halloween: potes, morangos, dados) são sorteados no servidor. O toque do jogador revela o resultado seguinte, o que dá a mesma distribuição. No Halloween, os valores escondidos não chegam ao navegador.
- Quando um jogo tem cofre ou reserva partilhada, esse fundo começa no valor do jogo original (ou vazio) e enche com as apostas. Por isso, no início saem prémios mais pequenos.
- Os depósitos e levantamentos de dentro dos jogos levam à conta do casino.

## Dinheiro real

Esta versão é só de créditos fictícios. Para dinheiro real em Portugal é preciso licença do SRIJ, verificação de identidade e idade (KYC), prevenção de branqueamento, um fornecedor de pagamentos e certificação do RNG e dos jogos.
