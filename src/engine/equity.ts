import { Card, EquityBreakdown, PlayerStyle, SkillLevel } from '../types/poker';
import { createFullDeck, cryptoRandomInt, preflopPercentile } from './cards';
import { fastEvaluateScore } from './evaluator';

function sampleRemainingCards(deck: Card[], count: number): Card[] {
  const copy = [...deck];
  const n = copy.length;
  const picked: Card[] = [];
  for (let i = 0; i < count && i < n; i++) {
    const j = i + cryptoRandomInt(n - i);
    const tmp = copy[i];
    copy[i] = copy[j];
    copy[j] = tmp;
    picked.push(copy[i]);
  }
  return picked;
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

/**
 * Computes Hero's Win %, Tie %, Lose %, and overall Equity % against known villain hole cards.
 * - On River (5 board cards): 100% deterministic exact showdown check.
 * - On Turn (4 board cards): exact enumeration across all remaining unseen cards.
 * - On Preflop / Flop: Monte Carlo sampling.
 */
export function computeEquityBreakdownVsHands(
  heroHole: [Card, Card],
  villainHoles: Array<[Card, Card]>,
  board: Card[],
  iterations = 1500
): EquityBreakdown {
  if (villainHoles.length === 0) {
    return { winPct: 100, tiePct: 0, losePct: 0, equityPct: 100 };
  }

  const knownIds = new Set<string>([
    heroHole[0].id,
    heroHole[1].id,
    ...board.map((c) => c.id),
  ]);
  for (const vh of villainHoles) {
    knownIds.add(vh[0].id);
    knownIds.add(vh[1].id);
  }

  const remainingDeck = createFullDeck().filter((c) => !knownIds.has(c.id));
  const cardsNeeded = 5 - board.length;

  // River: 100% deterministic
  if (cardsNeeded === 0) {
    const heroScore = fastEvaluateScore([...heroHole, ...board]);
    let bestVillain = -1;
    let tiedVillains = 0;
    for (const vh of villainHoles) {
      const vs = fastEvaluateScore([...vh, ...board]);
      if (vs > bestVillain) {
        bestVillain = vs;
        tiedVillains = 1;
      } else if (vs === bestVillain) {
        tiedVillains++;
      }
    }
    if (heroScore > bestVillain) {
      return { winPct: 100, tiePct: 0, losePct: 0, equityPct: 100 };
    }
    if (heroScore === bestVillain) {
      const eq = round1((1 / (tiedVillains + 1)) * 100);
      return { winPct: 0, tiePct: 100, losePct: 0, equityPct: eq };
    }
    return { winPct: 0, tiePct: 0, losePct: 100, equityPct: 0 };
  }

  // Turn: exact enumeration of all remaining unseen cards
  if (cardsNeeded === 1) {
    let wins = 0;
    let ties = 0;
    let equitySum = 0;
    const total = remainingDeck.length;

    for (const river of remainingDeck) {
      const fullBoard = [...board, river];
      const heroScore = fastEvaluateScore([...heroHole, ...fullBoard]);
      let bestVillain = -1;
      let tiedVillains = 0;
      for (const vh of villainHoles) {
        const vs = fastEvaluateScore([...vh, ...fullBoard]);
        if (vs > bestVillain) {
          bestVillain = vs;
          tiedVillains = 1;
        } else if (vs === bestVillain) {
          tiedVillains++;
        }
      }
      if (heroScore > bestVillain) {
        wins++;
        equitySum += 1;
      } else if (heroScore === bestVillain) {
        ties++;
        equitySum += 1 / (tiedVillains + 1);
      }
    }
    const winPct = round1((wins / total) * 100);
    const tiePct = round1((ties / total) * 100);
    const losePct = round1(Math.max(0, 100 - winPct - tiePct));
    return {
      winPct,
      tiePct,
      losePct,
      equityPct: round1((equitySum / total) * 100),
    };
  }

  // Preflop or Flop: Monte Carlo
  let wins = 0;
  let ties = 0;
  let equitySum = 0;

  for (let iter = 0; iter < iterations; iter++) {
    const runout = sampleRemainingCards(remainingDeck, cardsNeeded);
    const fullBoard = [...board, ...runout];
    const heroScore = fastEvaluateScore([...heroHole, ...fullBoard]);
    let bestVillain = -1;
    let tiedVillains = 0;
    for (let v = 0; v < villainHoles.length; v++) {
      const vh = villainHoles[v];
      const vs = fastEvaluateScore([vh[0], vh[1], ...fullBoard]);
      if (vs > bestVillain) {
        bestVillain = vs;
        tiedVillains = 1;
      } else if (vs === bestVillain) {
        tiedVillains++;
      }
    }
    if (heroScore > bestVillain) {
      wins++;
      equitySum += 1;
    } else if (heroScore === bestVillain) {
      ties++;
      equitySum += 1 / (tiedVillains + 1);
    }
  }

  const winPct = round1((wins / iterations) * 100);
  const tiePct = round1((ties / iterations) * 100);
  const losePct = round1(Math.max(0, 100 - winPct - tiePct));
  return {
    winPct,
    tiePct,
    losePct,
    equityPct: round1((equitySum / iterations) * 100),
  };
}

export function computeEquityVsHands(
  heroHole: [Card, Card],
  villainHoles: Array<[Card, Card]>,
  board: Card[],
  iterations = 1500
): number {
  return computeEquityBreakdownVsHands(heroHole, villainHoles, board, iterations).equityPct;
}

export interface RangeProfile {
  style: PlayerStyle;
  skill: SkillLevel;
  tightnessFloor: number;
}

export function estimateTightnessFloor(
  style: PlayerStyle,
  facingAggression: boolean
): number {
  let base = 25;
  if (style === 'conservative') base = 52;
  else if (style === 'balanced') base = 36;
  else if (style === 'aggressive') base = 20;
  else if (style === 'calling_station') base = 10;

  if (facingAggression) base = Math.min(82, base + 18);
  return base;
}

/**
 * Computes Hero's Win %, Tie %, Lose %, and Equity % against unknown opponent ranges.
 */
export function computeEquityBreakdownVsRange(
  heroHole: [Card, Card],
  opponents: RangeProfile[],
  board: Card[],
  iterations = 1200
): EquityBreakdown {
  if (opponents.length === 0) {
    return { winPct: 100, tiePct: 0, losePct: 0, equityPct: 100 };
  }

  const knownIds = new Set<string>([
    heroHole[0].id,
    heroHole[1].id,
    ...board.map((c) => c.id),
  ]);
  const remainingDeck = createFullDeck().filter((c) => !knownIds.has(c.id));
  const cardsNeeded = 5 - board.length;

  let wins = 0;
  let ties = 0;
  let equitySum = 0;

  for (let iter = 0; iter < iterations; iter++) {
    const deck = [...remainingDeck];
    let deckLen = deck.length;

    const drawCard = (): Card => {
      const idx = cryptoRandomInt(deckLen);
      const picked = deck[idx];
      deck[idx] = deck[deckLen - 1];
      deckLen--;
      return picked;
    };

    const sampledVillains: Array<[Card, Card]> = [];
    for (let v = 0; v < opponents.length; v++) {
      const floor = opponents[v].tightnessFloor;
      let chosen: [Card, Card] | null = null;
      for (let attempt = 0; attempt < 8; attempt++) {
        if (deckLen < 2) break;
        const i1 = cryptoRandomInt(deckLen);
        let i2 = cryptoRandomInt(deckLen - 1);
        if (i2 >= i1) i2++;
        const c1 = deck[i1];
        const c2 = deck[i2];
        if (preflopPercentile(c1, c2) >= floor || attempt === 7) {
          const maxIdx = Math.max(i1, i2);
          const minIdx = Math.min(i1, i2);
          deck[maxIdx] = deck[deckLen - 1];
          deckLen--;
          deck[minIdx] = deck[deckLen - 1];
          deckLen--;
          chosen = [c1, c2];
          break;
        }
      }
      if (!chosen && deckLen >= 2) {
        chosen = [drawCard(), drawCard()];
      }
      if (chosen) sampledVillains.push(chosen);
    }

    const runout: Card[] = [];
    for (let k = 0; k < cardsNeeded && deckLen > 0; k++) {
      runout.push(drawCard());
    }
    const fullBoard = [...board, ...runout];

    const heroScore = fastEvaluateScore([heroHole[0], heroHole[1], ...fullBoard]);
    let bestVillain = -1;
    let tiedVillains = 0;

    for (let v = 0; v < sampledVillains.length; v++) {
      const vh = sampledVillains[v];
      const vs = fastEvaluateScore([vh[0], vh[1], ...fullBoard]);
      if (vs > bestVillain) {
        bestVillain = vs;
        tiedVillains = 1;
      } else if (vs === bestVillain) {
        tiedVillains++;
      }
    }

    if (heroScore > bestVillain) {
      wins++;
      equitySum += 1;
    } else if (heroScore === bestVillain) {
      ties++;
      equitySum += 1 / (tiedVillains + 1);
    }
  }

  const winPct = round1((wins / iterations) * 100);
  const tiePct = round1((ties / iterations) * 100);
  const losePct = round1(Math.max(0, 100 - winPct - tiePct));
  return {
    winPct,
    tiePct,
    losePct,
    equityPct: round1((equitySum / iterations) * 100),
  };
}

export function computeEquityVsRange(
  heroHole: [Card, Card],
  opponents: RangeProfile[],
  board: Card[],
  iterations = 1200
): number {
  return computeEquityBreakdownVsRange(heroHole, opponents, board, iterations).equityPct;
}
