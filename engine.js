import { randomInt } from 'node:crypto';
import {prepareFantasyHand,rememberHand,openRiverWindow,finishFantasyHand} from './fantasy.js';

export const money = n => Math.round(n);
export function deck() {
  const cards = [...'shdc'].flatMap(s => Array.from({length:13}, (_,i) => ({r:i+2,s})));
  for(let i=cards.length-1;i>0;i--) { const j=randomInt(i+1); [cards[i],cards[j]]=[cards[j],cards[i]]; }
  return cards;
}
const cmp = (a,b) => { for(let i=0;i<Math.max(a.length,b.length);i++) if((a[i]||0)!==(b[i]||0)) return (a[i]||0)-(b[i]||0); return 0; };
export function rank5(cards) {
  const rs=cards.map(c=>c.r).sort((a,b)=>b-a), unique=[...new Set(rs)];
  if(unique[0]===14) unique.push(1);
  let straight=0;
  for(let i=0;i<=unique.length-5;i++) if(unique[i]-unique[i+4]===4) { straight=unique[i]; break; }
  const flush=cards.every(c=>c.s===cards[0].s);
  const groups=[...new Set(rs)].map(r=>[rs.filter(x=>x===r).length,r]).sort((a,b)=>b[0]-a[0]||b[1]-a[1]);
  if(flush&&straight) return [8,straight];
  if(groups[0][0]===4) return [7,groups[0][1],groups[1][1]];
  if(groups[0][0]===3&&groups[1][0]===2) return [6,groups[0][1],groups[1][1]];
  if(flush) return [5,...rs];
  if(straight) return [4,straight];
  if(groups[0][0]===3) return [3,groups[0][1],...groups.slice(1).map(x=>x[1])];
  if(groups[0][0]===2&&groups[1][0]===2) return [2,...groups.slice(0,2).map(x=>x[1]),groups[2][1]];
  if(groups[0][0]===2) return [1,groups[0][1],...groups.slice(1).map(x=>x[1])];
  return [0,...rs];
}
function bestFive(cards) {
  let best=[-1], chosen=[];
  for(let a=0;a<cards.length-4;a++) for(let b=a+1;b<cards.length-3;b++) for(let c=b+1;c<cards.length-2;c++) for(let d=c+1;d<cards.length-1;d++) for(let e=d+1;e<cards.length;e++) {
    const five=[cards[a],cards[b],cards[c],cards[d],cards[e]],r=rank5(five); if(cmp(r,best)>0) {best=r;chosen=five;}
  }
  return {rank:best,cards:chosen};
}
export function evaluate(cards) { return bestFive(cards).rank; }
export const handNames=['High card','One pair','Two pair','Three of a kind','Straight','Flush','Full house','Four of a kind','Straight flush'];
const rankName=r=>({11:'Jack',12:'Queen',13:'King',14:'Ace'})[r]||String(r);
export function describeHand(cards) {
  if(cards.length<2)return null;
  if(cards.length<5){const pair=cards[0].r===cards[1].r,high=Math.max(...cards.map(c=>c.r));return {category:pair?1:0,label:pair?'One pair':'High card',detail:pair?`Pair of ${rankName(high)}s`:`${rankName(high)} high`,cards,starting:true};}
  const best=bestFive(cards),r=best.rank,royal=r[0]===8&&r[1]===14;
  const grouped=[1,2,3,6,7].includes(r[0]);
  best.cards.sort((a,b)=>grouped?(best.cards.filter(c=>c.r===b.r).length-best.cards.filter(c=>c.r===a.r).length)||b.r-a.r:r[0]===4&&r[1]===5||r[0]===8&&r[1]===5?(b.r===14?1:b.r)-(a.r===14?1:a.r):b.r-a.r);
  const details=[`${rankName(r[1])} high`,`Pair of ${rankName(r[1])}s`,`${rankName(r[1])}s and ${rankName(r[2])}s`,`Three ${rankName(r[1])}s`,`${rankName(r[1])}-high straight`,`${rankName(r[1])}-high flush`,`${rankName(r[1])}s full of ${rankName(r[2])}s`,`Four ${rankName(r[1])}s`,royal?'A · K · Q · J · 10, same suit':`${rankName(r[1])}-high straight flush`];
  return {category:royal?9:r[0],label:royal?'Royal flush':handNames[r[0]],detail:details[r[0]],cards:best.cards,starting:false};
}
export function log(t,text,meta={}) { t.log.unshift({text,at:Date.now(),...meta}); t.log=t.log.slice(0,70); }
const next = (t,from,predicate) => { for(let i=1;i<=6;i++) { const seat=(from+i)%6,p=t.players.find(p=>p.seat===seat); if(p&&predicate(p)) return p; } return null; };
const alive = t => t.players.filter(p=>p.inHand&&!p.folded);
const actionable = p => p.inHand&&!p.folded&&p.stack>0;
function pay(p,amount) { amount=Math.min(p.stack,amount); p.stack-=amount; p.bet+=amount; p.total+=amount; return amount; }
function actor(t,p) { t.turn=p?.id||null; t.deadline=p?Date.now()+30000:null; }
export function startHand(t) {
  prepareFantasyHand(t);
  const ready=t.players.filter(p=>p.stack>0&&!p.sittingOut);
  if(ready.length<2) throw Error('At least two funded players are needed. Add a bot or invite a friend.');
  t.hand=(t.hand||0)+1; t.phase='preflop'; t.board=[]; t.deck=deck(); t.result=null; t.pot=0;
  t.lastMove=null;t.actionSeq=(t.actionSeq||0)+1;
  for(const p of t.players) Object.assign(p,{inHand:ready.includes(p),folded:false,cards:[],bet:0,total:0,acted:false,actedAt:0,lastAction:'',lastMove:null});
  const dealer=next(t,t.dealer??5,p=>p.inHand); t.dealer=dealer.seat;
  for(let i=0;i<2;i++) for(const p of ready) p.cards.push(t.deck.pop());
  const sb=ready.length===2?dealer:next(t,dealer.seat,p=>p.inHand), bb=next(t,sb.seat,p=>p.inHand);
  pay(sb,t.sb); pay(bb,t.bb); sb.lastAction='Small blind'; bb.lastAction='Big blind';
  t.currentBet=t.bb; t.minRaise=t.bb; t.streetRaises=0;
  if(t.mode==='fantasy')rememberHand(t);
  log(t,`Hand #${t.hand} · ${dealer.name} has the button`);
  actor(t,next(t,bb.seat,actionable)); progress(t,bb.seat);
}
export function legal(t,p) {
  if(!p||t.turn!==p.id||t.interrupt||t.powerWindow) return null;
  const toCall=Math.max(0,t.currentBet-p.bet), max=p.bet+p.stack;
  const reopened=!p.acted||t.currentBet-p.actedAt>=t.minRaise;
  return {toCall:Math.min(toCall,p.stack),fullCall:toCall,minRaiseTo:t.currentBet+t.minRaise,maxRaiseTo:max,canRaise:reopened&&max>t.currentBet&&alive(t).some(x=>x.id!==p.id&&x.stack>0)};
}
export function act(t,id,type,amount,options={}) {
  const p=t.players.find(p=>p.id===id), l=legal(t,p);
  if(!l) throw Error('Wait for your turn.');
  const before=p.stack;
  if(type==='fold') { p.folded=true; p.lastAction='Fold'; }
  else if(type==='check') { if(l.fullCall) throw Error('You must call or fold.'); p.lastAction='Check'; }
  else if(type==='call') { const n=pay(p,l.toCall); p.lastAction=p.stack===0?'All-in':`Call $${(n/100).toFixed(2)}`; }
  else if(type==='raise') {
    amount=Number(amount);
    if(!l.canRaise||!Number.isSafeInteger(amount)||amount<=t.currentBet||amount>l.maxRaiseTo||(amount<l.minRaiseTo&&amount!==l.maxRaiseTo)) throw Error('Choose a legal raise amount.');
    const increment=amount-t.currentBet;
    pay(p,amount-p.bet); t.currentBet=amount; t.streetRaises=(t.streetRaises||0)+1;
    if(increment>=t.minRaise) { t.minRaise=increment; for(const other of t.players) if(other.id!==id) other.acted=false; }
    p.lastAction=p.stack===0?'All-in':`Raise $${(amount/100).toFixed(2)}`;
  } else throw Error('Unknown action.');
  p.acted=true; p.actedAt=t.currentBet;
  t.actionSeq=(t.actionSeq||0)+1;
  p.lastMove={id:p.id,name:p.name,type:p.stack===0&&type!=='fold'?'allin':type,amount:before-p.stack,to:p.bet,street:t.phase,at:Date.now(),seq:t.actionSeq,timeout:!!options.timeout};
  t.lastMove=p.lastMove;
  log(t,`${p.name} · ${p.lastAction}`); progress(t,p.seat);
}
function progress(t,from) {
  if(alive(t).length===1) { settle(t); return; }
  const pending=t.players.filter(p=>actionable(p)&&(!p.acted||p.bet<t.currentBet));
  // A lone player with chips cannot bet into players who are all-in.
  const can=t.players.filter(actionable);
  const coveredAllIns=can.length===1&&can[0].bet>=Math.max(0,...alive(t).filter(p=>p.id!==can[0].id).map(p=>p.bet));
  if(pending.length&&!coveredAllIns) { actor(t,next(t,from,p=>pending.includes(p))); return; }
  if(t.phase==='river') { settle(t); return; }
  t.deck.pop();
  const count=t.phase==='preflop'?3:1;
  for(let i=0;i<count;i++) t.board.push(t.deck.pop());
  t.phase={preflop:'flop',flop:'turn',turn:'river'}[t.phase];
  for(const p of t.players) { p.bet=0; p.acted=false; p.actedAt=0; }
  t.currentBet=0; t.minRaise=t.bb; t.streetRaises=0;
  log(t,`${t.phase[0].toUpperCase()+t.phase.slice(1)} dealt`);
  if(t.phase==='river'&&openRiverWindow(t))return;
  if(can.length<=1) progress(t,t.dealer); else actor(t,next(t,t.dealer,actionable));
}
export function resumeRiver(t){
  const can=t.players.filter(actionable);
  if(can.length<=1)progress(t,t.dealer);else actor(t,next(t,t.dealer,actionable));
}
export function settle(t) {
  const remaining=alive(t), payouts={}, awards={},refunds={},steals={}, details=[];
  const levels=[...new Set(t.players.map(p=>p.total).filter(Boolean))].sort((a,b)=>a-b),layers=[];
  let previous=0;
  for(const level of levels){
    const contributors=t.players.filter(p=>p.total>=level),amount=(level-previous)*contributors.length;
    previous=level;
    if(contributors.length===1){const id=contributors[0].id;payouts[id]=(payouts[id]||0)+amount;refunds[id]=(refunds[id]||0)+amount;continue;}
    const eligible=remaining.filter(p=>p.total>=level),last=layers.at(-1);
    // A folded player's smaller contribution does not create a side pot.
    // Merge consecutive layers whenever the same live players can win them.
    if(last&&last.eligible.length===eligible.length&&last.eligible.every(p=>eligible.includes(p)))last.amount+=amount;
    else layers.push({amount,eligible});
  }
  for(const {amount,eligible} of layers){
    let winners=eligible;
    if(eligible.length>1){
      const scored=eligible.map(p=>({p,rank:evaluate([...p.cards,...t.board])}));
      scored.sort((a,b)=>cmp(b.rank,a.rank));winners=scored.filter(x=>cmp(x.rank,scored[0].rank)===0).map(x=>x.p);
    }
    winners.sort((a,b)=>((a.seat-t.dealer+5)%6)-((b.seat-t.dealer+5)%6));
    let distributed=amount;
    if(details.length===0&&t.rakeClaims?.length){for(const id of t.rakeClaims){const stolen=Math.floor(amount*.1);steals[id]=stolen;payouts[id]=(payouts[id]||0)+stolen;awards[id]=(awards[id]||0)+stolen;distributed-=stolen;}}
    winners.forEach((p,i)=>{const share=Math.floor(distributed/winners.length)+(i<distributed%winners.length?1:0);payouts[p.id]=(payouts[p.id]||0)+share;awards[p.id]=(awards[p.id]||0)+share;});
    details.push({amount,distributed,eligible:eligible.map(p=>p.id),winners:winners.map(p=>p.id)});
  }
  for(const p of t.players) p.stack+=payouts[p.id]||0;
  t.pot=t.players.reduce((s,p)=>s+p.total,0); t.phase='complete'; actor(t,null);
  t.result={payouts,awards,refunds,steals,pots:details,showdown:remaining.length>1,hands:remaining.length>1?Object.fromEntries(remaining.map(p=>[p.id,describeHand([...p.cards,...t.board])])):{},labels:Object.fromEntries(remaining.map(p=>[p.id,remaining.length>1?describeHand([...p.cards,...t.board]).label:'Everyone folded']))};
  for(const id of Object.keys(steals))t.result.labels[id]='The Rake · 10% of main pot';
  finishFantasyHand(t);
  for(const p of remaining) if(payouts[p.id]) log(t,`${p.name} wins ${t.mode==='fantasy'?`${payouts[p.id].toLocaleString()} chips`:`$${(payouts[p.id]/100).toFixed(2)}`} · ${t.result.labels[p.id]}`);
}
export function botStrength(cards,board=[]) {
  if(!board.length) {
    const [a,b]=cards,hi=Math.max(a.r,b.r),lo=Math.min(a.r,b.r),suited=a.s===b.s,gap=hi-lo;
    if(a.r===b.r) return hi>=10?3:2;
    if((hi>=13&&lo>=11)||(suited&&hi===14&&lo>=10)) return 2;
    if((suited&&gap<=2&&hi>=7)||(hi>=12&&lo>=10)||(hi===14&&(suited||lo>=9))) return 1;
    return 0;
  }
  const all=[...cards,...board],cat=evaluate(all)[0];
  let strength=cat>=3?3:cat;
  if(board.length<5&&strength<2) {
    const suitCounts={};for(const c of all)suitCounts[c.s]=(suitCounts[c.s]||0)+1;
    const flushDraw=cards.some(c=>suitCounts[c.s]>=4);
    const ranks=[...new Set(all.map(c=>c.r))].sort((a,b)=>a-b);if(ranks.includes(14))ranks.unshift(1);
    let straightDraw=false;
    for(let i=0;i<=ranks.length-4;i++)if(ranks[i+3]-ranks[i]<=4&&cards.some(c=>c.r>=ranks[i]&&c.r<=ranks[i+3]))straightDraw=true;
    if(flushDraw||straightDraw) strength=Math.min(2,strength+1);
  }
  return strength;
}
export function botAction(t,p) {
  const l=legal(t,p); if(!l) return;
  const strength=botStrength(p.cards,t.board);
  const pot=t.players.reduce((s,x)=>s+x.total,0);
  const pressure=l.fullCall/Math.max(t.bb,pot+l.fullCall);
  const roll=randomInt(100)/100;
  const raiseChance=strength>=3?.55:strength===2?.34:strength===1&&!t.board.length?.12:strength===1?.09:.04;
  if(l.canRaise&&(t.streetRaises||0)<2&&roll<raiseChance) {
    const target=t.currentBet+Math.max(t.bb*2,Math.floor(pot*(strength>=3?.75:.55)));
    const amount=Math.min(l.maxRaiseTo,Math.max(l.minRaiseTo,target));
    act(t,p.id,'raise',amount);
  } else if(l.fullCall&&((strength===0&&pressure>.2&&roll<.72)||(strength===1&&pressure>.45&&roll<.6)||(pressure>.75&&strength<2&&roll<.85))) act(t,p.id,'fold');
  else act(t,p.id,l.fullCall?'call':'check');
}
