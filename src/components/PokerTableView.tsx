import React, { useEffect, useMemo, useState } from 'react';
import {
  BarChart3,
  Clock,
  FastForward,
  History,
  Pause,
  Play,
  RotateCcw,
  Settings,
  Trophy,
  Volume2,
  VolumeX,
  ArrowRight,
} from 'lucide-react';
import {
  BlindLevel,
  CompletedHandRecord,
  PlayerState,
  TournamentConfig,
} from '../types/poker';
import {
  ActiveHandState,
  calculatePotSlices,
} from '../engine/handEngine';
import { buildPostHandCoachLetter } from '../engine/coachNarrative';
import { buildLiveGuideBriefing } from '../engine/liveGuide';
import { formatChips, getBlindLevel, SKILL_LABELS, STYLE_LABELS } from '../engine/tournament';
import { CoachAvatar } from './CoachAvatar';
import { PlayingCard } from './PlayingCard';

interface PokerTableViewProps {
  config: TournamentConfig;
  handState: ActiveHandState;
  blindLevel: BlindLevel;
  secondsRemaining: number;
  timerPaused: boolean;
  handHistory: CompletedHandRecord[];
  muted: boolean;
  onToggleMute: () => void;
  onToggleTimerPause: () => void;
  onAdvanceBlindLevel: () => void;
  onHeroAction: (
    actionType: 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'all_in',
    targetStreetBet?: number
  ) => void;
  onNextHand: () => void;
  onAnalyzeHand: (record: CompletedHandRecord) => void;
  onBackToSetup: () => void;
  onRestartTournament: () => void;
}

/**
 * Computes responsive seat anchor coordinates (%) around an oval table,
 * always keeping Hero (index 0 in rotated visual order) at bottom-center (50%, 88%).
 */
function getSeatCoordinates(visualIndex: number, totalSeats: number): { left: string; top: string } {
  const angleDeg = 90 + (visualIndex / totalSeats) * 360;
  const rad = (angleDeg * Math.PI) / 180;
  const rx = 43.5; // horizontal ellipse radius %
  const ry = 38.5; // vertical ellipse radius %
  const x = 50 + rx * Math.cos(rad);
  const y = 50 + ry * Math.sin(rad);
  return { left: `${x.toFixed(2)}%`, top: `${y.toFixed(2)}%` };
}

function formatTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const PokerTableView: React.FC<PokerTableViewProps> = ({
  config,
  handState,
  blindLevel,
  secondsRemaining,
  timerPaused,
  handHistory,
  muted,
  onToggleMute,
  onToggleTimerPause,
  onAdvanceBlindLevel,
  onHeroAction,
  onNextHand,
  onAnalyzeHand,
  onBackToSetup,
  onRestartTournament,
}) => {
  const hero = handState.players.find((p) => p.isHero);
  const isHeroTurn =
    !handState.isHandComplete &&
    Boolean(hero) &&
    handState.currentTurnPlayerId === hero?.id;

  const toCall = hero ? Math.max(0, handState.currentHighBet - hero.currentBet) : 0;
  const maxStreetBet = hero ? hero.currentBet + hero.stack : 0;
  const minLegalRaiseTarget = hero
    ? Math.min(
        maxStreetBet,
        handState.currentHighBet === 0
          ? handState.blindLevel.bigBlind
          : handState.currentHighBet + handState.minRaiseDelta
      )
    : 0;

  const [betInput, setBetInput] = useState<number>(minLegalRaiseTarget);
  const [showHistoryDrawer, setShowHistoryDrawer] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [rightRailTab, setRightRailTab] = useState<'guide' | 'log'>('log');
  const [showDebriefNote, setShowDebriefNote] = useState(true);

  const toggleGuide = () => {
    setGuideOpen((prev) => {
      const next = !prev;
      setRightRailTab(next ? 'guide' : 'log');
      return next;
    });
  };

  const liveGuide = useMemo(() => {
    if (!guideOpen || handState.isHandComplete) return null;
    return buildLiveGuideBriefing(handState);
  }, [guideOpen, handState]);

  const postHandLetter = useMemo(() => {
    if (!handState.isHandComplete || !handState.lastCompletedRecord) return null;
    return buildPostHandCoachLetter(handState.lastCompletedRecord);
  }, [handState.isHandComplete, handState.lastCompletedRecord]);

  // Reset post-hand debrief visibility on each new hand
  useEffect(() => {
    setShowDebriefNote(true);
  }, [handState.handNumber]);

  // Sync default bet slider when Hero's turn begins
  useEffect(() => {
    if (isHeroTurn) {
      setBetInput(minLegalRaiseTarget);
    }
  }, [isHeroTurn, minLegalRaiseTarget, handState.street, handState.currentHighBet]);

  // Order players visually clockwise starting with Hero at bottom-center
  const orderedSeats = useMemo(() => {
    const sorted = [...handState.players].sort((a, b) => a.seatIndex - b.seatIndex);
    const heroIdx = sorted.findIndex((p) => p.isHero);
    if (heroIdx <= 0) return sorted;
    return [...sorted.slice(heroIdx), ...sorted.slice(0, heroIdx)];
  }, [handState.players]);

  const potSlices = useMemo(() => calculatePotSlices(handState.players), [handState.players]);

  const survivingCount = handState.players.filter((p) => p.stack > 0).length;
  const heroEliminated = handState.isHandComplete && (!hero || hero.stack === 0);
  const tournamentWon = handState.isHandComplete && survivingCount === 1 && hero && hero.stack > 0;
  const nextBlind = getBlindLevel(blindLevel.level);

  const bestFiveIds = useMemo(() => {
    const ids = new Set<string>();
    if (handState.isHandComplete && handState.wentToShowdown) {
      handState.winners.forEach((w) => w.bestFive.forEach((c) => ids.add(c.id)));
    }
    return ids;
  }, [handState.isHandComplete, handState.wentToShowdown, handState.winners]);

  const potOddsPct =
    toCall > 0 ? ((toCall / (handState.pot + toCall)) * 100).toFixed(1) : '0.0';

  const canRaise = Boolean(hero && hero.stack > toCall);

  // Keyboard shortcuts for crisp play (F = Fold, C = Check/Call, R = Raise/Bet)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isHeroTurn || e.target instanceof HTMLInputElement) return;
      const key = e.key.toLowerCase();
      if (key === 'f' && toCall > 0) {
        onHeroAction('fold');
      } else if (key === 'c') {
        onHeroAction(toCall === 0 ? 'check' : 'call');
      } else if (key === 'r' && canRaise) {
        if (betInput >= maxStreetBet) {
          onHeroAction('all_in');
        } else {
          onHeroAction(handState.currentHighBet === 0 ? 'bet' : 'raise', betInput);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isHeroTurn, toCall, canRaise, betInput, maxStreetBet, handState.currentHighBet, onHeroAction]);

  const setPresetBet = (fractionOfPot: number) => {
    if (!hero) return;
    const potAfterCall = handState.pot + toCall;
    const raw =
      handState.currentHighBet === 0
        ? Math.round(handState.pot * fractionOfPot)
        : handState.currentHighBet + Math.round(potAfterCall * fractionOfPot);
    const clamped = Math.max(minLegalRaiseTarget, Math.min(maxStreetBet, raw));
    setBetInput(clamped);
  };

  const renderSeat = (player: PlayerState, visualIdx: number) => {
    const coords = getSeatCoordinates(visualIdx, orderedSeats.length);
    const isTurn = !handState.isHandComplete && handState.currentTurnPlayerId === player.id;
    const isDealer = handState.buttonSeatIndex === player.seatIndex;
    const revealCards =
      player.isHero || (handState.isHandComplete && handState.wentToShowdown && !player.folded);
    const isWinner =
      handState.isHandComplete &&
      handState.winners.some((w) => w.winnerIds.includes(player.id));

    return (
      <div
        key={player.id}
        style={{ left: coords.left, top: coords.top }}
        className="absolute -translate-x-1/2 -translate-y-1/2 z-10 flex flex-col items-center gap-1.5"
      >
        {/* Hole Cards */}
        <div className="flex items-center -space-x-2">
          {player.holeCards ? (
            <>
              <PlayingCard
                card={player.holeCards[0]}
                faceDown={!revealCards}
                size={player.isHero ? 'md' : 'sm'}
                dimmed={player.folded}
                highlighted={isWinner && bestFiveIds.has(player.holeCards[0].id)}
              />
              <PlayingCard
                card={player.holeCards[1]}
                faceDown={!revealCards}
                size={player.isHero ? 'md' : 'sm'}
                dimmed={player.folded}
                highlighted={isWinner && bestFiveIds.has(player.holeCards[1].id)}
              />
            </>
          ) : null}
        </div>

        {/* Player Plate */}
        <div
          className={`min-w-[144px] max-w-[172px] rounded-lg px-3 py-2 border transition-all shadow-lg ${
            isWinner
              ? 'bg-[#1a261e] border-amber-400 ring-2 ring-amber-400/50'
              : isTurn
                ? 'bg-[#1b242e] border-amber-400 ring-2 ring-amber-400/40'
                : player.folded
                  ? 'bg-[#11161c]/90 border-slate-800/80 opacity-60'
                  : 'bg-[#141b22]/95 border-slate-700/80'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white truncate">
              {player.name}
            </span>
            <span className="text-[11px] font-mono text-slate-400 shrink-0">
              {player.positionLabel}
            </span>
          </div>

          <div className="mt-0.5 flex items-baseline justify-between gap-2">
            <span className="text-sm font-mono font-bold tabular-nums text-emerald-400">
              {formatChips(player.stack)}
            </span>
            <span className="text-[10px] font-mono tabular-nums text-slate-400">
              {(player.stack / blindLevel.bigBlind).toFixed(1)} BB
            </span>
          </div>

          <div className="mt-1 flex items-center justify-between gap-1 text-[10px] text-slate-400">
            <span className="truncate">
              {player.isHero
                ? 'Hero'
                : `${SKILL_LABELS[player.skill]} · ${STYLE_LABELS[player.style]}`}
            </span>
            {isDealer && (
              <span
                className="w-4 h-4 rounded-full bg-amber-400 text-slate-950 font-bold font-mono text-[10px] inline-flex items-center justify-center shrink-0"
                title="Dealer Button"
              >
                D
              </span>
            )}
          </div>

          {/* Explicit text turn or action status (non-hue-only affordance) */}
          {(isTurn || player.lastActionText || isWinner) && (
            <div
              className={`mt-1 pt-1 border-t border-slate-800 text-[11px] font-medium truncate ${
                isWinner
                  ? 'text-amber-300'
                  : isTurn
                    ? 'text-amber-300'
                    : player.allIn
                      ? 'text-rose-300'
                      : 'text-slate-300'
              }`}
            >
              {isWinner
                ? 'Winner'
                : isTurn
                  ? 'Acting...'
                  : player.lastActionText}
            </div>
          )}
        </div>

        {/* Street Bet Chip Badge */}
        {player.currentBet > 0 && (
          <div className="px-2.5 py-0.5 rounded bg-[#0c1116]/95 border border-amber-500/40 text-[11px] font-mono font-semibold tabular-nums text-amber-300 shadow">
            Bet {formatChips(player.currentBet)}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-[#0d1217] text-slate-100 flex flex-col">
      {/* Clean Single-Row Tournament HUD */}
      <header className="border-b border-slate-800 bg-[#10161d] px-5 py-3">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-6">
            <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
              Hold&apos;em Lab
            </span>

            <div className="flex items-center gap-3 text-xs font-mono tabular-nums text-slate-300">
              <span>Hand #{handState.handNumber}</span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="text-amber-300 font-semibold">
                Lvl {blindLevel.level}: {formatChips(blindLevel.smallBlind)} /{' '}
                {formatChips(blindLevel.bigBlind)}
                {config.useAntes && blindLevel.ante > 0
                  ? ` (Ante ${formatChips(blindLevel.ante)})`
                  : ''}
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="text-slate-400">
                Next {formatChips(nextBlind.smallBlind)}/{formatChips(nextBlind.bigBlind)}
              </span>
            </div>
          </div>

          {/* Live 5-Min Blind Countdown */}
          <div className="flex items-center gap-2">
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#0d1217] border border-slate-800 font-mono text-xs tabular-nums">
              <Clock className="w-3.5 h-3.5 text-amber-400" />
              <span className={secondsRemaining <= 30 ? 'text-rose-400 font-semibold' : 'text-white'}>
                {formatTimer(secondsRemaining)}
              </span>
            </div>

            <button
              type="button"
              onClick={onToggleTimerPause}
              className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer"
              title={timerPaused ? 'Resume blind timer' : 'Pause blind timer'}
              aria-label={timerPaused ? 'Resume blind timer' : 'Pause blind timer'}
            >
              {timerPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
            </button>

            <button
              type="button"
              onClick={onAdvanceBlindLevel}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-xs font-medium text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              title="Skip to next blind level"
            >
              <FastForward className="w-3.5 h-3.5" />
              +1 Lvl
            </button>
          </div>

          {/* Utility Actions */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleGuide}
              className={`inline-flex items-center gap-2 pl-1.5 pr-3 py-1 rounded-lg border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                guideOpen
                  ? 'bg-amber-500/20 border-amber-400 text-amber-200'
                  : 'bg-slate-800/80 hover:bg-slate-700 border-slate-700 text-slate-200'
              }`}
              title="Toggle live Mustache Pro Coach Guide"
            >
              <CoachAvatar size="sm" active={guideOpen} className="!w-6 !h-6 !border" />
              <span>Guide {guideOpen ? 'ON' : 'OFF'}</span>
            </button>

            <button
              type="button"
              onClick={onToggleMute}
              className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer"
              aria-label={muted ? 'Unmute sounds' : 'Mute sounds'}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => setShowHistoryDrawer((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              <History className="w-3.5 h-3.5" />
              History ({handHistory.length})
            </button>

            <button
              type="button"
              onClick={onBackToSetup}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Settings className="w-3.5 h-3.5" />
              Setup
            </button>
          </div>
        </div>
      </header>

      {/* Main Arena + Right Action Rail */}
      <div className="flex-1 max-w-[1440px] w-full mx-auto px-4 py-4 grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
        {/* Poker Table Arena */}
        <div className="xl:col-span-9 flex flex-col justify-between gap-4">
          <div className="relative w-full min-h-[540px] sm:min-h-[600px] flex items-center justify-center py-10 px-6">
            {/* Mahogany Rail + Emerald Speed-Cloth Oval */}
            <div className="relative w-full max-w-[920px] h-[420px] sm:h-[460px] rounded-[240px] p-4 bg-gradient-to-b from-[#3d2518] to-[#23140c] shadow-[0_24px_60px_rgba(0,0,0,0.65)] border border-[#593826]/70">
              <div className="w-full h-full rounded-[224px] poker-felt-bg border-2 border-emerald-950/90 shadow-[inset_0_0_50px_rgba(0,0,0,0.55)] relative flex flex-col items-center justify-center">
                {/* Pot & Side Pots Display */}
                <div className="mb-4 text-center">
                  <div className="text-[11px] font-medium tracking-wide text-emerald-200/75">
                    Total Pot
                  </div>
                  <div className="text-2xl font-mono font-bold tabular-nums text-amber-300 drop-shadow">
                    {formatChips(handState.pot)}
                  </div>
                  {potSlices.length > 1 && (
                    <div className="mt-1 flex items-center justify-center gap-3 text-[11px] font-mono tabular-nums text-emerald-100/80">
                      {potSlices.map((s) => (
                        <span key={s.label}>
                          {s.label}: {formatChips(s.amount)}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* 5 Community Board Cards */}
                <div className="flex items-center gap-2 sm:gap-2.5">
                  {[0, 1, 2, 3, 4].map((idx) => {
                    const card = handState.board[idx] ?? null;
                    return (
                      <PlayingCard
                        key={idx}
                        card={card}
                        size="md"
                        highlighted={Boolean(card && bestFiveIds.has(card.id))}
                        emptyLabel={idx < 3 ? 'Flop' : idx === 3 ? 'Turn' : 'River'}
                      />
                    );
                  })}
                </div>

                {/* Current Street Label */}
                <div className="mt-3 text-xs font-medium text-emerald-100/60 capitalize">
                  {handState.street === 'preflop' ? 'Pre-Flop' : handState.street}
                </div>
              </div>
            </div>

            {/* Seated Players */}
            {orderedSeats.map((p, idx) => renderSeat(p, idx))}

            {/* Clickable Mustache Pro Coach Toggle right on the table corner */}
            <button
              type="button"
              onClick={toggleGuide}
              className={`absolute left-2 bottom-2 z-20 flex items-center gap-2.5 pl-1.5 pr-3.5 py-1.5 rounded-full border shadow-xl transition-all cursor-pointer ${
                guideOpen
                  ? 'bg-[#1c242e] border-amber-400 text-amber-200 ring-2 ring-amber-400/30'
                  : 'bg-[#141a21]/95 hover:bg-[#1a222b] border-slate-700 text-slate-200'
              }`}
              title="Click to ask the Pro Coach for live guidance"
            >
              <CoachAvatar size="sm" active={guideOpen} />
              <div className="text-left leading-tight">
                <div className="text-xs font-semibold">Pro Guide</div>
                <div className="text-[10px] text-slate-400">
                  {guideOpen ? 'Coaching Live' : 'Click for help'}
                </div>
              </div>
            </button>
          </div>

          {/* Bottom Controls: Either Hero Action Bar OR Hand Complete Summary */}
          {handState.isHandComplete ? (
            <div className="space-y-3">
              <div className="rounded-xl bg-[#141a21] border border-slate-700/80 p-4 sm:p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-xl">
                <div className="space-y-1">
                  {tournamentWon ? (
                    <div className="flex items-center gap-2 text-amber-400 font-semibold text-base">
                      <Trophy className="w-5 h-5" />
                      Tournament Victory! You captured all {formatChips(hero?.stack ?? 0)} chips.
                    </div>
                  ) : heroEliminated ? (
                    <div className="text-rose-400 font-semibold text-base">
                      Eliminated from Tournament on Hand #{handState.handNumber}.
                    </div>
                  ) : null}

                  {handState.winners.map((w, idx) => (
                    <div key={idx} className="text-sm text-slate-200">
                      <span className="font-semibold text-amber-300">
                        {w.winnerNames.join(' & ')}
                      </span>{' '}
                      {w.winnerIds.length > 1 ? 'split' : 'wins'}{' '}
                      <span className="font-mono tabular-nums font-semibold text-white">
                        {formatChips(w.potAmount)}
                      </span>{' '}
                      ({w.potLabel}) — <span className="text-slate-300">{w.detailedName}</span>
                    </div>
                  ))}

                  {handState.lastCompletedRecord && (
                    <div className="text-xs text-slate-400 font-mono tabular-nums">
                      Hand Accuracy: {handState.lastCompletedRecord.analysis.accuracyPct.toFixed(1)}% ·{' '}
                      {handState.lastCompletedRecord.analysis.summaryHeadline}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  {postHandLetter && (
                    <button
                      type="button"
                      onClick={() => setShowDebriefNote((v) => !v)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
                    >
                      {showDebriefNote ? 'Hide Coach Debrief' : 'Read Coach Debrief'}
                    </button>
                  )}

                  {handState.lastCompletedRecord && (
                    <button
                      type="button"
                      onClick={() => onAnalyzeHand(handState.lastCompletedRecord!)}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap shadow-sm"
                    >
                      <BarChart3 className="w-4 h-4" />
                      Step-by-Step Review
                    </button>
                  )}

                  {tournamentWon || heroEliminated ? (
                    <button
                      type="button"
                      onClick={onRestartTournament}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      <RotateCcw className="w-4 h-4" />
                      Play New Tournament
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onNextHand}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition-colors cursor-pointer whitespace-nowrap"
                    >
                      Next Hand
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>

              {/* Separate Post-Hand Message from Coach Rico */}
              {postHandLetter && showDebriefNote && (
                <div className="rounded-xl bg-[#141a21] border border-amber-500/35 p-4 sm:p-5 shadow-xl space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
                    <div className="flex items-center gap-3">
                      <CoachAvatar size="md" active />
                      <div>
                        <div className="text-xs font-semibold text-amber-400">
                          Message from Coach Rico · Hand Debrief
                        </div>
                        <div className="text-sm font-semibold text-white">
                          {postHandLetter.subjectLine}
                        </div>
                      </div>
                    </div>
                  </div>

                  <p className="text-sm text-slate-100 leading-relaxed">
                    {postHandLetter.openingVerdict}
                  </p>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs leading-relaxed">
                    <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-3.5 space-y-1">
                      <div className="font-semibold text-emerald-300">How the Hand Went</div>
                      <p className="text-slate-300">{postHandLetter.howTheGameWent}</p>
                    </div>
                    <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-3.5 space-y-1">
                      <div className="font-semibold text-sky-300">Why It Ended That Way</div>
                      <p className="text-slate-300">{postHandLetter.whyItEndedThatWay}</p>
                    </div>
                  </div>

                  <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-3.5 text-xs leading-relaxed space-y-1.5">
                    <div>
                      <span className="font-semibold text-amber-300">Key Moment: </span>
                      <span className="text-slate-200">{postHandLetter.keyMomentSpotlight}</span>
                    </div>
                    <div className="pt-1.5 border-t border-slate-800/80">
                      <span className="font-semibold text-emerald-300">For Next Hand: </span>
                      <span className="text-slate-300">{postHandLetter.nextHandTakeaway}</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          ) : isHeroTurn && hero ? (
            <div className="rounded-xl bg-[#141a21] border border-slate-700/80 p-4 shadow-xl space-y-3">
              {/* Top Row: Quick Sizing Presets + Slider */}
              {canRaise && (
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-800">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setBetInput(minLegalRaiseTarget)}
                      className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-mono text-slate-200 cursor-pointer"
                    >
                      Min
                    </button>
                    <button
                      type="button"
                      onClick={() => setPresetBet(0.33)}
                      className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-mono text-slate-200 cursor-pointer"
                    >
                      1/3 Pot
                    </button>
                    <button
                      type="button"
                      onClick={() => setPresetBet(0.5)}
                      className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-mono text-slate-200 cursor-pointer"
                    >
                      1/2 Pot
                    </button>
                    <button
                      type="button"
                      onClick={() => setPresetBet(0.75)}
                      className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-mono text-slate-200 cursor-pointer"
                    >
                      3/4 Pot
                    </button>
                    <button
                      type="button"
                      onClick={() => setPresetBet(1)}
                      className="px-2.5 py-1.5 rounded-md bg-slate-800 hover:bg-slate-700 text-xs font-mono text-slate-200 cursor-pointer"
                    >
                      Pot
                    </button>
                    <button
                      type="button"
                      onClick={() => setBetInput(maxStreetBet)}
                      className="px-2.5 py-1.5 rounded-md bg-rose-950/70 hover:bg-rose-900/80 border border-rose-700/50 text-xs font-mono text-rose-200 cursor-pointer"
                    >
                      All-In
                    </button>
                  </div>

                  <div className="flex items-center gap-3 flex-1 min-w-[220px] max-w-md">
                    <input
                      type="range"
                      min={minLegalRaiseTarget}
                      max={maxStreetBet}
                      step={Math.min(50, blindLevel.smallBlind)}
                      value={betInput}
                      onChange={(e) => setBetInput(Number(e.target.value))}
                      className="poker-slider flex-1"
                      aria-label="Bet or raise amount slider"
                    />
                    <input
                      type="number"
                      min={minLegalRaiseTarget}
                      max={maxStreetBet}
                      value={betInput}
                      onChange={(e) =>
                        setBetInput(
                          Math.max(minLegalRaiseTarget, Math.min(maxStreetBet, Number(e.target.value)))
                        )
                      }
                      className="w-24 px-2.5 py-1.5 rounded-md bg-[#0d1217] border border-slate-700 text-xs font-mono tabular-nums text-white text-right"
                      aria-label="Bet or raise amount input"
                    />
                  </div>
                </div>
              )}

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs text-slate-400 font-mono tabular-nums">
                  {toCall > 0
                    ? `To call: ${formatChips(Math.min(hero.stack, toCall))} · Pot Odds: ${potOddsPct}%`
                    : `Action is on you · Pot: ${formatChips(handState.pot)}`}
                </div>

                <div className="flex items-center gap-2.5">
                  {toCall > 0 && (
                    <button
                      type="button"
                      onClick={() => onHeroAction('fold')}
                      className="px-5 py-3 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-600 text-sm font-semibold text-slate-200 transition-colors cursor-pointer min-h-[44px] whitespace-nowrap"
                    >
                      Fold (F)
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => onHeroAction(toCall === 0 ? 'check' : 'call')}
                    className="px-6 py-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-sm font-semibold text-white transition-colors cursor-pointer min-h-[44px] whitespace-nowrap font-mono tabular-nums"
                  >
                    {toCall === 0
                      ? 'Check (C)'
                      : `Call ${formatChips(Math.min(hero.stack, toCall))} (C)`}
                  </button>

                  {canRaise && (
                    <button
                      type="button"
                      onClick={() =>
                        betInput >= maxStreetBet
                          ? onHeroAction('all_in')
                          : onHeroAction(handState.currentHighBet === 0 ? 'bet' : 'raise', betInput)
                      }
                      className="px-6 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 text-sm font-semibold transition-colors cursor-pointer min-h-[44px] whitespace-nowrap font-mono tabular-nums"
                    >
                      {betInput >= maxStreetBet
                        ? `All-In ${formatChips(maxStreetBet)}`
                        : `${handState.currentHighBet === 0 ? 'Bet' : 'Raise to'} ${formatChips(
                            betInput
                          )} (R)`}
                    </button>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl bg-[#141a21] border border-slate-800 px-5 py-3.5 text-sm text-slate-400 flex items-center justify-between">
              <span>Waiting for AI opponent action...</span>
              <span className="font-mono text-xs tabular-nums">
                Active players: {handState.players.filter((p) => !p.folded).length}
              </span>
            </div>
          )}
        </div>

        {/* Right Column: Live Pro Coach Guide & Hand Action Log */}
        <aside className="xl:col-span-3 rounded-xl bg-[#141a21] border border-slate-800 p-4 flex flex-col max-h-[680px]">
          <div className="pb-3 border-b border-slate-800 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1 p-1 bg-[#0d1217] rounded-lg border border-slate-800 w-full">
              <button
                type="button"
                onClick={() => {
                  if (!guideOpen) setGuideOpen(true);
                  setRightRailTab('guide');
                }}
                className={`flex-1 py-1.5 px-2 rounded text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  rightRailTab === 'guide' && guideOpen
                    ? 'bg-amber-500 text-slate-950'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Pro Guide
              </button>
              <button
                type="button"
                onClick={() => setRightRailTab('log')}
                className={`flex-1 py-1.5 px-2 rounded text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  rightRailTab === 'log' || !guideOpen
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                Action Log ({handState.actions.length})
              </button>
            </div>
          </div>

          {rightRailTab === 'guide' && guideOpen ? (
            <div className="mt-3 flex-1 overflow-y-auto space-y-3.5 pr-1">
              {/* Coach Header */}
              <div className="flex items-center gap-3 pb-3 border-b border-slate-800/80">
                <CoachAvatar size="md" active />
                <div className="min-w-0">
                  <div className="text-[11px] font-semibold text-amber-400">
                    Coach Rico · Pro Guide
                  </div>
                  <div className="text-sm font-semibold text-white leading-snug">
                    {handState.isHandComplete
                      ? 'Hand Complete'
                      : liveGuide
                        ? liveGuide.headline
                        : hero?.folded
                          ? 'You Folded This Hand'
                          : 'Waiting on Deal'}
                  </div>
                </div>
              </div>

              {handState.isHandComplete ? (
                <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-3.5 text-xs text-slate-300 leading-relaxed">
                  Hand wrapped up! Click <span className="font-semibold text-amber-300">Analyze Hand</span> below the table and I&apos;ll walk you through every move step by step.
                </div>
              ) : !liveGuide ? (
                <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-3.5 text-xs text-slate-400 leading-relaxed">
                  You&apos;re out of this pot — watch how the remaining AI players size their bets on later streets so you can exploit their habits next hand.
                </div>
              ) : (
                <>
                  {/* 3 Quick Vital Numbers with Beginner Translations */}
                  <div className="grid grid-cols-3 gap-2">
                    <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-2 text-center">
                      <div className="text-[10px] text-slate-400">Win Chance</div>
                      <div className="text-sm font-mono font-bold tabular-nums text-emerald-400">
                        {liveGuide.rangeBreakdown.equityPct.toFixed(0)}%
                      </div>
                      <div className="text-[9px] text-slate-500">
                        {liveGuide.rangeBreakdown.equityPct >= 55 ? 'Favorite' : 'Underdog'}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-2 text-center">
                      <div className="text-[10px] text-slate-400">Price Needed</div>
                      <div className="text-sm font-mono font-bold tabular-nums text-white">
                        {liveGuide.potOddsPct > 0 ? `${liveGuide.potOddsPct.toFixed(0)}%` : 'Free'}
                      </div>
                      <div className="text-[9px] text-slate-500">Pot Odds</div>
                    </div>
                    <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-2 text-center">
                      <div className="text-[10px] text-slate-400">Stack / Pot</div>
                      <div className="text-sm font-mono font-bold tabular-nums text-amber-300">
                        {liveGuide.spr.toFixed(1)}x
                      </div>
                      <div className="text-[9px] text-slate-500">SPR</div>
                    </div>
                  </div>

                  {/* Layer 1: The Big Picture */}
                  <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-3 space-y-1.5">
                    <div className="text-[11px] font-semibold text-emerald-400">
                      1. The Big Picture
                    </div>
                    <p className="text-xs text-slate-100 leading-relaxed">
                      {liveGuide.bigPicture}
                    </p>
                    <p className="text-[11px] text-slate-400 leading-relaxed pt-1 border-t border-slate-800/80">
                      {liveGuide.boardDynamicsNote}
                    </p>
                    {liveGuide.drawsSummary && (
                      <p className="text-[11px] text-amber-300 font-medium pt-0.5">
                        Draws: {liveGuide.drawsSummary}
                      </p>
                    )}
                  </div>

                  {/* Layer 2: Multi-Level Thinking (Levels 1 -> 3) */}
                  <div className="rounded-lg bg-[#0d1217] border border-amber-500/30 p-3 space-y-2">
                    <div className="text-[11px] font-semibold text-amber-400">
                      2. Multi-Level Thinking
                    </div>
                    <div className="space-y-1.5 text-[11px] leading-relaxed">
                      <div>
                        <span className="font-semibold text-emerald-300">
                          Level 1 (Your Hand &amp; Blockers):{' '}
                        </span>
                        <span className="text-slate-200">
                          {liveGuide.multiLevel.level1HandAndBlockers}
                        </span>
                      </div>
                      <div className="pt-1 border-t border-slate-800/70">
                        <span className="font-semibold text-sky-300">
                          Level 2 (Their Range &amp; Sizing):{' '}
                        </span>
                        <span className="text-slate-200">
                          {liveGuide.multiLevel.level2TheirRange}
                        </span>
                      </div>
                      <div className="pt-1 border-t border-slate-800/70">
                        <span className="font-semibold text-amber-300">
                          Level 3 (Your Image &amp; Story):{' '}
                        </span>
                        <span className="text-slate-200">
                          {liveGuide.multiLevel.level3YourImageAndStory}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Layer 3: Full Pro Thought Process (Step-by-Step Inner Monologue) */}
                  <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-3 space-y-2">
                    <div className="text-[11px] font-semibold text-emerald-300">
                      3. Pro&apos;s Step-by-Step Thought Process
                    </div>
                    <div className="space-y-2 text-[11px] leading-relaxed">
                      {liveGuide.thoughtProcess.map((tp, idx) => (
                        <div
                          key={idx}
                          className={idx > 0 ? 'pt-1.5 border-t border-slate-800/70' : ''}
                        >
                          <div className="font-semibold text-white">{tp.title}</div>
                          <p className="text-slate-300 mt-0.5">{tp.thought}</p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Layer 4: What You Could Do */}
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-slate-300">
                      4. Recommended Lines &amp; Why
                    </div>
                    {liveGuide.options.map((opt, idx) => (
                      <div
                        key={idx}
                        className={`rounded-lg border p-2.5 ${
                          opt.verdict === 'recommended'
                            ? 'bg-emerald-950/35 border-emerald-500/45'
                            : opt.verdict === 'viable'
                              ? 'bg-[#0d1217] border-slate-700'
                              : 'bg-rose-950/20 border-rose-900/40'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                          <span className="text-white">{opt.label}</span>
                          <span
                            className={`text-[10px] uppercase tracking-wide ${
                              opt.verdict === 'recommended'
                                ? 'text-emerald-400'
                                : opt.verdict === 'viable'
                                  ? 'text-amber-300'
                                  : 'text-rose-400'
                            }`}
                          >
                            {opt.verdict === 'recommended'
                              ? 'Best Line'
                              : opt.verdict === 'viable'
                                ? 'Playable'
                                : 'Avoid'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">
                          {opt.summary}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Layer 5: Why These Numbers Matter */}
                  <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-3 space-y-2">
                    <div className="text-[11px] font-semibold text-sky-300">
                      5. The Math &amp; Stack Depth
                    </div>
                    <ol className="space-y-2 text-[11px] text-slate-300 leading-relaxed list-decimal list-inside">
                      {liveGuide.whyNumbersMatter.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ol>
                  </div>

                  {/* Layer 6: Opponent Read, Plan & Possibilities */}
                  <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-3 space-y-2.5">
                    <div>
                      <div className="text-[11px] font-semibold text-sky-400">
                        6. Exploiting This Opponent
                      </div>
                      <p className="text-xs text-slate-300 mt-0.5 leading-relaxed">
                        {liveGuide.opponentRead}
                      </p>
                    </div>
                    <div className="pt-2 border-t border-slate-800">
                      <div className="text-[11px] font-semibold text-amber-400">
                        7. Next-Street Plan &amp; Runouts
                      </div>
                      <p className="text-xs text-slate-200 mt-0.5 leading-relaxed">
                        {liveGuide.plan}
                      </p>
                      <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">
                        {liveGuide.possibilities}
                      </p>
                    </div>
                  </div>
                </>
              )}
            </div>
          ) : (
            <div className="mt-3 flex-1 overflow-y-auto space-y-1.5 pr-1 text-xs">
              {handState.actions.map((act) => (
                <div
                  key={act.index}
                  className={`px-2.5 py-1.5 rounded-md flex items-center justify-between gap-2 ${
                    act.isHero ? 'bg-emerald-950/50 border border-emerald-800/40' : 'bg-[#0d1217]'
                  }`}
                >
                  <div className="truncate">
                    <span className="font-mono text-[10px] text-slate-500 mr-1.5 uppercase">
                      {act.street.slice(0, 3)}
                    </span>
                    <span className={act.isHero ? 'font-semibold text-emerald-300' : 'text-slate-200'}>
                      {act.actorName}
                    </span>{' '}
                    <span className="text-slate-400">({act.position})</span>
                  </div>

                  <span className="font-mono tabular-nums text-slate-200 shrink-0">
                    {act.type === 'post_sb'
                      ? `SB ${formatChips(act.amount)}`
                      : act.type === 'post_bb'
                        ? `BB ${formatChips(act.amount)}`
                        : act.type === 'post_ante'
                          ? `Ante ${formatChips(act.amount)}`
                          : act.type === 'fold'
                            ? 'Fold'
                            : act.type === 'check'
                              ? 'Check'
                              : act.type === 'call'
                                ? `Call ${formatChips(act.amount)}`
                                : act.type === 'all_in'
                                  ? `All-In ${formatChips(act.totalStreetBet)}`
                                  : `${act.type === 'bet' ? 'Bet' : 'Raise'} ${formatChips(
                                      act.totalStreetBet
                                    )}`}
                  </span>
                </div>
              ))}
            </div>
          )}
        </aside>
      </div>

      {/* Hand History Drawer Modal */}
      {showHistoryDrawer && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Hand History"
        >
          <div className="w-full max-w-md bg-[#141a21] border-l border-slate-800 h-full p-5 flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <h3 className="text-lg font-semibold text-white">Completed Hands</h3>
              <button
                type="button"
                onClick={() => setShowHistoryDrawer(false)}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-200 cursor-pointer"
              >
                Close
              </button>
            </div>

            <div className="mt-4 flex-1 overflow-y-auto space-y-2.5">
              {handHistory.length === 0 ? (
                <p className="text-sm text-slate-400 py-8 text-center">
                  No completed hands yet. Finish a hand to review its analysis.
                </p>
              ) : (
                [...handHistory].reverse().map((rec) => (
                  <button
                    key={rec.handNumber}
                    type="button"
                    onClick={() => {
                      setShowHistoryDrawer(false);
                      onAnalyzeHand(rec);
                    }}
                    className="w-full text-left p-3.5 rounded-lg bg-[#0d1217] hover:bg-slate-900 border border-slate-800 hover:border-amber-500/50 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold text-white">
                        Hand #{rec.handNumber} · {rec.blindLevel.smallBlind}/
                        {rec.blindLevel.bigBlind}
                      </span>
                      <span
                        className={`font-mono tabular-nums font-semibold ${
                          rec.heroNetChips >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {rec.heroNetChips >= 0 ? '+' : ''}
                        {formatChips(rec.heroNetChips)} chips
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-xs text-slate-400">
                      <span>
                        {rec.heroHoleCards.map((c) => c.id).join(' ')} · Accuracy{' '}
                        {rec.analysis.accuracyPct.toFixed(0)}%
                      </span>
                      <span className="text-amber-400 font-medium">Review →</span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
