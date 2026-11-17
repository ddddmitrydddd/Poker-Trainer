import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CompletedHandRecord,
  PlayerState,
  TournamentConfig,
} from './types/poker';
import {
  createDefaultTournamentConfig,
  getBlindLevel,
} from './engine/tournament';
import { cryptoRandomInt } from './engine/cards';
import {
  ActiveHandState,
  applyPlayerAction,
  nextButtonSeatIndex,
  startNewHand,
} from './engine/handEngine';
import { chooseBotAction } from './engine/botAi';
import { soundFx } from './utils/sound';
import { SetupView } from './components/SetupView';
import { PokerTableView } from './components/PokerTableView';
import { HandAnalysisView } from './components/HandAnalysisView';

type AppScreen = 'SETUP' | 'TABLE' | 'ANALYSIS';

function buildInitialPlayers(config: TournamentConfig): PlayerState[] {
  const players: PlayerState[] = [];
  players.push({
    id: 'hero',
    seatIndex: 0,
    name: config.heroName.trim() || 'You',
    isHero: true,
    skill: 'regular',
    style: 'balanced',
    stack: config.startingStack,
    startingHandStack: config.startingStack,
    holeCards: null,
    currentBet: 0,
    totalContribution: 0,
    folded: false,
    allIn: false,
    eliminated: false,
    hasActedThisStreet: false,
    lastActionText: '',
    positionLabel: '',
  });

  config.opponents.forEach((opp, idx) => {
    players.push({
      id: opp.id,
      seatIndex: idx + 1,
      name: opp.name.trim() || `Bot ${idx + 1}`,
      isHero: false,
      skill: opp.skill,
      style: opp.style,
      stack: config.startingStack,
      startingHandStack: config.startingStack,
      holeCards: null,
      currentBet: 0,
      totalContribution: 0,
      folded: false,
      allIn: false,
      eliminated: false,
      hasActedThisStreet: false,
      lastActionText: '',
      positionLabel: '',
    });
  });

  return players;
}

