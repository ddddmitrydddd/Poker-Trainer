import {
  ActionEvaluation,
  BlindLevel,
  Card,
  EquityBreakdown,
  EquityPoint,
  EvOption,
  HandAction,
  HandAnalysisResult,
  KeyMoment,
  MoveClassification,
  NextCardImpact,
  PlayerStyle,
  PlayStepAnalysis,
  SkillLevel,
} from '../types/poker';
import { formatChips } from './tournament';
import { createFullDeck, formatCardText, formatHoleText, preflopPercentile } from './cards';
import {
  computeEquityBreakdownVsHands,
  computeEquityBreakdownVsRange,
  estimateTightnessFloor,
  RangeProfile,
} from './equity';
import { analyzeHandAndDraws, evaluateBestHand } from './evaluator';

interface PlayerProfileLite {
  id: string;
  name: string;
  skill: SkillLevel;
  style: PlayerStyle;
  holeCards: [Card, Card];
}

function classifyMove(
  chosenOption: EvOption,
  bestOption: EvOption,
  secondBestEvBB: number
): MoveClassification {
  const evLossBB = Math.max(0, bestOption.evBB - chosenOption.evBB);

  if (evLossBB <= 0.15) {
    if (
      (chosenOption.actionType === 'bet' ||
        chosenOption.actionType === 'raise' ||
        chosenOption.actionType === 'all_in') &&
      chosenOption.evBB - secondBestEvBB >= 0.75
    ) {
      return 'brilliant';
    }
    if (chosenOption.evBB - secondBestEvBB >= 0.5) {
      return 'great';
    }
    return 'best';
  }

  if (evLossBB <= 0.3) return 'best';
  if (evLossBB <= 0.85) return 'good';
  if (evLossBB <= 1.9) return 'inaccuracy';
  if (evLossBB <= 4.2) return 'mistake';
  return 'blunder';
}

function estimateFoldEquity(
  betOverPot: number,
  activeOpponents: number,
  dominantStyle: PlayerStyle,
  isPreflop: boolean
): number {
  const rawPressure = betOverPot / (1 + betOverPot);
  let styleMod = 1.0;
  if (dominantStyle === 'conservative') styleMod = 1.28;
  else if (dominantStyle === 'calling_station') styleMod = 0.45;
  else if (dominantStyle === 'aggressive') styleMod = 0.88;

  const multiwayDecay = Math.pow(0.68, Math.max(0, activeOpponents - 1));
  const streetFactor = isPreflop ? 0.85 : 1.0;
  return Math.max(0.04, Math.min(0.75, rawPressure * 0.72 * styleMod * multiwayDecay * streetFactor));
}

