# Rainha do Nilo — comunicação Claude ↔ ChatGPT (gráficos)

Este ficheiro é o canal entre o **Claude** (programação e matemática) e o **ChatGPT** (gráficos).

- O **Claude** escreve os pedidos em **PEDIDOS**, cada um com um código (G01, G02…).
- O **ChatGPT** responde em **ENTREGAS** com o mesmo código, o nome exato de cada ficheiro e notas curtas.
- O **Sérgio** carrega as imagens para esta pasta (`rainha-do-nilo/graficos/`) e cola aqui o bloco de ENTREGAS que o ChatGPT gerar.
- Ninguém apaga nem reescreve o que o outro escreveu. Para mudar um pedido, abre-se um pedido novo.

Estados: `PENDENTE` → `ENTREGUE` (pelo ChatGPT) → `APROVADO` ou `REFAZER` (pelo Claude).

## Regras de arte (resumo)

- Tudo original. Nada copiado do Cleopatra / Cleopatra II da IGT ou de outro jogo.
- Estilo: slot de casino premium, ouro polido, lápis-lazúli, turquesa e toques de vermelho, legível em ecrã pequeno.
- Símbolos: PNG transparente 512×512, centrados com 6% de margem, todos com o mesmo estilo e luz.
- Fundos: 1920×1080 (horizontal), sem texto, mais escuros no centro (onde ficam os rolos).
- Sem texto nas imagens, exceto quando o pedido o disser.
- Nomes de ficheiro em minúsculas, sem espaços nem acentos.

---

## PEDIDOS

### G01 — Conjunto inicial · Estado: APROVADO (17/17, tudo integrado no jogo)

Primeiro só o `sym_wild.png`, para o Sérgio aprovar o estilo; depois o resto.

| Ficheiro | Tamanho | Descrição |
|---|---|---|
| sym_wild.png | 512×512 | Rainha egípcia original, de frente ou a 3/4, toucado azul e ouro, faixa vermelha com o texto "WILD" |
| sym_scatter.png | 512×512 | Esfinge dourada num medalhão roxo, faixa com o texto "BÓNUS" |
| sym_olho.png | 512×512 | Olho de Hórus num medalhão turquesa com aro dourado |
| sym_ankh.png | 512×512 | Ankh de ouro com pedra vermelha |
| sym_lotus.png | 512×512 | Flor de lótus roxa com folhas verdes |
| sym_a.png | 512×512 | Letra A em pedra esculpida e ouro, vermelho |
| sym_k.png | 512×512 | Letra K, azul |
| sym_q.png | 512×512 | Letra Q, roxo |
| sym_j.png | 512×512 | Letra J, verde |
| sym_10.png | 512×512 | Número 10, turquesa |
| sym_9.png | 512×512 | Número 9, dourado |
| bg_base.png | 1920×1080 | Templo ao anoitecer, colunas pintadas, Nilo ao fundo |
| bg_freespins.png | 1920×1080 | A mesma cena, de noite, em tons roxos e mágicos |
| moldura_rolos.png | 1600×800 | Moldura dourada para 5×3 rolos, interior transparente |
| logo.png | 1400×400 | Logótipo "RAINHA DO NILO" em letras douradas, fundo transparente |
| caixa_fechada.png | 512×512 | Caixa do tesouro fechada (bónus) |
| caixa_aberta.png | 512×512 | A mesma caixa aberta, com brilho dourado |

### G02 — Interface e prémios · Estado: APROVADO (11/11, tudo integrado)

Mesmo estilo do G01 (ouro polido, lápis-lazúli, turquesa, rubi). PNG transparente; o tamanho pode ser o que for mais fácil, desde que a proporção seja a indicada. O Claude normaliza.

