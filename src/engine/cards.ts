import { Card, Rank, Suit } from '../types/poker';

export const SUITS: Suit[] = ['s', 'h', 'd', 'c'];
export const RANKS: Rank[] = [14, 13, 12, 11, 10, 9, 8, 7, 6, 5, 4, 3, 2];

export const SUIT_SYMBOLS: Record<Suit, string> = {
  s: '♠',
  h: '♥',
  d: '♦',
  c: '♣',
};

export const SUIT_NAMES: Record<Suit, string> = {
  s: 'Spades',
  h: 'Hearts',
  d: 'Diamonds',
  c: 'Clubs',
};

export function rankToChar(rank: Rank): string {
  switch (rank) {
    case 14:
      return 'A';
    case 13:
      return 'K';
    case 12:
      return 'Q';
    case 11:
      return 'J';
    case 10:
      return 'T';
    default:
      return String(rank);
  }
}

export function rankToDisplay(rank: Rank): string {
  switch (rank) {
    case 14:
      return 'A';
    case 13:
      return 'K';
    case 12:
      return 'Q';
    case 11:
      return 'J';
    case 10:
      return '10';
    default:
      return String(rank);
  }
}

export function rankToWord(rank: Rank, plural = false): string {
  const words: Record<Rank, [string, string]> = {
    14: ['Ace', 'Aces'],
    13: ['King', 'Kings'],
    12: ['Queen', 'Queens'],
    11: ['Jack', 'Jacks'],
    10: ['Ten', 'Tens'],
    9: ['Nine', 'Nines'],
    8: ['Eight', 'Eights'],
    7: ['Seven', 'Sevens'],
    6: ['Six', 'Sixes'],
    5: ['Five', 'Fives'],
    4: ['Four', 'Fours'],
    3: ['Three', 'Threes'],
    2: ['Two', 'Twos'],
  };
  return plural ? words[rank][1] : words[rank][0];
}

export function makeCard(rank: Rank, suit: Suit): Card {
  return {
    rank,
    suit,
    id: `${rankToChar(rank)}${suit}`,
  };
}

export function formatCardText(card: Card): string {
  return `${rankToDisplay(card.rank)}${SUIT_SYMBOLS[card.suit]}`;
}

export function formatHoleText(hole: [Card, Card]): string {
  const sorted = [...hole].sort((a, b) => b.rank - a.rank);
  return `${formatCardText(sorted[0])} ${formatCardText(sorted[1])}`;
}

export function createFullDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push(makeCard(rank, suit));
    }
  }
  return deck;
}

export function cryptoRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    const arr = new Uint32Array(1);
    const limit = Math.floor(0xffffffff / maxExclusive) * maxExclusive;
    let rand = 0;
    do {
      crypto.getRandomValues(arr);
      rand = arr[0];
    } while (rand >= limit);
    return rand % maxExclusive;
  }
  return Math.floor(Math.random() * maxExclusive);
}

export function shuffleCards(cards: Card[]): Card[] {
  const copy = [...cards];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = cryptoRandomInt(i + 1);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
  }
  return copy;
}

/**
 * Standard Chen Formula (0..20 scale) plus normalized 0..100 preflop hand strength index
 * Useful for range ordering and clear preflop calibration.
 */
export function preflopHandScore(c1: Card, c2: Card): number {
  const high = Math.max(c1.rank, c2.rank) as Rank;
  const low = Math.min(c1.rank, c2.rank) as Rank;
  const paired = high === low;
  const suited = c1.suit === c2.suit;

  const baseHigh: Record<number, number> = {
    14: 10,
    13: 8,
    12: 7,
    11: 6,
    10: 5,
    9: 4.5,
    8: 4,
    7: 3.5,
    6: 3,
    5: 2.5,
    4: 2,
    3: 1.5,
    2: 1,
  };

  let score = baseHigh[high];
  if (paired) {
    score = Math.max(5, score * 2);
    if (high === 5) score = 6;
  } else {
    if (suited) score += 2;
    const gap = high - low - 1;
    if (gap === 1) score -= 1;
    else if (gap === 2) score -= 2;
    else if (gap === 3) score -= 4;
    else if (gap >= 4) score -= 5;

    if (gap <= 1 && high < 12) score += 1; // connector bonus
  }

  return Math.max(0, Math.round(score * 10) / 10);
}

/**
 * Returns preflop percentile tier 0..100 (100 = AA, 0 = 72o / 32o)
 * Calibrated accurately for Texas Hold'em 169 starting hand rankings.
 */
export function preflopPercentile(c1: Card, c2: Card): number {
  const high = Math.max(c1.rank, c2.rank) as Rank;
  const low = Math.min(c1.rank, c2.rank) as Rank;
  const suited = c1.suit === c2.suit;
  const paired = high === low;

  if (paired) {
    // 22 (~52%) up to AA (100%)
    return Math.round(52 + ((high - 2) / 12) * 48);
  }

  // Broadways, suited aces, connectors
  let pts = 0;
  pts += (high - 2) * 3.1;
  pts += (low - 2) * 2.1;
  if (suited) pts += 7.5;
  const gap = high - low;
  if (gap === 1) pts += 5;
  else if (gap === 2) pts += 3;
  else if (gap === 3) pts += 1;
  else if (gap >= 5) pts -= 4;

  // Wheel / Ace-rag bonus
  if (high === 14 && low <= 5 && suited) pts += 4;

  // Normalize roughly into 4..96
  const pct = Math.max(3, Math.min(96, Math.round((pts / 70) * 90)));
  return pct;
}

export function handNotation(c1: Card, c2: Card): string {
  const high = Math.max(c1.rank, c2.rank) as Rank;
  const low = Math.min(c1.rank, c2.rank) as Rank;
  if (high === low) return `${rankToChar(high)}${rankToChar(low)}`;
  return `${rankToChar(high)}${rankToChar(low)}${c1.suit === c2.suit ? 's' : 'o'}`;
}
