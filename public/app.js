import {fantasyLobby,draftScreen,powerBar,fantasyControls,fantasyStatus,leaderboardView,avatars,fantasyRules} from './fantasy-ui.js';
import {rankings,exampleCards} from './table-ui.js';
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const cash=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',maximumFractionDigits:n%100?2:0}).format(n/100);
const tableUnit=()=>state?.table?.mode==='fantasy'?1:100;
const chips=n=>state?.table?.mode==='fantasy'?new Intl.NumberFormat('en-US').format(n)+' chips':cash(n);
const ui=()=>({esc,cash,chips,icon,card});
const icons={expand:'<path d="M8 3H3v5m13-5h5v5M3 16v5h5m8 0h5v-5"/>',trophy:'<path d="M8 3h8v6a4 4 0 0 1-8 0zm4 10v5m-4 3h8m-8-3h8M8 5H4v3a4 4 0 0 0 4 4m8-7h4v3a4 4 0 0 1-4 4"/>',grid:'<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>',users:'<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M15 3.13a4 4 0 0 1 0 7.75"/><circle cx="9" cy="7" r="4"/>',arrow:'<path d="M5 12h14m-6-6 6 6-6 6"/>',wallet:'<path d="M20 8V5a2 2 0 0 0-2-2H5a3 3 0 0 0 0 6h15v12H5a3 3 0 0 1-3-3V6m18 6h-5v5h5"/>',plus:'<path d="M12 5v14M5 12h14"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',chevron:'<path d="m9 5 7 7-7 7"/>',bolt:'<path d="m13 2-9 12h7l-1 8 10-12h-7z"/>',shield:'<path d="m12 3 8 4v6c0 5-8 9-8 9s-8-4-8-9V7z"/><path d="m8 12 3 3 5-6"/>',close:'<path d="m6 6 12 12M6 18 18 6"/>',copy:'<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V4H4v12h4"/>',back:'<path d="M19 12H5m6-6-6 6 6 6"/>',book:'<path d="M12 5c-3-2-6-2-10-1v15c4-1 7-1 10 1 3-2 6-2 10-1V4c-4-1-7-1-10 1v15"/>',sound:'<path d="m11 5-6 4H2v6h3l6 4zm4 3a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',chat:'<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'};
const icon=(n,cls='')=>`<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[n]||icons.grid}</svg>`;
let focusMode=false,selectedSeason=null,feedOpen=false;
let state=null,token=localStorage.getItem('river-token'),view='lobby',busy=false;
let sound=localStorage.getItem('river-sound')==='true',lastTurn=null,lastHand=null,lastPhase=null,lastPowerAt=null,streamController,lastViewKey=null,lastDeadline=null;
const suit={s:'♠',h:'♥',d:'♦',c:'♣'};
const card=(c,cls='')=>c?`<span class="card ${c.s==='h'||c.s==='d'?'red':''} ${cls}"><span>${({11:'J',12:'Q',13:'K',14:'A'})[c.r]||c.r}<small>${suit[c.s]}</small></span><b>${suit[c.s]}</b></span>`:`<span class="card back ${cls}"><i>♠</i></span>`;
const logo=`<span class="brand-mark">♠</span><span>river<span class="brand-light">club</span><small>THE NEXT HAND IS YOURS.</small></span>`;
function toast(text){$('#toast').textContent=text;$('#toast').classList.add('visible');clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('#toast').classList.remove('visible'),3800);}
async function api(action,data={}){
  if(busy)return;busy=true;
  try{const res=await fetch('/api/action',{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${token}`},body:JSON.stringify({action,...data})});const result=await res.json();if(!res.ok)throw Error(result.error);state=result;render();return result;}catch(e){toast(e.message);}finally{busy=false;}
}
function playCue(kind='turn'){
  if(!sound)return;
  try{
    const ctx=new AudioContext(),now=ctx.currentTime;
    const tone=(freq,start,dur,gain=.03)=>{const o=ctx.createOscillator(),g=ctx.createGain();o.connect(g);g.connect(ctx.destination);o.frequency.setValueAtTime(freq,now+start);g.gain.setValueAtTime(gain,now+start);g.gain.exponentialRampToValueAtTime(.0008,now+start+dur);o.start(now+start);o.stop(now+start+dur);return o;};
    if(kind==='deal'){tone(390,0,.08,.02);tone(520,.06,.09,.022).onended=()=>ctx.close();}
    else if(kind==='win'){tone(523,0,.16,.03);tone(659,.09,.24,.032).onended=()=>ctx.close();}
    else if(kind==='power'){tone(440,0,.12,.025);tone(880,.08,.2,.028).onended=()=>ctx.close();}
    else{tone(620,0,.22,.032).onended=()=>ctx.close();}
  }catch{}
}
function update(next){
  const t=next.table;
  if(t){
    if(t.phase==='complete'&&lastPhase&&lastPhase!=='complete'&&(t.result?.awards?.[next.user.id]||0)>0)playCue('win');
    else if(t.lastPower?.at&&t.lastPower.at!==lastPowerAt)playCue('power');
    else if(t.hand&&t.hand!==lastHand)playCue('deal');
    else if(t.turn===next.user.id&&lastTurn!==t.deadline)playCue('turn');
  }
  lastTurn=t?.deadline??null;lastHand=t?.hand??null;lastPhase=t?.phase??null;lastPowerAt=t?.lastPower?.at??null;
  state=next;render();
}
async function connect(){
  streamController?.abort();streamController=new AbortController();
  try{const r=await fetch('/api/events',{headers:{Authorization:`Bearer ${token}`},signal:streamController.signal});if(!r.ok)throw Error('Disconnected');const reader=r.body.getReader(),decoder=new TextDecoder();let buffer='';$('#connection')?.classList.remove('offline');
    while(true){const {value,done}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});let pos;while((pos=buffer.indexOf('\n\n'))>=0){const message=buffer.slice(0,pos);buffer=buffer.slice(pos+2);if(message.startsWith('data: '))update(JSON.parse(message.slice(6)));}}
  }catch(e){if(e.name==='AbortError')return;}$('#connection')?.classList.add('offline');setTimeout(connect,2500);
}
function header(){return `<header class="topbar"><a class="brand" href="/">${logo}</a><nav class="top-nav" aria-label="Main navigation"><button class="nav-link ${view==='lobby'?'active':''}" data-do="lobby">Play</button><button class="nav-link ${view==='fantasy'?'active':''}" data-do="fantasy-lobby">Fantasy</button><button class="nav-link ${view==='wallet'?'active':''}" data-do="wallet">Wallet</button><button class="nav-link ${view==='guide'?'active':''}" data-do="guide">Rules</button></nav><div class="account"><span class="connection-label"><span class="status-dot" id="connection"></span> Live</span><button class="wallet" data-do="wallet"><span><small>PLAY BALANCE</small><strong>${cash(state.user.balance)}</strong></span></button><button class="profile" data-do="profile" aria-label="Edit your profile">${esc(state.user.name.slice(0,2).toUpperCase())}</button></div></header>`;}
function bonusNote(){return `<div class="bonus-note"><span>${icon('clock')} Daily bonus</span><strong>+$1,000 <small>every day at 12 p.m. IST</small></strong><span class="bonus-next">Next: ${new Date(state.user.nextBonusAt).toLocaleDateString('en-US',{timeZone:'Asia/Kolkata',month:'short',day:'numeric'})}, 12 p.m. IST</span></div>`;}
function lobby(){
  return `<section class="minimal-intro"><span class="eyebrow">NO-LIMIT TEXAS HOLD’EM</span><h1>Take a seat.</h1><p>A table for your friends. Bots when you need them.</p><div class="intro-actions"><button class="btn primary" data-do="fantasy-lobby">Fantasy Draft ✧</button><button class="btn outline" data-do="practice">Classic with bots ${icon('arrow')}</button><button class="btn outline" data-do="create">${icon('plus')} Create table</button></div></section>${bonusNote()}<section class="simple-tables"><div class="simple-section-heading"><h2>Open tables</h2><span>6 seats per table</span></div><div class="table-list">${state.tables.map((t,i)=>`<article class="simple-table"><div class="simple-table-info"><span class="table-number">${String(i+1).padStart(2,'0')}</span><div><h3>${esc(t.name)}${t.mode==='fantasy'?`<span class="table-mode-pill">FANTASY · ${t.method==='auction'?'AUCTION':'SNAKE'}</span>`:''}</h3><p><span>${t.mode==='fantasy'?'Starts 50/100 chips':`Blinds ${cash(t.sb)} / ${cash(t.bb)}`}</span><span>${t.mode==='fantasy'?`Entry ${cash(t.buyin)}`:`Buy-in ${cash(t.buyin)}`}</span><span>${t.seats}/6 seated</span></p></div></div><button class="btn outline" data-join="${t.id}" ${t.seats>=6?'disabled':''}>${t.seats>=6?'Full':'Join table'} ${icon('arrow')}</button></article>`).join('')}</div></section><div class="minimal-footer"><span>New players start with $10,000.</span><span>Play money only.</span></div>`;
}
function secondary(){
  if(view==='fantasy')return fantasyLobby(state.fantasy,ui());
  if(view==='leaderboard')return leaderboardView(state.fantasy,state.user,selectedSeason||state.fantasy.season,ui());
  if(view==='wallet')return `<div class="page-heading"><div><span class="eyebrow">WALLET</span><h1>Your play balance.</h1><p>Free chips. Real poker.</p></div></div><section class="wallet-panel"><span class="eyebrow">AVAILABLE</span><h2>${cash(state.user.balance)}</h2><p>Every new player starts with $10,000.<br>Your wallet receives $1,000 automatically each day at 12 p.m. IST.</p><small>${state.user.bonusCount} daily bonuses received. Your balance is saved to this browser’s player account.</small></section>${bonusNote()}<div class="guide-card"><h3>How your balance works</h3><p>A buy-in moves chips into your table stack. Cash out between hands to return your remaining stack. Daily bonuses go into your wallet, including while you’re at a table. Missed bonuses are added when the server comes back online.</p></div><button class="btn outline" data-do="lobby">${icon('back')} Back to tables</button>`;
  return `<div class="page-heading"><div><span class="eyebrow">THE BASICS</span><h1>Know the game. Play your hand.</h1><p>No-Limit Texas Hold’em, from the first blind to the river.</p></div></div><div class="guide-grid">${[['01','Take a seat','Choose stakes and pay the fixed buy-in from your play wallet. The host can invite friends or add bots, then deal.'],['02','Make your move','You get two private cards. Fold, check, call, or raise when the action reaches you. Blinds rotate each hand.'],['03','Read the board','Three cards on the flop, one on the turn, and one on the river. A betting round follows each street.'],['04','Win the pot','Make the best five-card hand from your two cards and the five community cards, or get everyone else to fold.']].map(([n,h,p])=>`<div class="guide-card"><span class="eyebrow">${n}</span><h3>${h}</h3><p>${p}</p></div>`).join('')}</div><div class="guide-card"><h3>Hand rankings, strongest first</h3><p>Straight flush → Four of a kind → Full house → Flush → Straight → Three of a kind → Two pair → One pair → High card</p><p>Ace can be high or low in a straight. Tied hands split the pot. All-in players can only win pots covered by their contribution; the remaining bets form side pots. An uncalled excess bet is returned.</p><p>You have 30 seconds per decision. On timeout, you check if possible; otherwise you fold. Cash out and rebuy between hands. For avatar powers and drafting, open Fantasy in the top navigation.</p></div>`;
}
function moveText(move){
  if(!move)return '';
  const text={fold:'Folded',check:'Checked',call:`Called ${chips(move.amount)}`,raise:`Raised to ${chips(move.to)}`,allin:`All-in ${chips(move.to)}`}[move.type]||'';
  return text+(move.timeout?' · timed out':'');
}
function awardFor(t,id){return t.result?.awards?.[id]??(t.result?.pots.some(p=>p.winners.includes(id))?t.result.payouts[id]:0)??0;}
function seatMarkup(t,seat){
  const p=t.players.find(p=>p.seat===seat);
  if(!p)return `<div class="player-seat pos-${seat} empty-seat"><div class="empty-avatar">${icon('plus')}</div><span>Open seat</span>${t.owner&&['waiting','complete'].includes(t.phase)?'<button data-do="bot">Add bot</button>':''}</div>`;
  const me=p.id===state.user.id,turn=t.turn===p.id,won=t.phase==='complete'?awardFor(t,p.id):0;
  const move=p.lastMove,sameStreet=move&&(move.street===t.phase||t.phase==='complete');
  let action=won?`Won ${chips(won)}`:p.folded?'Folded':p.inHand&&p.stack===0&&t.phase!=='complete'?'All-in':turn?(me?'Your turn':'Thinking…'):sameStreet?moveText(move):!p.inHand&&t.hand?'Next hand':['waiting','complete'].includes(t.phase)?'Ready':p.lastAction?.includes('blind')&&t.phase==='preflop'?p.lastAction:'Waiting';
  const type=won?'winner':p.folded?'fold':turn?'thinking':p.stack===0&&p.inHand?'allin':sameStreet?move.type:'waiting';
  const hand=me?t.handInfo:null,best=hand?.cards||[];
  return `<div class="player-seat pos-${seat} ${me?'my-seat':''} ${t.lastPower?.actor===p.id&&Date.now()-t.lastPower.at<1800?'is-casting':''} ${turn?'is-turn':''} ${p.folded?'folded':''} ${won?'is-winner':''}">${hand?`<button class="my-hand-label" data-do="rankings" title="${esc(hand.detail)} · Tap for hand rankings"><span>${hand.starting?'STARTING HAND':p.folded?'YOUR FOLDED HAND':'YOUR BEST HAND'}</span><strong>${esc(hand.label)}</strong><small>${esc(hand.detail)}${!hand.starting&&hand.cards.every(c=>t.board.some(b=>b.r===c.r&&b.s===c.s))?' · board plays':''}</small></button>`:''}<div class="seat-cards">${p.cards?.map(c=>card(c,`small-card ${me&&c&&best.some(b=>b.r===c.r&&b.s===c.s)?'best-card':''}`)).join('')||'<span class="waiting-cards">Ready to play</span>'}</div><div class="player-box"><span class="player-avatar avatar-${seat}">${esc(p.name.slice(0,2).toUpperCase())}${p.bot?'<i>BOT</i>':''}</span><div><strong>${p.avatar?`<i class="seat-persona" title="${avatars.find(a=>a.id===p.avatar)?.name}">${avatars.find(a=>a.id===p.avatar)?.icon}</i>`:''}${esc(me?'You':p.name)}${t.dealer===seat&&t.hand?'<b class="dealer-button">D</b>':''}</strong><span>${chips(p.stack)}</span></div>${turn?'<span class="turn-pulse"></span>':''}</div><div class="player-caption"><span class="action-badge action-${type}" ${turn?`data-turn-clock="${me?'own':'other'}"`:''}>${won?icon('trophy'):''}${esc(action)}</span>${t.mode==='fantasy'?`<small class="seat-fp" title="Fantasy points this tournament">${p.fp||0} FP</small>`:''}${p.bot&&t.owner&&['waiting','complete'].includes(t.phase)&&(t.mode!=='fantasy'||t.fantasy.status==='lobby')?`<button class="remove-bot" data-remove="${p.id}" aria-label="Remove ${esc(p.name)}">×</button>`:''}</div>${p.bet&&t.phase!=='complete'?`<span class="bet-chip"><i></i>${chips(p.bet)}</span>`:''}</div>`;
}
function outcome(t){
  if(t.phase!=='complete'||!t.result)return '';
  const winners=t.players.filter(p=>awardFor(t,p.id)>0),split=t.result.pots.some(p=>p.winners.length>1);
  const multiple=winners.length>1;
  const steals=Object.entries(t.result.steals||{}).map(([id,amt])=>`${esc(id===state.user.id?'You':t.players.find(p=>p.id===id)?.name||'Thief')} raked ${chips(amt)}`).join(' · ');
  return `<section class="winner-announcement" aria-live="polite"><span class="winner-emblem">${icon('trophy')}</span><div><span class="eyebrow">${split?'SPLIT POT':multiple?'POT WINNERS':'HAND WINNER'}</span><h2>${multiple?winners.map(p=>esc(p.id===state.user.id?'You':p.name)).join(' & '):`${esc(winners[0]?.id===state.user.id?'You':winners[0]?.name||'Winner')} ${winners[0]?.id===state.user.id?'win':'wins'} ${chips(awardFor(t,winners[0]?.id))}`}</h2><p>${winners.map(p=>`${multiple?esc(p.id===state.user.id?'You':p.name)+' '+chips(awardFor(t,p.id))+' · ':''}${esc(t.result.hands?.[p.id]?.detail||t.result.labels[p.id]||'Winner')}`).join(' / ')}${t.result.pots.length>1?' · Includes side pots':''}${steals?` · ◇ ${steals}`:''}</p></div><div class="winning-five">${t.result.hands?.[winners[0]?.id]?.cards.map(c=>card(c,'result-card')).join('')||'<span>Everyone else folded</span>'}</div></section>`;
}
function actionControls(t,me){
  const fantasy=fantasyControls(t,state.user,ui());if(fantasy!==null)return fantasy;
  const l=t.legal,finished=['waiting','complete'].includes(t.phase);
  if(l){const min=Math.min(l.minRaiseTo,l.maxRaiseTo),verb=t.currentBet?'Raise to':'Bet';
    const presets=t.phase==='preflop'&&t.currentBet<=t.bb
      ?[['Min',min],['2.5×',Math.min(l.maxRaiseTo,Math.max(l.minRaiseTo,Math.round(t.bb*2.5)))],['3×',Math.min(l.maxRaiseTo,Math.max(l.minRaiseTo,t.bb*3))],['All-in',l.maxRaiseTo]]
      :[['Min',min],['½ pot',Math.min(l.maxRaiseTo,Math.max(l.minRaiseTo,t.currentBet+Math.floor((t.pot+l.fullCall)/2)))],['Pot',Math.min(l.maxRaiseTo,Math.max(l.minRaiseTo,t.currentBet+t.pot+l.fullCall))],['All-in',l.maxRaiseTo]];
    return `<div class="your-turn"><span class="status-dot"></span><strong>Your turn</strong><span id="timer" data-deadline="${t.deadline}"></span><small>${l.fullCall?`${chips(l.toCall)} to call`:'No bet to match. You can check.'}</small></div><div class="action-controls"><button class="btn fold" data-bet="fold">Fold <kbd class="hotkey">F</kbd></button><button class="btn check" data-bet="${l.fullCall?'call':'check'}">${l.fullCall?`Call ${chips(l.toCall)}`:'Check'} <kbd class="hotkey">C</kbd></button><button class="btn primary raise-submit" data-do="raise" ${!l.canRaise?'disabled':''}><span>${verb}</span><strong id="raise-total">${chips(min)}</strong> ${icon('arrow')}${l.canRaise?'<kbd class="hotkey">R</kbd>':''}</button></div>${l.canRaise?`<div class="bet-sizing"><label class="raise-amount"><span>${verb.toUpperCase()} ${tableUnit()===1?'CHIPS':'$'}</span><input type="number" id="raise" aria-label="${verb} total in ${tableUnit()===1?'chips':'dollars'}" step="${tableUnit()===1?1:0.01}" min="${min/tableUnit()}" max="${l.maxRaiseTo/tableUnit()}" value="${min/tableUnit()}"></label><input type="range" id="raise-slider" aria-label="${verb} amount slider" min="${min}" max="${l.maxRaiseTo}" value="${min}" step="1"><div class="raise-presets">${presets.map(([n,v])=>`<button data-amount="${v}">${n}</button>`).join('')}</div></div><div class="bet-explainer">Total this round, including ${chips(me.bet||0)} already committed. <span>Max ${chips(l.maxRaiseTo)} · Shortcuts: F / C / R</span></div>`:'<div class="bet-explainer">Raising is unavailable. You can call, check, or fold as shown.</div>'}`;
  }
  if(finished)return `<div class="between-hands"><div><strong>${t.phase==='complete'?'Ready for the next hand?':'Make yourself at home.'}</strong><small>${t.autoDeal&&t.autoDealAt?`Auto-dealing next hand in <span data-draft-deadline="${t.autoDealAt}"></span>`:me.stack===0?'Rebuy to get back in.':t.owner?'Invite friends or fill open seats with bots.':'Waiting for the host to deal.'}</small></div><div class="between-buttons">${me.stack<t.buyin?'<button class="btn outline" data-do="rebuy">Rebuy</button>':''}${t.owner?`<button class="btn outline ${t.autoDeal?'is-autodeal-on':''}" data-do="autoDeal" aria-pressed="${Boolean(t.autoDeal)}">Auto-deal: ${t.autoDeal?'On':'Off'}</button><button class="btn outline" data-do="bot" ${t.players.length>=6?'disabled':''}>${icon('plus')} Add bot</button><button class="btn primary" data-do="start" ${t.players.filter(p=>p.stack>0).length<2?'disabled':''}>Deal ${t.hand?'next':'first'} hand ${icon('arrow')}</button>`:''}</div></div>`;
  return `<div class="waiting-action"><span class="thinking-orbit">${icon('clock')}</span><div><strong>${esc(t.players.find(p=>p.id===t.turn)?.name||'Dealer')} is thinking<span class="thinking-dots">…</span></strong><small>${me.folded?'You folded. You’ll be back next hand.':!me.inHand?'You’re seated for the next hand.':me.stack===0?'You’re all-in. Watch the board.':'Your actions will appear here when it’s your turn.'}</small></div><span id="timer" data-deadline="${t.deadline}"></span></div>`;
}
function feedDrawer(t){
  if(!feedOpen)return '';
  const items=(t.feed||[]).map(item=>`<div class="feed-item ${item.chat?'feed-chat':''}">${item.chat?`<strong>${esc(item.author||'Guest')}</strong>`:''}<p>${esc(item.text)}</p><time>${new Date(item.at).toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'})}</time></div>`).join('')||'<p class="feed-empty">No table activity yet.</p>';
  return `<aside class="table-feed-drawer" aria-label="Table log and chat"><div class="feed-header"><strong>Table Log & Chat</strong><button class="icon-button" data-do="toggle-feed" aria-label="Close log">${icon('close')}</button></div><div class="feed-list">${items}</div><div class="quick-emotes">${['Nice hand','Good luck','Whoa','♠','🔥'].map(q=>`<button type="button" data-emote="${esc(q)}">${esc(q)}</button>`).join('')}</div><form id="chat-form" class="chat-form"><input id="chat-input" name="text" maxlength="120" placeholder="Say something…" autocomplete="off" required><button class="btn outline" type="submit">Send</button></form></aside>`;
}
function tableView(){
  const t=state.table,me=t.players.find(p=>p.id===state.user.id),finished=['waiting','complete'].includes(t.phase),move=t.lastMove;
  const best=t.handInfo?.starting?[]:t.handInfo?.cards||[];
  return `<main class="game-main"><div class="game-heading"><div><span class="eyebrow">${t.tier==='Private'?'PRIVATE':'PUBLIC'} TABLE · PLAY MONEY</span><h1>${esc(t.name)} <span class="game-stakes">${chips(t.sb)} / ${chips(t.bb)}</span></h1></div><div class="game-toolbar"><button class="btn outline" data-do="rankings">${icon('book')} Hand guide</button><button class="btn outline ${feedOpen?'is-feed-on':''}" data-do="toggle-feed" aria-pressed="${feedOpen}">${icon('chat')} Log & chat</button><button class="btn outline" data-do="focus">${icon('expand')} Fullscreen</button><button class="icon-button" data-do="invite" aria-label="Invite friends" title="Invite friends">${icon('copy')}</button><button class="icon-button ${sound?'is-sound-on':''}" data-do="sound" aria-pressed="${sound}" aria-label="${sound?'Mute turn sound':'Enable turn sound'}" title="${sound?'Turn sound on (click to mute)':'Turn sound off (click to enable)'}">${icon('sound')}</button><button class="btn subtle" data-do="leave">Leave table</button></div></div><div class="focus-bar"><span>♠ ${esc(t.name)} <small>${chips(t.sb)} / ${chips(t.bb)}</small></span><div><button class="text-btn" data-do="rankings">${icon('book')} Hand guide</button><button class="btn outline" data-do="focus">${icon('expand')} Exit fullscreen</button></div></div><div class="game-layout ${feedOpen?'with-feed':''}"><section class="game-area">${fantasyStatus(t,state.user,ui())}${outcome(t)}<div class="game-status"><span><span class="status-dot"></span> ${finished?'BETWEEN HANDS':t.turn===state.user.id?'YOUR TURN':`${esc(t.players.find(p=>p.id===t.turn)?.name||'Dealer').toUpperCase()} TO ACT`}</span><span>HAND #${String(t.hand).padStart(3,'0')} <b>·</b> ${esc(t.phase==='complete'?'RESULT':t.phase.toUpperCase())}</span></div><div class="poker-stage"><div class="poker-rail"><div class="poker-felt"><div class="felt-top">RIVER <span>♠</span> CLUB</div><div class="community-cards">${Array.from({length:5},(_,i)=>t.board[i]?card(t.board[i],best.some(c=>c.r===t.board[i].r&&c.s===t.board[i].s)?'best-card':''):'<span class="card-placeholder"></span>').join('')}</div><div class="pot-label">${t.phase==='complete'?'LAST POT':'TOTAL POT'}<strong>${chips(t.pot||0)}</strong></div><div class="felt-bottom">${t.phase==='waiting'?'WAITING FOR PLAYERS':t.phase==='complete'?'HAND COMPLETE':'MAKE YOUR BEST FIVE'}</div></div></div>${Array.from({length:6},(_,i)=>seatMarkup(t,i)).join('')}${t.phase==='waiting'&&t.mode!=='fantasy'?'<div class="table-welcome">Your table is ready.<small>Add a bot or invite a friend, then deal.</small></div>':''}</div><div class="move-ribbon" role="status"><span class="ribbon-label">${move?'LAST ACTION':'AT THE TABLE'}</span>${move?`<strong>${esc(move.id===state.user.id?'You':move.name)}</strong><span class="ribbon-action ribbon-${move.type}">${esc(moveText(move))}</span><small>${esc(move.street)}</small>`:'<span>Players’ checks, calls, raises, and folds appear beside their seats.</span>'}</div>${powerBar(t,state.user,ui())}<div class="action-panel">${actionControls(t,me)}</div><div class="table-note"><span>${icon('shield')} Only you can see your hand before showdown.</span><button class="text-btn" data-do="rankings">${icon('book')} Learn the 10 poker hands</button></div></section>${feedDrawer(t)}</div></main>`;
}
function rankingsModal(){
  const current=state.table?.handInfo;
  modal('Know your hand.',`<p class="guide-intro">Strongest to weakest. Make your best five using any combination of your two cards and the board. <strong>Royal flush is the highest straight flush.</strong></p><div class="rankings-list">${rankings.map(([name,examples,why],i)=>`<article data-ranking="${name}" class="ranking-row ${current?.label===name?'current-ranking':''}"><div class="ranking-top"><span class="ranking-number">${String(i+1).padStart(2,'0')}</span><h3>${name}</h3>${current?.label===name?'<span class="your-hand-tag">YOUR HAND</span>':''}</div><div class="example-cards">${exampleCards(examples).map(c=>card(c,'guide-card-example')).join('')}</div><p>${why}</p></article>`).join('')}</div><p class="guide-footnote">Suits have equal value. Equal best hands split the pot. A made hand describes what you have now, not your chance of winning. ${state.table?'The action clock keeps running while this guide is open.':''}</p>`, 'rankings-dialog');
}
function syncRaise(value){
  if(!$('#raise'))return;
  const cents=Number(value);if(!Number.isFinite(cents))return;
  $('#raise').value=cents/tableUnit();
  if($('#raise-slider'))$('#raise-slider').value=cents;
  if($('#raise-total'))$('#raise-total').textContent=chips(cents);
}
async function toggleFocus(){
  if(focusMode){focusMode=false;if(document.fullscreenElement)await document.exitFullscreen().catch(()=>{});}
  else{focusMode=true;try{await document.documentElement.requestFullscreen();}catch{toast('Table focus mode enabled. Press Esc or Exit fullscreen to return.');}}
  render();
}
function render(){
  if(!state)return;
  
  const raiseValue=lastDeadline===state.table?.deadline?$('#raise')?.value:null,raiseFocus=document.activeElement?.id==='raise';
  const chatValue=$('#chat-input')?.value??null,chatFocus=document.activeElement?.id==='chat-input';
  if(!state.table){focusMode=false;feedOpen=false;}
  document.body.classList.toggle('table-focus',focusMode);
  $('#app').innerHTML=header()+(state.table?(['drafting','selecting'].includes(state.table.fantasy?.status)?draftScreen(state.table,state.user,ui()):tableView()):`<div class="app-layout"><main class="main-content">${view==='lobby'?lobby():secondary()}</main></div>`);
  if(raiseValue!=null&&$('#raise')){syncRaise(Math.round(Number(raiseValue)*tableUnit()));if(raiseFocus)$('#raise').focus();}
  if(chatValue!=null&&$('#chat-input')){$('#chat-input').value=chatValue;if(chatFocus)$('#chat-input').focus();}
  document.querySelectorAll('[data-ranking]').forEach(row=>{const current=row.dataset.ranking===state.table?.handInfo?.label;row.classList.toggle('current-ranking',current);row.querySelector('.your-hand-tag')?.remove();if(current)row.querySelector('.ranking-top').insertAdjacentHTML('beforeend','<span class="your-hand-tag">YOUR HAND</span>');});
  const viewKey=state.table?state.table.id+':'+(state.table.fantasy?.status||'classic'):view;if(viewKey!==lastViewKey)window.scrollTo(0,0);lastViewKey=viewKey;lastDeadline=state.table?.deadline;tick();
}
function tick(){document.querySelectorAll('[data-draft-deadline]').forEach(el=>el.textContent=Math.max(0,Math.ceil((Number(el.dataset.draftDeadline)-Date.now())/1000))+'s');const el=$('#timer');if(el){const seconds=Math.max(0,Math.ceil((Number(el.dataset.deadline)-Date.now())/1000));el.textContent=`${seconds}s`;el.classList.toggle('urgent',seconds<=8);const badge=$('[data-turn-clock]');if(badge)badge.textContent=`${badge.dataset.turnClock==='own'?'Your turn':'Thinking'} · ${seconds}s`;}}
setInterval(tick,500);
function modal(title,content,extra=''){$('#modal').innerHTML=`<div class="modal-overlay"><section class="modal-card ${extra}" role="dialog" aria-modal="true" aria-label="${esc(title)}"><button class="modal-close icon-button" data-do="close" aria-label="Close dialog">${icon('close')}</button><span class="eyebrow">RIVER CLUB</span><h2>${title}</h2>${content}</section></div>`;$('#modal input, #modal button')?.focus();}
function createModal(fantasy=false){modal('Make room for a great night.',`<p>Classic cash game or fantasy tournament. Invite friends or add bots. Fantasy starts with 10,000 chips; the dollar amount is the entry fee.</p><form id="create-form"><label>GAME MODE<select name="mode" id="game-mode"><option value="classic" ${!fantasy?'selected':''}>Classic cash table</option><option value="fantasy" ${fantasy?'selected':''}>Fantasy tournament</option></select></label><div id="draft-options" ${!fantasy?'hidden':''}><label>DRAFT METHOD<select name="draftMode"><option value="snake">Two-round snake draft</option><option value="auction">Chip auction</option></select></label><label>BLIND SPEED<select name="blindSpeed"><option value="standard">Standard · doubles every 5 hands</option><option value="turbo">Turbo · doubles every 3 hands</option><option value="deep">Deep · doubles every 8 hands</option></select></label></div><label>VISIBILITY<select name="tier"><option value="Private">Private · invite link only</option><option value="Public">Public · listed in Open tables</option></select></label><label>TABLE NAME<input name="name" required maxlength="32" placeholder="Friday Night Club" value="${esc(state.user.name==='You'?'Friday Night Club':state.user.name+'’s table')}"></label><label><span id="stakes-label">${fantasy?'ENTRY FEE':'STAKES & BUY-IN'}</span><select name="stakes"><option value="micro">${fantasy?'$50 entry':'$0.25 / $0.50 · $50 buy-in'}</option><option value="low" selected>${fantasy?'$100 entry':'$0.50 / $1 · $100 buy-in'}</option><option value="mid">${fantasy?'$200 entry':'$1 / $2 · $200 buy-in'}</option><option value="high">${fantasy?'$1,000 entry':'$5 / $10 · $1,000 buy-in'}</option></select></label><div class="form-note">${icon('wallet')} Available: ${cash(state.user.balance)} in play money</div><button class="btn primary full" type="submit">Create & take a seat ${icon('arrow')}</button></form>`);}
async function practiceFantasy(method){$('#modal').innerHTML='';const result=await api('create',{name:method==='snake'?'The Fantasy Draft':'The Chip Auction',stakes:'low',mode:'fantasy',draftMode:method});if(result){for(let i=0;i<5;i++)await api('bot');await api('beginDraft');}}
function fantasyRulesModal(){modal('The fantasy playbook.',`<div class="fantasy-rule-list">${fantasyRules.map(([name,text])=>`<article><h3>${name}</h3><p>${text}</p></article>`).join('')}${avatars.map(a=>`<article><h3>${a.icon} ${a.name} · ${a.power}</h3><p>${a.description}</p></article>`).join('')}</div>`,'rankings-dialog');}
function activatePower(){const t=state.table,p=t.players.find(p=>p.id===state.user.id);if(!t.power.available){toast(t.power.reason);return;}if(p.avatar==='oracle'){modal('X-Ray · choose an opponent',`<p>Exactly one randomly chosen card will be revealed only to you.</p><div class="power-choices">${t.players.filter(x=>x.id!==p.id&&x.inHand&&!x.folded).map(x=>`<button class="btn outline" data-power-target="${x.id}">${esc(x.name)}</button>`).join('')}</div>`);}else if(p.avatar==='illusionist'){modal('Sleight of Hand',`<p>Choose the card to discard permanently. Draw the top card of the deck.</p><div class="power-card-choices">${p.cards.map((c,i)=>`<button data-power-card="${i}" aria-label="Replace card ${i+1}">${card(c)}<span>Replace this card</span></button>`).join('')}</div>`);}else api('power');}
async function practice(){const result=await api('create',{name:'The Practice Room',stakes:'low'});if(result){await api('bot');await api('bot');await api('bot');await api('bot');await api('bot');await api('start');}}
document.addEventListener('click',async e=>{
  const b=e.target.closest('button');if(!b||b.disabled)return;
  if(b.dataset.quickFantasy){await practiceFantasy(b.dataset.quickFantasy);return;}
  if(b.dataset.draftAvatar){await api('draft',{avatar:b.dataset.draftAvatar});return;}
  if(b.dataset.powerTarget){if(await api('power',{targetId:b.dataset.powerTarget}))$('#modal').innerHTML='';return;}
  if(b.dataset.powerCard!==undefined){if(await api('power',{cardIndex:Number(b.dataset.powerCard)}))$('#modal').innerHTML='';return;}
  if(b.dataset.join){await api('join',{tableId:b.dataset.join});return;}
  if(b.dataset.bet){await api('bet',{type:b.dataset.bet});return;}
  if(b.dataset.amount){syncRaise(Number(b.dataset.amount));return;}
  if(b.dataset.remove){await api('removeBot',{id:b.dataset.remove});return;}
  if(b.dataset.emote){await api('chat',{text:b.dataset.emote});return;}
  switch(b.dataset.do){
    case 'fantasy-lobby':if(state.table){fantasyRulesModal();}else{view='fantasy';render();}break;
    case 'fantasy-rules':fantasyRulesModal();break;
    case 'leaderboard':if(state.table){modal('Season leaderboard',leaderboardView(state.fantasy,state.user,selectedSeason||state.fantasy.season,ui()),'rankings-dialog');}else{view='leaderboard';render();}break;
    case 'create-fantasy':createModal(true);break;
    case 'beginDraft':case 'passPower':await api(b.dataset.do);break;
    case 'activate-power':activatePower();break;
    case 'auction-bid':await api('draft',{type:'bid',amount:Number($('#auction-bid').value)});break;
    case 'auction-pass':await api('draft',{type:'pass'});break;
    case 'surrender':modal('Surrender this tournament?',`<p>You will forfeit your remaining tournament chips and entry. Your fantasy points stay on the leaderboard.</p><button class="btn outline full" data-do="confirm-surrender">Surrender & keep my FP</button>`);break;
    case 'confirm-surrender':if(await api('surrender'))$('#modal').innerHTML='';break;
    case 'focus':await toggleFocus();break;
    case 'toggle-feed':feedOpen=!feedOpen;render();break;
    case 'rankings':rankingsModal();break;
    case 'wallet':if(state.table){const me=state.table.players.find(p=>p.id===state.user.id);modal('Your chips, at a glance.',`<p>Wallet balance</p><h2>${cash(state.user.balance)}</h2><p>At this table: ${cash(me.stack)}<br>Cash out between hands to return your stack to your wallet. Your wallet receives $1,000 every day at 12 p.m. IST.</p><button class="btn outline full" data-do="close">Back to the table</button>`);}else{view='wallet';render();}break;
    case 'guide':rankingsModal();break;
    case 'lobby':view='lobby';render();break;
    case 'profile':modal('Who’s at the table?',`<p>Your guest profile is saved in this browser.</p><form id="profile-form"><label>DISPLAY NAME<input name="name" value="${esc(state.user.name)}" minlength="2" maxlength="24" required></label><button type="submit" class="btn primary full">Save profile ${icon('arrow')}</button></form>`);break;
    case 'create':createModal();break;
    case 'close':$('#modal').innerHTML='';break;
    case 'practice':await practice();break;
    case 'bot':case 'start':case 'rebuy':case 'autoDeal':await api(b.dataset.do);break;
    case 'leave':if(await api('leave')){if(document.fullscreenElement)await document.exitFullscreen().catch(()=>{});focusMode=false;history.replaceState(null,'','/');view='lobby';render();}break;
    case 'raise':await api('bet',{type:'raise',amount:Math.round(Number($('#raise').value)*tableUnit())});break;
    case 'sound':sound=!sound;localStorage.setItem('river-sound',sound);if(sound)playCue('turn');render();break;
    case 'invite':{const url=`${location.origin}/?room=${state.table.id}`;try{await navigator.clipboard.writeText(url);toast('Room invite copied. Send it to your friends.');}catch{modal('Invite your people.',`<p>Share this link with friends on the same network.</p><input aria-label="Room invite link" readonly value="${esc(url)}"><p>For another device, replace localhost with this computer’s network address.</p>`);}break;}
  }
});
document.addEventListener('change',e=>{if(e.target.id==='game-mode'){const fantasy=e.target.value==='fantasy';$('#draft-options').hidden=!fantasy;$('#stakes-label').textContent=fantasy?'ENTRY FEE':'STAKES & BUY-IN';const labels=fantasy?['$50 entry','$100 entry','$200 entry','$1,000 entry']:['$0.25 / $0.50 · $50 buy-in','$0.50 / $1 · $100 buy-in','$1 / $2 · $200 buy-in','$5 / $10 · $1,000 buy-in'];$('#create-form select[name=stakes]').querySelectorAll('option').forEach((option,i)=>option.textContent=labels[i]);}if(e.target.id==='season-select'){selectedSeason=e.target.value;if(state.table){modal('Season leaderboard',leaderboardView(state.fantasy,state.user,selectedSeason,ui()),'rankings-dialog');}else render();}});
document.addEventListener('input',e=>{if(e.target.id==='raise-slider')syncRaise(Number(e.target.value));if(e.target.id==='raise'){const cents=Math.round(Number(e.target.value)*tableUnit());if($('#raise-slider'))$('#raise-slider').value=cents;if($('#raise-total'))$('#raise-total').textContent=chips(cents);}});
document.addEventListener('fullscreenchange',()=>{if(!document.fullscreenElement&&focusMode){focusMode=false;render();}});
document.addEventListener('submit',async e=>{e.preventDefault();const fields=Object.fromEntries(new FormData(e.target));if(e.target.id==='create-form'){if(await api('create',fields))$('#modal').innerHTML='';}if(e.target.id==='profile-form'){if(await api('profile',fields))$('#modal').innerHTML='';}if(e.target.id==='chat-form'){if(await api('chat',fields))$('#chat-input').value='';}});
document.addEventListener('keydown',async e=>{
  if(e.key==='Escape'){if($('#modal').innerHTML)$('#modal').innerHTML='';else if(focusMode){focusMode=false;render();}}
  if(e.key==='Tab'&&$('#modal .modal-card')){const els=[...$('#modal').querySelectorAll('button,input,select')];if(e.shiftKey&&document.activeElement===els[0]){e.preventDefault();els.at(-1).focus();}else if(!e.shiftKey&&document.activeElement===els.at(-1)){e.preventDefault();els[0].focus();}return;}
  if(!$('#modal').innerHTML&&state?.table?.legal&&!e.metaKey&&!e.ctrlKey&&!e.altKey&&!['INPUT','SELECT','TEXTAREA'].includes(document.activeElement?.tagName)){
    const key=e.key.toLowerCase(),l=state.table.legal;
    if(key==='f'){e.preventDefault();await api('bet',{type:'fold'});}
    else if(key==='c'){e.preventDefault();await api('bet',{type:l.fullCall?'call':'check'});}
    else if(key==='r'&&l.canRaise&&$('#raise')){e.preventDefault();await api('bet',{type:'raise',amount:Math.round(Number($('#raise').value)*tableUnit())});}
  }
});
async function init(){try{const r=await fetch('/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token})});const data=await r.json();token=data.token;localStorage.setItem('river-token',token);state=data;render();const room=new URLSearchParams(location.search).get('room');if(room&&!state.table)await api('join',{tableId:room});connect();}catch{$('#app').innerHTML='<div class="load-error">Couldn’t reach the poker room. Refresh to reconnect.</div>';}}
init();
