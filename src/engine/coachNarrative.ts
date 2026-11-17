import {
  ActionEvaluation,
  Card,
  CompletedHandRecord,
  DrawSummary,
  HandAction,
  PlayerStyle,
  SkillLevel,
  Street,
} from '../types/poker';
import {
  formatCardText,
  formatHoleText,
  handNotation,
  preflopPercentile,
  rankToWord,
} from './cards';
import { formatChips, SKILL_LABELS, STYLE_LABELS } from './tournament';

export interface MultiLevelRead {
  level1HandAndBlockers: string;
  level2TheirRange: string;
  level3YourImageAndStory: string;
}

export interface ProThoughtStep {
  title: string;
  thought: string;
}

export interface CoachLayers {
  bigPicture: string;
  multiLevel: MultiLevelRead;
  thoughtProcess: ProThoughtStep[];
  mathInPlainEnglish: string[];
  yourMoveVsPerfect: string;
  opponentRead: string;
  lessonToRemember: string;
}

export interface PostHandCoachLetter {
  subjectLine: string;
  openingVerdict: string;
  howTheGameWent: string;
  whyItEndedThatWay: string;
  streetInsights: Array<{ street: string; summary: string }>;
  keyMomentSpotlight: string;
  nextHandTakeaway: string;
}

export interface InitiativeContext {
  preflopAggressorId: string | null;
  preflopAggressorName: string | null;
  preflopAggressorPos: string | null;
  heroWasPreflopAggressor: boolean;
  lastStreetBettorId: string | null;
  lastStreetBettorName: string | null;
  heroCheckedOrCalledPassively: boolean;
  streetBetCount: number;
}

export function explainPositionForBeginner(pos: string): string {
  switch (pos) {
    case 'BTN':
    case 'BTN/SB':
      return 'the Button (best seat — you act last on every postflop street with full information)';
    case 'CO':
      return 'the Cutoff (late position — one seat before the Button, ideal for stealing and isolating)';
    case 'HJ':
    case 'MP':
    case 'MP+1':
      return 'Middle Position (several players still act behind you, so prioritize solid playable hands)';
    case 'UTG':
    case 'UTG+1':
      return 'Early Position (first to act with the whole table behind you — tight, high-equity hands only)';
    case 'SB':
      return 'the Small Blind (half a blind invested, but out of position first to act after the flop)';
    case 'BB':
      return 'the Big Blind (full blind invested for a better pot price, though out of position postflop)';
    default:
      return pos;
  }
}

export function explainOpponentStyleForBeginner(
  name: string,
  style: PlayerStyle,
  skill: SkillLevel
): string {
  const label = `${name} (${SKILL_LABELS[skill]} · ${STYLE_LABELS[style]})`;
  switch (style) {
    case 'calling_station':
      return `${label} hates folding once they connect with any pair or draw. Against them, cut back on pure bluffs and size up your value bets — they will pay off lighter than normal.`;
    case 'conservative':
      return `${label} plays tight and avoids big pots without genuine strength. Respect sudden raises or large turn/river bets, and look to attack when they check and show weakness.`;
    case 'aggressive':
      return `${label} puts relentless pressure on capped ranges with wide bets and raises. Do not auto-fold decent bluff-catchers to one bet, and consider trapping or checking strong hands to let them barrel.`;
    case 'balanced':
    default:
      return `${label} mixes value hands and bluffs sensibly based on board texture and position. Judge their hand by the bet sizing and street story rather than guessing.`;
  }
}

export function explainSprForBeginner(spr: number): string {
  if (spr <= 2) {
    return `SPR is ${spr.toFixed(1)} (very shallow) — stacks are small relative to the pot, so top pair, overpairs, and strong combo draws are pot-committed.`;
  }
  if (spr <= 5) {
    return `SPR is ${spr.toFixed(1)} (medium) — top pair with a strong kicker or an overpair is strong enough to play for stacks cleanly on safe runouts.`;
  }
  if (spr <= 9) {
    return `SPR is ${spr.toFixed(1)} (deep) — there is room for two or three streets of betting; avoid stacking off lightly with vulnerable one-pair hands against heavy raises.`;
  }
  return `SPR is ${spr.toFixed(1)} (very deep) — implied odds matter most; hidden two pair, sets, and nutted draws win huge pots while single pairs need pot control.`;
}

export function explainTournamentStackDepth(stackBB: number): string {
  if (stackBB <= 12) {
    return `At ${stackBB.toFixed(1)} BB (short stack), you cannot afford to call raises and fold flops. Prioritize decisive All-In or Fold spots to maximize fold equity (the value of making opponents fold).`;
  }
  if (stackBB <= 25) {
    return `At ${stackBB.toFixed(1)} BB (mid-short stack), re-shoving over wide opens and committing strong top pairs on good flops protects your tournament life without getting blinded out.`;
  }
  if (stackBB <= 45) {
    return `At ${stackBB.toFixed(1)} BB (healthy tournament stack), you have room for 3-betting and continuation betting while still protecting chips by keeping marginal hands in small pots.`;
  }
  return `At ${stackBB.toFixed(1)} BB (deep stack), position and multi-street planning outweigh preflop coin flips — apply pressure in position and respect big turn/river raises.`;
}

export function analyzeInitiativeFromActions(
  actions: HandAction[],
  heroId: string,
  currentStreet: Street
): InitiativeContext {
  let preflopAggressorId: string | null = null;
  let preflopAggressorName: string | null = null;
  let preflopAggressorPos: string | null = null;
  let lastStreetBettorId: string | null = null;
  let lastStreetBettorName: string | null = null;
  let streetBetCount = 0;
  let heroCheckedOrCalledPassively = false;

  for (const act of actions) {
    if (act.street === 'preflop') {
      if (act.type === 'raise' || act.type === 'all_in') {
        preflopAggressorId = act.actorId;
        preflopAggressorName = act.actorName;
        preflopAggressorPos = act.position;
      }
    }
    if (act.street === currentStreet && act.isVoluntary) {
      if (act.type === 'bet' || act.type === 'raise' || act.type === 'all_in') {
        lastStreetBettorId = act.actorId;
        lastStreetBettorName = act.actorName;
        streetBetCount++;
      }
      if (act.actorId === heroId && (act.type === 'check' || act.type === 'call')) {
        heroCheckedOrCalledPassively = true;
      }
    }
  }

  return {
    preflopAggressorId,
    preflopAggressorName,
    preflopAggressorPos,
    heroWasPreflopAggressor: preflopAggressorId === heroId,
    lastStreetBettorId,
    lastStreetBettorName,
    heroCheckedOrCalledPassively,
    streetBetCount,
  };
}

