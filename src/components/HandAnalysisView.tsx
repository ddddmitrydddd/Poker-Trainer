import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crosshair,
  Eye,
  EyeOff,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  TrendingUp,
  Trophy,
  XCircle,
  Zap,
} from 'lucide-react';
import {
  ActionEvaluation,
  Card,
  CompletedHandRecord,
  HandAction,
  MoveClassification,
  Street,
} from '../types/poker';
import { formatChips, SKILL_LABELS, STYLE_LABELS } from '../engine/tournament';
import { formatCardText, formatHoleText } from '../engine/cards';
import {
  buildLayeredCoachReview,
  buildPostHandCoachLetter,
  explainOpponentStyleForBeginner,
  explainPositionForBeginner,
} from '../engine/coachNarrative';
import { CoachAvatar } from './CoachAvatar';
import { PlayingCard } from './PlayingCard';

interface HandAnalysisViewProps {
  record: CompletedHandRecord;
  allRecords: CompletedHandRecord[];
  canContinueTournament: boolean;
  onSelectRecord: (rec: CompletedHandRecord) => void;
  onBackToTable: () => void;
  onNextHand: () => void;
  onPracticeSpot: (heroCards: [Card, Card], boardCards: Card[]) => void;
}

const CLASS_META: Record<
  MoveClassification,
  { symbol: string; label: string; textCls: string; bgCls: string; borderCls: string; dotCls: string }
> = {
  brilliant: {
    symbol: '!!',
    label: 'Brilliant',
    textCls: 'text-cyan-300',
    bgCls: 'bg-cyan-950/60',
    borderCls: 'border-cyan-500/50',
    dotCls: 'bg-cyan-400',
  },
  great: {
    symbol: '!',
    label: 'Great',
    textCls: 'text-sky-300',
    bgCls: 'bg-sky-950/60',
    borderCls: 'border-sky-500/50',
    dotCls: 'bg-sky-400',
  },
  best: {
    symbol: '★',
    label: 'Best',
    textCls: 'text-emerald-300',
    bgCls: 'bg-emerald-950/60',
    borderCls: 'border-emerald-500/50',
    dotCls: 'bg-emerald-400',
  },
  good: {
    symbol: '✓',
    label: 'Good',
    textCls: 'text-emerald-200',
    bgCls: 'bg-emerald-950/35',
    borderCls: 'border-emerald-700/40',
    dotCls: 'bg-emerald-300',
  },
  inaccuracy: {
    symbol: '?!',
    label: 'Inaccuracy',
    textCls: 'text-amber-300',
    bgCls: 'bg-amber-950/50',
    borderCls: 'border-amber-500/50',
    dotCls: 'bg-amber-400',
  },
  mistake: {
    symbol: '?',
    label: 'Mistake',
    textCls: 'text-orange-300',
    bgCls: 'bg-orange-950/50',
    borderCls: 'border-orange-500/50',
    dotCls: 'bg-orange-400',
  },
  blunder: {
    symbol: '??',
    label: 'Blunder',
    textCls: 'text-rose-300',
    bgCls: 'bg-rose-950/60',
    borderCls: 'border-rose-500/50',
    dotCls: 'bg-rose-500',
  },
};

function formatActionShort(type: string, amount: number, totalStreetBet: number): string {
  switch (type) {
    case 'post_sb':
      return `Posted SB ${formatChips(amount)}`;
    case 'post_bb':
      return `Posted BB ${formatChips(amount)}`;
    case 'post_ante':
      return `Posted Ante ${formatChips(amount)}`;
    case 'fold':
      return 'Folded';
    case 'check':
      return 'Checked';
    case 'call':
      return `Called ${formatChips(amount)}`;
    case 'bet':
      return `Bet ${formatChips(totalStreetBet)}`;
    case 'raise':
      return `Raised to ${formatChips(totalStreetBet)}`;
    case 'all_in':
      return `All-In (${formatChips(totalStreetBet)})`;
    default:
      return type;
  }
}

function buildContextLeadIn(
  action: HandAction,
  allActions: HandAction[],
  heroHole: [Card, Card]
): string {
  const streetLabel =
    action.street === 'preflop'
      ? 'Pre-Flop'
      : action.street.charAt(0).toUpperCase() + action.street.slice(1);

  const priorOnStreet = allActions.filter(
    (a) => a.street === action.street && a.index < action.index && a.isVoluntary
  );

  const recentEvents = priorOnStreet
    .slice(-3)
    .map(
      (a) =>
        `${a.actorName} ${formatActionShort(a.type, a.amount, a.totalStreetBet).toLowerCase()}`
    );

  const boardDesc =
    action.boardSnapshot.length > 0
      ? ` on ${action.boardSnapshot.map((c) => formatCardText(c)).join(' ')}`
      : '';

  const setupSentence =
    recentEvents.length > 0
      ? `${streetLabel}${boardDesc}: ${recentEvents.join(', ')}.`
      : action.street === 'preflop'
        ? `${streetLabel}: blinds are posted and action reaches ${action.isHero ? 'you' : action.actorName} (${action.position}).`
        : `${streetLabel} dealt${boardDesc}: first action is on ${action.isHero ? 'you' : action.actorName} (${action.position}).`;

  if (action.isHero) {
    const facingText =
      action.toCallBefore > 0
        ? `You hold ${formatHoleText(heroHole)} and face ${formatChips(action.toCallBefore)} to call into a ${formatChips(action.potBefore)} pot.`
        : `Checked to you in a ${formatChips(action.potBefore)} pot with ${formatHoleText(heroHole)}.`;
    return `${setupSentence} ${facingText}`;
  }

  return setupSentence;
}

