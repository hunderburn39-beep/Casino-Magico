const E=require('./engine.js');
const N=+process.argv[2]||2e6; let seed=+process.argv[3]||12345;
const rng=()=>{ seed^=seed<<13; seed^=seed>>>17; seed^=seed<<5; return ((seed>>>0)/4294967296); };
let bet=1, totIn=0, totOut=0, base=0, fsOut=0, trig=0, hits=0, maxW=0, fsSpins=0;
for(let i=0;i<N;i++){
  totIn+=bet; let r=E.evaluate(E.genGrid(rng),bet,1); let spinWin=r.win; base+=r.win;
  if(r.fs){ trig++; let total=Math.min(E.FS_MAX,E.pickSpins(r.fs,rng)); let k=0;
    while(k<total){ k++; const f=E.evaluate(E.genGrid(rng),bet,k); fsOut+=f.win; spinWin+=f.win;
      if(f.fs) total=Math.min(E.FS_MAX,total+E.pickSpins(f.fs,rng)); }
    fsSpins+=total; }
  if(spinWin>0) hits++; if(spinWin>maxW) maxW=spinWin; totOut+=spinWin;
}
console.log(`RTP ${(100*totOut/totIn).toFixed(2)}% base ${(100*base/totIn).toFixed(2)}% fs ${(100*fsOut/totIn).toFixed(2)}% trig 1/${(N/trig).toFixed(0)} avgFS ${(fsSpins/trig).toFixed(1)} hit ${(100*hits/N).toFixed(1)}% max ${maxW.toFixed(0)}x`);
