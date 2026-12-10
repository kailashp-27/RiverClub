// Card examples are ordered strongest to weakest. Royal flush is the
// highest straight flush, shown separately to make all ten familiar names clear.
export const rankings = [
  ['Royal flush','As Ks Qs Js Ts','Ace, King, Queen, Jack and 10, all in one suit. The highest possible hand.'],
  ['Straight flush','9h 8h 7h 6h 5h','Five consecutive cards in the same suit. The higher top card wins.'],
  ['Four of a kind','Qc Qd Qh Qs 3d','Four cards of the same rank. The fifth card is your kicker.'],
  ['Full house','Jh Js Jd 8c 8h','Three cards of one rank plus two of another. Compare the three first.'],
  ['Flush','Ad Jd 8d 5d 2d','Five cards of the same suit, without a sequence. Compare the highest cards.'],
  ['Straight','9c 8d 7h 6s 5c','Five consecutive ranks in mixed suits. An Ace can be high or low.'],
  ['Three of a kind','7s 7d 7c Kh 2s','Three cards of the same rank, with two other cards as kickers.'],
  ['Two pair','Kh Kc 4d 4s 9h','Two different pairs. Compare the higher pair, lower pair, then the kicker.'],
  ['One pair','Ts Th Ad 8c 3s','Two cards of the same rank. The other three cards break ties.'],
  ['High card','As Jc 9d 6h 3c','No pair, sequence, or flush. Your highest card leads; the rest break ties.']
];
export function exampleCards(text) {
  return text.split(' ').map(c=>({r:'23456789TJQKA'.indexOf(c[0])+2,s:c[1]}));
}
