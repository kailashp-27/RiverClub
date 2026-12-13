import {randomInt,randomUUID} from 'node:crypto';
import {act,evaluate,resumeRiver,log} from './engine.js';
import {avatars} from './public/fantasy-catalog.js';
export {avatars};
const ids=avatars.map(a=>a.id);
const compare=(a,b)=>{for(let i=0;i<Math.max(a.length,b.length);i++)if((a[i]||0)!==(b[i]||0))return (a[i]||0)-(b[i]||0);return 0;};
export function seasonKey(now=Date.now()){const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata',year:'numeric',month:'2-digit'}).formatToParts(new Date(now));return `${parts.find(p=>p.type==='year').value}-${parts.find(p=>p.type==='month').value}`;}
export function initializeFantasy(t,method='snake',blindInterval=5){
  if(!['snake','auction'].includes(method))throw Error('Choose snake or auction.');
  const interval=[3,5,8].includes(Number(blindInterval))?Number(blindInterval):5;
  t.mode='fantasy';t.fantasy={id:randomUUID(),method,blindInterval:interval,status:'lobby',season:null,auctionSink:0,events:[],scoredHands:[],prize:t.buyin,paid:false};
}
function draftTurn(t,id){t.draft.turn=id;t.draft.deadline=Date.now()+25000;}
export function beginDraft(t){
  if(t.fantasy?.status!=='lobby')throw Error('This tournament has already started.');
  if(t.players.length<2)throw Error('Add at least one opponent before drafting.');
  const f=t.fantasy;f.status='drafting';f.season=seasonKey();f.participants=t.players.map(p=>p.id);f.prize=t.buyin*t.players.length;
  for(const p of t.players)Object.assign(p,{stack:10000,roster:[],avatar:null,powerUsed:false,fp:0,eliminated:false,draftCost:0});
  t.phase='draft';t.draft={method:f.method,order:t.players.map(p=>p.id),picks:[],remaining:Object.fromEntries(ids.map(id=>[id,f.method==='snake'?3:2])),step:0,turn:null};
  if(f.method==='snake')draftTurn(t,t.draft.order[0]);else{t.draft.lots=[...ids,...ids];nextLot(t);}
  log(t,`${f.method==='snake'?'Snake draft':'Chip auction'} started`);
}
function finishDraft(t){t.fantasy.status='playing';t.phase='waiting';t.draft.turn=null;t.draft.deadline=null;log(t,'Avatars locked. Ready to deal.');}
function nextLot(t){
  const d=t.draft,eligible=t.players.filter(p=>!p.avatar);
  if(!eligible.length){finishDraft(t);return;}
  const avatar=d.lots.shift();if(!avatar)throw Error('Draft pool exhausted.');
  d.auction={avatar,highBid:0,highBidder:null,passed:[],eligible:eligible.map(p=>p.id)};
  if(eligible.length===1){awardLot(t,eligible[0].id);return;}
  draftTurn(t,eligible[0].id);
}
function awardLot(t,id){
  const d=t.draft,a=d.auction,p=t.players.find(p=>p.id===id);
  p.avatar=a.avatar;p.roster=[a.avatar];p.stack-=a.highBid;p.draftCost=a.highBid;t.fantasy.auctionSink+=a.highBid;d.remaining[a.avatar]--;
  d.picks.push({id,avatar:a.avatar,cost:a.highBid});log(t,`${p.name} secured ${a.avatar} for ${a.highBid} chips`);nextLot(t);
}
export function draftAction(t,id,body){
  const f=t.fantasy,d=t.draft,p=t.players.find(p=>p.id===id);
  if(!d||d.turn!==id||!['drafting','selecting'].includes(f.status))throw Error('Wait for your draft turn.');
  if(f.status==='selecting'){
    if(!p.roster.includes(body.avatar))throw Error('Choose an avatar in your roster.');
    p.avatar=body.avatar;d.step++;
    if(d.step===d.order.length)finishDraft(t);else draftTurn(t,d.order[d.step]);return;
  }
  if(f.method==='snake'){
    if(!ids.includes(body.avatar)||d.remaining[body.avatar]<1)throw Error('That avatar contract is unavailable.');
    p.roster.push(body.avatar);d.remaining[body.avatar]--;d.picks.push({id,avatar:body.avatar,cost:0});d.step++;
    const sequence=[...d.order,...d.order.toReversed()];
    if(d.step===sequence.length){f.status='selecting';d.step=0;draftTurn(t,d.order[0]);}else draftTurn(t,sequence[d.step]);return;
  }
  const a=d.auction;
  if(body.type==='bid'){
    const amount=Number(body.amount);
    if(!Number.isSafeInteger(amount)||amount<a.highBid+100||amount%100!==0||amount>p.stack-100)throw Error('Bid at least 100 more, in 100-chip increments, and keep 100 chips.');
    a.highBid=amount;a.highBidder=id;
  }else if(body.type==='pass')a.passed.push(id);else throw Error('Bid or pass.');
  const contenders=a.eligible.filter(id=>!a.passed.includes(id));
  if(a.highBidder&&contenders.every(id=>id===a.highBidder)){awardLot(t,a.highBidder);return;}
  if(!contenders.length){awardLot(t,a.eligible[0]);return;}
  const index=a.eligible.indexOf(id);
  for(let i=1;i<=a.eligible.length;i++){const candidate=a.eligible[(index+i)%a.eligible.length];if(contenders.includes(candidate)&&candidate!==a.highBidder){draftTurn(t,candidate);return;}}
  awardLot(t,a.highBidder||contenders[0]);
}
export function autoDraft(t){
  const p=t.players.find(p=>p.id===t.draft.turn);
  if(t.fantasy.status==='selecting'){draftAction(t,p.id,{avatar:p.roster[0]});return;}
  if(t.fantasy.method==='snake'){
    const pool=ids.filter(id=>t.draft.remaining[id]>0),preferred=pool.filter(id=>!p.roster.includes(id));
    draftAction(t,p.id,{avatar:(preferred.length?preferred:pool)[randomInt((preferred.length?preferred:pool).length)]});
  }else{
    const a=t.draft.auction,bid=a.highBid+100;
    draftAction(t,p.id,p.bot&&bid<=1200&&randomInt(100)<50?{type:'bid',amount:bid}:{type:'pass'});
  }
}
export function prepareFantasyHand(t){
  if(t.mode!=='fantasy')return;
  if(t.fantasy.status!=='playing')throw Error('Complete the draft before dealing.');
  const step=t.fantasy.blindInterval||5;
  t.bb=100*2**Math.min(12,Math.floor((t.hand||0)/step));t.sb=t.bb/2;
}
export function rememberHand(t){
  t.handSecrets={initialCards:Object.fromEntries(t.players.map(p=>[p.id,p.cards.map(c=>({...c}))])),startStacks:Object.fromEntries(t.players.map(p=>[p.id,p.stack+p.total])),uses:[]};
  t.privateKnowledge={};t.discards=[];t.lastPower=null;t.rakeClaims=[];t.riverWindowOpened=false;t.powerWindow=null;t.interrupt=null;
}
export function powerAvailability(t,p){
  if(t.mode!=='fantasy'||!p?.avatar)return {available:false,reason:'Draft an avatar first.'};
  if(p.powerUsed)return {available:false,reason:'Ultimate used for this tournament.'};
  if(t.fantasy.status!=='playing'||p.eliminated||p.left)return {available:false,reason:'Not playing.'};
  if(t.interrupt)return {available:false,reason:'Power animation in progress.'};
  if(p.avatar==='gambler')return {available:t.powerWindow?.candidate===p.id&&Date.now()<=t.powerWindow.until,reason:'Use in your river interrupt window.'};
  if(t.deadline&&Date.now()>t.deadline)return {available:false,reason:'Your action clock expired.'};
  if(t.powerWindow||t.turn!==p.id||!p.inHand||p.folded)return {available:false,reason:'Wait for your betting turn.'};
  if(p.avatar==='oracle')return {available:['preflop','flop'].includes(t.phase)&&t.players.some(x=>x.id!==p.id&&x.inHand&&!x.folded),reason:'Preflop or flop, with an active opponent.'};
  if(p.avatar==='illusionist')return {available:t.phase==='preflop',reason:'Preflop only.'};
  const due=t.currentBet-p.bet;
  return {available:due>=20*t.bb&&t.players.some(x=>x.id!==p.id&&x.inHand&&!x.folded&&x.stack===0&&x.bet===t.currentBet),reason:'Face an all-in call of at least 20 BB.'};
}
function consume(t,p,extra={}){
  p.powerUsed=true;
  const use={id:randomUUID(),tournamentId:t.fantasy.id,hand:t.hand,actor:p.id,avatar:p.avatar,at:Date.now(),...extra};
  t.handSecrets.uses.push(use);
  t.powerLogs??=[];t.powerLogs.push({id:use.id,tournamentId:use.tournamentId,hand:t.hand,actor:p.id,name:p.name,avatar:p.avatar,at:use.at});
  t.lastPower={id:use.id,actor:p.id,name:p.name,avatar:p.avatar,at:use.at};
  log(t,`${p.name} activated ${avatars.find(a=>a.id===p.avatar).power}`);
  return use;
}
function pause(t){
  if(t.phase==='complete')return;
  t.interrupt={until:Date.now()+1600,remaining:Math.max(1,(t.deadline||Date.now()+30000)-Date.now())};t.deadline=null;
}
export function resumeInterrupt(t){if(t.interrupt&&Date.now()>=t.interrupt.until){t.deadline=Date.now()+t.interrupt.remaining;t.interrupt=null;return true;}return false;}
export function usePower(t,id,body={}){
  const p=t.players.find(p=>p.id===id),allowed=powerAvailability(t,p);
  if(!allowed.available)throw Error(allowed.reason);
  if(p.avatar==='oracle'){
    const target=t.players.find(x=>x.id===body.targetId&&x.id!==id&&x.inHand&&!x.folded);
    if(!target)throw Error('Choose an active opponent.');
    const index=randomInt(2);consume(t,p);
    t.privateKnowledge[id]={targetId:target.id,targetName:target.name,card:{...target.cards[index]},hand:t.hand};pause(t);
  }else if(p.avatar==='illusionist'){
    if(![0,1].includes(body.cardIndex)||!t.deck.length)throw Error('Choose your first or second card.');
    const old={...p.cards[body.cardIndex]};consume(t,p,{oldCards:p.cards.map(c=>({...c}))});
    t.discards??=[];t.discards.push(old);p.cards[body.cardIndex]=t.deck.pop();
    t.handSecrets.initialCards[id]=p.cards.map(c=>({...c}));pause(t);
  }else if(p.avatar==='gambler'){
    if(!t.deck.length)throw Error('No replacement card available.');
    consume(t,p,{oldRiver:{...t.board[4]}});t.discards??=[];t.discards.push(t.board[4]);t.board[4]=t.deck.pop();
    advanceRiverWindow(t);
    if(!t.powerWindow&&t.phase!=='complete')pause(t);
  }else{
    consume(t,p);t.rakeClaims.push(id);act(t,id,'fold');if(t.phase!=='complete')pause(t);
  }
}
export function openRiverWindow(t){
  if(t.mode!=='fantasy'||t.riverWindowOpened)return false;
  t.riverWindowOpened=true;
  const queue=t.players.filter(p=>p.inHand&&!p.folded&&p.avatar==='gambler'&&!p.powerUsed).sort((a,b)=>(a.seat-t.dealer+5)%6-(b.seat-t.dealer+5)%6).map(p=>p.id);
  if(!queue.length)return false;
  t.powerWindow={queue,candidate:queue[0],until:Date.now()+8000};t.turn=null;t.deadline=null;return true;
}
function advanceRiverWindow(t){
  t.powerWindow.queue.shift();
  if(t.powerWindow.queue.length){t.powerWindow.candidate=t.powerWindow.queue[0];t.powerWindow.until=Date.now()+8000;}else{t.powerWindow=null;resumeRiver(t);}
}
export function passRiver(t,id){if(t.powerWindow?.candidate!==id)throw Error('Wait for your river window.');advanceRiverWindow(t);}
export function shouldBotReplaceRiver(t,p){
  const rank=evaluate([...p.cards,...t.board]);
  if(rank[0]>=2)return false;
  if(rank[0]===1&&p.cards.some(c=>c.r===rank[1])&&rank[1]>=10)return false;
  return randomInt(100)<75;
}
export function botPower(t,p){
  if(!powerAvailability(t,p).available)return false;
  if(p.avatar==='oracle'){
    const targets=t.players.filter(x=>x.id!==p.id&&x.inHand&&!x.folded).sort((a,b)=>(b.total||0)-(a.total||0)||b.stack-a.stack);
    if(targets.length&&randomInt(100)<35){usePower(t,p.id,{targetId:targets[0].id});return true;}
  }
  if(p.avatar==='illusionist'){
    const [a,b]=p.cards,paired=a.r===b.r,strong=Math.min(a.r,b.r)>=11||(a.s===b.s&&Math.max(a.r,b.r)>=12);
    if(!paired&&!strong&&randomInt(100)<40){usePower(t,p.id,{cardIndex:a.r<=b.r?0:1});return true;}
  }
  if(p.avatar==='thief'){
    const strength=t.board.length?evaluate([...p.cards,...t.board])[0]:p.cards[0].r===p.cards[1].r||Math.max(...p.cards.map(c=>c.r))>=13?2:0;
    if(strength<2&&randomInt(100)<80){usePower(t,p.id);return true;}
  }
  return false;
}
function event(t,p,kind,points,detail){
  const f=t.fantasy,id=`${f.id}:${t.hand}:${p.id}:${kind}`;
  if(!f.events.some(e=>e.id===id)){f.events.push({id,playerId:p.id,name:p.name,bot:p.bot,hand:t.hand,kind,points,detail,season:f.season});p.fp=(p.fp||0)+points;}
}
function outranksAll(t,p,pot,board,cards){
  const rank=evaluate([...cards,...board]);
  return pot.eligible.filter(id=>id!==p.id).every(id=>compare(rank,evaluate([...t.players.find(p=>p.id===id).cards,...board]))>0);
}
export function finishFantasyHand(t){
  if(t.mode!=='fantasy'||t.fantasy.scoredHands.includes(t.hand))return;
  t.fantasy.scoredHands.push(t.hand);
  for(const p of t.players){
    const won=t.result.pots.filter(pot=>pot.winners.length===1&&pot.winners.includes(p.id));
    if(won.length&&!t.result.showdown)event(t,p,'aggression',5,'Won without showdown');
    if(t.result.showdown&&won.some(pot=>pot.eligible.some(id=>id!==p.id&&t.players.find(x=>x.id===id).cards.every(c=>c.r===14)))&&!p.cards.every(c=>c.r===14))event(t,p,'aces',20,'Cracked pocket Aces');
    const use=t.handSecrets.uses.find(u=>u.actor===p.id);
    if(use){
      const large=won.filter(pot=>pot.amount>50*t.bb);
      let qualifies=false;
      if(use.avatar==='oracle')qualifies=large.length>0;
      if(use.avatar==='thief')qualifies=(t.result.steals?.[p.id]||0)>0&&t.result.pots[0]?.amount>50*t.bb;
      if(t.result.showdown&&use.avatar==='illusionist')qualifies=large.some(pot=>!outranksAll(t,p,pot,t.board,use.oldCards));
      if(t.result.showdown&&use.avatar==='gambler'&&t.handSecrets.uses.filter(u=>u.avatar==='gambler').at(-1)?.id===use.id){const board=[...t.board.slice(0,4),use.oldRiver];qualifies=large.some(pot=>!outranksAll(t,p,pot,board,p.cards));}
      if(qualifies)event(t,p,'power',10,use.avatar==='oracle'?'Oracle-assisted win over 50 BB':'Power changed a pot over 50 BB');
    }
  }
  const busted=t.players.filter(p=>!p.eliminated&&p.stack===0).sort((a,b)=>(t.handSecrets.startStacks[a.id]||0)-(t.handSecrets.startStacks[b.id]||0)||b.seat-a.seat);
  let remaining=t.players.filter(p=>!p.eliminated).length;
  for(const p of busted){p.eliminated=true;p.place=remaining--;}
  finishTournament(t);
}
export function finishTournament(t){
  const survivors=t.players.filter(p=>!p.eliminated&&!p.left&&p.stack>0);
  if(t.fantasy.status==='playing'&&survivors.length<=1){t.fantasy.status='finished';t.fantasy.winner=survivors[0]?.id||null;if(survivors[0])survivors[0].place=1;}
}
export function shouldAutoDeal(t){return t.mode==='fantasy'&&t.fantasy.status==='playing'&&['waiting','complete'].includes(t.phase)&&!t.players.some(p=>!p.bot&&!p.left&&!p.eliminated);}
export function syncFantasy(t,state){
  const f=t.fantasy;if(f?.status==='lobby')f.prize=t.buyin*t.players.length;if(!f?.season)return;
  state.seasons??={};const season=state.seasons[f.season]??={entries:{},seen:{},tournaments:{}};
  for(const p of t.players.filter(p=>!p.bot)){
    const entry=season.entries[p.id]??={id:p.id,name:p.name,points:0,wins:0,played:0,awards:[]};entry.name=state.users[p.id]?.name||p.name;
    const key=`${f.id}:${p.id}`;if(!season.tournaments[key]){season.tournaments[key]=true;entry.played++;}
  }
  for(const e of f.events){if(season.seen[e.id]||e.bot)continue;season.seen[e.id]=true;const entry=season.entries[e.playerId];entry.points+=e.points;entry.awards.unshift(e);entry.awards=entry.awards.slice(0,50);}
  if(f.status==='finished'&&!f.paid){f.paid=true;if(f.winner&&state.users[f.winner]){state.users[f.winner].balance+=f.prize;season.entries[f.winner].wins++;}}
}
