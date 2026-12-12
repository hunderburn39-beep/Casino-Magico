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

Testes: `npm test` (contas, carteira, idempotência das rondas, corridas no saldo, limites, RTP, RGS e API de carteira).

## O que tem

- **Contas**: registo com confirmação +18, palavras-passe com scrypt, sessões em cookie HttpOnly/SameSite, limite de tentativas de login.
- **Carteira**: saldo em cêntimos inteiros e livro-razão com todos os movimentos (depósito, levantamento, aposta, prémio, devolução).
- **Depósitos** (simulados): 5 a 1000 créditos por depósito, teto de 2000 por 24 h e limite pessoal opcional.
- **Levantamentos**: o montante sai do saldo e fica pendente; o admin aprova ou recusa (recusado volta ao saldo); o cliente pode cancelar enquanto está pendente.
- **Jogo responsável**: limite de depósito e pausa (24 h a 6 meses) que bloqueia depósitos e jogo; uma pausa ativa não pode ser encurtada.
- **Admin**: totais, margem da casa, RTP real por jogo, clientes, levantamentos pendentes.

## Lobby social

O lobby tem uma camada social própria (`server/social.mjs`), toda em créditos fictícios e calculada no servidor:

- **Níveis**: 1 XP por crédito apostado em qualquer jogo. Cada subida de nível dá um prémio (nível × 1 cr, máx. 50 cr) que fica à espera no lobby.
- **Bónus diário**: uma vez por dia (hora de Lisboa), com sequência de 7 dias (2 → 12 cr) e +2% por nível (até ao nível 50). Falhar um dia recomeça a sequência.
- **Missões diárias**: 3 por dia (rondas, total apostado, jogos diferentes), com prémio em créditos + 25 XP.
- **Jackpot Mágico**: pote partilhado por todos os jogos. Começa em 100 cr, recebe 0,5% de cada aposta e sai com probabilidade proporcional à aposta (1 em 40 000 cr apostados). O prémio fica pendente e recolhe-se no lobby.
- **Roda da Sorte**: grátis a cada 8 horas, 8 fatias com a mesma probabilidade (1 a 15 cr, média ~4,3 cr).
- **Escalões**: Bronze (nível 1), Prata (10), Ouro (25), Diamante (50).
- **Favoritos e pesquisa** de jogos no lobby.
- A autoexclusão bloqueia todas as recolhas. Os montantes ficam no livro-razão como `bonus` e aparecem no Admin (`social`).

Custo para a casa: o jackpot devolve cerca de 0,75% do apostado; o bónus diário e as missões somam no máximo ~25 cr por jogador por dia. As constantes estão em `CONFIG` no início de `server/social.mjs`.

## Jogos

Todos os jogos usam o saldo da conta. Cada aposta e cada prémio ficam no livro-razão, e o sorteio é feito no servidor (`server/games/`). O cliente recebe o resultado e anima-o com o código original do jogo.

| Jogo | Motor no servidor | Retorno (simulado) |
|---|---|---|
| Coral Dourado | `coral.mjs`: slot original do casino (5×3, 20 linhas, Wild, Free Spins ×3); 5 M giros simulados | 93,9% ± 0,3% (bónus 1 em ~162 giros, ganha em 37% dos giros) |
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

## Administração dos jogos

A administração dos jogos é feita só no painel do site (`/admin.html`). Os jogos não têm menus de administração próprios.
O painel mostra, para cada jogo, o estado, quem está a jogar agora, as rondas, o total apostado e pago e o RTP real.
Há também um botão **Pôr em manutenção** / **Ativar** (`POST /api/admin/games/<id>/settings {enabled}`). Um jogo em manutenção não abre, fecha as sessões que estejam abertas, recusa giros e aparece no lobby com a etiqueta "Em manutenção".
O cofre do Faraó Eterno também se gere no painel.

## RGS Mágico (servidor de jogos)

Os jogos correm como nos servidores dos fornecedores (RGS, *Remote Game Server*), em `server/rgs.mjs`:

1. **Lançamento.** O lobby abre o jogo em `/rgs/open?game=<id>`, que cria uma sessão de jogo e redireciona para o jogo com um token temporário (`?t=…`), como o `openGame`/`mgckey` dos fornecedores. Também há `POST /api/rgs/launch {game}` que devolve `{ url, token, expiresAt }`.
2. **Token em cada pedido.** O servidor junta `public/js/rgs-client.js` a todas as páginas em `/games/`. Esse script guarda o token, tira-o da barra de endereço e envia-o no cabeçalho `X-RGS-Token` em todos os pedidos do jogo à API, sem ser preciso mudar o código dos jogos.
3. **Regras do token.** Serve só para o jogo para que foi aberto. Expira ao fim de 2 h sem pedidos e nunca dura mais de 12 h. Abrir o mesmo jogo outra vez fecha a sessão anterior, e terminar sessão no casino fecha todas. Com a autoexclusão ativa, não abre.
4. **Livro-razão por sessão.** Cada aposta e prémio feitos com token ficam marcados com a sessão de jogo (`transactions.session_id`).
5. **Histórico.** `GET /api/rgs/history?game=&limit=` lista as apostas e os prémios. `GET /api/rgs/rounds/<id>` devolve a ronda gravada (grelha e resultado) nos jogos que usam `playRound`.
6. **Outros pedidos com o token:** `GET /api/rgs/session` (jogo, jogador, saldo, prazo) e `POST /api/rgs/end`.

| Variável | Para quê |
|---|---|
| `RGS_REQUIRE_TOKEN=1` | Os jogos só aceitam pedidos com token de sessão (o cookie do casino deixa de chegar). Por omissão, um jogo aberto diretamente ainda funciona com o cookie. |
| `RGS_WALLET_SECRET` | Ativa a API de carteira (abaixo). Sem esta variável, a API não existe. |

### API de carteira

Serve para quando o RGS e o casino estão separados, ou para ligar o RGS a outro operador. São pedidos `POST` com `Authorization: Bearer <RGS_WALLET_SECRET>` e corpo JSON:

| Endpoint | Corpo | Faz |
|---|---|---|
| `/api/rgs/wallet/balance` | `userId` | Saldo |
| `/api/rgs/wallet/debit` | `txId, userId, game, roundId, amount` | Desconta a aposta |
| `/api/rgs/wallet/credit` | `txId, userId, game, roundId, amount` (0 fecha a ronda sem prémio) | Paga o prémio; só se a ronda tiver um débito válido |
| `/api/rgs/wallet/rollback` | `txId, userId, refTxId` | Anula um débito ainda não pago. Se a anulação chegar antes do débito, esse débito passa a ser recusado. |

Cada `txId` só conta uma vez: repetir o mesmo pedido devolve o mesmo resultado (`duplicate: true`) sem mexer no saldo, e reutilizar um `txId` com outros dados é recusado. Os montantes estão em cêntimos e ficam no livro-razão com a nota `RGS …`.

## Dinheiro real

Esta versão é só de créditos fictícios. Para dinheiro real em Portugal é preciso licença do SRIJ, verificação de identidade e idade (KYC), prevenção de branqueamento, um fornecedor de pagamentos e certificação do RNG e dos jogos.
