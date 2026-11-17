import { Card, DrawSummary, Rank, Suit } from '../types/poker';
import { createFullDeck, rankToWord, SUIT_NAMES } from './cards';

export interface EvaluatedHand {
  category: number; // 0 High Card .. 8 Straight Flush
  score: number; // Strictly comparable integer
  bestFive: Card[];
  name: string; // e.g., "Two Pair"
  detailedName: string; // e.g., "Two Pair, Aces & Kings"
}

const CATEGORY_NAMES = [
  'High Card',
  'One Pair',
  'Two Pair',
  'Three of a Kind',
  'Straight',
  'Flush',
  'Full House',
  'Four of a Kind',
  'Straight Flush',
];

function encodeScore(category: number, tiebreakers: number[]): number {
  let score = category;
  for (let i = 0; i < 5; i++) {
    score = score * 15 + (tiebreakers[i] ?? 0);
  }
  return score;
}

/**
 * Exact 5-card Texas Hold'em hand evaluator.
 */
export function evaluate5Cards(cards: Card[]): EvaluatedHand {
  // Sort descending by rank
  const sorted = [...cards].sort((a, b) => b.rank - a.rank);
  const ranks = sorted.map((c) => c.rank);
  const isFlush =
    sorted[0].suit === sorted[1].suit &&
    sorted[1].suit === sorted[2].suit &&
    sorted[2].suit === sorted[3].suit &&
    sorted[3].suit === sorted[4].suit;

  // Count rank frequencies
  const freqMap = new Map<number, number>();
  for (const r of ranks) {
    freqMap.set(r, (freqMap.get(r) ?? 0) + 1);
  }

  // Group entries sorted by count desc, then rank desc
  const groups = Array.from(freqMap.entries()).sort((a, b) => {
    if (b[1] !== a[1]) return b[1] - a[1];
    return b[0] - a[0];
  });

  // Check Straight (only possible if 5 distinct ranks)
  let straightHigh = 0;
  if (groups.length === 5) {
    if (ranks[0] - ranks[4] === 4) {
      straightHigh = ranks[0];
    } else if (
      ranks[0] === 14 &&
      ranks[1] === 5 &&
      ranks[2] === 4 &&
      ranks[3] === 3 &&
      ranks[4] === 2
    ) {
      straightHigh = 5; // A-2-3-4-5 wheel
    }
  }

  if (isFlush && straightHigh > 0) {
    const isRoyal = straightHigh === 14;
    return {
      category: 8,
      score: encodeScore(8, [straightHigh]),
      bestFive: sorted,
      name: isRoyal ? 'Royal Flush' : 'Straight Flush',
      detailedName: isRoyal
        ? `Royal Flush (${SUIT_NAMES[sorted[0].suit]})`
        : `Straight Flush, ${rankToWord(straightHigh as Rank)} High`,
    };
  }

  if (groups[0][1] === 4) {
    const quad = groups[0][0] as Rank;
    const kicker = groups[1][0] as Rank;
    return {
      category: 7,
      score: encodeScore(7, [quad, kicker]),
      bestFive: sorted,
      name: 'Four of a Kind',
      detailedName: `Four of a Kind, ${rankToWord(quad, true)}`,
    };
  }

  if (groups[0][1] === 3 && groups[1][1] === 2) {
    const trips = groups[0][0] as Rank;
    const pair = groups[1][0] as Rank;
    return {
      category: 6,
      score: encodeScore(6, [trips, pair]),
      bestFive: sorted,
      name: 'Full House',
      detailedName: `Full House, ${rankToWord(trips, true)} full of ${rankToWord(pair, true)}`,
    };
  }

  if (isFlush) {
    return {
      category: 5,
      score: encodeScore(5, ranks),
      bestFive: sorted,
      name: 'Flush',
      detailedName: `Flush, ${rankToWord(ranks[0] as Rank)} High`,
    };
  }

  if (straightHigh > 0) {
    return {
      category: 4,
      score: encodeScore(4, [straightHigh]),
      bestFive: sorted,
      name: 'Straight',
      detailedName: `Straight, ${rankToWord(straightHigh as Rank)} High`,
    };
  }

  if (groups[0][1] === 3) {
    const trips = groups[0][0] as Rank;
    const k1 = groups[1][0];
    const k2 = groups[2][0];
    return {
      category: 3,
      score: encodeScore(3, [trips, k1, k2]),
      bestFive: sorted,
      name: 'Three of a Kind',
      detailedName: `Three of a Kind, ${rankToWord(trips, true)}`,
    };
  }

  if (groups[0][1] === 2 && groups[1][1] === 2) {
    const highPair = groups[0][0] as Rank;
    const lowPair = groups[1][0] as Rank;
    const kicker = groups[2][0];
    return {
      category: 2,
      score: encodeScore(2, [highPair, lowPair, kicker]),
      bestFive: sorted,
      name: 'Two Pair',
      detailedName: `Two Pair, ${rankToWord(highPair, true)} & ${rankToWord(lowPair, true)}`,
    };
  }

  if (groups[0][1] === 2) {
    const pair = groups[0][0] as Rank;
    const k1 = groups[1][0];
    const k2 = groups[2][0];
    const k3 = groups[3][0];
    return {
      category: 1,
      score: encodeScore(1, [pair, k1, k2, k3]),
      bestFive: sorted,
      name: 'One Pair',
      detailedName: `Pair of ${rankToWord(pair, true)}`,
    };
  }

  return {
    category: 0,
    score: encodeScore(0, ranks),
    bestFive: sorted,
    name: CATEGORY_NAMES[0],
    detailedName: `${rankToWord(ranks[0] as Rank)} High`,
  };
}

