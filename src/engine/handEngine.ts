import {
  ActionType,
  BlindLevel,
  Card,
  CompletedHandRecord,
  HandAction,
  PlayerState,
  PotSlice,
  ShowdownWinner,
  Street,
  TournamentConfig,
} from '../types/poker';
import { analyzeCompletedHand } from './analyzer';
import { createFullDeck, shuffleCards } from './cards';
import { evaluateBestHand } from './evaluator';
import { assignPositionLabels } from './tournament';

export interface ActiveHandState {
  handNumber: number;
  blindLevel: BlindLevel;
  buttonSeatIndex: number; // seatIndex of dealer button among active players
  players: PlayerState[];
  deck: Card[];
  plannedBoard: Card[]; // 5 cards prepared (respecting custom card setup)
  board: Card[]; // currently revealed community cards (0, 3, 4, or 5)
  street: Street;
  pot: number;
  currentHighBet: number;
  minRaiseDelta: number;
  lastFullRaiseBet: number;
  currentTurnPlayerId: string | null;
  actions: HandAction[];
  winners: ShowdownWinner[];
  isHandComplete: boolean;
  wentToShowdown: boolean;
  heroId: string;
  lastCompletedRecord: CompletedHandRecord | null;
}

function takeSeatSnapshots(players: PlayerState[]) {
  return players.map((p) => ({
    id: p.id,
    name: p.name,
    position: p.positionLabel,
    stack: p.stack,
    currentBet: p.currentBet,
    folded: p.folded,
    allIn: p.allIn,
    lastActionText: p.lastActionText,
  }));
}

/**
 * Computes exact main pot & side pots from totalContributions.
 */
export function calculatePotSlices(players: PlayerState[]): PotSlice[] {
  const contributors = players.filter((p) => p.totalContribution > 0);
  if (contributors.length === 0) return [];

  const uniqueLevels = Array.from(
    new Set(
      players
        .filter((p) => !p.folded && p.totalContribution > 0)
        .map((p) => p.totalContribution)
    )
  ).sort((a, b) => a - b);

  if (uniqueLevels.length === 0) {
    const total = contributors.reduce((s, p) => s + p.totalContribution, 0);
    return [{ amount: total, eligiblePlayerIds: [], label: 'Main Pot' }];
  }

  const slices: PotSlice[] = [];
  let prevLevel = 0;

  for (let i = 0; i < uniqueLevels.length; i++) {
    const level = uniqueLevels[i];
    let sliceAmount = 0;
    for (const p of contributors) {
      if (p.totalContribution > prevLevel) {
        sliceAmount += Math.min(p.totalContribution, level) - prevLevel;
      }
    }
    const eligiblePlayerIds = players
      .filter((p) => !p.folded && p.totalContribution >= level)
      .map((p) => p.id);

    if (sliceAmount > 0) {
      slices.push({
        amount: sliceAmount,
        eligiblePlayerIds,
        label: i === 0 ? 'Main Pot' : `Side Pot ${i}`,
      });
    }
    prevLevel = level;
  }

  // Handle any dead chips contributed above max non-folded contribution
  const maxActiveLevel = uniqueLevels[uniqueLevels.length - 1];
  let deadExtra = 0;
  for (const p of contributors) {
    if (p.totalContribution > maxActiveLevel) {
      deadExtra += p.totalContribution - maxActiveLevel;
    }
  }
  if (deadExtra > 0 && slices.length > 0) {
    slices[slices.length - 1].amount += deadExtra;
  }

  return slices;
}

/**
 * Deals a brand new hand, honoring custom card picks without duplicates.
 */
