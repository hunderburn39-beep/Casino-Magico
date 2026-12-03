// Catálogo do lobby.
// mode 'wallet': giros no servidor, usa o saldo da conta.
// mode 'demo':   jogo publicado no GitHub Pages, com créditos próprios (ainda não ligado à conta).
const JM = 'https://hunderburn39-beep.github.io/Jardim-Magico';
const UM = 'https://hunderburn39-beep.github.io/Umbrella';

export const GAMES = [
  { id: 'classic-slot', name: 'Classic Slot', theme: 'Fruta clássica 3×3', mode: 'wallet', url: '/games/classic-slot/', art: '🍒', color: '#b3121f', rtp: 90.5 },
  { id: 'farao-eterno', name: 'Faraó Eterno', theme: 'Egito · Free Spins · cofre', mode: 'wallet', url: '/games/farao-eterno/', art: '🏺', color: '#b8860b' },
  { id: 'reactor-rush', name: 'Reactor Rush', theme: 'Cascatas 7×7 · Wilds', mode: 'wallet', url: '/games/reactor-rush/', art: '⚛️', color: '#1aa37a' },
  { id: 'sugar-rush-1000', name: 'Sugar Rush 1000', theme: 'Clusters · multiplicadores', mode: 'wallet', url: '/games/sugar-rush-1000/', art: '🍬', color: '#e0479e' },
  { id: 'templo-do-trovao', name: 'Templo do Trovão', theme: 'Clusters · Wild', mode: 'wallet', url: '/games/templo-do-trovao/', art: '⚡', color: '#3b5bdb' },
  { id: 'pantanal', name: 'Pantanal', theme: 'Natureza · linhas', mode: 'wallet', url: '/games/pantanal/', art: '🐊', color: '#2f9e44' },
  { id: 'halloween', name: 'Halloween', theme: 'Assombrado · bónus', mode: 'wallet', url: '/games/halloween/', art: '🎃', color: '#e8590c' },
  { id: 'jardim-magico', name: 'Jardim Mágico', theme: 'Cascatas · cofre', mode: 'wallet', url: '/games/jardim-magico/', art: '🍄', color: '#7048e8' },
  { id: 'raspadinha-100x', name: 'Raspadinha 100X', theme: 'Raspadinha', mode: 'wallet', url: '/games/raspadinha-100x/', art: '🎟️', color: '#0c8599' },
];