export function describeBoardDynamics(board: Card[]): {
  textureLabel: string;
  favorsAggressor: boolean;
  isFlushHeavy: boolean;
  isConnected: boolean;
  isPaired: boolean;
  highCardRank: number;
  rangeAdvantageNote: string;
} {
  if (board.length === 0) {
    return {
      textureLabel: 'preflop',
      favorsAggressor: true,
      isFlushHeavy: false,
      isConnected: false,
      isPaired: false,
      highCardRank: 0,
      rangeAdvantageNote:
        'Preflop ranges are defined by seat position: early-position raises represent concentrated high cards and pairs, while late-position opens are wider.',
    };
  }

  const suitCounts = new Map<string, number>();
  const rankCounts = new Map<number, number>();
  const ranks: number[] = [];

  for (const c of board) {
    suitCounts.set(c.suit, (suitCounts.get(c.suit) ?? 0) + 1);
    rankCounts.set(c.rank, (rankCounts.get(c.rank) ?? 0) + 1);
    ranks.push(c.rank);
  }

  const maxSuit = Math.max(...suitCounts.values());
  const isPaired = Array.from(rankCounts.values()).some((cnt) => cnt >= 2);
  const uniqueSorted = Array.from(new Set(ranks)).sort((a, b) => a - b);
  const highCardRank = uniqueSorted[uniqueSorted.length - 1] ?? 0;

  let maxConnected = 1;
  let run = 1;
  for (let i = 1; i < uniqueSorted.length; i++) {
    if (uniqueSorted[i] - uniqueSorted[i - 1] <= 2) {
      run++;
      maxConnected = Math.max(maxConnected, run);
    } else {
      run = 1;
    }
  }

  const isFlushHeavy = maxSuit >= 3;
  const isTwoTone = maxSuit === 2;
  const isConnected = maxConnected >= 3;

  const tags: string[] = [];
  if (isFlushHeavy) tags.push('monotone / 3-flush (completed flushes are live)');
  else if (isTwoTone) tags.push('two-tone (flush draws are possible)');

  if (isConnected) tags.push('connected (straight draws and two-pairs connect easily)');
  if (isPaired) tags.push('paired (trips and full houses are possible)');
  const textureLabel =
    tags.length === 0 ? 'dry & disconnected (hard for missed hands to catch up)' : tags.join(', ');

  const favorsAggressor = highCardRank >= 12 && !isConnected && !isFlushHeavy;
  let rangeAdvantageNote = '';
  if (highCardRank >= 13 && !isConnected) {
    rangeAdvantageNote =
      'High, dry boards strongly favor the preflop raiser (range advantage) because their range holds far more Ace/King broadways and big overpairs (AA/KK/AK/AQ) than a preflop caller.';
  } else if (isConnected && highCardRank <= 10) {
    rangeAdvantageNote =
      'Low, connected boards favor preflop callers (especially the Big Blind) because callers hold more suited connectors, two-pairs, and hidden sets.';
  } else if (isFlushHeavy) {
    rangeAdvantageNote =
      'With three cards of the same suit out, anyone without a strong flush or nut-flush blocker has to play carefully against heavy pressure.';
  } else if (isPaired) {
    rangeAdvantageNote =
      'Paired boards reduce the odds anyone hit trips, so the preflop aggressor can often apply pressure with small bets unless someone suddenly check-raises.';
  } else {
    rangeAdvantageNote =
      'This medium-textured board hits both calling and raising ranges fairly evenly — bet sizing and position determine who controls the pot.';
  }

  return {
    textureLabel,
    favorsAggressor,
    isFlushHeavy,
    isConnected,
    isPaired,
    highCardRank,
    rangeAdvantageNote,
  };
}

export function analyzeBlockerInsights(heroHole: [Card, Card], board: Card[]): string {
  const [c1, c2] = heroHole;
  if (board.length === 0) {
    const hasAce = c1.rank === 14 || c2.rank === 14;
    const hasKing = c1.rank === 13 || c2.rank === 13;
    if (c1.rank === c2.rank) {
      return `Holding pocket ${rankToWord(c1.rank, true)} cuts the remaining combos of that rank in half and dominates lower pairs.`;
    }
    if (hasAce && hasKing) {
      return 'Holding both an Ace and a King removes 50% of the Aces and Kings from the deck, making it far less likely an opponent holds AA or KK.';
    }
    if (hasAce) {
      return 'Having an Ace in your hand blocks opponents from holding AA and reduces their AK/AQ combos by 25%.';
    }
    if (hasKing) {
      return 'Having a King blocks KK and cuts down their AK/KQ combos.';
    }
    return 'Your cards do not block opponent AA/KK combos, which helps you get paid when trapping monsters and warns against light bluffs into tight openers.';
  }

  const suitCounts = new Map<string, number>();
  for (const b of board) {
    suitCounts.set(b.suit, (suitCounts.get(b.suit) ?? 0) + 1);
  }
  const flushSuitEntry = Array.from(suitCounts.entries()).find(([, cnt]) => cnt >= 2);
  if (flushSuitEntry) {
    const [suit, cnt] = flushSuitEntry;
    const heroFlushCards = [c1, c2].filter((c) => c.suit === suit);
    if (heroFlushCards.some((c) => c.rank === 14)) {
      return cnt >= 3
        ? 'Key blocker: you hold the Ace of the flush suit, meaning no opponent can hold the nut flush — strong leverage if you bluff or bluff-catch.'
        : 'Key blocker: you hold the Ace of the two-tone suit, blocking their nut flush draw combos.';
    }
    if (heroFlushCards.some((c) => c.rank === 13)) {
      return 'You hold the King of the flush suit, removing second-nut flush and flush-draw combos from opponent ranges.';
    }
  }

  const maxBoardRank = Math.max(...board.map((b) => b.rank));
  if (c1.rank === maxBoardRank || c2.rank === maxBoardRank) {
    return `Holding a ${rankToWord(maxBoardRank as Card['rank'])} interacts directly with the top board card, removing top-pair and top-set combinations from opponents.`;
  }

  return 'Your cards do not block the top of the board, so judge opponent aggression strictly on their bet sizing and tendencies.';
}