export function startNewHand(
  handNumber: number,
  existingPlayers: PlayerState[],
  buttonSeatIndex: number,
  blindLevel: BlindLevel,
  config: TournamentConfig
): ActiveHandState {
  // Filter to surviving players with chips > 0
  const surviving = existingPlayers
    .filter((p) => p.stack > 0)
    .sort((a, b) => a.seatIndex - b.seatIndex);

  const activeCount = surviving.length;
  const btnPosInSurviving = Math.max(
    0,
    surviving.findIndex((p) => p.seatIndex === buttonSeatIndex)
  );

  const positionLabels = assignPositionLabels(activeCount, btnPosInSurviving);

  const players: PlayerState[] = surviving.map((p, idx) => ({
    ...p,
    startingHandStack: p.stack,
    holeCards: null,
    currentBet: 0,
    totalContribution: 0,
    folded: false,
    allIn: false,
    eliminated: false,
    hasActedThisStreet: false,
    lastActionText: '',
    positionLabel: positionLabels[idx],
  }));

  // Prepare deck excluding any locked custom cards
  const applyCustom =
    config.customSetup.enabled &&
    (handNumber === 1 || config.customSetup.lockCustomEachHand);

  const reservedIds = new Set<string>();
  const registerCard = (c: Card | null): Card | null => {
    if (!c) return null;
    if (reservedIds.has(c.id)) return null;
    reservedIds.add(c.id);
    return c;
  };

  const heroPlayer = players.find((p) => p.isHero)!;
  const customHero: [Card | null, Card | null] = applyCustom
    ? [
        registerCard(config.customSetup.heroCards[0]),
        registerCard(config.customSetup.heroCards[1]),
      ]
    : [null, null];

  const customBoard: Array<Card | null> = applyCustom
    ? config.customSetup.boardCards.map((c) => registerCard(c))
    : [null, null, null, null, null];

  const customVillains = new Map<number, [Card | null, Card | null]>();
  if (applyCustom) {
    for (const p of players) {
      if (!p.isHero) {
        const pair = config.customSetup.villainCards[p.seatIndex];
        if (pair) {
          customVillains.set(p.seatIndex, [registerCard(pair[0]), registerCard(pair[1])]);
        }
      }
    }
  }

  const shuffled = shuffleCards(createFullDeck().filter((c) => !reservedIds.has(c.id)));
  let drawIdx = 0;
  const drawNext = (): Card => shuffled[drawIdx++];

  for (const p of players) {
    if (p.isHero) {
      p.holeCards = [customHero[0] ?? drawNext(), customHero[1] ?? drawNext()];
    } else {
      const cv = customVillains.get(p.seatIndex);
      p.holeCards = [cv?.[0] ?? drawNext(), cv?.[1] ?? drawNext()];
    }
  }

  const plannedBoard: Card[] = customBoard.map((c) => c ?? drawNext());

  const actions: HandAction[] = [];
  let actionIdx = 1;
  let pot = 0;

  const postForcedChips = (p: PlayerState, amount: number, type: ActionType, label: string) => {
    const actual = Math.min(p.stack, amount);
    const snap = takeSeatSnapshots(players);
    const potBefore = pot;
    p.stack -= actual;
    p.totalContribution += actual;
    if (type !== 'post_ante') {
      p.currentBet += actual;
    }
    if (p.stack === 0) p.allIn = true;
    p.lastActionText = p.allIn ? `${label} All-In` : `${label} ${actual}`;
    pot += actual;

    actions.push({
      index: actionIdx++,
      street: 'preflop',
      actorId: p.id,
      actorName: p.name,
      isHero: p.isHero,
      position: p.positionLabel,
      type,
      amount: actual,
      totalStreetBet: p.currentBet,
      potBefore,
      potAfter: pot,
      toCallBefore: 0,
      stackBefore: p.stack + actual,
      stackAfter: p.stack,
      boardSnapshot: [],
      activeOpponentIds: players.filter((x) => !x.folded && x.id !== p.id).map((x) => x.id),
      isAllIn: p.allIn,
      seatSnapshotsBefore: snap,
      isVoluntary: false,
    });
  };

  // Optional Antes
  if (config.useAntes && blindLevel.ante > 0) {
    for (let i = 0; i < players.length; i++) {
      const p = players[(btnPosInSurviving + 1 + i) % activeCount];
      postForcedChips(p, blindLevel.ante, 'post_ante', 'Ante');
    }
  }

  // Small Blind & Big Blind indices
  const sbIdx = activeCount === 2 ? btnPosInSurviving : (btnPosInSurviving + 1) % activeCount;
  const bbIdx = (sbIdx + 1) % activeCount;

  const sbPlayer = players[sbIdx];
  const bbPlayer = players[bbIdx];

  postForcedChips(sbPlayer, blindLevel.smallBlind, 'post_sb', 'SB');
  postForcedChips(bbPlayer, blindLevel.bigBlind, 'post_bb', 'BB');

  const currentHighBet = Math.max(blindLevel.bigBlind, sbPlayer.currentBet, bbPlayer.currentBet);

  // First actor preflop: in HU it's SB (BTN); in 3+ it's left of BB
  const firstPreIdx = activeCount === 2 ? sbIdx : (bbIdx + 1) % activeCount;
  let nextTurnId: string | null = null;
  for (let offset = 0; offset < activeCount; offset++) {
    const candidate = players[(firstPreIdx + offset) % activeCount];
    if (!candidate.folded && !candidate.allIn) {
      nextTurnId = candidate.id;
      break;
    }
  }

  const state: ActiveHandState = {
    handNumber,
    blindLevel,
    buttonSeatIndex: players[btnPosInSurviving].seatIndex,
    players,
    deck: shuffled.slice(drawIdx),
    plannedBoard,
    board: [],
    street: 'preflop',
    pot,
    currentHighBet,
    minRaiseDelta: blindLevel.bigBlind,
    lastFullRaiseBet: currentHighBet,
    currentTurnPlayerId: nextTurnId,
    actions,
    winners: [],
    isHandComplete: false,
    wentToShowdown: false,
    heroId: heroPlayer.id,
    lastCompletedRecord: null,
  };

  // Edge case: if everyone is already all-in from forced blinds/antes
  if (countNonAllInActive(state.players) <= 1 && !anyoneNeedsToCall(state)) {
    return runoutToShowdown(state);
  }

  return state;
}

