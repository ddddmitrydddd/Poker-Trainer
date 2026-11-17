export type Suit = 's' | 'h' | 'd' | 'c';

export type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;

export interface Card {
  rank: Rank;
  suit: Suit;
  id: string; // e.g. 'As', 'Th', '7c'
}

export type SkillLevel = 'beginner' | 'amateur' | 'regular' | 'pro';
export type PlayerStyle = 'conservative' | 'balanced' | 'aggressive' | 'calling_station';

export type Street = 'preflop' | 'flop' | 'turn' | 'river' | 'showdown';

export type ActionType =
  | 'post_ante'
  | 'post_sb'
  | 'post_bb'
  | 'fold'
  | 'check'
  | 'call'
  | 'bet'
  | 'raise'
  | 'all_in';

export interface BlindLevel {
  level: number;
  smallBlind: number;
  bigBlind: number;
  ante: number;
}

export interface OpponentConfig {
  id: string;
  name: string;
  skill: SkillLevel;
  style: PlayerStyle;
}

export interface CustomCardSetup {
  enabled: boolean;
  lockCustomEachHand: boolean;
  heroCards: [Card | null, Card | null];
  boardCards: [Card | null, Card | null, Card | null, Card | null, Card | null];
  villainCards: Record<number, [Card | null, Card | null]>; // keyed by seat index 0..playerCount-1
}

export interface TournamentConfig {
  playerCount: number; // 2..9
  startingStack: number; // chips, e.g. 10000 = 50 BB at 100/200
  startingBlindIndex: number; // 0 = 100/200
  levelDurationSeconds: number; // default 300 (5 min)
  useAntes: boolean;
  heroSeatIndex: number | 'random';
  heroName: string;
  opponents: OpponentConfig[];
  customSetup: CustomCardSetup;
}

export interface PlayerState {
  id: string;
  seatIndex: number;
  name: string;
  isHero: boolean;
  skill: SkillLevel;
  style: PlayerStyle;
  stack: number;
  startingHandStack: number;
  holeCards: [Card, Card] | null;
  currentBet: number; // bet in current street
  totalContribution: number; // total chips put into pot this hand
  folded: boolean;
  allIn: boolean;
  eliminated: boolean;
  hasActedThisStreet: boolean;
  lastActionText: string;
  positionLabel: string; // BTN, SB, BB, UTG, MP, CO, etc.
}

export interface PotSlice {
  amount: number;
  eligiblePlayerIds: string[];
  label: string;
}

export interface HandAction {
  index: number;
  street: Street;
  actorId: string;
  actorName: string;
  isHero: boolean;
  position: string;
  type: ActionType;
  amount: number; // additional chips put in on this action
  totalStreetBet: number;
  potBefore: number;
  potAfter: number;
  toCallBefore: number;
  stackBefore: number;
  stackAfter: number;
  boardSnapshot: Card[];
  activeOpponentIds: string[]; // non-folded opponents at moment of action
  isAllIn: boolean;
  // Snapshot of all seats' stacks and bets right BEFORE this action for replay
  seatSnapshotsBefore: Array<{
    id: string;
    name: string;
    position: string;
    stack: number;
    currentBet: number;
    folded: boolean;
    allIn: boolean;
    lastActionText: string;
  }>;
  isVoluntary: boolean;
}

export interface ShowdownWinner {
  potLabel: string;
  potAmount: number;
  winnerIds: string[];
  winnerNames: string[];
  handName: string;
  detailedName: string;
  bestFive: Card[];
}

export type MoveClassification =
  | 'brilliant'
  | 'great'
  | 'best'
  | 'good'
  | 'inaccuracy'
  | 'mistake'
  | 'blunder';

export interface EquityBreakdown {
  winPct: number;
  tiePct: number;
  losePct: number;
  equityPct: number; // winPct + share of tiePct
}

