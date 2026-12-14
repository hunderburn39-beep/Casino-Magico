// Catálogo do lobby.
// mode 'wallet': giros no servidor, usa o saldo da conta.
// mode 'demo':   jogo publicado no GitHub Pages, com créditos próprios (ainda não ligado à conta).
const JM = 'https://hunderburn39-beep.github.io/Jardim-Magico';
const UM = 'https://hunderburn39-beep.github.io/Umbrella';

export const GAMES = [
  { id: 'rainha-do-nilo', tags: ['bonus','destaque','novo'], name: 'Rainha do Nilo', theme: 'Egito · 20 linhas · Free Spins até ×50', mode: 'wallet', url: '/games/rainha-do-nilo/', art: '👑', color: '#1d3fa8', rtp: 94, cover: '/games/rainha-do-nilo/graficos/tile_lobby.png', coverWide: '/games/rainha-do-nilo/graficos/tile_lobby_largo.jpg' },
  { id: 'coral-dourado', tags: ['bonus','destaque','novo'], name: 'Coral Dourado', theme: 'Fundo do mar · 20 linhas · Free Spins ×3', mode: 'wallet', url: '/games/coral-dourado/', art: '🐚', color: '#0e7c86', rtp: 94 },
  { id: 'classic-slot', tags: ['classicas'], name: 'Classic Slot', theme: 'Fruta clássica 3×3', mode: 'wallet', url: '/games/classic-slot/', art: '🍒', color: '#b3121f', rtp: 90.5 },
  { id: 'farao-eterno', tags: ['bonus','destaque'], name: 'Faraó Eterno', theme: 'Egito · Free Spins · cofre', mode: 'wallet', url: '/games/farao-eterno/', art: '🏺', color: '#b8860b' },
  { id: 'reactor-rush', tags: ['cascatas','destaque'], name: 'Reactor Rush', theme: 'Cascatas 7×7 · Wilds', mode: 'wallet', url: '/games/reactor-rush/', art: '⚛️', color: '#1aa37a' },
  { id: 'sugar-rush-1000', tags: ['cascatas'], name: 'Sugar Rush 1000', theme: 'Clusters · multiplicadores', mode: 'wallet', url: '/games/sugar-rush-1000/', art: '🍬', color: '#e0479e' },
  { id: 'templo-do-trovao', tags: ['cascatas'], name: 'Templo do Trovão', theme: 'Clusters · Wild', mode: 'wallet', url: '/games/templo-do-trovao/', art: '⚡', color: '#3b5bdb' },
  { id: 'pantanal', tags: ['classicas','bonus'], name: 'Pantanal', theme: 'Natureza · linhas', mode: 'wallet', url: '/games/pantanal/', art: '🐊', color: '#2f9e44' },
  { id: 'halloween', tags: ['bonus'], name: 'Halloween', theme: 'Assombrado · bónus', mode: 'wallet', url: '/games/halloween/', art: '🎃', color: '#e8590c' },
  { id: 'jardim-magico', tags: ['cascatas','destaque'], name: 'Jardim Mágico', theme: 'Cascatas · cofre', mode: 'wallet', url: '/games/jardim-magico/', art: '🍄', color: '#7048e8' },
  { id: 'raspadinha-100x', tags: ['raspadinhas'], name: 'Raspadinha 100X', theme: 'Raspadinha', mode: 'wallet', url: '/games/raspadinha-100x/', art: '🎟️', color: '#0c8599' },
];