function countNonAllInActive(players: PlayerState[]): number {
  return players.filter((p) => !p.folded && !p.allIn).length;
}

function anyoneNeedsToCall(state: ActiveHandState): boolean {
  return state.players.some(
    (p) => !p.folded && !p.allIn && p.currentBet < state.currentHighBet
  );
}

function findNextActorId(state: ActiveHandState, afterPlayerId: string): string | null {
  const players = state.players;
  const startIdx = players.findIndex((p) => p.id === afterPlayerId);
  if (startIdx === -1) return null;

  for (let offset = 1; offset <= players.length; offset++) {
    const p = players[(startIdx + offset) % players.length];
    if (p.folded || p.allIn) continue;
    if (!p.hasActedThisStreet || p.currentBet < state.currentHighBet) {
      return p.id;
    }
  }
  return null;
}

function findFirstPostflopActorId(players: PlayerState[], buttonSeatIndex: number): string | null {
  const btnIdx = Math.max(0, players.findIndex((p) => p.seatIndex === buttonSeatIndex));
  for (let offset = 1; offset <= players.length; offset++) {
    const p = players[(btnIdx + offset) % players.length];
    if (!p.folded && !p.allIn) return p.id;
  }
  return null;
}

export function applyPlayerAction(
  prev: ActiveHandState,
  playerId: string,
  actionType: 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'all_in',
  targetStreetBet?: number
): ActiveHandState {
  if (prev.isHandComplete || prev.currentTurnPlayerId !== playerId) return prev;

  const players = prev.players.map((p) => ({ ...p }));
  const actor = players.find((p) => p.id === playerId);
  if (!actor || actor.folded || actor.allIn) return prev;

  const snap = takeSeatSnapshots(players);
  const potBefore = prev.pot;
  const stackBefore = actor.stack;
  const toCallBefore = Math.max(0, prev.currentHighBet - actor.currentBet);

  let pot = prev.pot;
  let currentHighBet = prev.currentHighBet;
  let minRaiseDelta = prev.minRaiseDelta;
  let lastFullRaiseBet = prev.lastFullRaiseBet;
  let addedChips = 0;
  let recordedType: ActionType = actionType;

  if (actionType === 'fold') {
    actor.folded = true;
    actor.hasActedThisStreet = true;
    actor.lastActionText = 'Fold';
  } else if (actionType === 'check') {
    if (toCallBefore > 0) {
      // Safeguard: convert illegal check to call
      addedChips = Math.min(actor.stack, toCallBefore);
      recordedType = addedChips >= actor.stack ? 'all_in' : 'call';
      actor.stack -= addedChips;
      actor.currentBet += addedChips;
      actor.totalContribution += addedChips;
      if (actor.stack === 0) actor.allIn = true;
      actor.hasActedThisStreet = true;
      actor.lastActionText = actor.allIn ? 'All-In' : `Call ${addedChips}`;
      pot += addedChips;
    } else {
      actor.hasActedThisStreet = true;
      actor.lastActionText = 'Check';
    }
  } else if (actionType === 'call') {
    addedChips = Math.min(actor.stack, toCallBefore);
    recordedType = addedChips >= actor.stack ? 'all_in' : 'call';
    actor.stack -= addedChips;
    actor.currentBet += addedChips;
    actor.totalContribution += addedChips;
    if (actor.stack === 0) actor.allIn = true;
    actor.hasActedThisStreet = true;
    actor.lastActionText = actor.allIn ? `All-In ${actor.currentBet}` : `Call ${addedChips}`;
    pot += addedChips;
  } else {
    // Bet, Raise, or All-In
    const maxPossibleStreetBet = actor.currentBet + actor.stack;
    let desiredStreetBet =
      actionType === 'all_in'
        ? maxPossibleStreetBet
        : targetStreetBet ?? currentHighBet + minRaiseDelta;

    const minLegalStreetBet = Math.min(
      maxPossibleStreetBet,
      currentHighBet === 0 ? prev.blindLevel.bigBlind : currentHighBet + minRaiseDelta
    );
    desiredStreetBet = Math.max(
      minLegalStreetBet,
      Math.min(maxPossibleStreetBet, Math.round(desiredStreetBet))
    );

    addedChips = Math.max(0, desiredStreetBet - actor.currentBet);
    actor.stack -= addedChips;
    actor.currentBet += addedChips;
    actor.totalContribution += addedChips;
    if (actor.stack === 0) actor.allIn = true;
    actor.hasActedThisStreet = true;
    pot += addedChips;

    if (actor.currentBet > currentHighBet) {
      const raiseDelta = actor.currentBet - currentHighBet;
      const isFullRaise = raiseDelta >= minRaiseDelta || currentHighBet === 0;
      if (isFullRaise) {
        minRaiseDelta = Math.max(prev.blindLevel.bigBlind, raiseDelta);
        lastFullRaiseBet = actor.currentBet;
        // Re-open action for other active non-all-in players
        for (const other of players) {
          if (other.id !== actor.id && !other.folded && !other.allIn) {
            other.hasActedThisStreet = false;
          }
        }
      }
      recordedType = actor.allIn
        ? 'all_in'
        : currentHighBet === 0
          ? 'bet'
          : 'raise';
      currentHighBet = actor.currentBet;
      actor.lastActionText = actor.allIn
        ? `All-In ${actor.currentBet}`
        : `${recordedType === 'bet' ? 'Bet' : 'Raise'} ${actor.currentBet}`;
    } else {
      recordedType = actor.allIn ? 'all_in' : 'call';
      actor.lastActionText = actor.allIn ? `All-In ${actor.currentBet}` : `Call ${addedChips}`;
    }
  }

  const newAction: HandAction = {
    index: prev.actions.length + 1,
    street: prev.street,
    actorId: actor.id,
    actorName: actor.name,
    isHero: actor.isHero,
    position: actor.positionLabel,
    type: recordedType,
    amount: addedChips,
    totalStreetBet: actor.currentBet,
    potBefore,
    potAfter: pot,
    toCallBefore,
    stackBefore,
    stackAfter: actor.stack,
    boardSnapshot: [...prev.board],
    activeOpponentIds: players
      .filter((p) => !p.folded && p.id !== actor.id)
      .map((p) => p.id),
    isAllIn: actor.allIn,
    seatSnapshotsBefore: snap,
    isVoluntary: true,
  };

  let nextState: ActiveHandState = {
    ...prev,
    players,
    pot,
    currentHighBet,
    minRaiseDelta,
    lastFullRaiseBet,
    actions: [...prev.actions, newAction],
  };

  // Check if everyone else folded -> immediate uncontested pot win!
  const remaining = players.filter((p) => !p.folded);
  if (remaining.length === 1) {
    return finishUncontestedHand(nextState, remaining[0]);
  }

  // Find next player to act on current street
  const nextActorId = findNextActorId(nextState, actor.id);
  if (nextActorId) {
    return {
      ...nextState,
      currentTurnPlayerId: nextActorId,
    };
  }

  // Betting round complete! Advance street or run out if <=1 player has chips left
  if (countNonAllInActive(players) <= 1) {
    return runoutToShowdown(nextState);
  }

  return advanceToNextStreet(nextState);
}