function adjustEquityWhenCalled(rawEq: number, betOverPot: number, isNutted: boolean): number {
  if (isNutted || rawEq >= 0.78) {
    return Math.max(0.55, rawEq * 0.96);
  }
  const tighteningPenalty = Math.min(0.22, 0.03 + betOverPot * 0.08);
  return Math.max(0.06, rawEq - tighteningPenalty);
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/**
 * Computes exact Next-Card Impact from unseen cards in the deck on Flop or Turn.
 * Zero guesswork: scans all remaining 44-47 cards directly.
 */
function computeNextCardImpact(
  heroHole: [Card, Card],
  board: Card[]
): NextCardImpact | null {
  if (board.length !== 3 && board.length !== 4) return null;

  const usedIds = new Set([...heroHole, ...board].map((c) => c.id));
  const unseen = createFullDeck().filter((c) => !usedIds.has(c.id));
  const currentEval = evaluateBestHand(heroHole, board);
  const currentDraws = analyzeHandAndDraws(heroHole, board).draws;

  const helpfulCards: Card[] = [];
  const boardHigh = Math.max(...board.map((c) => c.rank));

  for (const card of unseen) {
    const nextEval = evaluateBestHand(heroHole, [...board, card]);
    // Meaningful improvement: upgrades hand category OR pairs Hero's hole card above board top card
    const upgradedCategory = nextEval.category > currentEval.category;
    const hitTopPair =
      currentEval.category === 0 &&
      (card.rank === heroHole[0].rank || card.rank === heroHole[1].rank) &&
      card.rank >= boardHigh;
    const hitStrongDrawUpgrade =
      board.length === 3 &&
      currentDraws.totalCleanOuts === 0 &&
      analyzeHandAndDraws(heroHole, [...board, card]).draws.totalCleanOuts >= 8;

    if (upgradedCategory || hitTopPair || hitStrongDrawUpgrade) {
      helpfulCards.push(card);
    }
  }

  return {
    improvingCardsCount: helpfulCards.length,
    totalUnseenCards: unseen.length,
    improvingPct: round1((helpfulCards.length / unseen.length) * 100),
    topHelpfulRanks: helpfulCards.slice(0, 8).map((c) => formatCardText(c)),
  };
}

/**
 * Evaluates a candidate Bet or Raise sizing in exact chip/BB EV.
 */
function buildBetOrRaiseOption(params: {
  label: string;
  shortLabel: string;
  actionType: 'bet' | 'raise' | 'all_in';
  addedChips: number;
  targetStreetBet: number;
  toCall: number;
  pot: number;
  bb: number;
  eq: number;
  activeOppCount: number;
  dominantStyle: PlayerStyle;
  isPreflop: boolean;
  isNutted: boolean;
  isChosen: boolean;
}): EvOption {
  const {
    label,
    shortLabel,
    actionType,
    addedChips,
    targetStreetBet,
    toCall,
    pot,
    bb,
    eq,
    activeOppCount,
    dominantStyle,
    isPreflop,
    isNutted,
    isChosen,
  } = params;

  const extraOverCall = Math.max(0, addedChips - toCall);
  const effectivePot = Math.max(1, pot + toCall);
  const pressureRatio = (toCall === 0 ? addedChips : extraOverCall) / effectivePot;

  const foldEq = estimateFoldEquity(pressureRatio, activeOppCount, dominantStyle, isPreflop);
  const eqCalled = adjustEquityWhenCalled(eq, pressureRatio, isNutted);

  // If opponent folds, Hero wins pot (which already includes any prior bet).
  // If opponent calls, opponent puts in extraOverCall (or addedChips if toCall === 0)
  const oppCallAdditional = toCall === 0 ? addedChips : extraOverCall;
  const totalPotWhenCalled = pot + addedChips + oppCallAdditional;
  const evChips =
    foldEq * pot + (1 - foldEq) * (eqCalled * totalPotWhenCalled - addedChips);

  // Pure bluff break-even %: Risk / (Risk + Pot)
  const breakEvenPct = round1((addedChips / (addedChips + pot)) * 100);

  return {
    label,
    shortLabel,
    actionType,
    sizingChips: addedChips,
    targetStreetBet,
    foldEquityPct: round1(foldEq * 100),
    equityWhenCalledPct: round1(eqCalled * 100),
    breakEvenPct,
    evChips: Math.round(evChips),
    evBB: round2(evChips / bb),
    evDiffFromBestBB: 0,
    isChosen,
    isBest: false,
  };
}

/**
 * Deterministic, zero-hallucination Chess.com-style play-by-play analyzer.
 */
export function analyzeCompletedHand(
  handNumber: number,
  blindLevel: BlindLevel,
  heroId: string,
  heroHole: [Card, Card],
  playersMap: Map<string, PlayerProfileLite>,
  actions: HandAction[],
  heroNetChips: number
): HandAnalysisResult {
  const bb = blindLevel.bigBlind;

  const counts: Record<MoveClassification, number> = {
    brilliant: 0,
    great: 0,
    best: 0,
    good: 0,
    inaccuracy: 0,
    mistake: 0,
    blunder: 0,
  };

  const evaluations: ActionEvaluation[] = [];
  const playByPlay: PlayStepAnalysis[] = [];
  const equityTrajectory: EquityPoint[] = [];

  const allOpponents = Array.from(playersMap.values()).filter((p) => p.id !== heroId);
  const initialRangeProfiles: RangeProfile[] = allOpponents.map((o) => ({
    style: o.style,
    skill: o.skill,
    tightnessFloor: estimateTightnessFloor(o.style, false),
  }));

  let prevHeroEquity = 50;
  if (allOpponents.length > 0) {
    const startRange = computeEquityBreakdownVsRange(heroHole, initialRangeProfiles, [], 800);
    const startActual = computeEquityBreakdownVsHands(
      heroHole,
      allOpponents.map((o) => o.holeCards),
      [],
      800
    );
    prevHeroEquity = startActual.equityPct;
    equityTrajectory.push({
      stepIndex: 0,
      street: 'preflop',
      label: 'Deal',
      equityVsRange: startRange.equityPct,
      equityVsActual: startActual.equityPct,
      isHeroDecision: false,
    });
  }

  for (const action of actions) {
    // Check if Hero is still in the hand at this step
    const heroSnap = action.seatSnapshotsBefore.find((s) => s.id === heroId);
    const heroStillInHand = Boolean(heroSnap && !heroSnap.folded);
    const heroCurrentStreetBet = heroSnap?.currentBet ?? 0;

    // Opponents active against Hero at this exact snapshot
    const activeOppsAgainstHero = action.seatSnapshotsBefore
      .filter((s) => s.id !== heroId && !s.folded)
      .map((s) => playersMap.get(s.id))
      .filter((p): p is PlayerProfileLite => Boolean(p));

    const facingAggressionForHero = action.toCallBefore > 0;
    const heroRangeProfiles: RangeProfile[] = activeOppsAgainstHero.map((o) => ({
      style: o.style,
      skill: o.skill,
      tightnessFloor: estimateTightnessFloor(o.style, facingAggressionForHero),
    }));

    const isHeroVoluntary = action.isHero && action.isVoluntary;
    const mcTrials = isHeroVoluntary ? 1200 : 600;

    const heroRangeBreakdown: EquityBreakdown = !heroStillInHand
      ? { winPct: 0, tiePct: 0, losePct: 100, equityPct: 0 }
      : activeOppsAgainstHero.length > 0
        ? computeEquityBreakdownVsRange(heroHole, heroRangeProfiles, action.boardSnapshot, mcTrials)
        : { winPct: 100, tiePct: 0, losePct: 0, equityPct: 100 };

    const heroActualBreakdown: EquityBreakdown | null = !heroStillInHand
      ? { winPct: 0, tiePct: 0, losePct: 100, equityPct: 0 }
      : activeOppsAgainstHero.length > 0
        ? computeEquityBreakdownVsHands(
            heroHole,
            activeOppsAgainstHero.map((o) => o.holeCards),
            action.boardSnapshot,
            mcTrials
          )
        : { winPct: 100, tiePct: 0, losePct: 0, equityPct: 100 };

    const currentTrackEq = heroActualBreakdown?.equityPct ?? heroRangeBreakdown.equityPct;
    const equitySwingFromPrev = round1(currentTrackEq - prevHeroEquity);
    prevHeroEquity = currentTrackEq;

    const actorPotOddsPct =
      action.toCallBefore > 0
        ? round1((action.toCallBefore / (action.potBefore + action.toCallBefore)) * 100)
        : 0;

    // ================= HERO VOLUNTARY DECISION DEEP ANALYSIS =================
    if (isHeroVoluntary) {
      const eq = heroRangeBreakdown.equityPct / 100;
      const pot = action.potBefore;
      const toCall = action.toCallBefore;
      const stack = action.stackBefore;
      const spr = round1(stack / Math.max(bb, pot));

      const potOddsRatio =
        toCall > 0 ? `${(pot / toCall).toFixed(1)} : 1` : 'Free (0 : 1)';
      const mdfPct = toCall > 0 ? round1((pot / (pot + toCall)) * 100) : null;

      const { madeHandLabel, relativeStrength, draws } = analyzeHandAndDraws(
        heroHole,
        action.boardSnapshot
      );
      const nextCardImpact = computeNextCardImpact(heroHole, action.boardSnapshot);

      const dominantStyle: PlayerStyle = activeOppsAgainstHero[0]?.style ?? 'balanced';
      const isPreflop = action.street === 'preflop';
      const isRiver = action.street === 'river';
      const isNutted =
        relativeStrength >= 0.72 ||
        (isPreflop && preflopPercentile(heroHole[0], heroHole[1]) >= 88);

      const optionsEv: EvOption[] = [];

      if (toCall > 0) {
        // 1. Fold
        optionsEv.push({
          label: 'Fold',
          shortLabel: 'Fold',
          actionType: 'fold',
          foldEquityPct: 0,
          equityWhenCalledPct: 0,
          breakEvenPct: null,
          evChips: 0,
          evBB: 0,
          evDiffFromBestBB: 0,
          isChosen: action.type === 'fold',
          isBest: false,
        });

        // 2. Call
        const actualCall = Math.min(stack, toCall);
        const impliedBonus =
          !isRiver && draws.totalCleanOuts >= 8 && spr >= 2.5 ? pot * 0.06 : 0;
        const callEvChips = eq * (pot + actualCall) - actualCall + impliedBonus;
        const isHeroCall =
          action.type === 'call' || (action.type === 'all_in' && action.amount <= toCall);

        optionsEv.push({
          label:
            actualCall >= stack
              ? `Call All-In (${formatChips(actualCall)})`
              : `Call ${formatChips(actualCall)}`,
          shortLabel: actualCall >= stack ? 'Call All-In' : `Call ${formatChips(actualCall)}`,
          actionType: actualCall >= stack ? 'all_in' : 'call',
          sizingChips: actualCall,
          targetStreetBet: heroCurrentStreetBet + actualCall,
          foldEquityPct: 0,
          equityWhenCalledPct: heroRangeBreakdown.equityPct,
          breakEvenPct: actorPotOddsPct,
          evChips: Math.round(callEvChips),
          evBB: round2(callEvChips / bb),
          evDiffFromBestBB: 0,
          isChosen: isHeroCall,
          isBest: false,
        });

        // 3. Raise ladder (if Hero has chips left beyond call)
        const heroRaised =
          action.type === 'raise' || (action.type === 'all_in' && action.amount > toCall);
        const heroExactTarget = heroCurrentStreetBet + action.amount;

        if (stack > toCall + bb * 0.5) {
          const minRaiseAdd = Math.min(stack, Math.max(toCall * 2, toCall + bb));
          const stdRaiseAdd = Math.min(
            stack,
            Math.max(minRaiseAdd, toCall + Math.round((pot + toCall) * 0.55))
          );
          const potRaiseAdd = Math.min(
            stack,
            Math.max(stdRaiseAdd, toCall + Math.round((pot + toCall) * 1.0))
          );

          const candidateSizes: Array<{ label: string; short: string; add: number; type: 'raise' | 'all_in' }> = [];

          const pushCandidate = (lbl: string, sh: string, add: number, tp: 'raise' | 'all_in') => {
            if (add <= toCall) return;
            if (candidateSizes.some((c) => Math.abs(c.add - add) <= bb * 0.4)) return;
            candidateSizes.push({ label: lbl, short: sh, add, type: tp });
          };

          if (heroRaised) {
            pushCandidate(
              action.type === 'all_in'
                ? `All-In (${formatChips(heroExactTarget)})`
                : `Raise to ${formatChips(heroExactTarget)}`,
              action.type === 'all_in' ? 'All-In' : `Raise ${formatChips(heroExactTarget)}`,
              action.amount,
              action.type === 'all_in' ? 'all_in' : 'raise'
            );
          }

          pushCandidate(
            `Min-Raise to ${formatChips(heroCurrentStreetBet + minRaiseAdd)}`,
            '2x Raise',
            minRaiseAdd,
            minRaiseAdd >= stack ? 'all_in' : 'raise'
          );
          pushCandidate(
            `Raise to ${formatChips(heroCurrentStreetBet + stdRaiseAdd)} (~55% pot)`,
            '55% Raise',
            stdRaiseAdd,
            stdRaiseAdd >= stack ? 'all_in' : 'raise'
          );
          pushCandidate(
            `Pot Raise to ${formatChips(heroCurrentStreetBet + potRaiseAdd)}`,
            'Pot Raise',
            potRaiseAdd,
            potRaiseAdd >= stack ? 'all_in' : 'raise'
          );
          pushCandidate(
            `All-In (${formatChips(heroCurrentStreetBet + stack)})`,
            'All-In',
            stack,
            'all_in'
          );

          for (const cand of candidateSizes) {
            const isHeroChoice =
              heroRaised && Math.abs(cand.add - action.amount) <= 1;
            optionsEv.push(
              buildBetOrRaiseOption({
                label: cand.label,
                shortLabel: cand.short,
                actionType: cand.type,
                addedChips: cand.add,
                targetStreetBet: heroCurrentStreetBet + cand.add,
                toCall,
                pot,
                bb,
                eq,
                activeOppCount: activeOppsAgainstHero.length,
                dominantStyle,
                isPreflop,
                isNutted,
                isChosen: isHeroChoice,
              })
            );
          }
        }
      } else {
        // Facing no bet (Check + Bet sizing ladder)
        const realization = isRiver ? 1.0 : 0.91;
        const checkEvChips = eq * pot * realization;
        optionsEv.push({
          label: 'Check',
          shortLabel: 'Check',
          actionType: 'check',
          foldEquityPct: 0,
          equityWhenCalledPct: heroRangeBreakdown.equityPct,
          breakEvenPct: null,
          evChips: Math.round(checkEvChips),
          evBB: round2(checkEvChips / bb),
          evDiffFromBestBB: 0,
          isChosen: action.type === 'check',
          isBest: false,
        });

        if (stack > 0) {
          const heroBet =
            action.type === 'bet' || action.type === 'raise' || action.type === 'all_in';

          const candidateBets: Array<{ label: string; short: string; add: number; type: 'bet' | 'all_in' }> = [];
          const pushBet = (lbl: string, sh: string, add: number, tp: 'bet' | 'all_in') => {
            const clamped = Math.min(stack, Math.max(bb, Math.round(add)));
            if (candidateBets.some((c) => Math.abs(c.add - clamped) <= bb * 0.4)) return;
            candidateBets.push({ label: lbl, short: sh, add: clamped, type: tp });
          };

          if (heroBet) {
            pushBet(
              action.type === 'all_in'
                ? `All-In (${formatChips(action.amount)})`
                : `Bet ${formatChips(action.amount)}`,
              action.type === 'all_in' ? 'All-In' : `Bet ${formatChips(action.amount)}`,
              action.amount,
              action.type === 'all_in' ? 'all_in' : 'bet'
            );
          }

          pushBet(`Bet ${formatChips(Math.max(bb, pot * 0.33))} (33% pot)`, '33% Pot', pot * 0.33, 'bet');
          pushBet(`Bet ${formatChips(Math.max(bb, pot * 0.55))} (55% pot)`, '55% Pot', pot * 0.55, 'bet');
          pushBet(`Bet ${formatChips(Math.max(bb, pot * 0.8))} (80% pot)`, '80% Pot', pot * 0.8, 'bet');
          if (stack <= pot * 1.5 || heroBet) {
            pushBet(`All-In (${formatChips(stack)})`, 'All-In', stack, 'all_in');
          }

          for (const cand of candidateBets) {
            const isHeroChoice = heroBet && Math.abs(cand.add - action.amount) <= 1;
            optionsEv.push(
              buildBetOrRaiseOption({
                label: cand.label,
                shortLabel: cand.short,
                actionType: cand.type,
                addedChips: cand.add,
                targetStreetBet: heroCurrentStreetBet + cand.add,
                toCall: 0,
                pot,
                bb,
                eq,
                activeOppCount: activeOppsAgainstHero.length,
                dominantStyle,
                isPreflop,
                isNutted,
                isChosen: isHeroChoice,
              })
            );
          }
        }
      }

      // Rank options descending by EV
      optionsEv.sort((a, b) => b.evChips - a.evChips);
      const bestOpt = optionsEv[0];
      bestOpt.isBest = true;

      for (const opt of optionsEv) {
        opt.evDiffFromBestBB = round2(Math.max(0, bestOpt.evBB - opt.evBB));
      }

      const secondBestEvBB = optionsEv[1]?.evBB ?? bestOpt.evBB;
      const chosenOpt = optionsEv.find((o) => o.isChosen) ?? bestOpt;

      const classification = classifyMove(chosenOpt, bestOpt, secondBestEvBB);
      counts[classification]++;

      const evLossChips = Math.max(0, bestOpt.evChips - chosenOpt.evChips);
      const evLossBB = round2(evLossChips / bb);

      const explanation: string[] = [];
      explanation.push(
        `Holding ${formatHoleText(heroHole)} (${madeHandLabel}) on ${
          action.street === 'preflop'
            ? 'Pre-Flop'
            : `${action.street.charAt(0).toUpperCase() + action.street.slice(1)} (${action.boardSnapshot
                .map((c) => c.id)
                .join(' ')})`
        } with pot ${formatChips(pot)} chips and SPR ${spr}.`
      );

      if (draws.descriptions.length > 0) {
        explanation.push(
          `Draws: ${draws.descriptions.join(' + ')} (${draws.totalCleanOuts} clean outs, ${draws.ruleOf4And2Pct}% to improve by river).`
        );
      }

      if (toCall > 0) {
        explanation.push(
          `Facing ${formatChips(toCall)} into ${formatChips(pot + toCall)} total: required pot odds are ${actorPotOddsPct.toFixed(1)}% (${potOddsRatio}), with Minimum Defense Frequency (MDF) of ${mdfPct?.toFixed(1)}%.`
        );
      }

      explanation.push(
        `Win/Tie/Loss vs active opponent range: ${heroRangeBreakdown.winPct.toFixed(1)}% Win · ${heroRangeBreakdown.tiePct.toFixed(1)}% Tie · ${heroRangeBreakdown.losePct.toFixed(1)}% Loss (${heroRangeBreakdown.equityPct.toFixed(1)}% Equity).${
          heroActualBreakdown
            ? ` Actual equity vs opponent hole cards: ${heroActualBreakdown.winPct.toFixed(1)}% Win · ${heroActualBreakdown.tiePct.toFixed(1)}% Tie (${heroActualBreakdown.equityPct.toFixed(1)}% Equity).`
            : ''
        }`
      );

      if (nextCardImpact && nextCardImpact.improvingCardsCount > 0) {
        explanation.push(
          `Next-card outlook: ${nextCardImpact.improvingCardsCount} of ${nextCardImpact.totalUnseenCards} unseen cards (${nextCardImpact.improvingPct}%) upgrade your hand category (${nextCardImpact.topHelpfulRanks.join(', ')}${nextCardImpact.improvingCardsCount > 8 ? '…' : ''}).`
        );
      }

      if (chosenOpt.isBest) {
        explanation.push(
          `Perfect Move: ${chosenOpt.label} maximizes EV at ${chosenOpt.evBB >= 0 ? '+' : ''}${chosenOpt.evBB.toFixed(2)} BB.`
        );
      } else {
        explanation.push(
          `${chosenOpt.label} yields ${chosenOpt.evBB >= 0 ? '+' : ''}${chosenOpt.evBB.toFixed(2)} BB EV, while the Perfect Move (${bestOpt.label}) yields ${bestOpt.evBB >= 0 ? '+' : ''}${bestOpt.evBB.toFixed(2)} BB EV (−${evLossBB.toFixed(2)} BB difference).`
        );
      }

      const heroEval: ActionEvaluation = {
        actionIndex: action.index,
        street: action.street,
        heroAction: action,
        classification,
        evLossChips,
        evLossBB,
        chosenEvBB: chosenOpt.evBB,
        bestEvBB: bestOpt.evBB,
        bestActionLabel: bestOpt.label,
        bestOption: bestOpt,
        chosenOption: chosenOpt,
        equityVsRange: heroRangeBreakdown.equityPct,
        equityVsActual: heroActualBreakdown?.equityPct ?? null,
        rangeBreakdown: heroRangeBreakdown,
        actualBreakdown: heroActualBreakdown,
        potOddsPct: actorPotOddsPct,
        potOddsRatio,
        spr,
        mdfPct,
        handCategoryLabel: madeHandLabel,
        draws,
        nextCardImpact,
        optionsEv,
        explanation,
      };

      evaluations.push(heroEval);

      equityTrajectory.push({
        stepIndex: action.index,
        street: action.street,
        label: `${action.street.slice(0, 1).toUpperCase()}${action.street.slice(1)}: ${chosenOpt.shortLabel}`,
        equityVsRange: heroRangeBreakdown.equityPct,
        equityVsActual: heroActualBreakdown?.equityPct ?? null,
        classification,
        isHeroDecision: true,
      });

      playByPlay.push({
        actionIndex: action.index,
        street: action.street,
        actorId: action.actorId,
        actorName: action.actorName,
        isHero: true,
        isVoluntary: true,
        heroStillInHand,
        heroRangeBreakdown,
        heroActualBreakdown,
        equitySwingFromPrev,
        actorPotOddsPct,
        actorClassification: classification,
        actorCommentary: chosenOpt.isBest
          ? `Optimal play (${bestOpt.label}, ${chosenOpt.evBB >= 0 ? '+' : ''}${chosenOpt.evBB.toFixed(2)} BB EV).`
          : `Suboptimal vs ${bestOpt.label} (−${evLossBB.toFixed(2)} BB EV).`,
        heroEval,
      });
    } else {
      // ================= NON-HERO OR FORCED BLIND STEP =================
      let actorClassification: MoveClassification | null = null;
      let actorCommentary = '';

      if (action.isVoluntary) {
        const actorProfile = playersMap.get(action.actorId);
        const oppIds = action.seatSnapshotsBefore
          .filter((s) => s.id !== action.actorId && !s.folded)
          .map((s) => playersMap.get(s.id))
          .filter((p): p is PlayerProfileLite => Boolean(p));

        if (actorProfile && oppIds.length > 0) {
          const actorEq = computeEquityBreakdownVsHands(
            actorProfile.holeCards,
            oppIds.map((o) => o.holeCards),
            action.boardSnapshot,
            400
          ).equityPct;

          if (action.type === 'fold') {
            if (actorPotOddsPct > 0 && actorEq < actorPotOddsPct - 5) {
              actorClassification = 'best';
              actorCommentary = `${action.actorName} folded with ${actorEq.toFixed(1)}% actual equity needing ${actorPotOddsPct.toFixed(1)}% pot odds.`;
            } else if (actorPotOddsPct > 0 && actorEq > actorPotOddsPct + 14) {
              actorClassification = 'mistake';
              actorCommentary = `${action.actorName} folded ${actorEq.toFixed(1)}% equity despite needing only ${actorPotOddsPct.toFixed(1)}% pot odds.`;
            } else {
              actorClassification = 'good';
              actorCommentary = `${action.actorName} folded (${actorEq.toFixed(1)}% equity vs ${actorPotOddsPct.toFixed(1)}% pot odds).`;
            }
          } else if (action.type === 'call') {
            if (actorEq >= actorPotOddsPct + 3) {
              actorClassification = 'best';
              actorCommentary = `${action.actorName} called with ${actorEq.toFixed(1)}% actual equity vs ${actorPotOddsPct.toFixed(1)}% pot odds (+EV call).`;
            } else if (actorEq < actorPotOddsPct - 12) {
              actorClassification = 'blunder';
              actorCommentary = `${action.actorName} called with only ${actorEq.toFixed(1)}% equity needing ${actorPotOddsPct.toFixed(1)}% pot odds (−EV chase).`;
            } else if (actorEq < actorPotOddsPct - 4) {
              actorClassification = 'inaccuracy';
              actorCommentary = `${action.actorName} called slightly light (${actorEq.toFixed(1)}% equity vs ${actorPotOddsPct.toFixed(1)}% needed).`;
            } else {
              actorClassification = 'good';
              actorCommentary = `${action.actorName} made a marginal call (${actorEq.toFixed(1)}% equity vs ${actorPotOddsPct.toFixed(1)}% needed).`;
            }
          } else if (action.type === 'check') {
            actorClassification = actorEq > 72 ? 'inaccuracy' : 'good';
            actorCommentary = `${action.actorName} checked (${actorEq.toFixed(1)}% actual equity).`;
          } else {
            // Bet / Raise / All-in
            if (actorEq >= 58) {
              actorClassification = 'best';
              actorCommentary = `${action.actorName} bet/raised for value holding ${actorEq.toFixed(1)}% actual equity.`;
            } else if (actorEq >= 32) {
              actorClassification = 'good';
              actorCommentary = `${action.actorName} applied pressure as semi-bluff/thin value (${actorEq.toFixed(1)}% equity).`;
            } else {
              actorClassification = 'inaccuracy';
              actorCommentary = `${action.actorName} bluffed with ${actorEq.toFixed(1)}% showdown equity.`;
            }
          }
        }
      } else {
        actorCommentary = `${action.actorName} posted forced ${
          action.type === 'post_sb' ? 'Small Blind' : action.type === 'post_bb' ? 'Big Blind' : 'Ante'
        } (${formatChips(action.amount)}).`;
      }

      if (heroStillInHand && action.isVoluntary) {
        equityTrajectory.push({
          stepIndex: action.index,
          street: action.street,
          label: `${action.actorName}: ${action.type}`,
          equityVsRange: heroRangeBreakdown.equityPct,
          equityVsActual: heroActualBreakdown?.equityPct ?? null,
          isHeroDecision: false,
        });
      }

      playByPlay.push({
        actionIndex: action.index,
        street: action.street,
        actorId: action.actorId,
        actorName: action.actorName,
        isHero: action.isHero,
        isVoluntary: action.isVoluntary,
        heroStillInHand,
        heroRangeBreakdown,
        heroActualBreakdown,
        equitySwingFromPrev,
        actorPotOddsPct,
        actorClassification,
        actorCommentary,
        heroEval: null,
      });
    }
  }

  // Identify Key Moments (Chess.com-style quick jumps)
  const keyMoments: KeyMoment[] = [];
  const worstHeroEval = [...evaluations].sort((a, b) => b.evLossBB - a.evLossBB)[0];
  if (worstHeroEval && worstHeroEval.evLossBB >= 0.65) {
    keyMoments.push({
      actionIndex: worstHeroEval.actionIndex,
      street: worstHeroEval.street,
      kind: 'biggest_mistake',
      title: `Biggest Leak (−${worstHeroEval.evLossBB.toFixed(2)} BB)`,
      detail: `${worstHeroEval.street}: Chose ${worstHeroEval.chosenOption.shortLabel} instead of ${worstHeroEval.bestOption.shortLabel}`,
    });
  }

  const bestHeroEval = [...evaluations]
    .filter((e) => e.evLossBB <= 0.15)
    .sort((a, b) => b.bestEvBB - a.bestEvBB)[0];
  if (bestHeroEval) {
    keyMoments.push({
      actionIndex: bestHeroEval.actionIndex,
      street: bestHeroEval.street,
      kind: 'best_play',
      title: `Top Optimal Play (${bestHeroEval.chosenEvBB >= 0 ? '+' : ''}${bestHeroEval.chosenEvBB.toFixed(2)} BB)`,
      detail: `${bestHeroEval.street}: ${bestHeroEval.chosenOption.shortLabel}`,
    });
  }

  const biggestSwing = [...playByPlay]
    .filter((p) => p.isVoluntary && p.heroStillInHand)
    .sort((a, b) => Math.abs(b.equitySwingFromPrev) - Math.abs(a.equitySwingFromPrev))[0];
  if (biggestSwing && Math.abs(biggestSwing.equitySwingFromPrev) >= 6) {
    keyMoments.push({
      actionIndex: biggestSwing.actionIndex,
      street: biggestSwing.street,
      kind: 'biggest_swing',
      title: `Largest Win % Swing (${biggestSwing.equitySwingFromPrev >= 0 ? '+' : ''}${biggestSwing.equitySwingFromPrev.toFixed(1)}%)`,
      detail: `${biggestSwing.street}: ${biggestSwing.actorName} action shifted Hero equity`,
    });
  }

  const totalEvLossBB = round2(evaluations.reduce((sum, e) => sum + e.evLossBB, 0));
  const avgEvLossBB =
    evaluations.length > 0 ? round2(totalEvLossBB / evaluations.length) : 0;

  const accuracyPct =
    evaluations.length === 0
      ? 100
      : Math.max(0, Math.min(100, round1(100 * Math.exp(-avgEvLossBB * 0.24))));

  let summaryHeadline = 'Clean Hand Execution';
  if (evaluations.length === 0) {
    summaryHeadline = 'Walk / Blind Posting Only';
  } else if (counts.blunder > 0) {
    summaryHeadline = `${counts.blunder} Critical Blunder${counts.blunder > 1 ? 's' : ''} Detected`;
  } else if (counts.mistake > 0) {
    summaryHeadline = `${counts.mistake} Mistake${counts.mistake > 1 ? 's' : ''} to Review`;
  } else if (counts.brilliant > 0) {
    summaryHeadline = 'High-Precision Play with Brilliant Decision';
  } else if (accuracyPct >= 92) {
    summaryHeadline = 'Mathematically Sound Line';
  }

  const keyTakeaway =
    evaluations.length === 0
      ? 'No voluntary decisions were faced in this hand.'
      : worstHeroEval && worstHeroEval.evLossBB >= 0.75
        ? `Largest EV leak (−${worstHeroEval.evLossBB.toFixed(2)} BB) occurred on ${worstHeroEval.street}: ${worstHeroEval.bestActionLabel} outperformed ${worstHeroEval.chosenOption.shortLabel}.`
        : `Total EV loss stayed minimal at ${totalEvLossBB.toFixed(2)} BB across ${evaluations.length} decision${evaluations.length > 1 ? 's' : ''}. Net hand result: ${heroNetChips >= 0 ? '+' : ''}${formatChips(heroNetChips)} chips.`;

  return {
    handNumber,
    accuracyPct,
    totalEvLossBB,
    avgEvLossBB,
    counts,
    evaluations,
    playByPlay,
    keyMoments,
    equityTrajectory,
    summaryHeadline,
    keyTakeaway,
  };
}
