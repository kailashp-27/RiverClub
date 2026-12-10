export const avatars=[
  {id:'oracle',name:'The Oracle',icon:'◉',power:'X-Ray',role:'Information',color:'#9bbdff',description:'On your preflop or flop turn, privately see one randomly chosen hole card of an active opponent.'},
  {id:'gambler',name:'The Gambler',icon:'♧',power:'Second Chance',role:'Board control',color:'#e9bc76',description:'Before river betting, replace the river with the next card from the deck. You get an eight-second decision window, even during all-in runouts.'},
  {id:'thief',name:'The Thief',icon:'◇',power:'The Rake',role:'Economy',color:'#c5a0ec',description:'On your turn, fold facing an all-in call of at least 20 big blinds. Receive 10% of the final main pot, before it is shared among winners.'},
  {id:'illusionist',name:'The Illusionist',icon:'✧',power:'Sleight of Hand',role:'Hand control',color:'#8ed3bd',description:'On your preflop turn, discard either of your two cards and draw the top card of the deck. The discard stays out of play.'}
];
export const fantasyRules=[
  ['One tournament, one ultimate','Draft contracts, choose one active avatar, and use its power once across the entire tournament. Reconnecting never restores a spent power.'],
  ['Snake draft','Two rounds: seat 1 → 6, then 6 → 1. Three contracts per avatar create a 12-contract pool. Choose your active avatar from your two contracts; the other stays in reserve.'],
  ['Chip auction','Everyone starts with 10,000 chips. Bid in increments of at least 100; keep at least 100 chips. Winning bids leave play. Two licenses per avatar are auctioned. Passing exits that lot. An unbid lot goes free to the first unassigned seat.'],
  ['Tournament format','No rebuys or cash-outs. Blinds start at 50/100 and double every five hands. Last player with chips wins the entire entry pool in free play dollars. Bots contribute virtual entries. You can surrender between hands.'],
  ['+5 FP · Uncontested win','Win a contested pot because everyone else folds. Uncalled refunds and Thief transfers do not count as pot wins.'],
  ['+20 FP · Crack Aces','At showdown, beat an opponent holding pocket Aces in a pot both of you can win, using a starting hand other than pocket Aces. Tied pots and folded Aces do not qualify.'],
  ['+10 FP · Power win over 50 BB','A card-changing power must turn a losing or tied hand into an outright winner of a pot larger than 50 BB. Only the final river replacement can qualify. Thief qualifies by stealing from a main pot over 50 BB. Oracle qualifies by scanning then winning a pot over 50 BB: this is an assisted-win rule, not proof the information caused the win. Once per player per hand.'],
  ['Season and clocks','Seasons are calendar months in India time. FP persists after elimination and leaving. Draft decisions allow 25 seconds, river decisions eight seconds. Ordinary powers pause betting briefly, then restore the remaining clock. Only your own private card observations are sent to you.']
];