export function buildMultiLevelBreakdown(params: {
  heroHole: [Card, Card];
  board: Card[];
  street: Street;
  heroPos: string;
  madeHandLabel: string;
  drawsDescriptions: string[];
  toCall: number;
  pot: number;
  eqPct: number;
  initiative: InitiativeContext;
  primaryOpp: { name: string; style: PlayerStyle; skill: SkillLevel; position?: string } | null;
  activeOppCount: number;
}): MultiLevelRead {
  const {
    heroHole,
    board,
    street,
    heroPos,
    madeHandLabel,
    drawsDescriptions,
    toCall,
    pot,
    eqPct,
    initiative,
    primaryOpp,
    activeOppCount,
  } = params;

  const blockerNote = analyzeBlockerInsights(heroHole, board);
  const boardDyn = describeBoardDynamics(board);
  const pctPre = preflopPercentile(heroHole[0], heroHole[1]);
  const notation = handNotation(heroHole[0], heroHole[1]);

  let level1HandAndBlockers = '';
  if (street === 'preflop') {
    level1HandAndBlockers = `You hold ${formatHoleText(heroHole)} (${notation}, top ${Math.max(1, Math.round(100 - pctPre))}% of starting hands) from ${heroPos}. ${blockerNote}`;
  } else {
    level1HandAndBlockers = `You have ${madeHandLabel}${
      drawsDescriptions.length > 0 ? ` plus ${drawsDescriptions.join(' and ')}` : ''
    } (${eqPct.toFixed(1)}% vs range) on a ${boardDyn.textureLabel} board. ${blockerNote}`;
  }

  let level2TheirRange = '';
  if (street === 'preflop') {
    if (toCall > 0) {
      const oppLabel = primaryOpp
        ? `${primaryOpp.name} (${STYLE_LABELS[primaryOpp.style]})`
        : 'the raiser';
      level2TheirRange = `Facing a raise from ${oppLabel}: their range is weighted toward pairs, broadways, and suited Aces — tighter if raised from Early Position, wider if opened from Cutoff/Button.`;
    } else {
      level2TheirRange = `With no raise ahead of you, remaining players hold uncondensed, average ranges — raising now forces the blinds to defend out of position.`;
    }
  } else {
    const oppTag = primaryOpp
      ? `${primaryOpp.name} (${STYLE_LABELS[primaryOpp.style]})`
      : `${activeOppCount} active opponents`;
    if (toCall > 0) {
      const betRatio = pot > 0 ? toCall / pot : 0;
      const sizingRead =
        betRatio >= 0.7
          ? 'This large bet (70%+ pot) is polarized — representing either very strong hands (two pair+, top pair good kicker) or high-equity bluffs/draws.'
          : betRatio >= 0.4
            ? 'This medium bet targets value from worse pairs and charges draws while keeping bluffs in.'
            : 'This small bet aims to deny cheap equity with medium strength or probe cheaply.';
      level2TheirRange = `${oppTag} put chips in. ${sizingRead} ${boardDyn.rangeAdvantageNote}`;
    } else if (initiative.heroWasPreflopAggressor) {
      level2TheirRange = `You were the preflop raiser and ${oppTag} checked to you — their range is likely capped (missing AA/KK and strongest hands), giving you fold equity with a disciplined bet. ${boardDyn.rangeAdvantageNote}`;
    } else {
      level2TheirRange = `${oppTag} checked, typically signaling medium showdown value or missed hands, though aggressive players occasionally check-raise monsters. ${boardDyn.rangeAdvantageNote}`;
    }
  }

  let level3YourImageAndStory = '';
  const isLatePos = heroPos === 'BTN' || heroPos === 'BTN/SB' || heroPos === 'CO';
  if (street === 'preflop') {
    level3YourImageAndStory = isLatePos
      ? `Because you are in late position (${heroPos}), opponents suspect your opens can be steals — sharp players will 3-bet lighter, while tight players fold too often.`
      : `Acting from ${heroPos}, opponents respect your raises as strong big-card hands — use that credibility when deciding whether to follow through postflop.`;
  } else if (initiative.heroWasPreflopAggressor) {
    level3YourImageAndStory = `To the table, you tell the story of the preflop aggressor — opponents expect overpairs (AA–JJ) and strong top pairs on high boards. Betting maintains credible pressure; checking signals pot-control or weakness.`;
  } else if (initiative.heroCheckedOrCalledPassively) {
    level3YourImageAndStory = `Because you called preflop or checked earlier, opponents view your range as capped (rarely AA/KK). Suddenly betting or raising strongly looks very powerful (two pair, sets, or big draws) — while check-calling invites aggressive players to keep firing.`;
  } else {
    level3YourImageAndStory = `From ${heroPos}, your bet size dictates their decision: ~35–45% pot coaxes thin calls from worse pairs, while ~65–75% pot pressures middle pairs and charges draws.`;
  }

  return {
    level1HandAndBlockers,
    level2TheirRange,
    level3YourImageAndStory,
  };
}

/**
 * Generates an explicit step-by-step "inside the pro's head" thought sequence translated for beginners.
 */