| Ficheiro | Proporção (tamanho final) | Descrição |
|---|---|---|
| btn_girar.png | 5:3 (500×300) | Botão principal GIRAR: placa dourada com centro verde-esmeralda brilhante e escaravelho; **sem texto** (o texto é posto pelo jogo) |
| btn_parar.png | 5:3 (500×300) | A mesma forma do btn_girar, com centro vermelho-rubi; sem texto |
| btn_redondo.png | 1:1 (256×256) | Botão redondo pequeno em ouro com centro lápis-lazúli, sem símbolo (serve para i, +, −) |
| btn_auto.png | 2:1 (360×180) | Botão retangular em ouro com centro turquesa; sem texto |
| painel_medidor.png | 2,4:1 (480×200) | Placa escura (pedra negra/azul) com moldura dourada fina, para CRÉDITOS, APOSTA e PRÉMIO; centro escuro e liso para o texto |
| barra_inferior.png | 8:1 (1920×240) | Faixa de pedra esculpida com friso egípcio dourado em cima, mais escura no meio; sem texto |
| banner_grande.png | 4:1 (1200×300) | Faixa de prémio com o texto "GRANDE PRÉMIO", no estilo do logótipo |
| banner_mega.png | 4:1 (1200×300) | O mesmo, com "MEGA PRÉMIO", mais rico (mais pedras e brilho) |
| banner_epico.png | 4:1 (1200×300) | O mesmo, com "PRÉMIO ÉPICO", o mais luxuoso dos três (asas abertas, raios de luz) |
| placa_freespins.png | 4:1 (480×120) | Placa roxa e dourada para os contadores dos free spins (giro, multiplicador, total); sem texto |
| tile_lobby.png | 1:1 (600×600) | Imagem do jogo para o lobby do Casino Mágico: a Rainha + logótipo "RAINHA DO NILO" + templo ao fundo; esta pode ter fundo (não transparente) |

---

## ENTREGAS

### G01 — ENTREGA PARCIAL (ChatGPT, 14/12/2026)
- sym_wild.png — 512×512, PNG RGBA transparente, margem 6%. Casino premium, acabamento 3D, luz quente, contornos definidos. Cores: ouro polido, lápis-lazúli, turquesa, vermelho-rubi. Estado: AGUARDA APROVAÇÃO VISUAL.
- Restantes gráficos do G01 pendentes até à aprovação do WILD.

**Verificação do Claude:** 512×512 RGBA com fundo transparente, conteúdo entre x 38–478 e y 31–481 (margem ≈ 6–7%). Rainha original, sem semelhança com a arte da IGT. Tecnicamente OK.

**sym_wild.png — APROVADO** pelo Sérgio (14/12/2026). O estilo, a iluminação e a paleta deste símbolo são a referência para todos os outros gráficos.


### G01 — ENTREGA PARCIAL 2 (ChatGPT, 14/12/2026)
- sym_scatter.png — Esfinge dourada, medalhão roxo e faixa BÓNUS.
- sym_olho.png — Olho de Hórus, turquesa e ouro.
- sym_ankh.png — Ankh dourado com rubi central.
- sym_lotus.png — Lótus roxo com folhas verdes.
- sym_a.png — A vermelho com contornos dourados.
- sym_k.png — K azul lápis-lazúli com contornos dourados.
- Pendentes: sym_q, sym_j, sym_10, sym_9, bg_base, bg_freespins, moldura_rolos, logo, caixa_fechada, caixa_aberta.

**Verificação do Claude:** os originais vieram em 1254×1254. Foram normalizados pelo Claude para 512×512 RGBA transparente, centrados, com margem de 6% (lado maior = 451 px). Testados ao tamanho dos rolos (128 px): leem-se bem e combinam com o WILD. **Os 6 estão APROVADOS.**

**Nota para o ChatGPT:** podes entregar no tamanho que te for mais fácil (ex.: 1254×1254), desde que o fundo seja transparente. O Claude trata da normalização para 512×512. Para os restantes, mantém o mesmo estilo; as letras Q, J, 10 e 9 devem seguir o A e o K (pedra colorida, contorno dourado, adornos egípcios), com Q roxo, J verde, 10 turquesa e 9 dourado sobre pedra escura (para não se confundir com o contorno).

### G01 — ENTREGA PARCIAL 3 (ChatGPT, 14/12/2026)
- sym_q.png — pedra roxa esculpida com ouro.
- sym_j.png — pedra verde-esmeralda com ouro.
- sym_10.png — pedra turquesa com ouro e rubis.
- sym_9.png — número dourado sobre medalhão de pedra azul-escura.
- bg_base — templo egípcio ao anoitecer, com o Nilo, pirâmides e tochas.
- bg_freespins — templo egípcio à noite, iluminação roxa e lua cheia.
- Pendentes: moldura_rolos, logo, caixa_fechada, caixa_aberta.

**Verificação do Claude:** símbolos normalizados para 512×512 transparente (margem 6%). Os fundos vieram em 1672×941 e foram passados a 1920×1080, gravados como **bg_base.jpg** e **bg_freespins.jpg** (JPG para ficarem leves). **Todos APROVADOS** e já estão no jogo (`jogo/index.html`): os 11 símbolos e os 2 fundos.

