import React, { useMemo, useState } from 'react';
import {
  Play,
  Shuffle,
  SlidersHorizontal,
  Users,
  Clock,
  Layers,
  RotateCcw,
} from 'lucide-react';
import {
  Card,
  OpponentConfig,
  PlayerStyle,
  SkillLevel,
  TournamentConfig,
} from '../types/poker';
import {
  BOT_NAMES,
  buildDefaultOpponents,
  formatChips,
  SKILL_LABELS,
  STYLE_LABELS,
  TOURNAMENT_BLINDS,
} from '../engine/tournament';
import { makeCard } from '../engine/cards';
import { PlayingCard } from './PlayingCard';
import { CardPickerModal } from './CardPickerModal';

interface SetupViewProps {
  config: TournamentConfig;
  onChangeConfig: (next: TournamentConfig) => void;
  onStartTournament: () => void;
}

type PickerTarget =
  | { kind: 'hero'; slot: 0 | 1 }
  | { kind: 'board'; slot: 0 | 1 | 2 | 3 | 4 }
  | { kind: 'villain'; seatIndex: number; slot: 0 | 1 };

const SKILL_OPTIONS: SkillLevel[] = ['beginner', 'amateur', 'regular', 'pro'];
const STYLE_OPTIONS: PlayerStyle[] = ['conservative', 'balanced', 'aggressive', 'calling_station'];

