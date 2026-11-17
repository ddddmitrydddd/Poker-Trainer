import { Card, PlayerState, Street } from '../types/poker';
import { cryptoRandomInt, preflopPercentile } from './cards';
import { analyzeHandAndDraws } from './evaluator';

export interface BotDecision {
  type: 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'all_in';
  amount?: number; // target total street bet for bet/raise, or ignored for call/fold/check/all_in
}

interface DecisionContext {
  player: PlayerState;
  street: Street;
  board: Card[];
  pot: number;
  currentHighBet: number;
  minRaiseDelta: number;
  bigBlind: number;
  activeOpponents: number;
  facingRaiseCount: number; // >0 if someone raised preflop or bet/raised postflop
  canReopenBetting: boolean;
}

function randFloat(): number {
  return cryptoRandomInt(10000) / 10000;
}

function roundToChipUnit(amount: number, bigBlind: number): number {
  const unit = bigBlind >= 1000 ? 100 : 25;
  return Math.max(unit, Math.round(amount / unit) * unit);
}

/**
 * Calibrated No-Limit Hold'em AI using only legal observable information (own hole cards,
 * board, pot, stacks, positions, and action history). Never peeks at opponent cards or future runout.
 */
export function chooseBotAction(ctx: DecisionContext): BotDecision {
  const {
    player,
    street,
    board,
    pot,
    currentHighBet,
    minRaiseDelta,
    bigBlind,
    facingRaiseCount,
    canReopenBetting,
  } = ctx;

  const hole = player.holeCards!;
  const toCall = Math.max(0, currentHighBet - player.currentBet);
  const stack = player.stack;
  const effectiveBB = stack / bigBlind;

  // Compute legal raise target bounds
  const minRaiseTarget = currentHighBet + Math.max(bigBlind, minRaiseDelta);
  const maxTotalBet = player.currentBet + stack;

  const clampBetTarget = (desiredTotal: number): BotDecision => {
    if (desiredTotal >= maxTotalBet * 0.88 || maxTotalBet <= minRaiseTarget) {
      return { type: 'all_in' };
    }
    const clamped = Math.min(maxTotalBet, Math.max(minRaiseTarget, roundToChipUnit(desiredTotal, bigBlind)));
    if (clamped >= maxTotalBet) return { type: 'all_in' };
    return {
      type: currentHighBet === 0 ? 'bet' : 'raise',
      amount: clamped,
    };
  };

  // Style & skill modifiers
  const style = player.style;
  const skill = player.skill;

  const styleTightness =
    style === 'conservative'
      ? 14
      : style === 'balanced'
        ? 0
        : style === 'aggressive'
          ? -12
          : -22; // calling station plays very wide

  const aggressionFactor =
    style === 'aggressive'
      ? 1.38
      : style === 'balanced'
        ? 1.05
        : style === 'conservative'
          ? 0.65
          : 0.35; // calling station rarely raises/bluffs

  const skillNoise =
    skill === 'beginner'
      ? (randFloat() - 0.5) * 26
      : skill === 'amateur'
        ? (randFloat() - 0.5) * 14
        : skill === 'regular'
          ? (randFloat() - 0.5) * 6
          : (randFloat() - 0.5) * 3;

  // ======================== PREFLOP ========================
  if (street === 'preflop') {
    const pct = preflopPercentile(hole[0], hole[1]);
    const pos = player.positionLabel;
    const posBonus =
      pos === 'BTN' || pos === 'BTN/SB'
        ? 12
        : pos === 'CO'
          ? 8
          : pos === 'HJ' || pos === 'MP'
            ? 3
            : pos === 'SB'
              ? 4
              : pos === 'BB'
                ? 7
                : -4; // UTG tight

    const effectiveScore = pct + posBonus - styleTightness + skillNoise;

    // Short stack push/fold awareness for Regular & Pro (< 13 BB)
    if ((skill === 'regular' || skill === 'pro') && effectiveBB <= 13) {
      const pushThreshold = effectiveBB <= 7 ? 56 : 68;
      if (effectiveScore >= pushThreshold && canReopenBetting) {
        return { type: 'all_in' };
      }
      if (toCall === 0) return { type: 'check' };
      const potOddsNeeded = toCall / (pot + toCall);
      if (effectiveScore >= 72 || (potOddsNeeded < 0.28 && effectiveScore >= 58)) {
        return toCall >= stack ? { type: 'all_in' } : { type: 'call' };
      }
      return { type: 'fold' };
    }

    // Unopened pot (only blinds posted) or limped pot
    if (currentHighBet <= bigBlind) {
      const openRaiseThreshold =
        style === 'conservative'
          ? 72
          : style === 'balanced'
            ? 58
            : style === 'aggressive'
              ? 45
              : 74;

      if (effectiveScore >= openRaiseThreshold && canReopenBetting) {
        const sizeMult =
          skill === 'beginner'
            ? 3.5 + Math.floor(randFloat() * 2)
            : 2.3 + (pos === 'SB' ? 0.7 : 0);
        const openSize = bigBlind * sizeMult + (pot - bigBlind * 1.5) * 0.5;
        return clampBetTarget(openSize);
      }

      // Limp or check
      if (toCall === 0) return { type: 'check' };

      const callThreshold =
        style === 'calling_station'
          ? 24
          : style === 'conservative'
            ? 64
            : skill === 'beginner'
              ? 36
              : 48;

      if (effectiveScore >= callThreshold || (pos === 'BB' && toCall <= bigBlind)) {
        return toCall >= stack ? { type: 'all_in' } : { type: 'call' };
      }
      return { type: 'fold' };
    }

    // Facing a raise preflop
    const raisePressure = Math.min(24, (toCall / bigBlind) * 2.5 + facingRaiseCount * 5);
    const threeBetThreshold =
      style === 'aggressive'
        ? 76
        : style === 'balanced'
          ? 83
          : style === 'conservative'
            ? 90
            : 93;

    if (
      effectiveScore >= threeBetThreshold &&
      canReopenBetting &&
      randFloat() < 0.85 * Math.min(1.15, aggressionFactor)
    ) {
      const threeBetTarget = currentHighBet * 3.0;
      return clampBetTarget(threeBetTarget);
    }

    const potOdds = toCall / (pot + toCall);
    const defendThreshold =
      (style === 'calling_station' ? 34 : style === 'conservative' ? 68 : 54) +
      raisePressure * (skill === 'beginner' ? 0.45 : 0.85) -
      (potOdds < 0.25 ? 8 : 0);

    if (effectiveScore >= defendThreshold) {
      return toCall >= stack ? { type: 'all_in' } : { type: 'call' };
    }

    return toCall === 0 ? { type: 'check' } : { type: 'fold' };
  }

  // ======================== POSTFLOP (FLOP / TURN / RIVER) ========================
  const { relativeStrength, draws } = analyzeHandAndDraws(hole, board);
  const spr = stack / Math.max(bigBlind, pot);

  // Convert outs to equity approximation for postflop decisions
  const drawBonus =
    street === 'river'
      ? 0
      : Math.min(0.28, (draws.totalCleanOuts * (street === 'flop' ? 0.036 : 0.021)));

  // Beginners overvalue one-pair hands; Pros weigh kicker/board texture accurately
  const beginnerPairBias = skill === 'beginner' && relativeStrength >= 0.3 && relativeStrength < 0.6 ? 0.12 : 0;
  const handPower = Math.min(
    0.99,
    relativeStrength + drawBonus + beginnerPairBias + skillNoise * 0.005
  );

  // When no bet is facing (can check or bet)
  if (toCall === 0) {
    const valueBetThreshold =
      style === 'conservative' ? 0.56 : style === 'aggressive' ? 0.43 : 0.48;

    // Value bet with strong hands
    if (handPower >= valueBetThreshold && canReopenBetting) {
      const betPct =
        handPower >= 0.75
          ? 0.68
          : skill === 'beginner'
            ? 0.5 + randFloat() * 0.5
            : 0.45 + randFloat() * 0.25;
      return clampBetTarget(pot * betPct);
    }

    // Semi-bluff with strong draws (Flop/Turn) or polarized river bluff (Pro/Reg Aggressive)
    const canSemiBluff = street !== 'river' && draws.totalCleanOuts >= 8;
    const bluffChance =
      (canSemiBluff ? 0.52 : street === 'river' && handPower < 0.22 ? 0.18 : 0.08) *
      aggressionFactor *
      (skill === 'pro' ? 1.15 : skill === 'beginner' ? 0.45 : 0.85);

    if (canReopenBetting && randFloat() < bluffChance) {
      const bluffPct = street === 'river' ? 0.66 : 0.45;
      return clampBetTarget(pot * bluffPct);
    }

    return { type: 'check' };
  }

  // Facing a bet or raise postflop
  const potOdds = toCall / (pot + toCall);
  const stackRatioToCall = toCall / Math.max(1, stack);

  // Raise for value or semi-bluff
  const raiseValueThreshold =
    style === 'aggressive' ? 0.68 : style === 'conservative' ? 0.78 : 0.72;
  if (
    canReopenBetting &&
    (handPower >= raiseValueThreshold ||
      (street !== 'river' &&
        draws.totalCleanOuts >= 11 &&
        aggressionFactor >= 1.0 &&
        randFloat() < 0.42))
  ) {
    if (spr <= 1.8 || currentHighBet * 2.6 >= maxTotalBet * 0.8) {
      return { type: 'all_in' };
    }
    return clampBetTarget(currentHighBet * 2.5 + pot * 0.25);
  }

  // Calling math: compare handPower + draw equity against pot odds + bet sizing pressure
  let requiredStrength = potOdds * 1.15 + 0.14;
  if (style === 'calling_station') requiredStrength -= 0.16;
  else if (style === 'conservative') requiredStrength += 0.07;

  if (skill === 'beginner') requiredStrength -= 0.06; // beginners call too light with weak pairs
  if (stackRatioToCall > 0.65 && handPower < 0.58 && style !== 'calling_station') {
    requiredStrength += 0.12; // tournament life preservation
  }

  if (handPower >= requiredStrength || (drawBonus >= potOdds && street !== 'river')) {
    return toCall >= stack ? { type: 'all_in' } : { type: 'call' };
  }

  return { type: 'fold' };
}
