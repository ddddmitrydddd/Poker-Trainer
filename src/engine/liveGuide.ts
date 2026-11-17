import { EquityBreakdown, PlayerStyle, SkillLevel, Street } from '../types/poker';
import { ActiveHandState } from './handEngine';
import { formatChips } from './tournament';
import { formatCardText, formatHoleText, handNotation, preflopPercentile } from './cards';
import {
  computeEquityBreakdownVsRange,
  estimateTightnessFloor,
  RangeProfile,
} from './equity';
import { analyzeHandAndDraws } from './evaluator';
import {
  analyzeInitiativeFromActions,
  buildMultiLevelBreakdown,
  buildProThoughtProcess,
  describeBoardDynamics,
  explainOpponentStyleForBeginner,
  explainPositionForBeginner,
  explainSprForBeginner,
  explainTournamentStackDepth,
  MultiLevelRead,
  ProThoughtStep,
} from './coachNarrative';

export interface GuideOptionAdvice {
  label: string;
  verdict: 'recommended' | 'viable' | 'avoid';
  summary: string;
}

export interface LiveGuideBriefing {
  headline: string;
  bigPicture: string;
  boardDynamicsNote: string;
  multiLevel: MultiLevelRead;
  thoughtProcess: ProThoughtStep[];
  whyNumbersMatter: string[];
  madeHandLabel: string;
  drawsSummary: string | null;
  rangeBreakdown: EquityBreakdown;
  potOddsPct: number;
  potOddsRatio: string;
  spr: number;
  stackBB: number;
  options: GuideOptionAdvice[];
  opponentRead: string;
  plan: string;
  possibilities: string;
}

/**
 * Generates real-time, non-peeking, multi-level Pro Coach guidance strictly from observable table state.
 * Never reads hidden AI hole cards or unrevealed plannedBoard cards.
 */