/**
 * Fast 7-card (or 5/6-card) exact evaluator returning integer score only for Monte Carlo loops.
 * Zero object allocation for tie-breaking speed!
 */
export function fastEvaluateScore(cards: Card[]): number {
  const n = cards.length;
  if (n === 5) return evaluate5Cards(cards).score;

  // Check flush directly across all 5..7 cards
  let sCount = 0;
  let hCount = 0;
  let dCount = 0;
  let cCount = 0;
  const rankCounts = new Int32Array(15);
  let rankMask = 0;

  for (let i = 0; i < n; i++) {
    const c = cards[i];
    rankCounts[c.rank]++;
    rankMask |= 1 << c.rank;
    if (c.suit === 's') sCount++;
    else if (c.suit === 'h') hCount++;
    else if (c.suit === 'd') dCount++;
    else cCount++;
  }

  const flushSuit: Suit | null =
    sCount >= 5 ? 's' : hCount >= 5 ? 'h' : dCount >= 5 ? 'd' : cCount >= 5 ? 'c' : null;

  if (flushSuit !== null) {
    let flushMask = 0;
    const flushRanks: number[] = [];
    for (let i = 0; i < n; i++) {
      if (cards[i].suit === flushSuit) {
        flushMask |= 1 << cards[i].rank;
        flushRanks.push(cards[i].rank);
      }
    }
    const sfHigh = findStraightHighFromMask(flushMask);
    if (sfHigh > 0) {
      return encodeScore(8, [sfHigh]);
    }
    flushRanks.sort((a, b) => b - a);
    // Still need to check quads or full house below before returning flush!
    const qOrFh = checkQuadsOrFullHouse(rankCounts);
    if (qOrFh > 0) return qOrFh;
    return encodeScore(5, flushRanks.slice(0, 5));
  }

  const qOrFh = checkQuadsOrFullHouse(rankCounts);
  if (qOrFh > 0) return qOrFh;

  const stHigh = findStraightHighFromMask(rankMask);
  if (stHigh > 0) {
    return encodeScore(4, [stHigh]);
  }

  // Trips, Two Pair, One Pair, High Card
  let trip1 = 0;
  let pair1 = 0;
  let pair2 = 0;
  const singles: number[] = [];

  for (let r = 14; r >= 2; r--) {
    const cnt = rankCounts[r];
    if (cnt === 3) {
      if (trip1 === 0) trip1 = r;
      else if (pair1 === 0) pair1 = r;
    } else if (cnt === 2) {
      if (pair1 === 0) pair1 = r;
      else if (pair2 === 0) pair2 = r;
      else singles.push(r);
    } else if (cnt === 1) {
      singles.push(r);
    }
  }

  if (trip1 > 0) {
    return encodeScore(3, [trip1, singles[0] ?? 0, singles[1] ?? 0]);
  }
  if (pair1 > 0 && pair2 > 0) {
    const kicker = Math.max(singles[0] ?? 0, 0);
    return encodeScore(2, [pair1, pair2, kicker]);
  }
  if (pair1 > 0) {
    return encodeScore(1, [pair1, singles[0] ?? 0, singles[1] ?? 0, singles[2] ?? 0]);
  }
  return encodeScore(0, singles.slice(0, 5));
}