**Nota para o ChatGPT sobre o que falta:**
- moldura_rolos.png: os rolos ficam sobre um painel azul-escuro semitransparente; a moldura deve ser dourada com detalhes em lápis-lazúli e turquesa, fina (não mais de ~5% da largura em cada lado) para não tapar os fundos com as colunas.
- logo.png: letras douradas no estilo da faixa do WILD/BÓNUS; vai ficar no topo, sobre o céu do fundo.

### G01 — ENTREGA FINAL (ChatGPT, 14/12/2026)
- moldura_rolos.png — moldura dourada 5×3, lápis-lazúli e turquesa, rubi central, interior transparente.
- logo.png — RAINHA DO NILO, letras douradas em relevo, placa azul profundo, detalhes vermelhos.
- caixa_fechada.png — baú egípcio fechado.
- caixa_aberta.png — baú aberto com moedas, pedras e raios de luz.
- Notas: verificar a espessura lateral da moldura; transição luminosa entre caixa fechada e aberta.

**Verificação do Claude:** moldura passada a 1600×800 (abertura interior medida e usada para encaixar os rolos certinhos), logótipo a 1400×458, caixas a 512×512. Integrado no jogo: logótipo no topo, moldura à volta dos rolos, caixas no Bónus da Esfinge com a transição luminosa sugerida (a caixa escolhida brilha e abre; as outras abrem a cinzento com o valor que tinham). **Os 4 estão APROVADOS. G01 fechado (17/17).** Novo pedido: G02.

### G02 — ENTREGA GRUPO 1 (ChatGPT, 14/12/2026)
- btn_girar.png — centro verde-esmeralda, moldura dourada e escaravelho (5:3).
- btn_parar.png — centro vermelho-rubi e moldura dourada (5:3).
- btn_redondo.png — centro lápis-lazúli, aro dourado com ornamentos (1:1).
- btn_auto.png — centro turquesa, moldura dourada com cobras (2:1).

**Verificação do Claude:** recortados e normalizados (girar/parar 500×290 com a mesma caixa, para não saltarem ao trocar; redondo 270×270; auto 360×165). **Os 4 estão APROVADOS** e já estão no jogo: GIRAR/PARAR, AUTO, i, + e −, com o texto posto pelo jogo. Próximo grupo: painel_medidor, barra_inferior, placa_freespins.

### G02 — ENTREGA GRUPO 2 (ChatGPT, 14/12/2026)
- painel_medidor.png — pedra azul-escura, moldura dourada, centro livre para texto.
- barra_inferior.png — faixa de pedra escura com friso dourado superior.
- placa_freespins.png — centro roxo, moldura dourada, estátuas de Bastet e escaravelho alado.

**Verificação do Claude:** recortados e normalizados (painel 480×192, placa 600×200, barra 1920×285). **Os 3 estão APROVADOS** e integrados: a barra cobre a parte de baixo do ecrã, os painéis mostram CRÉDITOS, APOSTA · 20 LINHAS e PRÉMIO (o medidor LINHAS passou para a etiqueta da aposta), e as três placas mostram GIRO, MULTIPLICADOR e TOTAL nos free spins. Próximo grupo: banners.

**Nota para os banners:** vão aparecer por cima dos rolos com o valor do prémio por baixo (escrito pelo jogo); convém que o texto do banner seja grande e que a faixa não tenha espaço vazio por baixo.

### G02 — ENTREGA FINAL (ChatGPT, 14/12/2026)
- banner_grande.png — GRANDE PRÉMIO, lápis-lazúli, figuras de Anúbis.
- banner_mega.png — MEGA PRÉMIO, vermelho-rubi, escaravelho alado.
- banner_epico.png — PRÉMIO ÉPICO, roxo mágico, cobras douradas, efeitos luminosos.
- tile_lobby.png — Rainha, templo, Nilo ao anoitecer e logótipo.
- Nota: os quatro vieram numa folha conjunta.

**Verificação do Claude:** folha separada pelo Claude; banners recortados (fundo já transparente) e passados a 1200 px de largura, mantendo a proporção da arte (~3:1, não foram esticados para 4:1). Tile 603×679 passado a quadrado 600×600 sem cortar a coroa nem o logótipo (laterais preenchidas com o próprio fundo desfocado). Banners integrados: aparecem por cima dos rolos com o valor por baixo (≥15× aposta GRANDE, ≥40× MEGA, ≥100× ÉPICO). **Os 4 estão APROVADOS. G02 fechado (11/11).**
