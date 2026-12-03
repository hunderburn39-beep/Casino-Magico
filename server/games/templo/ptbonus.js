/* Portões do Trovão V16 — apresentação e registo de Free Spins.
 * Não altera RNG, probabilidades, pagamentos nem RTP demonstrativo.
 */
(function(root){'use strict';
  const money=n=>Number(n||0).toLocaleString('pt-PT',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
  function read(value, remaining=0){
    const b=(value&&typeof value==='object')?value:{};
    const active=!!b.active || remaining>0;
    return {active,total:Number.isFinite(b.total)&&b.total>=0?Math.round(b.total*100)/100:0,
      played:Number.isInteger(b.played)&&b.played>=0?b.played:0,
      awarded:Number.isInteger(b.awarded)&&b.awarded>0?b.awarded:(remaining>0?remaining:0),
      multiplierTotal:Number.isFinite(b.multiplierTotal)&&b.multiplierTotal>=0?Math.floor(b.multiplierTotal):0};
  }
  function trigger(b,count=15){
    if(!b.active){b.total=0;b.played=0;b.awarded=0;b.multiplierTotal=0;}
    b.active=true;b.awarded+=count;
    return b;
  }
  function addMultiplier(b,amount){
    if(!b.active)return 0;
    const incoming=Math.max(0,Math.floor(Number(amount)||0));
    b.multiplierTotal=Math.min(1000000,(b.multiplierTotal||0)+incoming);
    return b.multiplierTotal;
  }
  function record(b,amount){
    if(!b.active)return;
    b.played++;b.total=Math.round((b.total+Math.max(0,Number(amount)||0))*100)/100;
  }
  function finish(b){
    if(!b.active)return null;
    const result={total:b.total,played:b.played,awarded:b.awarded};
    b.active=false;return result;
  }
  function display(b,remaining){
    const hud=document.getElementById('pt-bonus-hud');if(!hud)return;
    hud.hidden=!b?.active;
    if(!b?.active)return;
    document.getElementById('pt-bonus-progress').textContent='⚡ FREE SPINS '+remaining+' RESTANTES';
    document.getElementById('pt-bonus-won').textContent='MULTI ×'+(b.multiplierTotal||0)+' · BÓNUS '+money(b.total);
  }
  // Transição de entrada: apenas apresentação; não altera o estado do bónus.
  async function entrance(count=15,turbo=false){
    const el=document.getElementById('pt-bonus-entry');
    if(!el)return;
    const amount=document.getElementById('pt-bonus-entry-count');
    if(amount)amount.textContent='+'+Math.max(1,Number(count)||15)+' FREE SPINS';
    el.hidden=false;
    el.classList.remove('pt-exit');
    // Forçar a entrada depois da mudança de visibilidade para reiniciar CSS.
    void el.offsetWidth;
    el.classList.add('pt-enter');
    const reduced=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    const duration=reduced?240:turbo?470:1170;
    await new Promise(resolve=>setTimeout(resolve,duration));
    el.classList.add('pt-exit');
    await new Promise(resolve=>setTimeout(resolve,reduced?60:170));
    el.hidden=true;el.classList.remove('pt-enter','pt-exit');
  }
  function show(result,after){
    if(!result)return;
    const modal=document.getElementById('pt-bonus-modal');
    if(!modal)return;
    const summary=document.getElementById('pt-bonus-summary');
    // O pop-up final do bónus apresenta apenas o total ganho.
    summary.textContent='';summary.hidden=true;
    const total=document.getElementById('pt-bonus-final');
    total.textContent='0,00 €';
    total.setAttribute('aria-label','Total do bónus: '+money(result.total));
    modal.hidden=false;
    // O texto final fica sempre correto; a animação só afeta a apresentação.
    const reduce=window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    const target=Math.round(Math.max(0,Number(result.total)||0)*100);
    const start=performance.now();
    let frame=0,closed=false;
    if(!reduce && target>0){
      const animate=now=>{
        if(closed)return;
        const progress=Math.min(1,(now-start)/1350);
        const eased=1-Math.pow(1-progress,3);
        total.textContent=money(Math.round(target*eased)/100);
        if(progress<1)frame=requestAnimationFrame(animate);
        else total.textContent=money(result.total);
      };
      frame=requestAnimationFrame(animate);
    }
    const close=document.getElementById('pt-bonus-close');
    const end=()=>{closed=true;if(frame)cancelAnimationFrame(frame);total.textContent=money(result.total);modal.hidden=true;close.removeEventListener('click',end);after?.();};
    close.addEventListener('click',end,{once:true});close.focus({preventScroll:true});
  }
  root.PTBonus={read,trigger,addMultiplier,record,finish,display,entrance,show,money};
})(window);

