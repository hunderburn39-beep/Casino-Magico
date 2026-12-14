# Rainha do Nilo

Slot horizontal original com tema do Antigo Egipto, com as regras de uma máquina tipo Cleopatra II. Ainda não está ligada ao site: esta pasta fica fora de `public/`, por isso não aparece no casino nem afeta os deploys.

- 5×3 rolos e 20 linhas fixas. A Rainha (Wild) substitui todos os símbolos menos a Esfinge e dobra os prémios.
- 3, 4 ou 5 Esfinges dão o Bónus da Esfinge: escolhe-se uma caixa (5–15, 8–18 ou 10–20 free spins). O multiplicador sobe +1 a cada giro, até 50 giros (×50).
- RTP ≈ 95,7%, validado com `node matematica/sim.js 10000000`.

| Pasta | Conteúdo |
|---|---|
| `jogo/` | Protótipo jogável (`index.html`, gráficos provisórios em SVG) |
| `matematica/` | Motor do jogo e simulação de RTP |
| `som/` | Banda sonora original (maqam hijaz: oud, ney, darbuka, gongo, sinos), gerada por `gerar_sons.py`. Para trocar a música, basta substituir `musica_base.mp3` / `musica_freespins.mp3` por outra com o mesmo nome |
| `graficos/` | Gráficos finais e o canal com o ChatGPT (`COMUNICACAO.md`, `PROMPT_CHATGPT.md`) |
