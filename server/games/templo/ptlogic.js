/* Portões do Trovão — lógica isolada das animações.
 * Protótipo com créditos fictícios: NÃO é RTP certificado nem motor de jogo a dinheiro.
 * A distribuição é probabilística e nunca depende do saldo do utilizador.
 */
(function (root, factory) {
  const logic = factory();
  if (typeof module === 'object' && module.exports) module.exports = logic;
  root.PTLogic = logic;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const COLS = 6;
  const ROWS = 5;
  const SCATTER = 9;
  const MULTIPLIER = 10;
  const MIN_MATCH = 8;
  const BETS = [0.10, 0.20, 0.40, 0.60, 0.80, 1, 2, 4, 6, 8, 10];
  const MAX_MULTIPLE = 5000;
  const MAX_CASCADES = 500; // guard contra loops patológicos
  const MAX_BONUS_SPINS = 1000; // proteção contra retriggers sem fim
  // Escada de multiplicadores no estilo Gates; os valores altos são muito raros.
  // Probabilidades originais deste protótipo de créditos fictícios (não é RTP certificado).
  const MULTIPLIER_VALUES = [2,3,4,5,6,8,10,12,15,20,25,50,100,250,500];
  const MULTIPLIER_WEIGHTS = [360,250,180,135,100,72,50,37,27,18,12,6,3,1,.22];
  function pickMultiplier(rng=Math.random){
    const total=MULTIPLIER_WEIGHTS.reduce((a,b)=>a+b,0);
    let v=Math.min(.999999999,Math.max(0,rng()))*total;
    for(let i=0;i<MULTIPLIER_VALUES.length;i++){
      v-=MULTIPLIER_WEIGHTS[i];if(v<0)return MULTIPLIER_VALUES[i];
    }
    return MULTIPLIER_VALUES.at(-1);
  }
  // Nove símbolos normais (ordem da folha de arte: azul, verde, amarelo, roxo,
  // vermelho, cálice, anel, ampulheta, coroa) + scatter + orbe multiplicadora.
  // Os pesos são a única alavanca de frequência; nunca dependem do saldo.
  const WEIGHTS = [2.49,2.40,2.30,2.12,2.10,1.54,1.18,0.87,0.44,0.27,0.105];
  // Nos Free Spins as orbes multiplicadoras são mais frequentes (como no original).
  const WEIGHTS_FREE = WEIGHTS.slice(0,10).concat([0.66]);
  let freeMode = false;
  function setFreeMode(on){freeMode=!!on;}
  // Tabela de pagamentos em 3 escalões (× aposta): 8–9, 10–11 e 12+ símbolos,
  // no mesmo formato do Gates of Olympus. Um escalão só muda em 10 e em 12.
  const PAYTABLE = [
    [0.25,0.75, 2],   // azul
    [0.40,0.90, 4],   // verde
    [0.50,1.00, 5],   // amarelo
    [0.80,1.20, 8],   // roxo
    [1.00,1.50,10],   // vermelho
    [1.50,2.00,12],   // cálice
    [2.00,5.00,15],   // anel
    [2.50,10.0,25],   // ampulheta
    [10.0,25.0,50],   // coroa
  ];
  function tier(count){return count>=12?2:count>=10?1:0;}
  function payFor(type,count){
    if(count<MIN_MATCH||type<0||type>=PAYTABLE.length)return 0;
    return PAYTABLE[type][tier(count)];
  }
  // Gerador com semente (mulberry32) para simulações reprodutíveis.
  function seeded(seed=1){
    let a=seed>>>0;
    return function(){
      a=(a+0x6D2B79F5)>>>0;let t=a;
      t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);
      return((t^(t>>>14))>>>0)/4294967296;
    };
  }
  const round = n => Math.round((n + Number.EPSILON) * 100) / 100;
  function pickType(rng = Math.random) {
    const W = freeMode ? WEIGHTS_FREE : WEIGHTS;
    const sum = W.reduce((a,b)=>a+b,0);
    let r = Math.max(0,Math.min(0.999999999, rng())) * sum;
    for (let i=0;i<W.length;i++) { r-=W[i]; if (r<0) return i; }
    return MULTIPLIER;
  }
  function newPiece(rng = Math.random) {
    const type=pickType(rng);
    const multiplier = type===MULTIPLIER ? pickMultiplier(rng) : 1;
    return {type,multiplier};
  }
  function randomGrid(rng = Math.random) {
    return Array.from({length:COLS},()=>Array.from({length:ROWS},()=>newPiece(rng)));
  }
  function evaluate(grid, bet) {
    let scatters=0;
    const bins=Array.from({length:9},()=>[]);
    for(let c=0;c<COLS;c++)for(let r=0;r<ROWS;r++){
      const p=grid[c]?.[r];if(!p)continue;
      if(p.type===SCATTER)scatters++;
      else if(p.type>=0&&p.type<9)bins[p.type].push({c,r});
      // Multipliers are special independent orbs. Never substitute a jewel,
      // never explode with a win, and never modify individual cascade prizes.
    }
    const wins=[],winning=new Set();
    for(let type=0;type<9;type++){
      const positions=bins[type],count=positions.length;
      if(count<MIN_MATCH)continue;
      const amount=round(bet*payFor(type,count));
      if(amount<=0)continue;
      wins.push({type,count,multiplier:1,amount,baseAmount:amount,positions});
      positions.forEach(p=>winning.add(`${p.c},${p.r}`));
    }
    return {wins,winning,scatters,activeMultiplier:1,multiplierPositions:[],
      total:round(wins.reduce((s,w)=>s+w.amount,0))};
  }
  // One object per spin. Object identity prevents collecting the same orb again
  // when gravity moves it to another row during later cascades.
  function beginRound(bet){
    return {bet,baseTotal:0,cascades:0,multiplierSum:0,multipliers:[],seen:new WeakSet()};
  }
  function collectMultipliers(roundState,grid){
    const added=[];
    for(let c=0;c<COLS;c++)for(let r=0;r<ROWS;r++){
      const p=grid[c]?.[r];
      if(!p||p.type!==MULTIPLIER||roundState.seen.has(p))continue;
      roundState.seen.add(p);
      const m=Number(p.multiplier)||2;
      const value=MULTIPLIER_VALUES.includes(m)?m:2;
      roundState.multipliers.push(value);
      roundState.multiplierSum+=value;
      added.push({c,r,m:value,piece:p});
    }
    return added;
  }
  function addCascade(roundState,result){
    if(!result.wins.length)return 0;
    const amount=round(result.total);
    roundState.baseTotal=round(roundState.baseTotal+amount);
    roundState.cascades++;
    return amount;
  }
  function settleRound(roundState,carry=0,bonusAlreadyPaid=0){
    const base=round(roundState.baseTotal);
    const previous=Math.max(0,Math.floor(Number(carry)||0));
    const factor=base>0?(previous+roundState.multiplierSum||1):(previous||1);
    const uncapped=round(base*factor);
    // No bónus, o teto de 5000× aplica-se ao conjunto de giros grátis,
    // nunca apenas ao giro isolado. Base usa bonusAlreadyPaid=0.
    const total=cappedPrize(uncapped,Math.max(0,round(Number(bonusAlreadyPaid)||0)),roundState.bet);
    return {baseTotal:base,multiplierSum:roundState.multiplierSum,creditedMultiplierSum:base>0?roundState.multiplierSum:0,carry:previous,
      multipliers:[...roundState.multipliers],factor,total,uncapped,
      cascades:roundState.cascades};
  }
  // Deterministic pure gravity. Refills only removed positions; no visual spin limit.
  function gravity(grid, removals, make = newPiece) {
    const moves=[];
    const filled=Array.from({length:COLS},()=>Array(ROWS));
    for(let c=0;c<COLS;c++) {
      const keep=[];
      for(let r=0;r<ROWS;r++) if(!removals.has(`${c},${r}`))keep.push({piece:grid[c][r],from:r});
      const holes=ROWS-keep.length;
      for(let k=0;k<holes;k++) {
        const piece=make();
        filled[c][k]=piece;
        moves.push({piece,c,from:-(holes-k),to:k,fresh:true});
      }
      for(let k=0;k<keep.length;k++) {
        const to=holes+k;
        filled[c][to]=keep[k].piece;
        moves.push({piece:keep[k].piece,c,from:keep[k].from,to,fresh:false});
      }
    }
    return {grid:filled,moves};
  }
  function cappedPrize(value, currentWin, bet) {
    return round(Math.max(0,Math.min(value,round(bet*MAX_MULTIPLE)-currentWin)));
  }
  return {COLS,ROWS,SCATTER,MULTIPLIER,MIN_MATCH,BETS,MAX_MULTIPLE,MAX_CASCADES,MAX_BONUS_SPINS,MULTIPLIER_VALUES,MULTIPLIER_WEIGHTS,WEIGHTS,WEIGHTS_FREE,setFreeMode,PAYTABLE,payFor,seeded,pickType,pickMultiplier,newPiece,randomGrid,evaluate,beginRound,collectMultipliers,addCascade,settleRound,gravity,cappedPrize,round};
});