export function advanceToNextStreet(prev: ActiveHandState): ActiveHandState {
  if (prev.street === 'river') {
    return resolveShowdown(prev);
  }

  const nextStreet: Street =
    prev.street === 'preflop' ? 'flop' : prev.street === 'flop' ? 'turn' : 'river';
  const nextBoard =
    nextStreet === 'flop'
      ? prev.plannedBoard.slice(0, 3)
      : nextStreet === 'turn'
        ? prev.plannedBoard.slice(0, 4)
        : prev.plannedBoard.slice(0, 5);

  const players = prev.players.map((p) => ({
    ...p,
    currentBet: 0,
    hasActedThisStreet: false,
    lastActionText: p.folded ? 'Fold' : p.allIn ? 'All-In' : '',
  }));

  const firstActorId = findFirstPostflopActorId(players, prev.buttonSeatIndex);

  return {
    ...prev,
    players,
    board: nextBoard,
    street: nextStreet,
    currentHighBet: 0,
    minRaiseDelta: prev.blindLevel.bigBlind,
    lastFullRaiseBet: 0,
    currentTurnPlayerId: firstActorId,
  };
}

function runoutToShowdown(prev: ActiveHandState): ActiveHandState {
  const players = prev.players.map((p) => ({
    ...p,
    currentBet: 0,
    hasActedThisStreet: true,
  }));
  return resolveShowdown({
    ...prev,
    players,
    board: [...prev.plannedBoard],
    street: 'showdown',
    currentHighBet: 0,
    currentTurnPlayerId: null,
  });
}

