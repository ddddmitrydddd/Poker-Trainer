import { BlindLevel, OpponentConfig, PlayerStyle, SkillLevel, TournamentConfig } from '../types/poker';

export const TOURNAMENT_BLINDS: BlindLevel[] = [
  { level: 1, smallBlind: 100, bigBlind: 200, ante: 0 },
  { level: 2, smallBlind: 150, bigBlind: 300, ante: 0 },
  { level: 3, smallBlind: 200, bigBlind: 400, ante: 50 },
  { level: 4, smallBlind: 300, bigBlind: 600, ante: 75 },
  { level: 5, smallBlind: 400, bigBlind: 800, ante: 100 },
  { level: 6, smallBlind: 500, bigBlind: 1000, ante: 125 },
  { level: 7, smallBlind: 600, bigBlind: 1200, ante: 150 },
  { level: 8, smallBlind: 800, bigBlind: 1600, ante: 200 },
  { level: 9, smallBlind: 1000, bigBlind: 2000, ante: 250 },
  { level: 10, smallBlind: 1500, bigBlind: 3000, ante: 300 },
  { level: 11, smallBlind: 2000, bigBlind: 4000, ante: 500 },
  { level: 12, smallBlind: 3000, bigBlind: 6000, ante: 750 },
  { level: 13, smallBlind: 4000, bigBlind: 8000, ante: 1000 },
  { level: 14, smallBlind: 5000, bigBlind: 10000, ante: 1250 },
  { level: 15, smallBlind: 7500, bigBlind: 15000, ante: 1500 },
  { level: 16, smallBlind: 10000, bigBlind: 20000, ante: 2500 },
];

export function getBlindLevel(index: number): BlindLevel {
  if (index < TOURNAMENT_BLINDS.length) {
    return TOURNAMENT_BLINDS[Math.max(0, index)];
  }
  const last = TOURNAMENT_BLINDS[TOURNAMENT_BLINDS.length - 1];
  const extraSteps = index - (TOURNAMENT_BLINDS.length - 1);
  const multiplier = Math.pow(1.5, extraSteps);
  const sb = Math.round((last.smallBlind * multiplier) / 500) * 500;
  const bb = sb * 2;
  return {
    level: index + 1,
    smallBlind: sb,
    bigBlind: bb,
    ante: Math.round((bb * 0.125) / 100) * 100,
  };
}

export const BOT_NAMES = [
  'Elena',
  'Marcus',
  'Viktor',
  'Sofia',
  'Julian',
  'Nadia',
  'Devon',
  'Claire',
];

export const SKILL_LABELS: Record<SkillLevel, string> = {
  beginner: 'Beginner',
  amateur: 'Amateur',
  regular: 'Regular',
  pro: 'Pro',
};

export const STYLE_LABELS: Record<PlayerStyle, string> = {
  conservative: 'Conservative',
  balanced: 'Balanced',
  aggressive: 'Aggressive',
  calling_station: 'Calling Station',
};

export function buildDefaultOpponents(count: number): OpponentConfig[] {
  const presets: Array<{ skill: SkillLevel; style: PlayerStyle }> = [
    { skill: 'beginner', style: 'calling_station' },
    { skill: 'amateur', style: 'conservative' },
    { skill: 'regular', style: 'aggressive' },
    { skill: 'regular', style: 'balanced' },
    { skill: 'amateur', style: 'aggressive' },
    { skill: 'pro', style: 'balanced' },
    { skill: 'beginner', style: 'conservative' },
    { skill: 'pro', style: 'aggressive' },
  ];

  const list: OpponentConfig[] = [];
  for (let i = 0; i < count; i++) {
    const preset = presets[i % presets.length];
    list.push({
      id: `bot-${i + 1}`,
      name: BOT_NAMES[i % BOT_NAMES.length],
      skill: preset.skill,
      style: preset.style,
    });
  }
  return list;
}

export function createDefaultTournamentConfig(): TournamentConfig {
  return {
    playerCount: 6,
    startingStack: 10000, // 50 BB at 100/200
    startingBlindIndex: 0, // 100/200
    levelDurationSeconds: 300, // 5 minutes
    useAntes: false,
    heroSeatIndex: 0,
    heroName: 'You',
    opponents: buildDefaultOpponents(5),
    customSetup: {
      enabled: false,
      lockCustomEachHand: true,
      heroCards: [null, null],
      boardCards: [null, null, null, null, null],
      villainCards: {},
    },
  };
}

/**
 * Assigns standard Texas Hold'em position labels clockwise starting from the Dealer button.
 */
export function assignPositionLabels(
  activeCount: number,
  buttonIndexInActive: number
): string[] {
  const labels = new Array<string>(activeCount).fill('');
  if (activeCount === 2) {
    // Heads-up: Button IS Small Blind
    labels[buttonIndexInActive] = 'BTN/SB';
    labels[(buttonIndexInActive + 1) % 2] = 'BB';
    return labels;
  }

  const orderByCount: Record<number, string[]> = {
    3: ['BTN', 'SB', 'BB'],
    4: ['BTN', 'SB', 'BB', 'CO'],
    5: ['BTN', 'SB', 'BB', 'UTG', 'CO'],
    6: ['BTN', 'SB', 'BB', 'UTG', 'MP', 'CO'],
    7: ['BTN', 'SB', 'BB', 'UTG', 'MP', 'HJ', 'CO'],
    8: ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'MP', 'HJ', 'CO'],
    9: ['BTN', 'SB', 'BB', 'UTG', 'UTG+1', 'MP', 'MP+1', 'HJ', 'CO'],
  };

  const template = orderByCount[activeCount] ?? orderByCount[9];
  for (let offset = 0; offset < activeCount; offset++) {
    const idx = (buttonIndexInActive + offset) % activeCount;
    labels[idx] = template[offset] ?? `Seat ${offset + 1}`;
  }
  return labels;
}

export function formatChips(amount: number): string {
  return Math.round(amount).toLocaleString('en-US');
}