export function buildProThoughtProcess(params: {
  heroHole: [Card, Card];
  board: Card[];
  street: Street;
  heroPos: string;
  madeHandLabel: string;
  draws: DrawSummary;
  toCall: number;
  pot: number;
  potOddsPct: number;
  spr: number;
  stackBB: number;
  eqPct: number;
  initiative: InitiativeContext;
  multiLevel: MultiLevelRead;
  recommendedLabel: string;
  recommendedReason: string;
  avoidNote: string;
  primaryOpp: { name: string; style: PlayerStyle; skill: SkillLevel } | null;
  activeOppCount: number;
}): ProThoughtStep[] {
  const {
    heroHole,
    board,
    street,
    heroPos,
    madeHandLabel,
    draws,
    toCall,
    pot,
    potOddsPct,
    spr,
    stackBB,
    eqPct,
    initiative,
    multiLevel,
    recommendedLabel,
    recommendedReason,
    avoidNote,
    primaryOpp,
    activeOppCount,
  } = params;

  const isInPos = heroPos === 'BTN' || heroPos === 'BTN/SB' || heroPos === 'CO';
  const boardDyn = describeBoardDynamics(board);
  const pctPre = preflopPercentile(heroHole[0], heroHole[1]);

  const step1 =
    street === 'preflop'
      ? `First, check seat and stack before falling in love with your cards: you're in ${heroPos} with ${stackBB.toFixed(1)} BB (${
          isInPos
            ? 'acting last after the flop lets you steal pots and control bet sizes'
            : 'acting earlier postflop means you will face tougher guesses if you play weak hands'
        }). ${explainTournamentStackDepth(stackBB)}`
      : `Anchor yourself in position and depth: ${
          isInPos
            ? `you act in late position (${heroPos}), so you see everyone's action before risking more chips.`
            : `you are acting early (${heroPos}), so any money you put in can still be raised behind you.`
        } With ${stackBB.toFixed(1)} BB remaining and SPR at ${spr.toFixed(1)}, ${
          spr <= 3
            ? 'the pot is already large compared to stacks — strong pairs and big draws are committed.'
            : 'stacks are deep enough that weak one-pair hands should stay in small pots while two-pair+ and strong draws play for value.'
        }`;

  const step2 =
    street === 'preflop'
      ? `Evaluate raw hand strength and blockers: ${multiLevel.level1HandAndBlockers} Starting hands in the ${
          pctPre >= 78 ? 'top tier' : pctPre >= 55 ? 'playable middle tier' : 'speculative tier'
        } earn chips primarily when they either dominate callers or hit hidden two-pairs/draws cheaply.`
      : `Measure absolute strength and draws: ${multiLevel.level1HandAndBlockers} ${
          draws.totalCleanOuts > 0
            ? `Crucially, your ${draws.totalCleanOuts} outs give you ~${draws.ruleOf4And2Pct}% chance to upgrade by the river — meaning your hand isn't just whatever pair or high card it shows right now.`
            : 'Since you have minimal drawing outs left, almost all your value comes from whether your current hand holds up at showdown or makes worse hands fold.'
        }`;

  const step3 = `Read what their action represents: ${multiLevel.level2TheirRange} ${
    activeOppCount > 1
      ? `Because ${activeOppCount} opponents are still in the pot, someone connects with the board far more often than heads-up — respect multi-way bets.`
      : primaryOpp
        ? `Factor in ${primaryOpp.name}'s style (${STYLE_LABELS[primaryOpp.style]}): ${
            primaryOpp.style === 'conservative'
              ? 'they rarely bluff big streets without real equity.'
              : primaryOpp.style === 'calling_station'
                ? 'they call down light with weak pairs, so bluffs lose money while thick value prints.'
                : primaryOpp.style === 'aggressive'
                  ? 'they widen their bluffs whenever opponents check, so decent pairs gain bluff-catching value.'
                  : 'they balance value and semi-bluffs cleanly around pot odds.'
          }`
        : ''
  }`;

  const step4 = `Think one level higher — what they think YOU have: ${multiLevel.level3YourImageAndStory}`;

  const step5 =
    toCall > 0
      ? `Run the risk-vs-reward math: you risk ${formatChips(toCall)} to win ${formatChips(pot + toCall)}, so calling needs ${potOddsPct.toFixed(1)}% equity to break even while you hold ${eqPct.toFixed(1)}%. ${recommendedReason} ${avoidNote}`
      : `Compare checking vs. betting: nobody has put money in yet (${formatChips(pot)} pot, ${eqPct.toFixed(1)}% equity). A pro bets when better hands won't raise cheaply AND worse hands call or better/chop hands fold — otherwise checking protects your equity for free. ${recommendedReason} ${avoidNote}`;

  const step6 =
    street === 'preflop'
      ? `Plan the flop ahead: ${
          initiative.heroWasPreflopAggressor || toCall === 0
            ? `if you raise and get called, look to continuation-bet high dry flops (${boardDyn.favorsAggressor ? 'which favor raisers' : 'where callers miss often'}) and shut down if a calling station calls twice while you miss.`
            : `if you see a flop as a caller, hit-or-fold discipline keeps your stack safe — don't pay multiple streets just because you liked your hand preflop.`
        }`
      : street === 'river'
        ? `River check: no more cards are coming, so draws either hit or bricked. Think purely in terms of "what worse hand calls my bet?" or "are there enough missed draws in their range to justify calling?"`
        : `Think two streets ahead: before clicking, decide which next card helps you (completing draws or clean bricks) vs. which card kills your action (overcards or 4-to-a-flush) so you aren't guessing when the Turn or River lands.`;

  return [
    { title: '1. Seat, Stack & Table Geometry', thought: step1 },
    { title: '2. Your Hand, Texture & Card Blockers (Level 1)', thought: step2 },
    { title: '3. What Their Action & Sizing Mean (Level 2)', thought: step3 },
    { title: '4. What They Think You Hold (Level 3)', thought: step4 },
    { title: '5. Combining Odds, Outs & Expected Value', thought: step5 },
    { title: '6. Planning the Next Street Before Acting', thought: step6 },
  ];
}

/**
 * Generates warm, sharp, multi-level Pro Coach review for any Hero decision in post-hand analysis.
 * 100% deterministic and grounded strictly in the verified math & cards.
 */