function finishUncontestedHand(
  state: ActiveHandState,
  winner: PlayerState
): ActiveHandState {
  const players = state.players.map((p) =>
    p.id === winner.id ? { ...p, stack: p.stack + state.pot } : { ...p }
  );
  const winners: ShowdownWinner[] = [
    {
      potLabel: 'Main Pot',
      potAmount: state.pot,
      winnerIds: [winner.id],
      winnerNames: [winner.name],
      handName: 'Uncontested',
      detailedName: 'All opponents folded',
      bestFive: [],
    },
  ];

  const completed = buildCompletedRecord(
    {
      ...state,
      players,
      winners,
      isHandComplete: true,
      wentToShowdown: false,
      currentTurnPlayerId: null,
    }
  );

  return {
    ...state,
    players,
    winners,
    isHandComplete: true,
    wentToShowdown: false,
    currentTurnPlayerId: null,
    lastCompletedRecord: completed,
  };
}

function resolveShowdown(state: ActiveHandState): ActiveHandState {
  const fullBoard = state.board.length === 5 ? state.board : [...state.plannedBoard];
  const players = state.players.map((p) => ({ ...p, currentBet: 0 }));
  const slices = calculatePotSlices(players);
  const winners: ShowdownWinner[] = [];

  const btnIdx = Math.max(0, players.findIndex((p) => p.seatIndex === state.buttonSeatIndex));

  for (const slice of slices) {
    const eligible = players.filter((p) => slice.eligiblePlayerIds.includes(p.id));
    if (eligible.length === 0) continue;

    let bestScore = -1;
    let tied: Array<{ player: PlayerState; handName: string; detailedName: string; bestFive: Card[] }> = [];

    for (const p of eligible) {
      const ev = evaluateBestHand(p.holeCards!, fullBoard);
      if (ev.score > bestScore) {
        bestScore = ev.score;
        tied = [{ player: p, handName: ev.name, detailedName: ev.detailedName, bestFive: ev.bestFive }];
      } else if (ev.score === bestScore) {
        tied.push({ player: p, handName: ev.name, detailedName: ev.detailedName, bestFive: ev.bestFive });
      }
    }

    // Split pot and assign odd chip clockwise from left of dealer button
    const share = Math.floor(slice.amount / tied.length);
    let remainder = slice.amount - share * tied.length;

    // Order tied players clockwise from left of button
    const orderedTied = [...tied].sort((a, b) => {
      const ia = players.findIndex((p) => p.id === a.player.id);
      const ib = players.findIndex((p) => p.id === b.player.id);
      const da = (ia - btnIdx - 1 + players.length) % players.length;
      const db = (ib - btnIdx - 1 + players.length) % players.length;
      return da - db;
    });

    for (const entry of orderedTied) {
      const extra = remainder > 0 ? 1 : 0;
      if (remainder > 0) remainder--;
      const target = players.find((p) => p.id === entry.player.id)!;
      target.stack += share + extra;
    }

    winners.push({
      potLabel: slice.label,
      potAmount: slice.amount,
      winnerIds: orderedTied.map((t) => t.player.id),
      winnerNames: orderedTied.map((t) => t.player.name),
      handName: orderedTied[0].handName,
      detailedName: orderedTied[0].detailedName,
      bestFive: orderedTied[0].bestFive,
    });
  }

  const finalState: ActiveHandState = {
    ...state,
    players,
    board: fullBoard,
    street: 'showdown',
    winners,
    isHandComplete: true,
    wentToShowdown: true,
    currentTurnPlayerId: null,
  };

  return {
    ...finalState,
    lastCompletedRecord: buildCompletedRecord(finalState),
  };
}