export const HandAnalysisView: React.FC<HandAnalysisViewProps> = ({
  record,
  allRecords,
  canContinueTournament,
  onSelectRecord,
  onBackToTable,
  onNextHand,
  onPracticeSpot,
}) => {
  const { analysis } = record;

  const [activeTab, setActiveTab] = useState<'hand' | 'debrief' | 'session'>('hand');
  const [stepMode, setStepMode] = useState<'hero' | 'all'>(() =>
    analysis.evaluations.length > 0 ? 'hero' : 'all'
  );
  const [stepCursor, setStepCursor] = useState<number>(0);
  const [revealVillains, setRevealVillains] = useState<boolean>(true);
  const [isAutoPlaying, setIsAutoPlaying] = useState<boolean>(false);
  const [showFullMath, setShowFullMath] = useState<boolean>(false);

  const walkthroughActions = useMemo(() => {
    if (stepMode === 'hero' && analysis.evaluations.length > 0) {
      return analysis.evaluations.map((e) => e.heroAction);
    }
    return record.actions;
  }, [stepMode, analysis.evaluations, record.actions]);

  useEffect(() => {
    const hasHeroDecisions = record.analysis.evaluations.length > 0;
    setStepMode(hasHeroDecisions ? 'hero' : 'all');
    setStepCursor(0);
    setIsAutoPlaying(false);
  }, [record.handNumber, record.analysis.evaluations.length]);

  const isOnFinalRecap = stepCursor >= walkthroughActions.length;
  const selectedAction = isOnFinalRecap
    ? record.actions[record.actions.length - 1]
    : walkthroughActions[Math.max(0, stepCursor)] ?? record.actions[0];

  const evalByActionIndex = useMemo(() => {
    const map = new Map<number, ActionEvaluation>();
    for (const ev of analysis.evaluations) {
      map.set(ev.actionIndex, ev);
    }
    return map;
  }, [analysis.evaluations]);

  const selectedPlayStep = useMemo(
    () =>
      analysis.playByPlay.find((p) => p.actionIndex === selectedAction?.index) ??
      analysis.playByPlay[analysis.playByPlay.length - 1] ??
      null,
    [analysis.playByPlay, selectedAction]
  );

  const selectedHeroEval = selectedAction
    ? evalByActionIndex.get(selectedAction.index) ?? null
    : null;

  const primaryOppForHeroEval = useMemo(() => {
    if (!selectedHeroEval) return null;
    const oppIds = selectedHeroEval.heroAction.activeOpponentIds;
    if (oppIds.length !== 1) return null;
    const found = record.playersAtStart.find((p) => p.id === oppIds[0]);
    return found ? { name: found.name, style: found.style, skill: found.skill } : null;
  }, [selectedHeroEval, record.playersAtStart]);

  const heroStartingStackBB = useMemo(() => {
    const heroStart = record.playersAtStart.find((p) => p.isHero);
    if (!heroStart || record.blindLevel.bigBlind <= 0) return 40;
    return heroStart.startingStack / record.blindLevel.bigBlind;
  }, [record.playersAtStart, record.blindLevel.bigBlind]);

  const layeredCoach = useMemo(() => {
    if (!selectedHeroEval) return null;
    const priorActions = record.actions.filter((a) => a.index < selectedHeroEval.actionIndex);
    return buildLayeredCoachReview(
      selectedHeroEval,
      record.heroHoleCards,
      primaryOppForHeroEval,
      priorActions,
      heroStartingStackBB
    );
  }, [
    selectedHeroEval,
    record.heroHoleCards,
    record.actions,
    primaryOppForHeroEval,
    heroStartingStackBB,
  ]);

  const postHandLetter = useMemo(() => buildPostHandCoachLetter(record), [record]);

  const selectedActorProfile = useMemo(() => {
    if (!selectedAction) return null;
    return record.playersAtStart.find((p) => p.id === selectedAction.actorId) ?? null;
  }, [selectedAction, record.playersAtStart]);

  const goToCursor = (next: number) => {
    const maxCursor = walkthroughActions.length;
    setStepCursor(Math.max(0, Math.min(maxCursor, next)));
  };

  const jumpToActionIndex = (actionIndex: number) => {
    setIsAutoPlaying(false);
    const inCurrentMode = walkthroughActions.findIndex((a) => a.index === actionIndex);
    if (inCurrentMode !== -1) {
      setStepCursor(inCurrentMode);
      return;
    }
    setStepMode('all');
    const inAll = record.actions.findIndex((a) => a.index === actionIndex);
    setStepCursor(inAll !== -1 ? inAll : 0);
  };

  useEffect(() => {
    if (!isAutoPlaying || activeTab !== 'hand') return;
    if (stepCursor >= walkthroughActions.length) {
      setIsAutoPlaying(false);
      return;
    }
    const t = window.setTimeout(() => {
      goToCursor(stepCursor + 1);
    }, 1700);
    return () => window.clearTimeout(t);
  }, [isAutoPlaying, stepCursor, walkthroughActions.length, activeTab]);

  useEffect(() => {
    if (activeTab !== 'hand') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        setIsAutoPlaying(false);
        goToCursor(stepCursor - 1);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        setIsAutoPlaying(false);
        goToCursor(stepCursor + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeTab, stepCursor, walkthroughActions.length]);

  const renderClassificationIcon = (cls: MoveClassification) => {
    if (cls === 'brilliant' || cls === 'great') return <Sparkles className="w-4 h-4" />;
    if (cls === 'best' || cls === 'good') return <CheckCircle2 className="w-4 h-4" />;
    if (cls === 'inaccuracy' || cls === 'mistake') return <AlertTriangle className="w-4 h-4" />;
    return <XCircle className="w-4 h-4" />;
  };

  const sessionStats = useMemo(() => {
    const totalHands = allRecords.length;
    const totalNetChips = allRecords.reduce((s, r) => s + r.heroNetChips, 0);
    const totalNetBB = allRecords.reduce((s, r) => s + r.heroNetBB, 0);
    const avgAccuracy =
      totalHands > 0
        ? allRecords.reduce((s, r) => s + r.analysis.accuracyPct, 0) / totalHands
        : 100;
    const totalEvLossBB = allRecords.reduce((s, r) => s + r.analysis.totalEvLossBB, 0);

    const byStreet: Record<
      'preflop' | 'flop' | 'turn' | 'river',
      { decisions: number; evLossBB: number; leaks: number }
    > = {
      preflop: { decisions: 0, evLossBB: 0, leaks: 0 },
      flop: { decisions: 0, evLossBB: 0, leaks: 0 },
      turn: { decisions: 0, evLossBB: 0, leaks: 0 },
      river: { decisions: 0, evLossBB: 0, leaks: 0 },
    };

    for (const rec of allRecords) {
      for (const ev of rec.analysis.evaluations) {
        const st = ev.street as Street;
        if (st === 'preflop' || st === 'flop' || st === 'turn' || st === 'river') {
          byStreet[st].decisions++;
          byStreet[st].evLossBB += ev.evLossBB;
          if (
            ev.classification === 'inaccuracy' ||
            ev.classification === 'mistake' ||
            ev.classification === 'blunder'
          ) {
            byStreet[st].leaks++;
          }
        }
      }
    }

    return { totalHands, totalNetChips, totalNetBB, avgAccuracy, totalEvLossBB, byStreet };
  }, [allRecords]);

  const liveRangeBreakdown = selectedPlayStep?.heroRangeBreakdown ?? {
    winPct: 50,
    tiePct: 0,
    losePct: 50,
    equityPct: 50,
  };
  const liveActualBreakdown = selectedPlayStep?.heroActualBreakdown ?? null;
  const displayEvalBarWinPct =
    revealVillains && liveActualBreakdown
      ? liveActualBreakdown.winPct
      : liveRangeBreakdown.winPct;
  const displayEvalBarTiePct =
    revealVillains && liveActualBreakdown
      ? liveActualBreakdown.tiePct
      : liveRangeBreakdown.tiePct;
  const displayEvalBarEqPct =
    revealVillains && liveActualBreakdown
      ? liveActualBreakdown.equityPct
      : liveRangeBreakdown.equityPct;

  const trajectory = analysis.equityTrajectory;
  const svgW = 540;
  const svgH = 132;
  const padX = 32;
  const padY = 16;
  const plotW = svgW - padX * 2;
  const plotH = svgH - padY * 2;

  const getPointXY = (idx: number, pct: number) => {
    const x =
      trajectory.length <= 1
        ? padX + plotW / 2
        : padX + (idx / (trajectory.length - 1)) * plotW;
    const y = padY + plotH - (Math.max(0, Math.min(100, pct)) / 100) * plotH;
    return { x, y };
  };

  const rangePath = trajectory
    .map((pt, idx) => {
      const { x, y } = getPointXY(idx, pt.equityVsRange);
      return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  const actualPath = trajectory
    .map((pt, idx) => {
      const { x, y } = getPointXY(idx, pt.equityVsActual ?? pt.equityVsRange);
      return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');

  const contextLeadIn = selectedAction
    ? buildContextLeadIn(selectedAction, record.actions, record.heroHoleCards)
    : '';

  const bestFiveIds = useMemo(() => {
    const ids = new Set<string>();
    if (isOnFinalRecap && record.wentToShowdown) {
      record.winners.forEach((w) => w.bestFive.forEach((c) => ids.add(c.id)));
    }
    return ids;
  }, [isOnFinalRecap, record.wentToShowdown, record.winners]);

  return (
    <div className="min-h-screen bg-[#0d1217] text-slate-100 flex flex-col">
      {/* Top Analysis Bar */}
      <header className="border-b border-slate-800 bg-[#10161d] px-6 py-3.5">
        <div className="max-w-[1440px] mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-5">
            <button
              type="button"
              onClick={onBackToTable}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4" />
              Table
            </button>

            <div className="h-5 w-px bg-slate-800" />

            <div className="flex items-center gap-3">
              <h1 className="font-display text-lg font-bold text-white whitespace-nowrap">
                Hand #{record.handNumber} Coach Review
              </h1>
              <span className="text-xs font-mono tabular-nums text-slate-400 whitespace-nowrap">
                {formatChips(record.blindLevel.smallBlind)}/
                {formatChips(record.blindLevel.bigBlind)}
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span
                className={`text-xs font-mono tabular-nums font-semibold whitespace-nowrap ${
                  record.heroNetChips >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {record.heroNetChips >= 0 ? '+' : ''}
                {formatChips(record.heroNetChips)} chips ({record.heroNetBB >= 0 ? '+' : ''}
                {record.heroNetBB.toFixed(2)} BB)
              </span>
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-[#0d1217] rounded-lg border border-slate-800">
            <button
              type="button"
              onClick={() => setActiveTab('hand')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'hand'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Step-by-Step Coach
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('debrief')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'debrief'
                  ? 'bg-amber-500 text-slate-950 font-semibold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Coach&apos;s Hand Debrief
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('session')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'session'
                  ? 'bg-emerald-600 text-white'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Session Leaks ({allRecords.length})
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            {allRecords.length > 1 && (
              <select
                value={record.handNumber}
                onChange={(e) => {
                  const found = allRecords.find((r) => r.handNumber === Number(e.target.value));
                  if (found) onSelectRecord(found);
                }}
                aria-label="Select hand to review"
                className="h-9 px-3 rounded-lg bg-[#0d1217] border border-slate-700 text-xs font-mono text-white"
              >
                {[...allRecords].reverse().map((r) => (
                  <option key={r.handNumber} value={r.handNumber}>
                    Hand #{r.handNumber} ({r.analysis.accuracyPct.toFixed(0)}% Acc)
                  </option>
                ))}
              </select>
            )}

            <button
              type="button"
              onClick={() => setRevealVillains((v) => !v)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              {revealVillains ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              {revealVillains ? 'Hide AI Cards' : 'Show AI Cards'}
            </button>

            <button
              type="button"
              onClick={() =>
                onPracticeSpot(
                  record.heroHoleCards,
                  selectedAction?.boardSnapshot ?? record.board
                )
              }
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-xs font-semibold text-amber-300 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Crosshair className="w-3.5 h-3.5" />
              Drill This Spot
            </button>

            {canContinueTournament && (
              <button
                type="button"
                onClick={onNextHand}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                Next Hand
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </header>

      {activeTab === 'debrief' ? (
        <main className="flex-1 max-w-[1000px] w-full mx-auto px-6 py-8 space-y-6">
          <section className="rounded-xl bg-[#141a21] border border-amber-500/35 p-6 sm:p-8 shadow-xl space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-800">
              <div className="flex items-center gap-4">
                <CoachAvatar size="lg" active />
                <div>
                  <div className="text-xs font-semibold text-amber-400">
                    Post-Hand Message from Coach Rico
                  </div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-white mt-0.5">
                    {postHandLetter.subjectLine}
                  </h2>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveTab('hand')}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-semibold text-white transition-colors cursor-pointer shrink-0 whitespace-nowrap"
              >
                Open Step-by-Step Plays
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="rounded-lg bg-[#182029] border border-slate-700/80 p-5">
              <p className="text-sm sm:text-base text-slate-100 leading-relaxed">
                {postHandLetter.openingVerdict}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-5 space-y-2">
                <div className="text-xs font-semibold text-emerald-400">
                  How the Hand Unfolded
                </div>
                <p className="text-sm text-slate-200 leading-relaxed">
                  {postHandLetter.howTheGameWent}
                </p>
              </div>

              <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-5 space-y-2">
                <div className="text-xs font-semibold text-sky-400">
                  Why It Ended That Way
                </div>
                <p className="text-sm text-slate-200 leading-relaxed">
                  {postHandLetter.whyItEndedThatWay}
                </p>
              </div>
            </div>

            {postHandLetter.streetInsights.length > 0 && (
              <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-5 space-y-3">
                <div className="text-xs font-semibold text-amber-300">
                  Street-by-Street Breakdown
                </div>
                <div className="space-y-2.5 text-sm leading-relaxed">
                  {postHandLetter.streetInsights.map((st, idx) => (
                    <div
                      key={st.street}
                      className={idx > 0 ? 'pt-2.5 border-t border-slate-800/80' : ''}
                    >
                      <span className="font-semibold text-white">{st.street}: </span>
                      <span className="text-slate-300">{st.summary}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-lg bg-[#0d1217] border border-amber-500/30 p-5 space-y-1.5">
                <div className="text-xs font-semibold text-amber-400">Key Moment Spotlight</div>
                <p className="text-sm text-slate-200 leading-relaxed">
                  {postHandLetter.keyMomentSpotlight}
                </p>
              </div>

              <div className="rounded-lg bg-emerald-950/25 border border-emerald-500/30 p-5 space-y-1.5">
                <div className="text-xs font-semibold text-emerald-300">
                  Game Plan for Next Hand
                </div>
                <p className="text-sm text-emerald-100/90 leading-relaxed">
                  {postHandLetter.nextHandTakeaway}
                </p>
              </div>
            </div>
          </section>
        </main>
      ) : activeTab === 'session' ? (
        <main className="flex-1 max-w-[1200px] w-full mx-auto px-6 py-8 space-y-6">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <div className="rounded-xl bg-[#141a21] border border-slate-800 p-5">
              <div className="text-xs text-slate-400">Hands Played</div>
              <div className="text-3xl font-mono font-bold tabular-nums text-white mt-1">
                {sessionStats.totalHands}
              </div>
            </div>
            <div className="rounded-xl bg-[#141a21] border border-slate-800 p-5">
              <div className="text-xs text-slate-400">Average Accuracy</div>
              <div className="text-3xl font-mono font-bold tabular-nums text-emerald-400 mt-1">
                {sessionStats.avgAccuracy.toFixed(1)}%
              </div>
            </div>
            <div className="rounded-xl bg-[#141a21] border border-slate-800 p-5">
              <div className="text-xs text-slate-400">Session Net Result</div>
              <div
                className={`text-3xl font-mono font-bold tabular-nums mt-1 ${
                  sessionStats.totalNetBB >= 0 ? 'text-emerald-400' : 'text-rose-400'
                }`}
              >
                {sessionStats.totalNetBB >= 0 ? '+' : ''}
                {sessionStats.totalNetBB.toFixed(1)} BB
              </div>
              <div className="text-xs font-mono tabular-nums text-slate-400 mt-0.5">
                {sessionStats.totalNetChips >= 0 ? '+' : ''}
                {formatChips(sessionStats.totalNetChips)} chips
              </div>
            </div>
            <div className="rounded-xl bg-[#141a21] border border-slate-800 p-5">
              <div className="text-xs text-slate-400">Cumulative EV Loss</div>
              <div className="text-3xl font-mono font-bold tabular-nums text-amber-300 mt-1">
                −{sessionStats.totalEvLossBB.toFixed(2)} BB
              </div>
            </div>
          </div>

          <section className="rounded-xl bg-[#141a21] border border-slate-800 p-6">
            <h2 className="text-lg font-semibold text-white mb-4">
              EV Loss &amp; Mistakes by Street
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              {(['preflop', 'flop', 'turn', 'river'] as const).map((st) => {
                const data = sessionStats.byStreet[st];
                return (
                  <div
                    key={st}
                    className="rounded-lg bg-[#0d1217] border border-slate-800 p-4 space-y-1.5"
                  >
                    <div className="text-xs font-semibold uppercase tracking-wide text-slate-300">
                      {st === 'preflop' ? 'Pre-Flop' : st}
                    </div>
                    <div className="text-xl font-mono font-bold tabular-nums text-white">
                      −{data.evLossBB.toFixed(2)} BB
                    </div>
                    <div className="text-xs text-slate-400 font-mono tabular-nums">
                      {data.decisions} decisions · {data.leaks} leaks
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="rounded-xl bg-[#141a21] border border-slate-800 p-6">
            <h2 className="text-lg font-semibold text-white mb-4">All Reviewed Hands</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-[#0d1217] text-slate-400 border-b border-slate-800">
                  <tr>
                    <th className="py-2.5 px-4 font-medium">Hand</th>
                    <th className="py-2.5 px-4 font-medium">Cards</th>
                    <th className="py-2.5 px-4 font-medium text-right">Accuracy</th>
                    <th className="py-2.5 px-4 font-medium text-right">EV Loss</th>
                    <th className="py-2.5 px-4 font-medium text-right">Net Result</th>
                    <th className="py-2.5 px-4 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {[...allRecords].reverse().map((r) => (
                    <tr key={r.handNumber} className="hover:bg-slate-900/50">
                      <td className="py-3 px-4 font-mono text-white">
                        #{r.handNumber} ({r.blindLevel.smallBlind}/{r.blindLevel.bigBlind})
                      </td>
                      <td className="py-3 px-4 font-mono text-slate-200">
                        {r.heroHoleCards.map((c) => c.id).join(' ')}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-emerald-400 font-semibold">
                        {r.analysis.accuracyPct.toFixed(1)}%
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums text-amber-300">
                        −{r.analysis.totalEvLossBB.toFixed(2)} BB
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                          r.heroNetChips >= 0 ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {r.heroNetChips >= 0 ? '+' : ''}
                        {formatChips(r.heroNetChips)} ({r.heroNetBB >= 0 ? '+' : ''}
                        {r.heroNetBB.toFixed(1)} BB)
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            onSelectRecord(r);
                            setActiveTab('hand');
                          }}
                          className="text-amber-400 hover:text-amber-300 font-medium cursor-pointer"
                        >
                          Inspect →
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </main>
      ) : (
        <main className="flex-1 max-w-[1440px] w-full mx-auto px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* LEFT COLUMN: Synced Visual Board + Eval Bar + Equity Trajectory + Key Moments */}
          <div className="lg:col-span-5 space-y-5">
            <section className="rounded-xl bg-[#141a21] border border-slate-800 p-5">
              <div className="flex items-center justify-between gap-3 pb-3 border-b border-slate-800">
                <div className="text-sm font-semibold text-white">
                  {isOnFinalRecap
                    ? 'Final Showdown State'
                    : `Table State · Play #${selectedAction?.index ?? 1}`}
                </div>
                <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
                  <span className="text-amber-300">
                    Pot:{' '}
                    {formatChips(isOnFinalRecap ? record.totalPot : selectedAction?.potBefore ?? 0)}
                  </span>
                  {!isOnFinalRecap &&
                    selectedPlayStep &&
                    selectedPlayStep.equitySwingFromPrev !== 0 && (
                      <span
                        className={
                          selectedPlayStep.equitySwingFromPrev > 0
                            ? 'text-emerald-400'
                            : 'text-rose-400'
                        }
                      >
                        {selectedPlayStep.equitySwingFromPrev > 0 ? '+' : ''}
                        {selectedPlayStep.equitySwingFromPrev.toFixed(1)}% Win Δ
                      </span>
                    )}
                </div>
              </div>

              <div className="mt-4 flex items-stretch gap-3">
                {/* Vertical Win % Evaluation Bar */}
                <div
                  className="w-8 rounded-lg bg-[#0a0f14] border border-slate-700/80 overflow-hidden flex flex-col justify-between relative shrink-0"
                  title={`Hero Win Equity: ${displayEvalBarEqPct.toFixed(1)}%`}
                >
                  <div className="text-[9px] font-mono text-center text-rose-300/80 pt-1 z-10">
                    {(100 - displayEvalBarWinPct - displayEvalBarTiePct).toFixed(0)}
                  </div>
                  <div
                    className="absolute bottom-0 left-0 right-0 bg-emerald-500/85 transition-all duration-300"
                    style={{ height: `${Math.max(4, Math.min(96, displayEvalBarEqPct))}%` }}
                  />
                  <div className="text-[10px] font-mono font-bold text-center text-slate-950 pb-1 z-10">
                    {displayEvalBarEqPct.toFixed(0)}%
                  </div>
                </div>

                {/* Felt Community Board */}
                <div className="flex-1 rounded-lg poker-felt-bg border border-emerald-900/80 p-4 flex flex-col items-center justify-center">
                  <div className="flex items-center gap-1.5 sm:gap-2">
                    {[0, 1, 2, 3, 4].map((idx) => {
                      const card = isOnFinalRecap
                        ? record.board[idx] ?? null
                        : selectedAction?.boardSnapshot[idx] ?? null;
                      return (
                        <PlayingCard
                          key={idx}
                          card={card}
                          size="sm"
                          highlighted={Boolean(card && bestFiveIds.has(card.id))}
                          emptyLabel={idx < 3 ? 'Flop' : idx === 3 ? 'Turn' : 'River'}
                        />
                      );
                    })}
                  </div>
                  <div className="mt-2.5 flex items-center gap-3 text-[11px] font-mono tabular-nums text-emerald-100/85">
                    <span className="capitalize font-sans font-medium">
                      {isOnFinalRecap
                        ? record.wentToShowdown
                          ? 'Showdown'
                          : 'Hand Complete'
                        : selectedAction?.street === 'preflop'
                          ? 'Pre-Flop'
                          : selectedAction?.street}
                    </span>
                    {!isOnFinalRecap && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          Win {displayEvalBarWinPct.toFixed(1)}% / Tie{' '}
                          {displayEvalBarTiePct.toFixed(1)}%
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Players Snapshot */}
              <div className="mt-4 space-y-1.5">
                {record.playersAtStart.map((pStart) => {
                  const snapSeat = selectedAction?.seatSnapshotsBefore.find(
                    (s) => s.id === pStart.id
                  );
                  const isActor = !isOnFinalRecap && selectedAction?.actorId === pStart.id;
                  const showHole = pStart.isHero || revealVillains;

                  return (
                    <div
                      key={pStart.id}
                      className={`px-3 py-2 rounded-lg border flex items-center justify-between gap-3 ${
                        isActor
                          ? 'bg-[#1a242e] border-amber-400/70'
                          : snapSeat?.folded
                            ? 'bg-[#0d1217]/60 border-slate-800/60 opacity-55'
                            : 'bg-[#0d1217] border-slate-800'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 text-xs">
                          <span className="font-mono text-slate-400 w-10 shrink-0">
                            {pStart.positionLabel}
                          </span>
                          <span
                            className={`font-semibold truncate ${
                              pStart.isHero ? 'text-emerald-300' : 'text-white'
                            }`}
                          >
                            {pStart.name}
                          </span>
                          {!pStart.isHero && (
                            <span className="text-[11px] text-slate-500 truncate hidden sm:inline">
                              {SKILL_LABELS[pStart.skill]} · {STYLE_LABELS[pStart.style]}
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 text-[11px] font-mono tabular-nums text-slate-400">
                          Stack:{' '}
                          {formatChips(
                            isOnFinalRecap
                              ? pStart.endingStack
                              : snapSeat?.stack ?? pStart.startingStack
                          )}
                          {!isOnFinalRecap && snapSeat && snapSeat.currentBet > 0
                            ? ` · Bet: ${formatChips(snapSeat.currentBet)}`
                            : ''}
                          {!isOnFinalRecap && snapSeat?.folded ? ' · Folded' : ''}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <PlayingCard
                          card={pStart.holeCards[0]}
                          faceDown={!showHole}
                          size="xs"
                          dimmed={!isOnFinalRecap && snapSeat?.folded}
                          highlighted={isOnFinalRecap && bestFiveIds.has(pStart.holeCards[0].id)}
                        />
                        <PlayingCard
                          card={pStart.holeCards[1]}
                          faceDown={!showHole}
                          size="xs"
                          dimmed={!isOnFinalRecap && snapSeat?.folded}
                          highlighted={isOnFinalRecap && bestFiveIds.has(pStart.holeCards[1].id)}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Win Equity Trajectory Chart */}
            {trajectory.length > 0 && (
              <section className="rounded-xl bg-[#141a21] border border-slate-800 p-5">
                <div className="flex items-center justify-between gap-3 mb-3">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-emerald-400" />
                    <h2 className="text-sm font-semibold text-white">Win % Trajectory</h2>
                  </div>
                  <div className="flex items-center gap-3 text-[11px] text-slate-400">
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-0.5 bg-emerald-400 inline-block" />
                      vs Range
                    </span>
                    {revealVillains && (
                      <span className="inline-flex items-center gap-1.5">
                        <span className="w-3 h-0.5 border-t border-dashed border-amber-400 inline-block" />
                        vs Actual Cards
                      </span>
                    )}
                  </div>
                </div>

                <svg
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  className="w-full h-32 bg-[#0d1217] rounded-lg border border-slate-800"
                  role="img"
                  aria-label="Hero win equity across plays"
                >
                  <line
                    x1={padX}
                    y1={padY + plotH / 2}
                    x2={svgW - padX}
                    y2={padY + plotH / 2}
                    stroke="#334155"
                    strokeDasharray="4 4"
                    strokeWidth="1"
                  />
                  <text x={6} y={padY + 4} fill="#64748b" fontSize="10" fontFamily="monospace">
                    100%
                  </text>
                  <text
                    x={10}
                    y={padY + plotH / 2 + 3}
                    fill="#64748b"
                    fontSize="10"
                    fontFamily="monospace"
                  >
                    50%
                  </text>
                  <text x={14} y={padY + plotH + 3} fill="#64748b" fontSize="10" fontFamily="monospace">
                    0%
                  </text>

                  {trajectory.length > 1 && (
                    <>
                      <path
                        d={rangePath}
                        fill="none"
                        stroke="#10b981"
                        strokeWidth="2.2"
                        strokeLinejoin="round"
                      />
                      {revealVillains && (
                        <path
                          d={actualPath}
                          fill="none"
                          stroke="#f59e0b"
                          strokeWidth="1.6"
                          strokeDasharray="4 3"
                          strokeLinejoin="round"
                        />
                      )}
                    </>
                  )}

                  {trajectory.map((pt, idx) => {
                    const yVal =
                      revealVillains && pt.equityVsActual !== null
                        ? pt.equityVsActual
                        : pt.equityVsRange;
                    const { x, y } = getPointXY(idx, yVal);
                    const isSelected = !isOnFinalRecap && pt.stepIndex === selectedAction?.index;
                    const fill =
                      pt.classification === 'blunder'
                        ? '#f43f5e'
                        : pt.classification === 'mistake'
                          ? '#fb923c'
                          : pt.classification === 'inaccuracy'
                            ? '#f59e0b'
                            : pt.classification === 'brilliant'
                              ? '#22d3ee'
                              : pt.isHeroDecision
                                ? '#10b981'
                                : '#94a3b8';

                    return (
                      <g
                        key={`${pt.stepIndex}-${idx}`}
                        className="cursor-pointer"
                        onClick={() => {
                          if (pt.stepIndex > 0) jumpToActionIndex(pt.stepIndex);
                        }}
                      >
                        <circle
                          cx={x}
                          cy={y}
                          r={isSelected ? 6 : pt.isHeroDecision ? 4.4 : 3.2}
                          fill={fill}
                          stroke="#0d1217"
                          strokeWidth="1.5"
                        />
                      </g>
                    );
                  })}
                </svg>
              </section>
            )}

            {/* Key Moments Quick Jumps */}
            {analysis.keyMoments.length > 0 && (
              <section className="rounded-xl bg-[#141a21] border border-slate-800 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-white mb-2.5">
                  <Zap className="w-3.5 h-3.5 text-amber-400" />
                  Key Moments
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {analysis.keyMoments.map((km, idx) => (
                    <button
                      key={`${km.kind}-${idx}`}
                      type="button"
                      onClick={() => jumpToActionIndex(km.actionIndex)}
                      className={`text-left p-2.5 rounded-lg border transition-colors cursor-pointer ${
                        !isOnFinalRecap && selectedAction?.index === km.actionIndex
                          ? 'bg-[#1c2630] border-amber-400/70'
                          : 'bg-[#0d1217] border-slate-800 hover:border-slate-700'
                      }`}
                    >
                      <div
                        className={`text-xs font-semibold ${
                          km.kind === 'biggest_mistake'
                            ? 'text-rose-300'
                            : km.kind === 'best_play'
                              ? 'text-emerald-300'
                              : 'text-amber-300'
                        }`}
                      >
                        {km.title}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 truncate">{km.detail}</div>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>

          {/* RIGHT COLUMN: Mustache Pro Coach Step-by-Step Walkthrough */}
          <div className="lg:col-span-7 space-y-5">
            {/* Step-by-Step Navigation Bar */}
            <section className="rounded-xl bg-[#141a21] border border-slate-700/80 p-5 shadow-xl">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-800">
                <div className="flex items-center gap-3">
                  <CoachAvatar size="md" active />
                  <div>
                    <div className="text-xs font-semibold text-amber-400">
                      Coach Rico ·{' '}
                      {isOnFinalRecap
                        ? 'Final Hand Verdict'
                        : stepMode === 'hero'
                          ? `Decision ${stepCursor + 1} of ${walkthroughActions.length}`
                          : `Play ${stepCursor + 1} of ${walkthroughActions.length}`}
                    </div>
                    <div className="text-xs font-mono tabular-nums text-slate-400 mt-0.5">
                      Hand Accuracy: {analysis.accuracyPct.toFixed(1)}% · EV Loss: −
                      {analysis.totalEvLossBB.toFixed(2)} BB
                    </div>
                  </div>
                </div>

                {/* Mode Switch & Auto-Play */}
                <div className="flex items-center gap-2">
                  <div className="flex items-center gap-1 p-1 bg-[#0d1217] rounded-lg border border-slate-800">
                    <button
                      type="button"
                      disabled={analysis.evaluations.length === 0}
                      onClick={() => {
                        setIsAutoPlaying(false);
                        setStepMode('hero');
                        setStepCursor(0);
                      }}
                      className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        stepMode === 'hero'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      Your Decisions ({analysis.evaluations.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsAutoPlaying(false);
                        setStepMode('all');
                        setStepCursor(0);
                      }}
                      className={`px-2.5 py-1 rounded text-xs font-medium transition-colors cursor-pointer ${
                        stepMode === 'all'
                          ? 'bg-emerald-600 text-white'
                          : 'text-slate-400 hover:text-white'
                      }`}
                    >
                      All Plays ({record.actions.length})
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsAutoPlaying((p) => !p)}
                    className={`p-2 rounded-lg border transition-colors cursor-pointer ${
                      isAutoPlaying
                        ? 'bg-amber-500 border-amber-400 text-slate-950'
                        : 'bg-slate-800 border-slate-700 text-slate-300 hover:text-white'
                    }`}
                    title={isAutoPlaying ? 'Pause auto-walkthrough' : 'Auto-play step by step'}
                    aria-label={isAutoPlaying ? 'Pause auto-walkthrough' : 'Auto-play step by step'}
                  >
                    {isAutoPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {/* Clickable Progress Stepper */}
              <div className="mt-4 flex flex-wrap items-center gap-1.5">
                {walkthroughActions.map((act, idx) => {
                  const ev = evalByActionIndex.get(act.index);
                  const step = analysis.playByPlay.find((p) => p.actionIndex === act.index);
                  const cls = ev?.classification ?? step?.actorClassification ?? null;
                  const meta = cls ? CLASS_META[cls] : null;
                  const isActive = !isOnFinalRecap && stepCursor === idx;

                  return (
                    <button
                      key={act.index}
                      type="button"
                      onClick={() => {
                        setIsAutoPlaying(false);
                        goToCursor(idx);
                      }}
                      className={`h-7 min-w-[30px] px-2 rounded-md border text-[11px] font-mono font-semibold flex items-center justify-center gap-1 transition-all cursor-pointer ${
                        isActive
                          ? 'bg-amber-500 text-slate-950 border-amber-300 ring-2 ring-amber-400/40'
                          : 'bg-[#0d1217] border-slate-800 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      {meta && !isActive && (
                        <span className={`w-1.5 h-1.5 rounded-full ${meta.dotCls}`} />
                      )}
                      <span>{idx + 1}</span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={() => {
                    setIsAutoPlaying(false);
                    goToCursor(walkthroughActions.length);
                  }}
                  className={`h-7 px-2.5 rounded-md border text-[11px] font-medium flex items-center gap-1 transition-all cursor-pointer ${
                    isOnFinalRecap
                      ? 'bg-emerald-600 text-white border-emerald-400'
                      : 'bg-[#0d1217] border-slate-800 text-slate-400 hover:text-white'
                  }`}
                >
                  Summary
                </button>
              </div>

              {/* Primary Previous / Next Step Controls */}
              <div className="mt-4 pt-4 border-t border-slate-800 flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={stepCursor === 0}
                  onClick={() => {
                    setIsAutoPlaying(false);
                    goToCursor(stepCursor - 1);
                  }}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-35 disabled:cursor-not-allowed text-sm font-semibold text-white transition-colors cursor-pointer min-h-[44px]"
                >
                  <ChevronLeft className="w-4 h-4" />
                  Previous
                </button>

                <span className="text-xs text-slate-400 hidden sm:inline">
                  Click <strong className="text-slate-200">Next</strong> or press{' '}
                  <span className="font-mono text-slate-200">→</span>
                </span>

                {isOnFinalRecap ? (
                  <button
                    type="button"
                    onClick={() => {
                      setIsAutoPlaying(false);
                      goToCursor(0);
                    }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-sm font-semibold text-white transition-colors cursor-pointer min-h-[44px]"
                  >
                    <RotateCcw className="w-4 h-4" />
                    Replay From Start
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setIsAutoPlaying(false);
                      goToCursor(stepCursor + 1);
                    }}
                    className="inline-flex items-center gap-2 px-6 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-sm font-semibold text-white transition-colors cursor-pointer min-h-[44px] shadow-md"
                  >
                    {stepCursor === walkthroughActions.length - 1
                      ? 'Finish & View Summary'
                      : stepMode === 'hero'
                        ? 'Next Play'
                        : 'Next Play'}
                    <ChevronRight className="w-4 h-4" />
                  </button>
                )}
              </div>
            </section>

            {/* STEP CONTENT */}
            {isOnFinalRecap ? (
              <section className="rounded-xl bg-[#141a21] border border-slate-800 p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-800">
                  <div>
                    <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-400">
                      <Trophy className="w-4 h-4" />
                      Hand #{record.handNumber} Complete
                    </div>
                    <h2 className="font-display text-2xl font-bold text-white mt-1">
                      {analysis.summaryHeadline}
                    </h2>
                    <p className="text-sm text-slate-300 mt-1.5 leading-relaxed">
                      {analysis.keyTakeaway}
                    </p>
                  </div>

                  <div className="shrink-0 rounded-lg bg-[#0d1217] border border-slate-800 px-5 py-3 text-center">
                    <div className="text-[11px] text-slate-400">Overall Accuracy</div>
                    <div className="text-3xl font-mono font-bold tabular-nums text-emerald-400">
                      {analysis.accuracyPct.toFixed(1)}%
                    </div>
                    <div className="text-[11px] font-mono tabular-nums text-slate-400 mt-0.5">
                      Total EV Loss: −{analysis.totalEvLossBB.toFixed(2)} BB
                    </div>
                  </div>
                </div>

                {/* Coach Rico's Complete Hand Debrief */}
                <div className="rounded-lg bg-[#0d1217] border border-amber-500/30 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <CoachAvatar size="sm" active />
                      <div className="text-xs font-semibold text-amber-400">
                        Message from Coach Rico · How the Hand Went &amp; Analysis
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('debrief')}
                      className="text-xs font-medium text-amber-300 hover:text-amber-200 cursor-pointer"
                    >
                      Open Full Debrief →
                    </button>
                  </div>
                  <p className="text-sm text-slate-100 leading-relaxed">
                    {postHandLetter.openingVerdict}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 text-xs leading-relaxed">
                    <div className="rounded-md bg-[#141a21] border border-slate-800 p-3 space-y-1">
                      <div className="font-semibold text-emerald-300">Story of the Hand</div>
                      <p className="text-slate-300">{postHandLetter.howTheGameWent}</p>
                    </div>
                    <div className="rounded-md bg-[#141a21] border border-slate-800 p-3 space-y-1">
                      <div className="font-semibold text-sky-300">Why It Ended That Way</div>
                      <p className="text-slate-300">{postHandLetter.whyItEndedThatWay}</p>
                    </div>
                  </div>
                  <p className="text-xs text-amber-200/90 leading-relaxed pt-1 border-t border-slate-800/80">
                    <span className="font-semibold text-amber-300">Next Hand Takeaway: </span>
                    {postHandLetter.nextHandTakeaway}
                  </p>
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-white mb-3">
                    Move Grade Distribution
                  </h3>
                  <div className="grid grid-cols-4 sm:grid-cols-7 gap-2">
                    {(
                      [
                        'brilliant',
                        'great',
                        'best',
                        'good',
                        'inaccuracy',
                        'mistake',
                        'blunder',
                      ] as MoveClassification[]
                    ).map((cls) => {
                      const meta = CLASS_META[cls];
                      return (
                        <div
                          key={cls}
                          className="rounded-lg bg-[#0d1217] border border-slate-800/90 px-2.5 py-2.5 text-center"
                        >
                          <div className={`text-base font-mono font-bold tabular-nums ${meta.textCls}`}>
                            {analysis.counts[cls]}
                          </div>
                          <div className="text-[11px] text-slate-400 truncate">{meta.label}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-white mb-2.5">Pot Resolution</h3>
                  <div className="space-y-2">
                    {record.winners.map((w, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg bg-[#0d1217] border border-slate-800 p-3.5 flex items-center justify-between gap-3 text-sm"
                      >
                        <div>
                          <span className="font-semibold text-amber-300">
                            {w.winnerNames.join(' & ')}
                          </span>{' '}
                          <span className="text-slate-300">
                            {w.winnerIds.length > 1 ? 'split' : 'won'} {w.potLabel} ({w.detailedName})
                          </span>
                        </div>
                        <span className="font-mono font-bold tabular-nums text-emerald-400">
                          {formatChips(w.potAmount)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            ) : selectedHeroEval && layeredCoach ? (
              <section className="rounded-xl bg-[#141a21] border border-slate-800 p-6 space-y-5">
                {/* Layer 1: Coach Rico's Big Picture */}
                <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-4 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold text-emerald-400">
                      Layer 1 · The Big Picture · {selectedHeroEval.handCategoryLabel}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      Seat: {selectedHeroEval.heroAction.position} ·{' '}
                      {selectedHeroEval.street === 'preflop'
                        ? 'Pre-Flop'
                        : selectedHeroEval.street.charAt(0).toUpperCase() +
                          selectedHeroEval.street.slice(1)}
                    </div>
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">{contextLeadIn}</p>
                  <p className="text-sm text-slate-100 leading-relaxed pt-1 border-t border-slate-800/80">
                    {layeredCoach.bigPicture}
                  </p>
                </div>

                {/* Layer 2: Multi-Level Thinking (Levels 1 -> 3) */}
                <div className="rounded-lg bg-[#0d1217] border border-amber-500/30 p-4 space-y-2.5">
                  <div className="text-xs font-semibold text-amber-400">
                    Layer 2 · Multi-Level Pro Thinking (Levels 1 → 3)
                  </div>
                  <div className="space-y-2 text-xs sm:text-sm leading-relaxed">
                    <div>
                      <span className="font-semibold text-emerald-300">
                        Level 1 — Your Hand &amp; Blockers:{' '}
                      </span>
                      <span className="text-slate-200">
                        {layeredCoach.multiLevel.level1HandAndBlockers}
                      </span>
                    </div>
                    <div className="pt-1.5 border-t border-slate-800/80">
                      <span className="font-semibold text-sky-300">
                        Level 2 — What Their Action &amp; Range Represent:{' '}
                      </span>
                      <span className="text-slate-200">
                        {layeredCoach.multiLevel.level2TheirRange}
                      </span>
                    </div>
                    <div className="pt-1.5 border-t border-slate-800/80">
                      <span className="font-semibold text-amber-300">
                        Level 3 — What They Think You Hold (Your Story):{' '}
                      </span>
                      <span className="text-slate-200">
                        {layeredCoach.multiLevel.level3YourImageAndStory}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Inside the Pro's Head: Full 6-Step Thought Process */}
                <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-4 space-y-2.5">
                  <div className="text-xs font-semibold text-emerald-300">
                    Coach Rico&apos;s Step-by-Step Thought Process (How a Pro Reads This Spot)
                  </div>
                  <div className="space-y-2.5 text-xs sm:text-sm leading-relaxed">
                    {layeredCoach.thoughtProcess.map((tp, idx) => (
                      <div
                        key={idx}
                        className={idx > 0 ? 'pt-2 border-t border-slate-800/80' : ''}
                      >
                        <div className="font-semibold text-white">{tp.title}</div>
                        <p className="text-slate-300 mt-0.5">{tp.thought}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Layer 2: Here You Played vs The Perfect Move + Dad Explanation */}
                {(() => {
                  const meta = CLASS_META[selectedHeroEval.classification];
                  const isPerfect = selectedHeroEval.evLossBB <= 0.15;

                  return (
                    <div className="space-y-3">
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className={`rounded-lg border p-4 ${meta.bgCls} ${meta.borderCls}`}>
                          <div className="text-xs font-medium text-slate-300">
                            Layer 3 · Here, you played:
                          </div>
                          <div
                            className={`mt-1.5 text-lg font-bold flex items-center gap-2 ${meta.textCls}`}
                          >
                            <span className="font-mono">{meta.symbol}</span>
                            {renderClassificationIcon(selectedHeroEval.classification)}
                            <span>{selectedHeroEval.chosenOption.label}</span>
                          </div>
                          <div className="mt-2 flex items-center justify-between text-xs font-mono tabular-nums text-slate-200">
                            <span>
                              EV: {selectedHeroEval.chosenEvBB >= 0 ? '+' : ''}
                              {selectedHeroEval.chosenEvBB.toFixed(2)} BB
                            </span>
                            <span className="font-semibold">{meta.label}</span>
                          </div>
                        </div>

                        <div className="rounded-lg border border-emerald-500/45 bg-emerald-950/35 p-4">
                          <div className="text-xs font-medium text-emerald-200/80">
                            {isPerfect ? 'Perfect Move Found:' : 'The Perfect Move Was:'}
                          </div>
                          <div className="mt-1.5 text-lg font-bold text-emerald-300 flex items-center gap-2">
                            <span className="font-mono">★</span>
                            <span>{selectedHeroEval.bestOption.label}</span>
                          </div>
                          <div className="mt-2 flex items-center justify-between text-xs font-mono tabular-nums text-slate-200">
                            <span>
                              EV: {selectedHeroEval.bestEvBB >= 0 ? '+' : ''}
                              {selectedHeroEval.bestEvBB.toFixed(2)} BB
                            </span>
                            <span className={isPerfect ? 'text-emerald-300' : 'text-rose-300'}>
                              {isPerfect
                                ? '0.00 BB loss'
                                : `−${selectedHeroEval.evLossBB.toFixed(2)} BB missed`}
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="rounded-lg bg-[#182029] border border-amber-500/30 p-4 flex items-start gap-3">
                        <CoachAvatar size="sm" active className="mt-0.5" />
                        <div className="space-y-1 min-w-0">
                          <div className="text-xs font-semibold text-amber-400">
                            Coach Rico on Your Choice
                          </div>
                          <p className="text-sm text-slate-100 leading-relaxed">
                            {layeredCoach.yourMoveVsPerfect}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Layer 3: Plain-English Numbers & Why They Matter */}
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-3.5">
                      <div className="text-[11px] text-slate-400">Your Win % (Range / Actual)</div>
                      <div className="text-base font-mono font-bold tabular-nums text-emerald-400 mt-1">
                        {selectedHeroEval.rangeBreakdown.winPct.toFixed(1)}%
                        <span className="text-amber-300 text-xs font-normal ml-1.5">
                          {revealVillains && selectedHeroEval.actualBreakdown
                            ? `(${selectedHeroEval.actualBreakdown.winPct.toFixed(1)}% actual)`
                            : ''}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1">
                        Wins ~{Math.round(selectedHeroEval.rangeBreakdown.equityPct)} of 100
                        showdowns vs range
                      </div>
                    </div>

                    <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-3.5">
                      <div className="text-[11px] text-slate-400">Pot Odds Price to Call</div>
                      <div className="text-base font-mono font-bold tabular-nums text-white mt-1">
                        {selectedHeroEval.potOddsPct > 0
                          ? `${selectedHeroEval.potOddsPct.toFixed(1)}%`
                          : 'Free Check'}
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1">
                        {selectedHeroEval.heroAction.toCallBefore > 0
                          ? `Ratio ${selectedHeroEval.potOddsRatio} (${formatChips(
                              selectedHeroEval.heroAction.toCallBefore
                            )} to call)`
                          : 'No chips required to see next card'}
                      </div>
                    </div>

                    <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-3.5">
                      <div className="text-[11px] text-slate-400">Improving Outs &amp; Depth</div>
                      <div className="text-base font-mono font-bold tabular-nums text-white mt-1">
                        {selectedHeroEval.draws.totalCleanOuts > 0
                          ? `${selectedHeroEval.draws.totalCleanOuts} outs`
                          : 'Made Hand'}{' '}
                        <span className="text-xs text-slate-400 font-normal">
                          · SPR {selectedHeroEval.spr.toFixed(1)}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-1">
                        {selectedHeroEval.draws.totalCleanOuts > 0
                          ? `~${selectedHeroEval.draws.ruleOf4And2Pct}% chance to improve`
                          : selectedHeroEval.spr <= 3
                            ? 'Shallow pot — committed quickly'
                            : 'Deep room for multi-street play'}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-4 space-y-2.5">
                    <div className="text-xs font-semibold text-sky-300">
                      Layer 4 · Why These Numbers Matter (In Plain English)
                    </div>
                    <ol className="space-y-2 text-xs sm:text-sm text-slate-200 leading-relaxed list-decimal list-inside">
                      {layeredCoach.mathInPlainEnglish.map((line, i) => (
                        <li key={i}>{line}</li>
                      ))}
                    </ol>
                  </div>
                </div>

                {/* Layer 4: Opponent Read & Dad's Golden Rule */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-4 space-y-1.5">
                    <div className="text-xs font-semibold text-amber-300">
                      Layer 5 · Reading Your Opponent
                    </div>
                    <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
                      {layeredCoach.opponentRead}
                    </p>
                  </div>

                  <div className="rounded-lg bg-emerald-950/25 border border-emerald-500/30 p-4 space-y-1.5">
                    <div className="text-xs font-semibold text-emerald-300">
                      Pro Rule of Thumb
                    </div>
                    <p className="text-xs sm:text-sm text-emerald-100/90 leading-relaxed">
                      {layeredCoach.lessonToRemember}
                    </p>
                  </div>
                </div>

                {/* Layer 5: Alternatives & Expandable Deep Solver Math */}
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <h3 className="text-sm font-semibold text-white">
                      Layer 6 · Every Legal Move Ranked by Expected Value
                    </h3>
                    <button
                      type="button"
                      onClick={() => setShowFullMath((v) => !v)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-amber-400 hover:text-amber-300 cursor-pointer"
                    >
                      {showFullMath ? (
                        <>
                          Hide Deep Math <ChevronUp className="w-3.5 h-3.5" />
                        </>
                      ) : (
                        <>
                          Show Full Math &amp; Outs <ChevronDown className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  </div>

                  <div className="space-y-2">
                    {selectedHeroEval.optionsEv.map((opt, idx) => (
                      <div
                        key={idx}
                        className={`rounded-lg border px-4 py-2.5 flex items-center justify-between gap-3 text-xs ${
                          opt.isChosen
                            ? 'bg-amber-500/10 border-amber-500/40'
                            : opt.isBest
                              ? 'bg-emerald-950/25 border-emerald-500/35'
                              : 'bg-[#0d1217] border-slate-800'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="font-semibold text-white truncate">{opt.label}</span>
                          {opt.isBest && (
                            <span className="text-[10px] font-mono text-emerald-400 shrink-0">
                              ★ Perfect
                            </span>
                          )}
                          {opt.isChosen && (
                            <span className="text-[10px] font-mono text-amber-300 shrink-0">
                              • Your Move
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-4 shrink-0 font-mono tabular-nums">
                          {showFullMath && (
                            <>
                              <span className="text-slate-400 hidden sm:inline">
                                Fold Eq:{' '}
                                {opt.foldEquityPct > 0 ? `${opt.foldEquityPct.toFixed(0)}%` : '—'}
                              </span>
                              <span className="text-slate-400 hidden sm:inline">
                                Eq Called:{' '}
                                {opt.actionType === 'fold'
                                  ? '—'
                                  : `${opt.equityWhenCalledPct.toFixed(0)}%`}
                              </span>
                            </>
                          )}
                          <span
                            className={`font-semibold ${
                              opt.evBB >= 0 ? 'text-emerald-400' : 'text-rose-400'
                            }`}
                          >
                            {opt.evBB >= 0 ? '+' : ''}
                            {opt.evBB.toFixed(2)} BB
                          </span>
                          <span className="text-slate-400 w-16 text-right">
                            {opt.isBest ? 'Best' : `−${opt.evDiffFromBestBB.toFixed(2)}`}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Expandable Deep Math & Next-Card Outs */}
                {showFullMath && (
                  <div className="pt-4 border-t border-slate-800 space-y-4">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-3">
                        <div className="text-slate-400">Range W / T / L</div>
                        <div className="font-mono font-semibold text-emerald-400 mt-1">
                          {selectedHeroEval.rangeBreakdown.winPct.toFixed(1)}% /{' '}
                          {selectedHeroEval.rangeBreakdown.tiePct.toFixed(1)}% /{' '}
                          {selectedHeroEval.rangeBreakdown.losePct.toFixed(1)}%
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-3">
                        <div className="text-slate-400">Actual W / T / L</div>
                        <div className="font-mono font-semibold text-amber-300 mt-1">
                          {revealVillains && selectedHeroEval.actualBreakdown
                            ? `${selectedHeroEval.actualBreakdown.winPct.toFixed(1)}% / ${selectedHeroEval.actualBreakdown.tiePct.toFixed(1)}% / ${selectedHeroEval.actualBreakdown.losePct.toFixed(1)}%`
                            : 'Hidden'}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-3">
                        <div className="text-slate-400">MDF</div>
                        <div className="font-mono font-semibold text-white mt-1">
                          {selectedHeroEval.mdfPct !== null
                            ? `${selectedHeroEval.mdfPct.toFixed(1)}%`
                            : 'N/A'}
                        </div>
                      </div>
                      <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-3">
                        <div className="text-slate-400">Next-Card Outs</div>
                        <div className="font-mono font-semibold text-white mt-1">
                          {selectedHeroEval.nextCardImpact
                            ? `${selectedHeroEval.nextCardImpact.improvingCardsCount}/${selectedHeroEval.nextCardImpact.totalUnseenCards} (${selectedHeroEval.nextCardImpact.improvingPct}%)`
                            : 'River'}
                        </div>
                      </div>
                    </div>

                    {selectedHeroEval.nextCardImpact &&
                      selectedHeroEval.nextCardImpact.topHelpfulRanks.length > 0 && (
                        <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-3 text-xs text-slate-300">
                          <span className="font-semibold text-emerald-300">
                            Cards That Help You Next:{' '}
                          </span>
                          <span className="font-mono">
                            {selectedHeroEval.nextCardImpact.topHelpfulRanks.join(' ')}
                          </span>
                        </div>
                      )}

                    <div>
                      <h4 className="text-xs font-semibold text-slate-300 mb-2">
                        Exact Mathematical Formulas
                      </h4>
                      <ol className="space-y-1.5 text-xs text-slate-300 leading-relaxed list-decimal list-inside">
                        {selectedHeroEval.explanation.map((line, i) => (
                          <li key={i}>{line}</li>
                        ))}
                      </ol>
                    </div>
                  </div>
                )}
              </section>
            ) : selectedAction && selectedPlayStep ? (
              <section className="rounded-xl bg-[#141a21] border border-slate-800 p-6 space-y-5">
                <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-4 space-y-1.5">
                  <div className="text-xs font-semibold text-amber-400">
                    Table Action ·{' '}
                    {selectedAction.street === 'preflop'
                      ? 'Pre-Flop'
                      : selectedAction.street.charAt(0).toUpperCase() +
                        selectedAction.street.slice(1)}
                  </div>
                  <p className="text-sm text-slate-200 leading-relaxed">{contextLeadIn}</p>
                </div>

                <div className="rounded-lg border border-slate-700/80 bg-[#182029] p-4 space-y-2.5">
                  <div className="flex items-center gap-2.5">
                    {selectedPlayStep.actorClassification && (
                      <span
                        className={`font-mono text-base font-bold ${
                          CLASS_META[selectedPlayStep.actorClassification].textCls
                        }`}
                      >
                        {CLASS_META[selectedPlayStep.actorClassification].symbol}
                      </span>
                    )}
                    <h3 className="text-base font-semibold text-white">
                      {selectedAction.actorName} ({selectedAction.position}){' '}
                      {formatActionShort(
                        selectedAction.type,
                        selectedAction.amount,
                        selectedAction.totalStreetBet
                      ).toLowerCase()}
                    </h3>
                  </div>
                  <p className="text-sm text-slate-200 leading-relaxed">
                    {selectedPlayStep.actorCommentary}
                  </p>
                </div>

                {/* Coach Rico Plain-English Translation for Opponent / Forced Action */}
                <div className="rounded-lg bg-[#0d1217] border border-amber-500/30 p-4 space-y-2.5">
                  <div className="flex items-center gap-2.5">
                    <CoachAvatar size="sm" active />
                    <div className="text-xs font-semibold text-amber-400">
                      Coach Rico: What This Play Means For You
                    </div>
                  </div>
                  <ol className="space-y-2 text-xs sm:text-sm text-slate-200 leading-relaxed list-decimal list-inside">
                    <li>
                      <span className="font-semibold text-white">Seat &amp; Position:</span>{' '}
                      {selectedAction.isHero ? 'You are' : `${selectedAction.actorName} is`} in{' '}
                      {explainPositionForBeginner(selectedAction.position)}.
                    </li>
                    {!selectedAction.isHero && selectedActorProfile && (
                      <li>
                        <span className="font-semibold text-white">Player Tendency:</span>{' '}
                        {explainOpponentStyleForBeginner(
                          selectedActorProfile.name,
                          selectedActorProfile.style,
                          selectedActorProfile.skill
                        )}
                      </li>
                    )}
                    <li>
                      <span className="font-semibold text-white">Your Standing Right Now:</span>{' '}
                      {!selectedPlayStep.heroStillInHand
                        ? 'You already folded earlier in this hand — watch how the remaining players battle so you get a free read on their habits.'
                        : `Right now your hand wins about ${Math.round(
                            selectedPlayStep.heroRangeBreakdown.equityPct
                          )} out of 100 times against their range${
                            selectedPlayStep.equitySwingFromPrev !== 0
                              ? ` (${
                                  selectedPlayStep.equitySwingFromPrev > 0 ? 'up +' : 'down '
                                }${selectedPlayStep.equitySwingFromPrev.toFixed(
                                  1
                                )}% on this step).`
                              : '.'
                          }`}
                    </li>
                    {selectedAction.toCallBefore > 0 && selectedAction.isVoluntary && (
                      <li>
                        <span className="font-semibold text-white">The Price They Faced:</span>{' '}
                        {selectedAction.actorName} needed at least{' '}
                        {selectedPlayStep.actorPotOddsPct.toFixed(1)}% equity to break even on a{' '}
                        {formatChips(selectedAction.toCallBefore)} call into{' '}
                        {formatChips(selectedAction.potBefore)}.
                      </li>
                    )}
                  </ol>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-3.5">
                    <div className="text-[11px] text-slate-400">Your Win / Tie / Loss (Range)</div>
                    <div className="text-sm font-mono font-semibold tabular-nums text-emerald-400 mt-1">
                      {selectedPlayStep.heroRangeBreakdown.winPct.toFixed(1)}% /{' '}
                      {selectedPlayStep.heroRangeBreakdown.tiePct.toFixed(1)}% /{' '}
                      {selectedPlayStep.heroRangeBreakdown.losePct.toFixed(1)}%
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-3.5">
                    <div className="text-[11px] text-slate-400">Actual Win % (vs Cards)</div>
                    <div className="text-sm font-mono font-semibold tabular-nums text-amber-300 mt-1">
                      {revealVillains && selectedPlayStep.heroActualBreakdown
                        ? `${selectedPlayStep.heroActualBreakdown.winPct.toFixed(1)}% Win · ${selectedPlayStep.heroActualBreakdown.tiePct.toFixed(1)}% Tie`
                        : 'Hidden'}
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#0d1217] border border-slate-800 p-3.5">
                    <div className="text-[11px] text-slate-400">Win % Shift on Play</div>
                    <div
                      className={`text-sm font-mono font-semibold tabular-nums mt-1 ${
                        selectedPlayStep.equitySwingFromPrev >= 0
                          ? 'text-emerald-400'
                          : 'text-rose-400'
                      }`}
                    >
                      {selectedPlayStep.equitySwingFromPrev >= 0 ? '+' : ''}
                      {selectedPlayStep.equitySwingFromPrev.toFixed(1)}%
                    </div>
                  </div>
                </div>
              </section>
            ) : null}
          </div>
        </main>
      )}
    </div>
  );
};