export default function App() {
  const [config, setConfig] = useState<TournamentConfig>(() => createDefaultTournamentConfig());
  const [screen, setScreen] = useState<AppScreen>('SETUP');

  const [handState, setHandState] = useState<ActiveHandState | null>(null);
  const [blindLevelIndex, setBlindLevelIndex] = useState<number>(0);
  const [secondsRemaining, setSecondsRemaining] = useState<number>(300);
  const [timerPaused, setTimerPaused] = useState<boolean>(false);

  const [handHistory, setHandHistory] = useState<CompletedHandRecord[]>([]);
  const [selectedRecord, setSelectedRecord] = useState<CompletedHandRecord | null>(null);
  const [muted, setMuted] = useState<boolean>(false);

  // Track which hand numbers have already been appended to history
  const recordedHandRef = useRef<number>(0);

  const handleToggleMute = () => {
    const next = !muted;
    setMuted(next);
    soundFx.setMuted(next);
  };

  const handleStartTournament = useCallback(() => {
    const initialPlayers = buildInitialPlayers(config);
    const startBtn =
      config.heroSeatIndex === 'random'
        ? cryptoRandomInt(initialPlayers.length)
        : Math.min(config.heroSeatIndex, initialPlayers.length - 1);

    const startBlind = getBlindLevel(config.startingBlindIndex);
    const firstHand = startNewHand(1, initialPlayers, startBtn, startBlind, config);

    recordedHandRef.current = 0;
    setBlindLevelIndex(config.startingBlindIndex);
    setSecondsRemaining(config.levelDurationSeconds);
    setTimerPaused(false);
    setHandHistory([]);
    setSelectedRecord(null);
    setHandState(firstHand);
    setScreen('TABLE');
    soundFx.playCardDeal();
  }, [config]);

  // 5-minute blind escalation countdown clock (runs while playing at table)
  useEffect(() => {
    if (screen === 'SETUP' || timerPaused || !handState) return;
    const interval = window.setInterval(() => {
      setSecondsRemaining((prev) => {
        if (prev <= 1) {
          setBlindLevelIndex((lvl) => lvl + 1);
          return config.levelDurationSeconds;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [screen, timerPaused, handState, config.levelDurationSeconds]);

  // Record completed hand into history & play win chime once per hand
  useEffect(() => {
    if (
      handState?.isHandComplete &&
      handState.lastCompletedRecord &&
      recordedHandRef.current !== handState.handNumber
    ) {
      recordedHandRef.current = handState.handNumber;
      setHandHistory((prev) => [...prev, handState.lastCompletedRecord!]);
      soundFx.playWin();
    }
  }, [handState]);

  // Automated AI Opponent Turn Loop (non-blocking 520ms cadence so user sees each move clearly)
  useEffect(() => {
    if (screen !== 'TABLE' || !handState || handState.isHandComplete) return;
    const currentId = handState.currentTurnPlayerId;
    if (!currentId) return;

    const actor = handState.players.find((p) => p.id === currentId);
    if (!actor || actor.isHero || actor.folded || actor.allIn) return;

    const timer = window.setTimeout(() => {
      const facingRaiseCount = handState.actions.filter(
        (a) =>
          a.street === handState.street &&
          (a.type === 'bet' || a.type === 'raise' || a.type === 'all_in')
      ).length;

      const decision = chooseBotAction({
        player: actor,
        street: handState.street,
        board: handState.board,
        pot: handState.pot,
        currentHighBet: handState.currentHighBet,
        minRaiseDelta: handState.minRaiseDelta,
        bigBlind: handState.blindLevel.bigBlind,
        activeOpponents: handState.players.filter((p) => !p.folded && p.id !== actor.id).length,
        facingRaiseCount,
        canReopenBetting: !actor.hasActedThisStreet || actor.currentBet < handState.lastFullRaiseBet,
      });

      if (decision.type === 'fold') soundFx.playFold();
      else if (decision.type === 'check') soundFx.playCheck();
      else soundFx.playChipBet();

      setHandState((prev) => {
        if (!prev || prev.currentTurnPlayerId !== actor.id) return prev;
        return applyPlayerAction(prev, actor.id, decision.type, decision.amount);
      });
    }, 520);

    return () => window.clearTimeout(timer);
  }, [screen, handState]);

  const handleHeroAction = useCallback(
    (
      actionType: 'fold' | 'check' | 'call' | 'bet' | 'raise' | 'all_in',
      targetStreetBet?: number
    ) => {
      if (!handState) return;
      if (actionType === 'fold') soundFx.playFold();
      else if (actionType === 'check') soundFx.playCheck();
      else soundFx.playChipBet();

      setHandState((prev) => {
        if (!prev || prev.currentTurnPlayerId !== prev.heroId) return prev;
        return applyPlayerAction(prev, prev.heroId, actionType, targetStreetBet);
      });
    },
    [handState]
  );

  const handleNextHand = useCallback(() => {
    if (!handState) return;
    const nextBtn = nextButtonSeatIndex(handState.players, handState.buttonSeatIndex);
    const activeBlind = getBlindLevel(blindLevelIndex);
    const nextHand = startNewHand(
      handState.handNumber + 1,
      handState.players,
      nextBtn,
      activeBlind,
      config
    );
    setHandState(nextHand);
    setScreen('TABLE');
    soundFx.playCardDeal();
  }, [handState, blindLevelIndex, config]);

  const handleAdvanceBlindLevel = () => {
    setBlindLevelIndex((lvl) => lvl + 1);
    setSecondsRemaining(config.levelDurationSeconds);
  };

  if (screen === 'SETUP' || !handState) {
    return (
      <SetupView
        config={config}
        onChangeConfig={setConfig}
        onStartTournament={handleStartTournament}
      />
    );
  }

  if (screen === 'ANALYSIS' && selectedRecord) {
    const hero = handState.players.find((p) => p.isHero);
    const surviving = handState.players.filter((p) => p.stack > 0).length;
    const canContinue = Boolean(hero && hero.stack > 0 && surviving > 1);

    return (
      <HandAnalysisView
        record={selectedRecord}
        allRecords={handHistory}
        canContinueTournament={canContinue}
        onSelectRecord={(rec) => setSelectedRecord(rec)}
        onBackToTable={() => setScreen('TABLE')}
        onNextHand={handleNextHand}
        onPracticeSpot={(heroCards, boardCards) => {
          setConfig((prev) => ({
            ...prev,
            customSetup: {
              ...prev.customSetup,
              enabled: true,
              lockCustomEachHand: true,
              heroCards: [heroCards[0], heroCards[1]],
              boardCards: [
                boardCards[0] ?? null,
                boardCards[1] ?? null,
                boardCards[2] ?? null,
                boardCards[3] ?? null,
                boardCards[4] ?? null,
              ],
              villainCards: {},
            },
          }));
          setScreen('SETUP');
        }}
      />
    );
  }

  return (
    <PokerTableView
      config={config}
      handState={handState}
      blindLevel={getBlindLevel(blindLevelIndex)}
      secondsRemaining={secondsRemaining}
      timerPaused={timerPaused}
      handHistory={handHistory}
      muted={muted}
      onToggleMute={handleToggleMute}
      onToggleTimerPause={() => setTimerPaused((p) => !p)}
      onAdvanceBlindLevel={handleAdvanceBlindLevel}
      onHeroAction={handleHeroAction}
      onNextHand={handleNextHand}
      onAnalyzeHand={(rec) => {
        setSelectedRecord(rec);
        setScreen('ANALYSIS');
      }}
      onBackToSetup={() => setScreen('SETUP')}
      onRestartTournament={handleStartTournament}
    />
  );
}