export function buildLiveGuideBriefing(state: ActiveHandState): LiveGuideBriefing | null {
  const hero = state.players.find((p) => p.isHero);
  if (!hero || !hero.holeCards || hero.folded) return null;

  const bb = state.blindLevel.bigBlind;
  const toCall = Math.max(0, state.currentHighBet - hero.currentBet);
  const pot = state.pot;
  const stack = hero.stack;
  const stackBB = Math.round((stack / bb) * 10) / 10;
  const spr = Math.round((stack / Math.max(bb, pot)) * 10) / 10;
  const potOddsPct = toCall > 0 ? Math.round((toCall / (pot + toCall)) * 1000) / 10 : 0;
  const potOddsRatio = toCall > 0 ? `${(pot / toCall).toFixed(1)} : 1` : 'Free';

  const activeOpponents = state.players.filter((p) => !p.isHero && !p.folded);
  const facingAggression = toCall > 0;

  const rangeProfiles: RangeProfile[] = activeOpponents.map((o) => ({
    style: o.style as PlayerStyle,
    skill: o.skill as SkillLevel,
    tightnessFloor: estimateTightnessFloor(o.style, facingAggression),
  }));

  const rangeBreakdown = computeEquityBreakdownVsRange(
    hero.holeCards,
    rangeProfiles,
    state.board,
    900
  );

  const { madeHandLabel, relativeStrength, draws } = analyzeHandAndDraws(
    hero.holeCards,
    state.board
  );

  const holeText = formatHoleText(hero.holeCards);
  const notation = handNotation(hero.holeCards[0], hero.holeCards[1]);
  const pctPre = preflopPercentile(hero.holeCards[0], hero.holeCards[1]);
  const boardText = state.board.map((c) => formatCardText(c)).join(' ');
  const boardDyn = describeBoardDynamics(state.board);
  const street: Street = state.street;

  const primaryVillain = activeOpponents[0] ?? null;
  const eq = rangeBreakdown.equityPct;

  const initiative = analyzeInitiativeFromActions(state.actions, hero.id, street);

  // 1. Headline & Direct Big Picture (no filler)
  let headline = '';
  let bigPicture = '';

  if (street === 'preflop') {
    headline =
      pctPre >= 78
        ? `Premium Spot (${notation})`
        : pctPre >= 55
          ? `Playable Spot (${notation})`
          : stackBB <= 13
            ? `Short-Stack Zone (${stackBB} BB)`
            : `Marginal Holding (${notation})`;

    const tierExplanation =
      pctPre >= 80
        ? 'a top-tier starting hand built to play for value and apply pressure'
        : pctPre >= 58
          ? 'a solid hand that performs best when you hold the betting initiative or play in position'
          : 'a speculative holding that needs a cheap price and late position to realize equity';

    bigPicture = `You are in ${explainPositionForBeginner(hero.positionLabel)} holding ${holeText} — ${tierExplanation}. ${
      toCall === 0
        ? `No one has raised yet in this ${formatChips(pot)} pot, giving you first shot at stealing the blinds or building a pot.`
        : `You face ${formatChips(toCall)} to call into a ${formatChips(pot)} pot with ${stackBB} BB behind.`
    }`;
  } else {
    headline =
      relativeStrength >= 0.7
        ? `Strong Value: ${madeHandLabel}`
        : draws.totalCleanOuts >= 8
          ? `High-Equity Draw (${draws.totalCleanOuts} Outs)`
          : relativeStrength >= 0.45
            ? `Medium Strength: ${madeHandLabel}`
            : `Defensive Spot: ${madeHandLabel}`;

    const roleText = initiative.heroWasPreflopAggressor
      ? 'You enter this street as the preflop aggressor'
      : 'You enter this street as a preflop caller';

    bigPicture = `${roleText} on ${boardText} (${street}) with ${madeHandLabel}${
      draws.descriptions.length > 0 ? ` and ${draws.descriptions.join(' + ')}` : ''
    }. The board is ${boardDyn.textureLabel}. ${
      toCall === 0
        ? `Action checked to you in a ${formatChips(pot)} pot — decide whether your hand gains more by betting for value/folds or checking to control the pot.`
        : `You face a ${formatChips(toCall)} bet into a ${formatChips(pot)} pot.`
    }`;
  }

  // 2. Multi-Level Pro Thinking (Level 1 -> Level 3)
  const multiLevel = buildMultiLevelBreakdown({
    heroHole: hero.holeCards,
    board: state.board,
    street,
    heroPos: hero.positionLabel,
    madeHandLabel,
    drawsDescriptions: draws.descriptions,
    toCall,
    pot,
    eqPct: eq,
    initiative,
    primaryOpp: primaryVillain
      ? {
          name: primaryVillain.name,
          style: primaryVillain.style,
          skill: primaryVillain.skill,
          position: primaryVillain.positionLabel,
        }
      : null,
    activeOppCount: activeOpponents.length,
  });

  // 3. What You Could Do (Options with Strategic Why)
  const options: GuideOptionAdvice[] = [];
  const maxStreetBet = hero.currentBet + hero.stack;
  const minRaiseTarget = Math.min(
    maxStreetBet,
    state.currentHighBet === 0 ? bb : state.currentHighBet + state.minRaiseDelta
  );

  if (toCall > 0) {
    const clearFold = eq + (draws.totalCleanOuts >= 8 && street !== 'river' ? 8 : 0) < potOddsPct - 4;
    const strongRaise =
      (street === 'preflop' && pctPre >= 80) ||
      relativeStrength >= 0.68 ||
      (street !== 'river' && draws.totalCleanOuts >= 11 && stackBB >= 18);

    if (strongRaise && hero.stack > toCall) {
      const raiseTarget = Math.min(
        maxStreetBet,
        Math.max(minRaiseTarget, Math.round(state.currentHighBet + (pot + toCall) * 0.6))
      );
      options.push({
        label: raiseTarget >= maxStreetBet ? 'Move All-In' : `Raise to ${formatChips(raiseTarget)}`,
        verdict: 'recommended',
        summary: `Highest-EV play: builds the pot while ahead (${eq.toFixed(1)}% equity) and forces drawing hands or air to either fold their share or pay a steep price.`,
      });
      options.push({
        label: `Call ${formatChips(Math.min(stack, toCall))}`,
        verdict: 'viable',
        summary: `Deceptive backup against aggressive players — keeps their bluffs in, at the cost of letting draws see a cheaper card.`,
      });
      options.push({
        label: 'Fold',
        verdict: 'avoid',
        summary: `Major mistake: folding ${eq.toFixed(1)}% equity when pot odds only require ${potOddsPct.toFixed(1)}% surrenders profitable chips.`,
      });
    } else if (!clearFold) {
      options.push({
        label: `Call ${formatChips(Math.min(stack, toCall))}`,
        verdict: 'recommended',
        summary: `Profitable price: ${eq.toFixed(1)}% equity clears the ${potOddsPct.toFixed(1)}% break-even threshold${draws.totalCleanOuts >= 4 ? ` and retains ${draws.totalCleanOuts} outs to improve` : ''}. Also keeps your calling range protected.`,
      });
      if (hero.stack > toCall && (relativeStrength >= 0.52 || draws.totalCleanOuts >= 8)) {
        options.push({
          label: `Raise to ${formatChips(minRaiseTarget)}`,
          verdict: 'viable',
          summary: `Semi-bluff / pressure raise: works best against players capable of folding one-pair hands on scary textures.`,
        });
      }
      options.push({
        label: 'Fold',
        verdict: 'avoid',
        summary: `Over-folding: the pot is laying you too good a price to surrender your equity here.`,
      });
    } else {
      options.push({
        label: 'Fold',
        verdict: 'recommended',
        summary: `Disciplined fold: calling ${formatChips(toCall)} demands ${potOddsPct.toFixed(1)}% equity, well above your ${eq.toFixed(1)}%. Save your ${stackBB} BB stack for spots where you hold the edge.`,
      });
      options.push({
        label: `Call ${formatChips(Math.min(stack, toCall))}`,
        verdict: 'avoid',
        summary: `Negative-EV call: consistently paying prices above your actual equity drains tournament chips.`,
      });
    }
  } else {
    const shouldBet =
      (street === 'preflop' && pctPre >= 56) ||
      relativeStrength >= 0.5 ||
      (street !== 'river' && draws.totalCleanOuts >= 8) ||
      (activeOpponents.length === 1 && eq >= 54);

    if (shouldBet && hero.stack > 0) {
      const sizingFraction =
        relativeStrength >= 0.65 || draws.totalCleanOuts >= 9
          ? 0.62
          : boardDyn.favorsAggressor
            ? 0.35
            : 0.45;
      const betSize = Math.min(
        stack,
        Math.max(bb, Math.round(pot * sizingFraction))
      );
      options.push({
        label: betSize >= stack ? `All-In (${formatChips(stack)})` : `Bet ${formatChips(betSize)}`,
        verdict: 'recommended',
        summary:
          relativeStrength >= 0.5
            ? `Value & protection bet: extracts chips from worse pairs and denies free equity to overcards and draws.`
            : `Balanced semi-bluff: wins the pot uncontested immediately when opponents fold, with ${draws.totalCleanOuts} outs if called.`,
      });
      options.push({
        label: 'Check',
        verdict: 'viable',
        summary: `Pot-control or trap line: induces bluffs from aggressive opponents and keeps weaker holdings from folding.`,
      });
    } else {
      options.push({
        label: 'Check',
        verdict: 'recommended',
        summary: `Protects your checking range and controls pot size. With ${eq.toFixed(1)}% equity, reaching showdown cheaply beats bloating a pot where only better hands call.`,
      });
      if (hero.stack > 0) {
        const probeSize = Math.min(stack, Math.max(bb, Math.round(pot * 0.35)));
        options.push({
          label: `Small Probe (${formatChips(probeSize)})`,
          verdict: 'viable',
          summary: `Exploitative bluff against tight/conservative opponents on dry boards where they miss two-thirds of the time.`,
        });
      }
    }
  }

  const bestOpt = options.find((o) => o.verdict === 'recommended') ?? options[0];
  const avoidOpt = options.find((o) => o.verdict === 'avoid');

  // 4. Inside the Pro's Head: Full 6-Step Thought Process
  const thoughtProcess = buildProThoughtProcess({
    heroHole: hero.holeCards,
    board: state.board,
    street,
    heroPos: hero.positionLabel,
    madeHandLabel,
    draws,
    toCall,
    pot,
    potOddsPct,
    spr,
    stackBB,
    eqPct: eq,
    initiative,
    multiLevel,
    recommendedLabel: bestOpt?.label ?? 'Evaluate',
    recommendedReason: bestOpt ? `Recommended play (${bestOpt.label}): ${bestOpt.summary}` : '',
    avoidNote: avoidOpt ? `Avoid (${avoidOpt.label}): ${avoidOpt.summary}` : '',
    primaryOpp: primaryVillain
      ? {
          name: primaryVillain.name,
          style: primaryVillain.style,
          skill: primaryVillain.skill,
        }
      : null,
    activeOppCount: activeOpponents.length,
  });

  // 5. Plain-English Math & Tournament Depth
  const whyNumbersMatter: string[] = [];
  whyNumbersMatter.push(
    `Win Equity (${eq.toFixed(1)}% vs range): Against the hands your opponent(s) typically reach this spot with, you win roughly ${Math.round(eq)} out of 100 runouts.${
      eq >= 58 ? ' Clear statistical favorite.' : eq >= 44 ? ' Competitive / near coin-flip.' : ' Currently behind — rely on odds or fold equity.'
    }`
  );

  if (toCall > 0) {
    whyNumbersMatter.push(
      `Pot Odds (${potOddsPct.toFixed(1)}% / ${potOddsRatio}): Risking ${formatChips(toCall)} to win ${formatChips(pot + toCall)} means calling breaks even if you win at least ${potOddsPct.toFixed(1)}% of the time. Your equity is ${eq.toFixed(1)}%.`
    );
  }

  if (draws.totalCleanOuts > 0 && (street === 'flop' || street === 'turn')) {
    const mult = street === 'flop' ? 4 : 2;
    whyNumbersMatter.push(
      `Improving Outs (${draws.totalCleanOuts} cards): ${draws.descriptions.join(' + ')} give you ${draws.totalCleanOuts} clean outs. Rule of ${mult}: ${draws.totalCleanOuts} × ${mult} ≈ ${draws.totalCleanOuts * mult}% (exact: ${draws.ruleOf4And2Pct}%).`
    );
  }

  whyNumbersMatter.push(explainSprForBeginner(spr));
  whyNumbersMatter.push(explainTournamentStackDepth(stackBB));

  // 6. Opponent Read, Future Street Plan & Runout Possibilities
  const opponentRead =
    activeOpponents.length === 1 && primaryVillain
      ? explainOpponentStyleForBeginner(
          primaryVillain.name,
          primaryVillain.style,
          primaryVillain.skill
        )
      : `Multi-way pot (${activeOpponents.length} active opponents): ranges stay much tighter when multiple players remain, so reserve bluffs for heads-up pots and demand two pair+ before stacking off deep.`;

  let plan = '';
  let possibilities = '';

  if (street === 'preflop') {
    if (stackBB <= 14) {
      plan = `Plan: With ${stackBB} BB, look for decisive preflop shoves when folded to you or re-shoves over late-position opens rather than calling and missing flops.`;
    } else if (pctPre >= 78) {
      plan = `Plan: If called, continuation-bet most dry flops for value and protection; slow down only if a low connected board draws heavy check-raise aggression from a tight caller.`;
    } else {
      plan = `Plan: Realize equity cleanly in position. Continue on flops that give you top pair, two pair+, or 8+ clean outs; give up missed flops without chasing.`;
    }
    possibilities = `Threat check: Respect early-position raises or 3-bets from conservative players (heavily weighted toward AA–JJ, AK, AQ). Late-position opens contain many more suited connectors and medium Aces.`;
  } else if (street === 'flop' || street === 'turn') {
    if (draws.totalCleanOuts >= 8) {
      plan = `Next-street plan: Hitting one of your ${draws.totalCleanOuts} outs turns your hand into a strong value bet; if you brick the next card and face large aggression without pot odds, let it go cleanly.`;
    } else if (relativeStrength >= 0.65) {
      plan = `Next-street plan: Keep firing value bets on clean bricks. Re-evaluate and consider pot control if a flush-completing or straight-completing card lands and an opponent suddenly raises.`;
    } else {
      plan = `Next-street plan: Keep the pot manageable to reach showdown cheaply. Call reasonable single bets on safe runouts, and fold if facing multi-street heavy polarization.`;
    }

    possibilities = boardDyn.isFlushHeavy
      ? `Runout watch: A 4th card of the flush suit shrinks one-pair and two-pair hands dramatically unless you hold a high card of that suit. Safe offsuit bricks keep current hand rankings stable.`
      : boardDyn.isConnected
        ? `Runout watch: Watch for cards connecting the middle of the board or completing flush draws. Pairing the board can improve sets into full houses while counterfeiting weak two-pairs.`
        : `Runout watch: On this dry board, safe low bricks favor your current standing. Overcards (A/K/Q) shift equity toward preflop aggressors, while flush-completing turn/river cards slow down one-pair value.`;
  } else {
    plan =
      relativeStrength >= 0.58
        ? `River plan: Target thin value (35%–55% pot) against calling stations or capped ranges; fold to rare river check-raises unless you hold near-nuts.`
        : `River plan: Check to realize showdown value. If facing a bet, ask whether missed draws in their range give them enough bluffs to beat ${potOddsPct.toFixed(1)}% pot odds.`;
    possibilities = `Story check: Trace the hand from preflop to river — if obvious flush/straight draws bricked and an aggressive player overbets, their story leans polarized (nuts or air), making strong bluff-catchers more profitable.`;
  }

  return {
    headline,
    bigPicture,
    boardDynamicsNote: boardDyn.rangeAdvantageNote,
    multiLevel,
    thoughtProcess,
    whyNumbersMatter,
    madeHandLabel,
    drawsSummary:
      draws.descriptions.length > 0
        ? `${draws.descriptions.join(' + ')} (${draws.ruleOf4And2Pct}% by river)`
        : null,
    rangeBreakdown,
    potOddsPct,
    potOddsRatio,
    spr,
    stackBB,
    options,
    opponentRead,
    plan,
    possibilities,
  };
}