export function buildLayeredCoachReview(
  ev: ActionEvaluation,
  heroHole: [Card, Card],
  primaryOpp: { name: string; style: PlayerStyle; skill: SkillLevel } | null,
  priorActions: HandAction[] = [],
  heroStartingStackBB = 40
): CoachLayers {
  const action = ev.heroAction;
  const street: Street = ev.street;
  const pot = action.potBefore;
  const toCall = action.toCallBefore;
  const eq = ev.rangeBreakdown.equityPct;
  const actualEq = ev.actualBreakdown?.equityPct ?? null;
  const holeText = formatHoleText(heroHole);
  const notation = handNotation(heroHole[0], heroHole[1]);
  const pctPre = preflopPercentile(heroHole[0], heroHole[1]);

  const initiative = analyzeInitiativeFromActions(priorActions, action.actorId, street);

  let bigPicture = '';
  if (street === 'preflop') {
    const handTier =
      pctPre >= 82
        ? 'a premium starting hand'
        : pctPre >= 62
          ? 'a strong, playable hand'
          : pctPre >= 42
            ? 'a speculative hand that relies on position and pot price'
            : 'a weak hand that struggles out of position and against raises';

    bigPicture = `You are in ${explainPositionForBeginner(action.position)} holding ${holeText} (${notation}) — ${handTier}. ${
      toCall > 0
        ? `Facing a ${formatChips(toCall)} call into a ${formatChips(pot)} pot means you need enough equity or implied odds to justify entering.`
        : `With no raise ahead of you in a ${formatChips(pot)} pot, you decide whether to take the betting initiative or fold.`
    }`;
  } else {
    const boardTxt = action.boardSnapshot.map((c) => formatCardText(c)).join(' ');
    const boardDyn = describeBoardDynamics(action.boardSnapshot);
    bigPicture = `On the ${street} (${boardTxt}), you hold ${ev.handCategoryLabel}${
      ev.draws.descriptions.length > 0 ? ` with ${ev.draws.descriptions.join(' and ')}` : ''
    }. The board is ${boardDyn.textureLabel}. ${
      toCall > 0
        ? `You face a ${formatChips(toCall)} bet into a ${formatChips(pot)} pot from ${action.position}.`
        : `Action checks to you in a ${formatChips(pot)} pot from ${action.position}.`
    }`;
  }

  const multiLevel = buildMultiLevelBreakdown({
    heroHole,
    board: action.boardSnapshot,
    street,
    heroPos: action.position,
    madeHandLabel: ev.handCategoryLabel,
    drawsDescriptions: ev.draws.descriptions,
    toCall,
    pot,
    eqPct: eq,
    initiative,
    primaryOpp,
    activeOppCount: action.activeOpponentIds.length,
  });

  const mathInPlainEnglish: string[] = [];

  mathInPlainEnglish.push(
    `Win Chances (${eq.toFixed(1)}% vs range${actualEq !== null ? ` · ${actualEq.toFixed(1)}% vs actual cards` : ''}): Dealing the rest of the board 100 times against their realistic range gives you ~${Math.round(eq)} wins.${
      eq >= 60
        ? ' You are a clear favorite.'
        : eq >= 45
          ? ' You are in a close, competitive spot.'
          : ' You are currently behind and need either strong pot odds or fold equity.'
    }`
  );

  if (toCall > 0) {
    const goodPrice = eq >= ev.potOddsPct;
    mathInPlainEnglish.push(
      `Pot Odds (${ev.potOddsPct.toFixed(1)}% / ${ev.potOddsRatio}): Risking ${formatChips(toCall)} to win ${formatChips(pot + toCall)} means you must win ${ev.potOddsPct.toFixed(1)}% of the time to break even. With ${eq.toFixed(1)}% equity, calling is ${goodPrice ? 'mathematically profitable on raw odds' : 'unprofitable unless implied odds or bluffs bridge the gap'}.`
    );
  } else {
    mathInPlainEnglish.push(
      `Free Card vs. Initiative: Since nobody bet, checking guarantees a free card — whereas betting charges opponent draws and forces missed hands to fold.`
    );
  }

  if (ev.draws.totalCleanOuts > 0 && (street === 'flop' || street === 'turn')) {
    const mult = street === 'flop' ? 4 : 2;
    mathInPlainEnglish.push(
      `Improving Outs (${ev.draws.totalCleanOuts} cards): ${ev.draws.totalCleanOuts} unseen cards upgrade your hand (${ev.draws.descriptions.join(' + ')}). Rule of ${mult}: ${ev.draws.totalCleanOuts} × ${mult} ≈ ${ev.draws.totalCleanOuts * mult}% (exact: ${ev.draws.ruleOf4And2Pct}%).`
    );
  }

  mathInPlainEnglish.push(explainSprForBeginner(ev.spr));

  let yourMoveVsPerfect = '';
  const isPerfect = ev.evLossBB <= 0.15;

  if (isPerfect) {
    if (ev.chosenOption.actionType === 'fold') {
      yourMoveVsPerfect = `Disciplined fold. Throwing away a ${eq.toFixed(1)}% underdog when facing a tougher pot price preserves tournament chips for higher-edge spots.`;
    } else if (
      ev.chosenOption.actionType === 'bet' ||
      ev.chosenOption.actionType === 'raise' ||
      ev.chosenOption.actionType === 'all_in'
    ) {
      yourMoveVsPerfect = `Strong aggression — ${ev.chosenOption.label} (+${ev.chosenEvBB.toFixed(2)} BB) is the #1 line. It wins the pot immediately against missed hands while building value when you're ahead or drawing live.`;
    } else {
      yourMoveVsPerfect = `Exact right tempo. ${ev.chosenOption.label} (+${ev.chosenEvBB.toFixed(2)} BB) controls pot size cleanly without over-bloat or giving up profitable equity.`;
    }
  } else if (ev.chosenOption.actionType === 'fold') {
    yourMoveVsPerfect = `Over-fold leak: you only needed ${ev.potOddsPct.toFixed(1)}% equity to continue and held ${eq.toFixed(1)}%. Choosing ${ev.bestOption.label} earned +${ev.bestEvBB.toFixed(2)} BB — leaving ${ev.evLossBB.toFixed(2)} BB on the table.`;
  } else if (ev.chosenOption.actionType === 'call' && ev.bestOption.actionType === 'fold') {
    yourMoveVsPerfect = `Minus-EV call: paying ${formatChips(toCall)} required winning ${ev.potOddsPct.toFixed(1)}% of the time, but your hand only holds ${eq.toFixed(1)}% equity against their betting range. Folding saves ${ev.evLossBB.toFixed(2)} BB.`;
  } else if (
    (ev.chosenOption.actionType === 'check' || ev.chosenOption.actionType === 'call') &&
    (ev.bestOption.actionType === 'bet' ||
      ev.bestOption.actionType === 'raise' ||
      ev.bestOption.actionType === 'all_in')
  ) {
    yourMoveVsPerfect = `Missed value/pressure: with ${eq.toFixed(1)}% equity${ev.draws.totalCleanOuts >= 8 ? ' and a strong draw' : ''}, checking or flat-calling lets opponents realize free equity and keep control. ${ev.bestOption.label} adds +${ev.evLossBB.toFixed(2)} BB via fold equity and value.`;
  } else {
    yourMoveVsPerfect = `Sizing/line gap: ${ev.chosenOption.label} earned ${ev.chosenEvBB >= 0 ? '+' : ''}${ev.chosenEvBB.toFixed(2)} BB, while ${ev.bestOption.label} captured ${ev.bestEvBB >= 0 ? '+' : ''}${ev.bestEvBB.toFixed(2)} BB (${ev.evLossBB.toFixed(2)} BB better). Matching bet size to board texture maximizes long-term EV.`;
  }

  const stackBBApprox = Math.max(1, heroStartingStackBB);
  const thoughtProcess = buildProThoughtProcess({
    heroHole,
    board: action.boardSnapshot,
    street,
    heroPos: action.position,
    madeHandLabel: ev.handCategoryLabel,
    draws: ev.draws,
    toCall,
    pot,
    potOddsPct: ev.potOddsPct,
    spr: ev.spr,
    stackBB: stackBBApprox,
    eqPct: eq,
    initiative,
    multiLevel,
    recommendedLabel: ev.bestOption.label,
    recommendedReason: `The top line here is ${ev.bestOption.label} (${ev.bestEvBB >= 0 ? '+' : ''}${ev.bestEvBB.toFixed(2)} BB).`,
    avoidNote:
      !isPerfect && ev.evLossBB >= 0.4
        ? `Notice why ${ev.chosenOption.label} lost ${ev.evLossBB.toFixed(2)} BB compared to the optimal play.`
        : '',
    primaryOpp,
    activeOppCount: action.activeOpponentIds.length,
  });

  const opponentRead = primaryOpp
    ? explainOpponentStyleForBeginner(primaryOpp.name, primaryOpp.style, primaryOpp.skill)
    : 'In multi-way pots (2+ opponents), one-pair hands drop sharply in value — avoid bluffing into multiple players and wait for strong two-pair+ or big combo draws to build huge pots.';

  let lessonToRemember = '';
  if (toCall > 0 && eq < ev.potOddsPct && ev.draws.totalCleanOuts < 8) {
    lessonToRemember =
      'Pro Rule: Compare Win % to Pot Odds before calling — if your equity + implied odds do not clear the break-even price, fold calmly and keep your stack.';
  } else if (ev.draws.totalCleanOuts >= 9 && street !== 'river') {
    lessonToRemember =
      'Pro Rule: Semi-bluffing 9+ out draws wins two ways — you take the pot down immediately when opponents fold, and still hit your winning hand ~35%+ of the time when called.';
  } else if (street === 'preflop') {
    lessonToRemember =
      'Pro Rule: Position compounds every edge. Play tight from Early Position and widen your opens on the Button so you act last with superior information.';
  } else {
    lessonToRemember =
      'Pro Rule: Think one level deeper than your own two cards — ask what range your opponent represents and what story your bet size tells them before clicking.';
  }

  return {
    bigPicture,
    multiLevel,
    thoughtProcess,
    mathInPlainEnglish,
    yourMoveVsPerfect,
    opponentRead,
    lessonToRemember,
  };
}