function buildCompletedRecord(state: ActiveHandState): CompletedHandRecord {
  const hero = state.players.find((p) => p.id === state.heroId)!;
  const heroNetChips = hero.stack - hero.startingHandStack;

  const playersMap = new Map(
    state.players.map((p) => [
      p.id,
      {
        id: p.id,
        name: p.name,
        skill: p.skill,
        style: p.style,
        holeCards: p.holeCards!,
      },
    ])
  );

  const analysis = analyzeCompletedHand(
    state.handNumber,
    state.blindLevel,
    state.heroId,
    hero.holeCards!,
    playersMap,
    state.actions,
    heroNetChips
  );

  return {
    handNumber: state.handNumber,
    blindLevel: state.blindLevel,
    buttonSeatIndex: state.buttonSeatIndex,
    heroId: state.heroId,
    heroHoleCards: hero.holeCards!,
    playersAtStart: state.players.map((p) => ({
      id: p.id,
      seatIndex: p.seatIndex,
      name: p.name,
      isHero: p.isHero,
      skill: p.skill,
      style: p.style,
      positionLabel: p.positionLabel,
      startingStack: p.startingHandStack,
      endingStack: p.stack,
      holeCards: p.holeCards!,
      netChips: p.stack - p.startingHandStack,
    })),
    board: [...state.board],
    actions: [...state.actions],
    winners: [...state.winners],
    totalPot: state.pot,
    wentToShowdown: state.wentToShowdown,
    heroNetChips,
    heroNetBB: Math.round((heroNetChips / state.blindLevel.bigBlind) * 100) / 100,
    analysis,
  };
}

/**
 * Helper to advance dealer button clockwise to next surviving player with stack > 0.
 */
export function nextButtonSeatIndex(
  players: PlayerState[],
  currentButtonSeatIndex: number
): number {
  const sorted = [...players].sort((a, b) => a.seatIndex - b.seatIndex);
  const startIdx = sorted.findIndex((p) => p.seatIndex === currentButtonSeatIndex);
  const baseIdx = startIdx === -1 ? 0 : startIdx;

  for (let offset = 1; offset <= sorted.length; offset++) {
    const candidate = sorted[(baseIdx + offset) % sorted.length];
    if (candidate.stack > 0) return candidate.seatIndex;
  }
  return sorted[0]?.seatIndex ?? 0;
}