function findStraightHighFromMask(mask: number): number {
  for (let high = 14; high >= 6; high--) {
    const needed =
      (1 << high) |
      (1 << (high - 1)) |
      (1 << (high - 2)) |
      (1 << (high - 3)) |
      (1 << (high - 4));
    if ((mask & needed) === needed) return high;
  }
  // Wheel A-2-3-4-5
  const wheel = (1 << 14) | (1 << 5) | (1 << 4) | (1 << 3) | (1 << 2);
  if ((mask & wheel) === wheel) return 5;
  return 0;
}

function checkQuadsOrFullHouse(rankCounts: Int32Array): number {
  let quad = 0;
  let trip1 = 0;
  let trip2 = 0;
  let pair1 = 0;

  for (let r = 14; r >= 2; r--) {
    const cnt = rankCounts[r];
    if (cnt === 4) {
      quad = r;
    } else if (cnt === 3) {
      if (trip1 === 0) trip1 = r;
      else if (trip2 === 0) trip2 = r;
    } else if (cnt === 2) {
      if (pair1 === 0) pair1 = r;
    }
  }

  if (quad > 0) {
    let kicker = 0;
    for (let r = 14; r >= 2; r--) {
      if (r !== quad && rankCounts[r] > 0) {
        kicker = r;
        break;
      }
    }
    return encodeScore(7, [quad, kicker]);
  }

  if (trip1 > 0 && (trip2 > 0 || pair1 > 0)) {
    const fhPair = Math.max(trip2, pair1);
    return encodeScore(6, [trip1, fhPair]);
  }

  return 0;
}

/**
 * Full 7-card evaluator returning the exact best 5-card hand + human-readable names.
 */
export function evaluateBestHand(holeCards: [Card, Card], board: Card[]): EvaluatedHand {
  const all = [...holeCards, ...board];
  if (all.length < 5) {
    // Preflop fallback description
    const sorted = [...holeCards].sort((a, b) => b.rank - a.rank);
    if (sorted[0].rank === sorted[1].rank) {
      return {
        category: 1,
        score: encodeScore(1, [sorted[0].rank]),
        bestFive: sorted,
        name: 'Pocket Pair',
        detailedName: `Pocket ${rankToWord(sorted[0].rank, true)}`,
      };
    }
    return {
      category: 0,
      score: encodeScore(0, [sorted[0].rank, sorted[1].rank]),
      bestFive: sorted,
      name: 'High Card',
      detailedName: `${rankToWord(sorted[0].rank)}-${rankToWord(sorted[1].rank)} ${
        sorted[0].suit === sorted[1].suit ? 'Suited' : 'Offsuit'
      }`,
    };
  }

  if (all.length === 5) return evaluate5Cards(all);

  let best: EvaluatedHand | null = null;
  const n = all.length;
  for (let a = 0; a < n - 4; a++) {
    for (let b = a + 1; b < n - 3; b++) {
      for (let c = b + 1; c < n - 2; c++) {
        for (let d = c + 1; d < n - 1; d++) {
          for (let e = d + 1; e < n; e++) {
            const candidate = evaluate5Cards([all[a], all[b], all[c], all[d], all[e]]);
            if (!best || candidate.score > best.score) {
              best = candidate;
            }
          }
        }
      }
    }
  }
  return best!;
}

/**
 * Contextualizes Hero's made hand relative to the board (Top Pair, Set, Overpair, etc.)
 * and calculates exact clean draws from unseen cards in the deck — zero guesswork!
 */