function summarizeActionVerb(act: HandAction): string {
  switch (act.type) {
    case 'fold':
      return 'folded';
    case 'check':
      return 'checked';
    case 'call':
      return `called ${formatChips(act.amount)}`;
    case 'bet':
      return `bet ${formatChips(act.totalStreetBet)}`;
    case 'raise':
      return `raised to ${formatChips(act.totalStreetBet)}`;
    case 'all_in':
      return `moved all-in (${formatChips(act.totalStreetBet)})`;
    default:
      return act.type;
  }
}

/**
 * Generates Coach Rico's dedicated, separate post-hand message summarizing how the entire hand played out,
 * why it ended that way, street-by-street insight, key moment, and next-hand takeaway.
 * Strictly deterministic from verified CompletedHandRecord data.
 */
export function buildPostHandCoachLetter(record: CompletedHandRecord): PostHandCoachLetter {
  const { analysis, heroHoleCards, playersAtStart, board, winners, actions, blindLevel } = record;
  const bb = blindLevel.bigBlind;
  const heroStart = playersAtStart.find((p) => p.isHero);
  const heroPos = heroStart?.positionLabel ?? 'Hero';
  const heroStartBB = heroStart ? Math.round((heroStart.startingStack / bb) * 10) / 10 : 0;
  const heroEndBB = heroStart ? Math.round((heroStart.endingStack / bb) * 10) / 10 : 0;
  const holeText = formatHoleText(heroHoleCards);
  const notation = handNotation(heroHoleCards[0], heroHoleCards[1]);

  const heroWonChips = record.heroNetChips > 0;
  const heroBrokeEven = record.heroNetChips === 0;
  const accuracy = analysis.accuracyPct;
  const evLoss = analysis.totalEvLossBB;

  const mainWinner = winners[0];
  const winnerText = mainWinner
    ? `${mainWinner.winnerNames.join(' & ')} (${mainWinner.detailedName})`
    : 'the pot winner';

  const subjectLine = heroWonChips
    ? `Hand #${record.handNumber} Debrief · Won +${formatChips(record.heroNetChips)} (+${record.heroNetBB.toFixed(1)} BB) · ${accuracy.toFixed(0)}% Decision Accuracy`
    : heroBrokeEven
      ? `Hand #${record.handNumber} Debrief · Even (${accuracy.toFixed(0)}% Decision Accuracy)`
      : `Hand #${record.handNumber} Debrief · Lost ${formatChips(Math.abs(record.heroNetChips))} (${record.heroNetBB.toFixed(1)} BB) · ${accuracy.toFixed(0)}% Decision Accuracy`;

  // Opening Verdict: Separate Decision Quality from Runout Luck
  let openingVerdict = '';
  if (evLoss <= 0.25 && heroWonChips) {
    openingVerdict = `You executed this hand cleanly (${accuracy.toFixed(1)}% accuracy, only −${evLoss.toFixed(2)} BB EV loss) and got rewarded with a +${formatChips(record.heroNetChips)} pot. When high-EV decisions and good cards line up, this is how you stack up in tournaments.`;
  } else if (evLoss <= 0.25 && !heroWonChips) {
    openingVerdict = `Result check first: you dropped ${formatChips(Math.abs(record.heroNetChips))}, yet your decisions scored ${accuracy.toFixed(1)}% accuracy (−${evLoss.toFixed(2)} BB EV loss). Beginners often tilt and change solid strategy after losing a hand — do not change a thing about disciplined spots where the math was on your side.`;
  } else if (heroWonChips && evLoss > 0.5) {
    openingVerdict = `You dragged a +${formatChips(record.heroNetChips)} pot, which always feels great, but look closely under the hood: accuracy was ${accuracy.toFixed(1)}% with ${evLoss.toFixed(2)} BB of missed value or extra risk. Winning a pot can mask leaks — fixing that spot now saves huge chips later.`;
  } else {
    openingVerdict = `Tough hand ending at ${record.heroNetBB >= 0 ? '+' : ''}${record.heroNetBB.toFixed(1)} BB with ${accuracy.toFixed(1)}% accuracy (−${evLoss.toFixed(2)} BB EV loss). Let's trace every street so you see exactly which parts were normal poker variance and which choice you can sharpen next time.`;
  }

  // Chronological "How the Game Went" Story
  const voluntaryActions = actions.filter((a) => a.isVoluntary);
  const preActs = voluntaryActions.filter((a) => a.street === 'preflop');
  const preRaises = preActs.filter((a) => a.type === 'raise' || a.type === 'all_in');
  const preSummary =
    preRaises.length > 0
      ? `${preRaises
          .map((a) => `${a.isHero ? 'you' : a.actorName} (${a.position}) ${summarizeActionVerb(a)}`)
          .join(', then ')}`
      : preActs.length > 0
        ? `players limped or checked around`
        : `everyone folded around`;

  const flopActs = voluntaryActions.filter((a) => a.street === 'flop');
  const turnActs = voluntaryActions.filter((a) => a.street === 'turn');
  const riverActs = voluntaryActions.filter((a) => a.street === 'river');

  const streetParts: string[] = [];
  streetParts.push(
    `Starting in ${heroPos} with ${holeText} (${notation}) and ${heroStartBB} BB, preflop action saw ${preSummary}.`
  );

  if (board.length >= 3) {
    const flopCards = board.slice(0, 3).map((c) => formatCardText(c)).join(' ');
    const flopBets = flopActs.filter((a) => a.type === 'bet' || a.type === 'raise' || a.type === 'all_in');
    streetParts.push(
      flopBets.length > 0
        ? `On the ${flopCards} flop, ${flopBets
            .map((a) => `${a.isHero ? 'you' : a.actorName} ${summarizeActionVerb(a)}`)
            .join(' and ')}.`
        : `On the ${flopCards} flop, players checked around to keep the pot controlled.`
    );
  }

  if (board.length >= 4) {
    const turnCard = formatCardText(board[3]);
    const turnBets = turnActs.filter((a) => a.type === 'bet' || a.type === 'raise' || a.type === 'all_in');
    streetParts.push(
      turnBets.length > 0
        ? `The Turn brought ${turnCard}, where ${turnBets
            .map((a) => `${a.isHero ? 'you' : a.actorName} ${summarizeActionVerb(a)}`)
            .join(' and ')}.`
        : `The Turn ${turnCard} checked through without extra aggression.`
    );
  }

  if (board.length >= 5) {
    const riverCard = formatCardText(board[4]);
    const riverBets = riverActs.filter((a) => a.type === 'bet' || a.type === 'raise' || a.type === 'all_in');
    streetParts.push(
      riverBets.length > 0
        ? `Finally, the River ${riverCard} sparked action as ${riverBets
            .map((a) => `${a.isHero ? 'you' : a.actorName} ${summarizeActionVerb(a)}`)
            .join(' and ')}.`
        : `The River ${riverCard} checked to showdown.`
    );
  }

  const endingClause = record.wentToShowdown
    ? `At showdown, ${winnerText} claimed the ${formatChips(record.totalPot)} pot.`
    : `Before showdown, folds decided the ${formatChips(record.totalPot)} pot in favor of ${
        mainWinner ? mainWinner.winnerNames.join(' & ') : 'the last bettor'
      }.`;
  streetParts.push(endingClause);

  const howTheGameWent = streetParts.join(' ');

  // Why It Ended That Way (Pro Analysis)
  const heroFolded = actions.some((a) => a.isHero && a.type === 'fold');
  const heroEvaluations = analysis.evaluations;
  const biggestLeakEval =
    heroEvaluations.length > 0
      ? [...heroEvaluations].sort((a, b) => b.evLossBB - a.evLossBB)[0]
      : null;
  const bestMoveEval =
    heroEvaluations.length > 0
      ? [...heroEvaluations].sort((a, b) => a.evLossBB - b.evLossBB)[0]
      : null;

  let whyItEndedThatWay = '';
  if (!record.wentToShowdown) {
    if (heroWonChips) {
      whyItEndedThatWay = `Fold equity decided this hand: consistent pressure forced opponents off unimproved or second-best holdings before they could catch a lucky card on later streets. Winning pots without showdown is a cornerstone of tournament profit.`;
    } else if (heroFolded) {
      const heroFoldEval = heroEvaluations.find((e) => e.chosenOption.actionType === 'fold');
      if (heroFoldEval && heroFoldEval.evLossBB <= 0.15) {
        whyItEndedThatWay = `You folded out of the hand, and the math backs your discipline — facing a tough price with low equity, preserving your tournament chips for higher-edge spots was the exact right call.`;
      } else {
        whyItEndedThatWay = `Opponent aggression pushed you off your hand before showdown. Notice whether you gave up too easily against a wide/aggressive bettor or missed pot-odds equity.`;
      }
    } else {
      whyItEndedThatWay = `An aggressive bet or raise ended the hand early by denying opponents the right price to chase draws.`;
    }
  } else {
    const heroShownEval = heroEvaluations[heroEvaluations.length - 1];
    const heroWasAheadBeforeEnd =
      heroShownEval?.actualBreakdown && heroShownEval.actualBreakdown.equityPct >= 52;
    if (heroWonChips) {
      whyItEndedThatWay = `This pot went all the way to showdown, where your hand held up as the best five-card combination (${mainWinner?.detailedName ?? 'winner'}). Getting chips in with stronger range and showdown value made the runout pay off.`;
    } else if (heroWasAheadBeforeEnd) {
      whyItEndedThatWay = `You actually held the equity edge earlier against their actual cards, and they caught up on the board runout to make ${mainWinner?.detailedName ?? 'a stronger hand'}. That is pure short-term variance — never punish yourself for making a +EV bet or call that got outdrawn.`;
    } else {
      whyItEndedThatWay = `At showdown, ${mainWinner?.winnerNames.join(' & ') ?? 'the opponent'} showed up with ${mainWinner?.detailedName ?? 'the stronger hand'}. Tracing back how their preflop and postflop betting narrowed their range explains why they arrived at the river with stronger holdings.`;
    }
  }

  // Street-by-Street Pro Insights
  const streetInsights: Array<{ street: string; summary: string }> = [];
  const streetList: Array<{ key: Street; label: string }> = [
    { key: 'preflop', label: 'Pre-Flop' },
    { key: 'flop', label: 'Flop' },
    { key: 'turn', label: 'Turn' },
    { key: 'river', label: 'River' },
  ];

  for (const st of streetList) {
    const stActs = voluntaryActions.filter((a) => a.street === st.key);
    const stEval = heroEvaluations.find((e) => e.street === st.key);
    if (stActs.length === 0 && !stEval) continue;

    if (stEval) {
      const perfect = stEval.evLossBB <= 0.15;
      streetInsights.push({
        street: st.label,
        summary: perfect
          ? `Found the optimal line (${stEval.chosenOption.label}) with ${stEval.rangeBreakdown.equityPct.toFixed(1)}% range equity — cleanly balanced risk and reward.`
          : `Played ${stEval.chosenOption.label}, whereas ${stEval.bestOption.label} gained +${stEval.evLossBB.toFixed(2)} BB based on ${stEval.rangeBreakdown.equityPct.toFixed(1)}% equity and ${stEval.potOddsPct > 0 ? `${stEval.potOddsPct.toFixed(1)}% pot odds` : 'fold equity'}.`,
      });
    } else {
      const lastAct = stActs[stActs.length - 1];
      streetInsights.push({
        street: st.label,
        summary: `${lastAct.isHero ? 'You' : lastAct.actorName} ${summarizeActionVerb(lastAct)} into a ${formatChips(lastAct.potBefore)} pot.`,
      });
    }
  }

  // Key Moment Spotlight
  let keyMomentSpotlight = '';
  if (biggestLeakEval && biggestLeakEval.evLossBB >= 0.3) {
    const stName =
      biggestLeakEval.street === 'preflop'
        ? 'Pre-Flop'
        : biggestLeakEval.street.charAt(0).toUpperCase() + biggestLeakEval.street.slice(1);
    keyMomentSpotlight = `Main Focus Spot (${stName}): You chose ${biggestLeakEval.chosenOption.label} (${biggestLeakEval.chosenEvBB >= 0 ? '+' : ''}${biggestLeakEval.chosenEvBB.toFixed(2)} BB), while the optimal move was ${biggestLeakEval.bestOption.label} (${biggestLeakEval.bestEvBB >= 0 ? '+' : ''}${biggestLeakEval.bestEvBB.toFixed(2)} BB) — a ${biggestLeakEval.evLossBB.toFixed(2)} BB swing. Click Step-by-Step Coach above to inspect the exact numbers and opponent range at this fork.`;
  } else if (bestMoveEval) {
    const stName =
      bestMoveEval.street === 'preflop'
        ? 'Pre-Flop'
        : bestMoveEval.street.charAt(0).toUpperCase() + bestMoveEval.street.slice(1);
    keyMomentSpotlight = `Sharpest Decision (${stName}): Playing ${bestMoveEval.chosenOption.label} captured ${bestMoveEval.chosenEvBB >= 0 ? '+' : ''}${bestMoveEval.chosenEvBB.toFixed(2)} BB with ${bestMoveEval.rangeBreakdown.equityPct.toFixed(1)}% range equity — zero wasted value.`;
  } else {
    keyMomentSpotlight = `No voluntary Hero decisions were tested after blinds/forced posts in this hand — stay alert for active spots next deal.`;
  }

  // Next Hand Takeaway
  const nextHandTakeaway =
    heroEndBB > 0
      ? `Heading into Hand #${record.handNumber + 1} with ${heroEndBB.toFixed(1)} BB (${formatChips(heroStart?.endingStack ?? 0)}): ${explainTournamentStackDepth(heroEndBB)}`
      : `Tournament run complete on Hand #${record.handNumber}. Review your key spots in Step-by-Step Coach or Session Leaks before starting the next tournament.`;

  return {
    subjectLine,
    openingVerdict,
    howTheGameWent,
    whyItEndedThatWay,
    streetInsights,
    keyMomentSpotlight,
    nextHandTakeaway,
  };
}
