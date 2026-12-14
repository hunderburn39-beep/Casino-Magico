// ===== Rainha do Nilo — motor (partilhado pelo jogo e pela simulação) =====
const SYMS = ['WILD','SCAT','EYE','ANKH','LOTUS','A','K','Q','J','T','N'];
const WEIGHTS = {WILD:2,SCAT:2.215,EYE:5,ANKH:6,LOTUS:7,A:9,K:10,Q:11,J:12,T:13,N:14};
// prémios por linha (multiplicador da aposta por linha), índice = nº de símbolos
const PAYS = {
  WILD:{2:10,3:200,4:2000,5:5000},
  EYE:{2:2,3:25,4:100,5:750},
  ANKH:{3:20,4:80,5:400},
  LOTUS:{3:15,4:75,5:300},
  A:{3:15,4:50,5:150}, K:{3:15,4:50,5:150},
  Q:{3:7,4:25,5:100}, J:{3:7,4:25,5:100},
  T:{3:7,4:20,5:100}, N:{2:2,3:7,4:20,5:100}
};
const SCAT_PAYS = {2:2,3:5,4:20,5:100}; // × aposta total
const FS_MAX = 50; // máximo de free spins por bónus; multiplicador = nº do giro (×1 … ×50)
const FS_RANGE = {3:[5,15],4:[8,18],5:[10,20]}; // caixa escolhida revela nº de giros
function pickSpins(n, rng){ const [a,b]=FS_RANGE[Math.min(n,5)]; return a+Math.floor(rng()*(b-a+1)); }
const LINES = [
 [1,1,1,1,1],[0,0,0,0,0],[2,2,2,2,2],[0,1,2,1,0],[2,1,0,1,2],
 [0,0,1,2,2],[2,2,1,0,0],[1,0,0,0,1],[1,2,2,2,1],[1,0,1,0,1],
 [1,2,1,2,1],[0,1,0,1,0],[2,1,2,1,2],[0,1,1,1,0],[2,1,1,1,2],
 [1,1,0,1,1],[1,1,2,1,1],[0,0,2,0,0],[2,2,0,2,2],[0,2,0,2,0]
];
const W_TOTAL = SYMS.reduce((s,k)=>s+WEIGHTS[k],0);
function randSym(rng){ let r=rng()*W_TOTAL; for(const k of SYMS){ r-=WEIGHTS[k]; if(r<0) return k;} return 'N'; }
function genGrid(rng){ const g=[]; for(let c=0;c<5;c++){ g.push([randSym(rng),randSym(rng),randSym(rng)]); } return g; } // g[reel][row]
function evalLine(syms){
  // pagamento do wild puro
  let w=0; while(w<5 && syms[w]==='WILD') w++;
  const wildPay = (PAYS.WILD[w]||0);
  // símbolo base
  let base=null; for(const s of syms){ if(s!=='WILD'){ base=s; break; } }
  let symPay=0, cnt=0, usedWild=false;
  if(base && base!=='SCAT'){
    for(let i=0;i<5;i++){ if(syms[i]===base||syms[i]==='WILD'){ cnt++; if(syms[i]==='WILD') usedWild=true; } else break; }
    symPay=(PAYS[base][cnt]||0)*(usedWild?2:1);
  }
  if(wildPay>=symPay && wildPay>0) return {pay:wildPay,count:w,sym:'WILD'};
  if(symPay>0) return {pay:symPay,count:cnt,sym:base};
  return {pay:0};
}
function evaluate(grid, totalBet, mult){
  const lineBet = totalBet/LINES.length;
  let win=0; const wins=[];
  LINES.forEach((ln,li)=>{
    const syms=ln.map((r,c)=>grid[c][r]);
    const res=evalLine(syms);
    if(res.pay>0){ const amt=res.pay*lineBet*mult; win+=amt; wins.push({line:li,count:res.count,sym:res.sym,amount:amt,cells:ln.slice(0,res.count).map((r,c)=>[c,r])}); }
  });
  const scat=[]; grid.forEach((col,c)=>col.forEach((s,r)=>{ if(s==='SCAT') scat.push([c,r]); }));
  let scatWin=0; if(SCAT_PAYS[scat.length]){ scatWin=SCAT_PAYS[scat.length]*totalBet*mult; win+=scatWin; }
  const fs = scat.length>=3 ? scat.length : 0; // nº de esfinges que ativaram
  return {win,wins,scat,scatWin,fs};
}
if(typeof module!=='undefined') module.exports={genGrid,evaluate,SYMS,PAYS,SCAT_PAYS,LINES,FS_MAX,FS_RANGE,pickSpins,WEIGHTS};