export const SetupView: React.FC<SetupViewProps> = ({
  config,
  onChangeConfig,
  onStartTournament,
}) => {
  const [pickerTarget, setPickerTarget] = useState<PickerTarget | null>(null);

  const usedCardIds = useMemo(() => {
    const ids = new Set<string>();
    config.customSetup.heroCards.forEach((c) => c && ids.add(c.id));
    config.customSetup.boardCards.forEach((c) => c && ids.add(c.id));
    Object.values(config.customSetup.villainCards).forEach((pair) => {
      pair[0] && ids.add(pair[0].id);
      pair[1] && ids.add(pair[1].id);
    });
    return ids;
  }, [config.customSetup]);

  const handlePlayerCountChange = (count: number) => {
    const neededBots = count - 1;
    const currentBots = [...config.opponents];
    if (currentBots.length < neededBots) {
      const defaults = buildDefaultOpponents(neededBots);
      for (let i = currentBots.length; i < neededBots; i++) {
        currentBots.push({
          ...defaults[i],
          id: `bot-${i + 1}`,
          name: BOT_NAMES[i % BOT_NAMES.length],
        });
      }
    }
    const nextHeroSeat =
      config.heroSeatIndex === 'random'
        ? 'random'
        : Math.min(config.heroSeatIndex, count - 1);

    onChangeConfig({
      ...config,
      playerCount: count,
      opponents: currentBots.slice(0, neededBots),
      heroSeatIndex: nextHeroSeat,
    });
  };

  const updateOpponent = (idx: number, patch: Partial<OpponentConfig>) => {
    const next = config.opponents.map((o, i) => (i === idx ? { ...o, ...patch } : o));
    onChangeConfig({ ...config, opponents: next });
  };

  const applyTablePreset = (
    preset: 'home_beginners' | 'mixed_casino' | 'tough_regs' | 'maniacs'
  ) => {
    const next = config.opponents.map((o, idx) => {
      if (preset === 'home_beginners') {
        return {
          ...o,
          skill: 'beginner' as SkillLevel,
          style: (idx % 2 === 0 ? 'calling_station' : 'conservative') as PlayerStyle,
        };
      }
      if (preset === 'mixed_casino') {
        const mix: Array<{ skill: SkillLevel; style: PlayerStyle }> = [
          { skill: 'beginner', style: 'calling_station' },
          { skill: 'amateur', style: 'conservative' },
          { skill: 'regular', style: 'aggressive' },
          { skill: 'regular', style: 'balanced' },
          { skill: 'amateur', style: 'aggressive' },
          { skill: 'pro', style: 'balanced' },
          { skill: 'beginner', style: 'conservative' },
          { skill: 'pro', style: 'aggressive' },
        ];
        return { ...o, ...mix[idx % mix.length] };
      }
      if (preset === 'tough_regs') {
        return {
          ...o,
          skill: (idx % 2 === 0 ? 'pro' : 'regular') as SkillLevel,
          style: (idx % 3 === 0 ? 'aggressive' : 'balanced') as PlayerStyle,
        };
      }
      return {
        ...o,
        skill: (idx % 2 === 0 ? 'amateur' : 'regular') as SkillLevel,
        style: 'aggressive' as PlayerStyle,
      };
    });
    onChangeConfig({ ...config, opponents: next });
  };

  const applyScenarioDrill = (
    drill: 'standard_random' | 'short_stack_15bb' | 'ak_wet_board' | 'jj_overcards'
  ) => {
    if (drill === 'standard_random') {
      onChangeConfig({
        ...config,
        startingStack: 10000,
        startingBlindIndex: 0,
        levelDurationSeconds: 300,
        customSetup: {
          enabled: false,
          lockCustomEachHand: true,
          heroCards: [null, null],
          boardCards: [null, null, null, null, null],
          villainCards: {},
        },
      });
      return;
    }

    if (drill === 'short_stack_15bb') {
      onChangeConfig({
        ...config,
        startingStack: 3000, // 15 BB at 100/200
        startingBlindIndex: 0,
        customSetup: {
          ...config.customSetup,
          enabled: false,
        },
      });
      return;
    }

    if (drill === 'ak_wet_board') {
      onChangeConfig({
        ...config,
        startingStack: 10000,
        startingBlindIndex: 0,
        customSetup: {
          enabled: true,
          lockCustomEachHand: true,
          heroCards: [makeCard(14, 's'), makeCard(13, 's')],
          boardCards: [makeCard(12, 's'), makeCard(7, 's'), makeCard(6, 'd'), null, null],
          villainCards: {},
        },
      });
      return;
    }

    if (drill === 'jj_overcards') {
      onChangeConfig({
        ...config,
        startingStack: 10000,
        startingBlindIndex: 0,
        customSetup: {
          enabled: true,
          lockCustomEachHand: true,
          heroCards: [makeCard(11, 'h'), makeCard(11, 'c')],
          boardCards: [makeCard(13, 'd'), makeCard(9, 's'), makeCard(4, 'c'), null, null],
          villainCards: {},
        },
      });
    }
  };

  const clearCustomCards = () => {
    onChangeConfig({
      ...config,
      customSetup: {
        ...config.customSetup,
        heroCards: [null, null],
        boardCards: [null, null, null, null, null],
        villainCards: {},
      },
    });
  };

  const currentBlind = TOURNAMENT_BLINDS[config.startingBlindIndex] ?? TOURNAMENT_BLINDS[0];
  const startingBB = (config.startingStack / currentBlind.bigBlind).toFixed(1);

  const getCurrentPickerCard = (): Card | null => {
    if (!pickerTarget) return null;
    if (pickerTarget.kind === 'hero') return config.customSetup.heroCards[pickerTarget.slot];
    if (pickerTarget.kind === 'board') return config.customSetup.boardCards[pickerTarget.slot];
    return config.customSetup.villainCards[pickerTarget.seatIndex]?.[pickerTarget.slot] ?? null;
  };

  const getPickerTitle = (): string => {
    if (!pickerTarget) return '';
    if (pickerTarget.kind === 'hero') return `Pick Hero Hole Card ${pickerTarget.slot + 1}`;
    if (pickerTarget.kind === 'board') {
      const names = ['Flop Card 1', 'Flop Card 2', 'Flop Card 3', 'Turn Card', 'River Card'];
      return `Pick ${names[pickerTarget.slot]}`;
    }
    const oppIdx = pickerTarget.seatIndex - 1;
    const oppName = config.opponents[oppIdx]?.name ?? `Seat ${pickerTarget.seatIndex + 1}`;
    return `Pick ${oppName} Hole Card ${pickerTarget.slot + 1}`;
  };

  const handlePickerSelect = (card: Card | null) => {
    if (!pickerTarget) return;
    const cs = config.customSetup;
    if (pickerTarget.kind === 'hero') {
      const nextHero: [Card | null, Card | null] = [...cs.heroCards] as [Card | null, Card | null];
      nextHero[pickerTarget.slot] = card;
      onChangeConfig({ ...config, customSetup: { ...cs, heroCards: nextHero } });
    } else if (pickerTarget.kind === 'board') {
      const nextBoard = [...cs.boardCards] as [
        Card | null,
        Card | null,
        Card | null,
        Card | null,
        Card | null,
      ];
      nextBoard[pickerTarget.slot] = card;
      onChangeConfig({ ...config, customSetup: { ...cs, boardCards: nextBoard } });
    } else {
      const existing = cs.villainCards[pickerTarget.seatIndex] ?? [null, null];
      const nextPair: [Card | null, Card | null] = [...existing] as [Card | null, Card | null];
      nextPair[pickerTarget.slot] = card;
      onChangeConfig({
        ...config,
        customSetup: {
          ...cs,
          villainCards: { ...cs.villainCards, [pickerTarget.seatIndex]: nextPair },
        },
      });
    }
  };

  return (
    <div className="min-h-screen bg-[#0d1217] text-slate-100">
      {/* Top Bar */}
      <header className="border-b border-slate-800/80 bg-[#10161d]">
        <div className="max-w-[1360px] mx-auto px-6 py-4 flex items-center justify-between gap-8">
          <span className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            Hold&apos;em Lab
          </span>

          <div className="hidden md:flex items-center gap-6 text-sm text-slate-400">
            <span className="whitespace-nowrap">No-Limit Texas Hold&apos;em</span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap font-mono tabular-nums">
              Starts {currentBlind.smallBlind}/{currentBlind.bigBlind}
            </span>
            <span aria-hidden="true">·</span>
            <span className="whitespace-nowrap">5-Min Blind Levels</span>
          </div>

          <button
            type="button"
            onClick={onStartTournament}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-sm font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shrink-0 shadow-sm"
          >
            <Play className="w-4 h-4 fill-current" />
            Start Tournament
          </button>
        </div>
      </header>

      <main className="max-w-[1360px] mx-auto px-6 py-8">
        {/* Hero Lead */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 pb-8 border-b border-slate-800/80">
          <div>
            <h1 className="font-display text-3xl sm:text-4xl font-bold tracking-tight text-white text-balance">
              No-Limit Tournament Practice &amp; Hand Analysis
            </h1>
            <p className="mt-2.5 text-sm sm:text-base text-slate-400 max-w-2xl leading-relaxed">
              Train against configurable AI opponents in a full multi-stage tournament starting at
              100/200 blinds with 5-minute levels. Review every decision after each hand with exact
              pot odds, equity calculations, and move-by-move EV grading.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => applyScenarioDrill('standard_random')}
              className="px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-800/70 hover:bg-slate-800 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              Standard 50 BB
            </button>
            <button
              type="button"
              onClick={() => applyScenarioDrill('short_stack_15bb')}
              className="px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-800/70 hover:bg-slate-800 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              15 BB Push/Fold
            </button>
            <button
              type="button"
              onClick={() => applyScenarioDrill('ak_wet_board')}
              className="px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-800/70 hover:bg-slate-800 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              Drill: A♠K♠ Combo Draw
            </button>
            <button
              type="button"
              onClick={() => applyScenarioDrill('jj_overcards')}
              className="px-3.5 py-2 rounded-lg border border-slate-700 bg-slate-800/70 hover:bg-slate-800 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              Drill: JJ vs Overcard
            </button>
          </div>
        </div>

        {/* 2-Column Workspace */}
        <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left Column: Tournament Structure + AI Opponents */}
          <div className="lg:col-span-7 space-y-8">
            {/* Tournament Structure */}
            <section className="rounded-xl bg-[#141a21] border border-slate-800 p-6">
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-800">
                <div className="flex items-center gap-2.5">
                  <Clock className="w-4 h-4 text-amber-400" />
                  <h2 className="text-lg font-semibold text-white">Tournament Structure</h2>
                </div>
                <span className="text-xs font-mono tabular-nums text-slate-400">
                  {config.playerCount} Players · {startingBB} BB Deep
                </span>
              </div>

              <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-6">
                {/* Player Count */}
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-2">
                    Number of Players ({config.playerCount})
                  </label>
                  <div className="grid grid-cols-8 gap-1 p-1 bg-[#0d1217] rounded-lg border border-slate-800">
                    {[2, 3, 4, 5, 6, 7, 8, 9].map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => handlePlayerCountChange(num)}
                        className={`py-2 rounded-md text-xs font-mono font-semibold transition-colors cursor-pointer ${
                          config.playerCount === num
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Starting Stack */}
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-2">
                    Starting Stack ({formatChips(config.startingStack)} chips · {startingBB} BB)
                  </label>
                  <div className="grid grid-cols-4 gap-1 p-1 bg-[#0d1217] rounded-lg border border-slate-800">
                    {[3000, 5000, 10000, 20000].map((chips) => (
                      <button
                        key={chips}
                        type="button"
                        onClick={() => onChangeConfig({ ...config, startingStack: chips })}
                        className={`py-2 rounded-md text-xs font-mono font-semibold transition-colors cursor-pointer ${
                          config.startingStack === chips
                            ? 'bg-emerald-600 text-white shadow-sm'
                            : 'text-slate-400 hover:text-white hover:bg-slate-800/60'
                        }`}
                      >
                        {chips / 1000}k
                      </button>
                    ))}
                  </div>
                </div>

                {/* Starting Blinds */}
                <div>
                  <label
                    htmlFor="starting-blinds"
                    className="block text-xs font-medium text-slate-300 mb-2"
                  >
                    Starting Blind Level
                  </label>
                  <select
                    id="starting-blinds"
                    value={config.startingBlindIndex}
                    onChange={(e) =>
                      onChangeConfig({ ...config, startingBlindIndex: Number(e.target.value) })
                    }
                    className="w-full h-10 px-3 rounded-lg bg-[#0d1217] border border-slate-700 text-sm font-mono text-white focus:outline-none focus:border-emerald-500"
                  >
                    {TOURNAMENT_BLINDS.slice(0, 10).map((b, i) => (
                      <option key={b.level} value={i}>
                        Level {b.level}: {formatChips(b.smallBlind)} / {formatChips(b.bigBlind)}
                        {i === 0 ? ' (Default)' : ''}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Blind Level Timer */}
                <div>
                  <label
                    htmlFor="blind-interval"
                    className="block text-xs font-medium text-slate-300 mb-2"
                  >
                    Blind Escalation Timer
                  </label>
                  <select
                    id="blind-interval"
                    value={config.levelDurationSeconds}
                    onChange={(e) =>
                      onChangeConfig({
                        ...config,
                        levelDurationSeconds: Number(e.target.value),
                      })
                    }
                    className="w-full h-10 px-3 rounded-lg bg-[#0d1217] border border-slate-700 text-sm font-mono text-white focus:outline-none focus:border-emerald-500"
                  >
                    <option value={300}>Every 5:00 (Standard Tournament)</option>
                    <option value={180}>Every 3:00 (Turbo)</option>
                    <option value={120}>Every 2:00 (Hyper-Turbo)</option>
                    <option value={600}>Every 10:00 (Deep Structure)</option>
                  </select>
                </div>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-4">
                <label className="inline-flex items-center gap-2.5 text-sm text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={config.useAntes}
                    onChange={(e) => onChangeConfig({ ...config, useAntes: e.target.checked })}
                    className="w-4 h-4 rounded border-slate-600 bg-[#0d1217] accent-emerald-500 cursor-pointer"
                  />
                  <span>Enable tournament antes from Level 3 onward</span>
                </label>

                <div className="flex items-center gap-2">
                  <label htmlFor="hero-name" className="text-xs text-slate-400">
                    Your Name:
                  </label>
                  <input
                    id="hero-name"
                    type="text"
                    maxLength={14}
                    value={config.heroName}
                    onChange={(e) =>
                      onChangeConfig({ ...config, heroName: e.target.value || 'You' })
                    }
                    className="w-28 px-2.5 py-1.5 rounded-md bg-[#0d1217] border border-slate-700 text-xs font-medium text-white focus:outline-none focus:border-emerald-500"
                  />
                </div>
              </div>
            </section>

            {/* AI Opponent Roster */}
            <section className="rounded-xl bg-[#141a21] border border-slate-800 p-6">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800">
                <div className="flex items-center gap-2.5">
                  <Users className="w-4 h-4 text-emerald-400" />
                  <h2 className="text-lg font-semibold text-white">
                    AI Opponents ({config.opponents.length})
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => applyTablePreset('home_beginners')}
                    className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-300 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Beginner Table
                  </button>
                  <button
                    type="button"
                    onClick={() => applyTablePreset('mixed_casino')}
                    className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-300 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Mixed Casino
                  </button>
                  <button
                    type="button"
                    onClick={() => applyTablePreset('tough_regs')}
                    className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-300 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    Tough Regs
                  </button>
                  <button
                    type="button"
                    onClick={() => applyTablePreset('maniacs')}
                    className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-300 transition-colors cursor-pointer whitespace-nowrap"
                  >
                    All Aggressive
                  </button>
                </div>
              </div>

              <div className="mt-4 divide-y divide-slate-800/80">
                {config.opponents.map((opp, idx) => (
                  <div
                    key={opp.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-[140px]">
                      <span className="text-xs font-mono text-slate-500 w-12">
                        Seat {idx + 2}
                      </span>
                      <input
                        type="text"
                        maxLength={14}
                        value={opp.name}
                        onChange={(e) => updateOpponent(idx, { name: e.target.value })}
                        className="w-28 px-2.5 py-1.5 rounded-md bg-[#0d1217] border border-slate-700/90 text-sm font-medium text-white focus:outline-none focus:border-emerald-500"
                        aria-label={`AI Opponent ${idx + 1} name`}
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5 flex-1 max-w-md">
                      <select
                        value={opp.skill}
                        onChange={(e) =>
                          updateOpponent(idx, { skill: e.target.value as SkillLevel })
                        }
                        aria-label={`${opp.name} skill level`}
                        className="h-9 px-2.5 rounded-md bg-[#0d1217] border border-slate-700 text-xs font-medium text-slate-200 focus:outline-none focus:border-emerald-500"
                      >
                        {SKILL_OPTIONS.map((sk) => (
                          <option key={sk} value={sk}>
                            Skill: {SKILL_LABELS[sk]}
                          </option>
                        ))}
                      </select>

                      <select
                        value={opp.style}
                        onChange={(e) =>
                          updateOpponent(idx, { style: e.target.value as PlayerStyle })
                        }
                        aria-label={`${opp.name} play style`}
                        className="h-9 px-2.5 rounded-md bg-[#0d1217] border border-slate-700 text-xs font-medium text-slate-200 focus:outline-none focus:border-emerald-500"
                      >
                        {STYLE_OPTIONS.map((st) => (
                          <option key={st} value={st}>
                            Style: {STYLE_LABELS[st]}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          </div>

          {/* Right Column: Scenario Fine-Tuning & Card Picker */}
          <div className="lg:col-span-5 space-y-6">
            <section className="rounded-xl bg-[#141a21] border border-slate-800 p-6">
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-800">
                <div className="flex items-center gap-2.5">
                  <SlidersHorizontal className="w-4 h-4 text-amber-400" />
                  <h2 className="text-lg font-semibold text-white">Scenario Fine-Tuning</h2>
                </div>

                {/* Standard vs Custom Segmented Toggle */}
                <div className="flex items-center gap-1 p-1 bg-[#0d1217] rounded-lg border border-slate-800">
                  <button
                    type="button"
                    onClick={() =>
                      onChangeConfig({
                        ...config,
                        customSetup: { ...config.customSetup, enabled: false },
                      })
                    }
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      !config.customSetup.enabled
                        ? 'bg-emerald-600 text-white'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Standard Random
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onChangeConfig({
                        ...config,
                        customSetup: { ...config.customSetup, enabled: true },
                      })
                    }
                    className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                      config.customSetup.enabled
                        ? 'bg-amber-500 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    Custom Cards
                  </button>
                </div>
              </div>

              {!config.customSetup.enabled ? (
                <div className="mt-5 space-y-4">
                  <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-4 flex items-start gap-3">
                    <Shuffle className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                    <div className="text-sm text-slate-300 leading-relaxed">
                      <p className="font-semibold text-white">Standard Tournament Dealing</p>
                      <p className="text-xs text-slate-400 mt-1">
                        Every hand uses a fresh cryptographically shuffled 52-card deck. Hole cards,
                        board runouts, and dealer button progression follow standard No-Limit
                        Hold&apos;em tournament rules.
                      </p>
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="hero-button-seat"
                      className="block text-xs font-medium text-slate-300 mb-2"
                    >
                      Initial Dealer Button Position
                    </label>
                    <select
                      id="hero-button-seat"
                      value={String(config.heroSeatIndex)}
                      onChange={(e) =>
                        onChangeConfig({
                          ...config,
                          heroSeatIndex:
                            e.target.value === 'random' ? 'random' : Number(e.target.value),
                        })
                      }
                      className="w-full h-10 px-3 rounded-lg bg-[#0d1217] border border-slate-700 text-sm text-white focus:outline-none focus:border-emerald-500"
                    >
                      <option value="0">Start You on the Button (BTN)</option>
                      <option value="random">Random Starting Button</option>
                      {config.opponents.map((opp, idx) => (
                        <option key={opp.id} value={String(idx + 1)}>
                          Start {opp.name} on the Button
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              ) : (
                <div className="mt-5 space-y-5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs text-slate-400">
                      Click any slot to lock a specific card, or leave dashed slots random.
                    </p>
                    <button
                      type="button"
                      onClick={clearCustomCards}
                      className="inline-flex items-center gap-1 text-xs text-slate-400 hover:text-white cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Clear All
                    </button>
                  </div>

                  {/* Hero Hole Cards */}
                  <div>
                    <div className="text-xs font-medium text-slate-300 mb-2">
                      Your Hole Cards (Hero)
                    </div>
                    <div className="flex items-center gap-3">
                      {[0, 1].map((slot) => (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => setPickerTarget({ kind: 'hero', slot: slot as 0 | 1 })}
                          className="cursor-pointer rounded-lg hover:ring-2 hover:ring-amber-400/60 transition-all"
                        >
                          <PlayingCard
                            card={config.customSetup.heroCards[slot]}
                            size="md"
                            emptyLabel="Random"
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Community Board Cards */}
                  <div>
                    <div className="text-xs font-medium text-slate-300 mb-2">
                      Community Board (Flop / Turn / River)
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {['F1', 'F2', 'F3', 'Turn', 'River'].map((lbl, idx) => (
                        <button
                          key={lbl}
                          type="button"
                          onClick={() =>
                            setPickerTarget({
                              kind: 'board',
                              slot: idx as 0 | 1 | 2 | 3 | 4,
                            })
                          }
                          className="cursor-pointer rounded-md hover:ring-2 hover:ring-amber-400/60 transition-all"
                        >
                          <PlayingCard
                            card={config.customSetup.boardCards[idx]}
                            size="sm"
                            emptyLabel={lbl}
                          />
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Villain Hole Cards (Optional) */}
                  <div>
                    <div className="text-xs font-medium text-slate-300 mb-2">
                      AI Opponent Cards (Optional — Leave Blank for Random)
                    </div>
                    <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                      {config.opponents.map((opp, idx) => {
                        const seatIdx = idx + 1;
                        const pair = config.customSetup.villainCards[seatIdx] ?? [null, null];
                        return (
                          <div
                            key={opp.id}
                            className="flex items-center justify-between gap-3 py-1.5 px-3 rounded-lg bg-[#0d1217] border border-slate-800"
                          >
                            <span className="text-xs font-medium text-slate-300 truncate">
                              {opp.name} ({SKILL_LABELS[opp.skill]} · {STYLE_LABELS[opp.style]})
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {[0, 1].map((slot) => (
                                <button
                                  key={slot}
                                  type="button"
                                  onClick={() =>
                                    setPickerTarget({
                                      kind: 'villain',
                                      seatIndex: seatIdx,
                                      slot: slot as 0 | 1,
                                    })
                                  }
                                  className="cursor-pointer rounded hover:ring-2 hover:ring-amber-400/60"
                                >
                                  <PlayingCard
                                    card={pair[slot]}
                                    size="xs"
                                    emptyLabel="?"
                                  />
                                </button>
                              ))}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Persistence & Starting Button */}
                  <div className="pt-3 border-t border-slate-800 space-y-3">
                    <label className="inline-flex items-center gap-2.5 text-xs text-slate-300 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={config.customSetup.lockCustomEachHand}
                        onChange={(e) =>
                          onChangeConfig({
                            ...config,
                            customSetup: {
                              ...config.customSetup,
                              lockCustomEachHand: e.target.checked,
                            },
                          })
                        }
                        className="w-4 h-4 rounded border-slate-600 bg-[#0d1217] accent-amber-500 cursor-pointer"
                      />
                      <span>Repeat locked custom cards every hand (drill mode)</span>
                    </label>

                    <div>
                      <label
                        htmlFor="custom-button-seat"
                        className="block text-xs font-medium text-slate-300 mb-1.5"
                      >
                        Starting Dealer Button
                      </label>
                      <select
                        id="custom-button-seat"
                        value={String(config.heroSeatIndex)}
                        onChange={(e) =>
                          onChangeConfig({
                            ...config,
                            heroSeatIndex:
                              e.target.value === 'random' ? 'random' : Number(e.target.value),
                          })
                        }
                        className="w-full h-9 px-3 rounded-lg bg-[#0d1217] border border-slate-700 text-xs text-white focus:outline-none focus:border-emerald-500"
                      >
                        <option value="0">You on Button (BTN)</option>
                        <option value="random">Random Button</option>
                        {config.opponents.map((opp, idx) => (
                          <option key={opp.id} value={String(idx + 1)}>
                            {opp.name} on Button
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              )}
            </section>

            {/* Launch CTA Card */}
            <div className="rounded-xl bg-[#141a21] border border-slate-800 p-5 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Layers className="w-5 h-5 text-emerald-400 shrink-0" />
                <div>
                  <div className="text-sm font-semibold text-white">Ready to Deal</div>
                  <div className="text-xs text-slate-400 font-mono tabular-nums">
                    {config.playerCount}-max · {formatChips(config.startingStack)} chips ·{' '}
                    {currentBlind.smallBlind}/{currentBlind.bigBlind}
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={onStartTournament}
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-sm font-semibold text-white transition-colors cursor-pointer whitespace-nowrap shadow-md"
              >
                <Play className="w-4 h-4 fill-current" />
                Deal First Hand
              </button>
            </div>
          </div>
        </div>
      </main>

      <CardPickerModal
        isOpen={Boolean(pickerTarget)}
        title={getPickerTitle()}
        currentCard={getCurrentPickerCard()}
        usedCardIds={usedCardIds}
        onSelect={handlePickerSelect}
        onClose={() => setPickerTarget(null)}
      />
    </div>
  );
};