export interface EvOption {
  label: string;
  shortLabel: string;
  actionType: 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'all_in';
  sizingChips?: number;
  targetStreetBet?: number;
  foldEquityPct: number;
  equityWhenCalledPct: number;
  breakEvenPct: number | null;
  evChips: number;
  evBB: number;
  evDiffFromBestBB: number;
  isChosen: boolean;
  isBest: boolean;
}

export interface DrawSummary {
  flushOuts: number;
  straightOuts: number;
  pairOrSetOuts: number;
  totalCleanOuts: number;
  ruleOf4And2Pct: number;
  descriptions: string[];
}

export interface NextCardImpact {
  improvingCardsCount: number;
  totalUnseenCards: number;
  improvingPct: number;
  topHelpfulRanks: string[]; // e.g., ['A♠', 'K♠', ...]
}

export interface ActionEvaluation {
  actionIndex: number;
  street: Street;
  heroAction: HandAction;
  classification: MoveClassification;
  evLossChips: number;
  evLossBB: number;
  chosenEvBB: number;
  bestEvBB: number;
  bestActionLabel: string;
  bestOption: EvOption;
  chosenOption: EvOption;
  equityVsRange: number;
  equityVsActual: number | null;
  rangeBreakdown: EquityBreakdown;
  actualBreakdown: EquityBreakdown | null;
  potOddsPct: number;
  potOddsRatio: string;
  spr: number;
  mdfPct: number | null;
  handCategoryLabel: string;
  draws: DrawSummary;
  nextCardImpact: NextCardImpact | null;
  optionsEv: EvOption[];
  explanation: string[];
}

export interface PlayStepAnalysis {
  actionIndex: number;
  street: Street;
  actorId: string;
  actorName: string;
  isHero: boolean;
  isVoluntary: boolean;
  heroStillInHand: boolean;
  // Hero win/tie/lose % right BEFORE this action (or after board deal)
  heroRangeBreakdown: EquityBreakdown;
  heroActualBreakdown: EquityBreakdown | null;
  // Delta in Hero's actual/range equity caused by the previous action or street card
  equitySwingFromPrev: number;
  // Pot odds faced by the actor
  actorPotOddsPct: number;
  // Classification for Hero OR AI opponent voluntary moves
  actorClassification: MoveClassification | null;
  actorCommentary: string;
  heroEval: ActionEvaluation | null;
}

export interface KeyMoment {
  actionIndex: number;
  street: Street;
  kind: 'biggest_mistake' | 'best_play' | 'biggest_swing';
  title: string;
  detail: string;
}

export interface EquityPoint {
  stepIndex: number;
  street: Street;
  label: string;
  equityVsRange: number;
  equityVsActual: number | null;
  classification?: MoveClassification;
  isHeroDecision: boolean;
}

export interface HandAnalysisResult {
  handNumber: number;
  accuracyPct: number;
  totalEvLossBB: number;
  avgEvLossBB: number;
  counts: Record<MoveClassification, number>;
  evaluations: ActionEvaluation[];
  playByPlay: PlayStepAnalysis[];
  keyMoments: KeyMoment[];
  equityTrajectory: EquityPoint[];
  summaryHeadline: string;
  keyTakeaway: string;
}

export interface CompletedHandRecord {
  handNumber: number;
  blindLevel: BlindLevel;
  buttonSeatIndex: number;
  heroId: string;
  heroHoleCards: [Card, Card];
  playersAtStart: Array<{
    id: string;
    seatIndex: number;
    name: string;
    isHero: boolean;
    skill: SkillLevel;
    style: PlayerStyle;
    positionLabel: string;
    startingStack: number;
    endingStack: number;
    holeCards: [Card, Card];
    netChips: number;
  }>;
  board: Card[];
  actions: HandAction[];
  winners: ShowdownWinner[];
  totalPot: number;
  wentToShowdown: boolean;
  heroNetChips: number;
  heroNetBB: number;
  analysis: HandAnalysisResult;
}