export function analyzeHandAndDraws(
  hole: [Card, Card],
  board: Card[]
): { madeHandLabel: string; relativeStrength: number; draws: DrawSummary } {
  if (board.length === 0) {
    const evalPre = evaluateBestHand(hole, []);
    return {
      madeHandLabel: evalPre.detailedName,
      relativeStrength: hole[0].rank === hole[1].rank ? 0.65 + (hole[0].rank / 14) * 0.3 : 0.35,
      draws: {
        flushOuts: 0,
        straightOuts: 0,
        pairOrSetOuts: 0,
        totalCleanOuts: 0,
        ruleOf4And2Pct: 0,
        descriptions: [],
      },
    };
  }

  const evaluated = evaluateBestHand(hole, board);
  const boardRanks = [...board].map((c) => c.rank).sort((a, b) => b - a);
  const highestBoardRank = boardRanks[0];
  const holeRanks = [hole[0].rank, hole[1].rank].sort((a, b) => b - a);
  const isPocketPair = hole[0].rank === hole[1].rank;

  let madeHandLabel = evaluated.detailedName;
  let relativeStrength = 0.2;

  if (evaluated.category >= 4) {
    relativeStrength = Math.min(0.99, 0.78 + (evaluated.category - 4) * 0.05);
  } else if (evaluated.category === 3) {
    // Set vs Trips
    const boardCounts = new Map<number, number>();
    board.forEach((c) => boardCounts.set(c.rank, (boardCounts.get(c.rank) ?? 0) + 1));
    if (isPocketPair && !boardCounts.has(hole[0].rank)) {
      madeHandLabel = `Set of ${rankToWord(hole[0].rank, true)}`;
      relativeStrength = 0.78;
    } else if (
      (boardCounts.get(hole[0].rank) ?? 0) === 2 ||
      (boardCounts.get(hole[1].rank) ?? 0) === 2
    ) {
      madeHandLabel = `Trips (${evaluated.detailedName})`;
      relativeStrength = 0.72;
    } else {
      relativeStrength = 0.66;
    }
  } else if (evaluated.category === 2) {
    // Two Pair
    const pairHitHole =
      boardRanks.includes(hole[0].rank) && boardRanks.includes(hole[1].rank) && !isPocketPair;
    if (pairHitHole) {
      relativeStrength = holeRanks[0] === highestBoardRank ? 0.68 : 0.62;
    } else {
      relativeStrength = 0.56;
    }
  } else if (evaluated.category === 1) {
    if (isPocketPair) {
      if (hole[0].rank > highestBoardRank) {
        madeHandLabel = `Overpair (${rankToWord(hole[0].rank, true)})`;
        relativeStrength = 0.62;
      } else {
        const belowCount = boardRanks.filter((r) => r > hole[0].rank).length;
        madeHandLabel =
          belowCount === 1
            ? `Second Pair (${rankToWord(hole[0].rank, true)})`
            : `Underpair (${rankToWord(hole[0].rank, true)})`;
        relativeStrength = belowCount === 1 ? 0.44 : 0.34;
      }
    } else {
      const hitRank = boardRanks.includes(hole[0].rank)
        ? hole[0].rank
        : boardRanks.includes(hole[1].rank)
          ? hole[1].rank
          : 0;
      if (hitRank === 0) {
        madeHandLabel = `Board Pair (${evaluated.detailedName})`;
        relativeStrength = 0.22;
      } else if (hitRank === highestBoardRank) {
        const kicker = hitRank === hole[0].rank ? hole[1].rank : hole[0].rank;
        madeHandLabel = `Top Pair (${rankToWord(hitRank, true)}), ${rankToWord(kicker as Rank)} Kicker`;
        relativeStrength = kicker >= 12 ? 0.58 : 0.5;
      } else {
        const higherBoardCards = boardRanks.filter((r) => r > hitRank).length;
        madeHandLabel =
          higherBoardCards === 1
            ? `Middle Pair (${rankToWord(hitRank, true)})`
            : `Bottom Pair (${rankToWord(hitRank, true)})`;
        relativeStrength = higherBoardCards === 1 ? 0.38 : 0.3;
      }
    }
  } else {
    relativeStrength = holeRanks[0] === 14 ? 0.22 : 0.14;
  }

  // Exact draw enumeration using unseen deck cards (only on Flop or Turn!)
  const draws: DrawSummary = {
    flushOuts: 0,
    straightOuts: 0,
    pairOrSetOuts: 0,
    totalCleanOuts: 0,
    ruleOf4And2Pct: 0,
    descriptions: [],
  };

  if (board.length === 3 || board.length === 4) {
    const usedIds = new Set([...hole, ...board].map((c) => c.id));
    const unseen = createFullDeck().filter((c) => !usedIds.has(c.id));
    const baseCategory = evaluated.category;

    const flushOutIds = new Set<string>();
    const straightOutIds = new Set<string>();
    const pairToTripsOrSetIds = new Set<string>();

    for (const nextCard of unseen) {
      const nextEval = evaluateBestHand(hole, [...board, nextCard]);
      if (baseCategory < 5 && (nextEval.category === 5 || nextEval.category === 8)) {
        flushOutIds.add(nextCard.id);
      } else if (baseCategory < 4 && nextEval.category === 4) {
        straightOutIds.add(nextCard.id);
      } else if (baseCategory <= 1 && nextEval.category >= 2) {
        // Check if nextCard improves Hero's hole card to two pair/trips/set (not just board pairing)
        if (nextCard.rank === hole[0].rank || nextCard.rank === hole[1].rank) {
          pairToTripsOrSetIds.add(nextCard.id);
        }
      }
    }

    // Also count overcard outs if Hero has High Card (category 0)
    let overcardOuts = 0;
    if (baseCategory === 0) {
      const overcards = hole.filter((h) => h.rank > highestBoardRank);
      if (overcards.length > 0) {
        for (const nextCard of unseen) {
          if (overcards.some((oc) => oc.rank === nextCard.rank)) {
            if (!flushOutIds.has(nextCard.id) && !straightOutIds.has(nextCard.id)) {
              overcardOuts++;
            }
          }
        }
      }
    }

    draws.flushOuts = flushOutIds.size;
    draws.straightOuts = straightOutIds.size;
    draws.pairOrSetOuts = pairToTripsOrSetIds.size + overcardOuts;

    const cleanUnion = new Set([
      ...flushOutIds,
      ...straightOutIds,
      ...(baseCategory >= 1 ? pairToTripsOrSetIds : []),
    ]);
    // For high-card overcards, include them in total clean outs if Hero has no made pair yet
    if (baseCategory === 0 && overcardOuts > 0) {
      const overcards = hole.filter((h) => h.rank > highestBoardRank);
      for (const nextCard of unseen) {
        if (overcards.some((oc) => oc.rank === nextCard.rank)) {
          cleanUnion.add(nextCard.id);
        }
      }
    }

    draws.totalCleanOuts = cleanUnion.size;
    const unseenCount = unseen.length;
    if (board.length === 3) {
      // Exact probability of hitting at least one out across 2 remaining cards (Turn or River)
      const missBoth =
        ((unseenCount - draws.totalCleanOuts) / unseenCount) *
        ((unseenCount - 1 - draws.totalCleanOuts) / (unseenCount - 1));
      draws.ruleOf4And2Pct = Math.round((1 - missBoth) * 1000) / 10;
    } else {
      // Exact probability on Turn -> River
      draws.ruleOf4And2Pct = Math.round((draws.totalCleanOuts / unseenCount) * 1000) / 10;
    }

    if (draws.flushOuts >= 9) {
      // Check if nut flush draw
      const suitCounts = new Map<Suit, number>();
      [...hole, ...board].forEach((c) => suitCounts.set(c.suit, (suitCounts.get(c.suit) ?? 0) + 1));
      const drawSuit = Array.from(suitCounts.entries()).find(([, cnt]) => cnt === 4)?.[0];
      const hasAce = drawSuit ? hole.some((c) => c.suit === drawSuit && c.rank === 14) : false;
      draws.descriptions.push(
        `${hasAce ? 'Nut Flush Draw' : 'Flush Draw'} (${draws.flushOuts} outs)`
      );
    }
    if (draws.straightOuts >= 8) {
      draws.descriptions.push(`Open-Ended Straight Draw (${draws.straightOuts} outs)`);
    } else if (draws.straightOuts >= 4) {
      draws.descriptions.push(`Gutshot Straight Draw (${draws.straightOuts} outs)`);
    }
    if (baseCategory === 0 && overcardOuts > 0) {
      draws.descriptions.push(`Overcards (${overcardOuts} outs to Top Pair)`);
    } else if (baseCategory === 1 && pairToTripsOrSetIds.size > 0) {
      draws.descriptions.push(
        `Two Pair / Trips Outs (${pairToTripsOrSetIds.size} outs)`
      );
    }
  }

  return {
    madeHandLabel,
    relativeStrength,
    draws,
  };
}
