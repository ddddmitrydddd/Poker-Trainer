import React from 'react';
import { Card } from '../types/poker';
import { rankToDisplay, SUIT_SYMBOLS } from '../engine/cards';

interface PlayingCardProps {
  card: Card | null;
  faceDown?: boolean;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  highlighted?: boolean;
  dimmed?: boolean;
  emptyLabel?: string;
}

const SIZE_CLASSES: Record<'xs' | 'sm' | 'md' | 'lg', string> = {
  xs: 'w-8 h-11 rounded text-[11px]',
  sm: 'w-11 h-16 rounded-md text-xs',
  md: 'w-14 h-20 rounded-lg text-sm',
  lg: 'w-[70px] h-[98px] rounded-lg text-base',
};

export const PlayingCard: React.FC<PlayingCardProps> = ({
  card,
  faceDown = false,
  size = 'md',
  highlighted = false,
  dimmed = false,
  emptyLabel,
}) => {
  const sizeCls = SIZE_CLASSES[size];

  if (!card && !faceDown) {
    return (
      <div
        className={`${sizeCls} border border-dashed border-emerald-300/20 bg-emerald-950/35 flex items-center justify-center text-[10px] font-medium text-emerald-200/40 select-none shrink-0`}
      >
        {emptyLabel ?? ''}
      </div>
    );
  }

  if (faceDown) {
    return (
      <div
        className={`${sizeCls} card-back-pattern border border-amber-400/50 shadow-md flex items-center justify-center p-1 select-none shrink-0 transition-transform duration-150 ${
          dimmed ? 'opacity-45' : ''
        }`}
        aria-label="Face-down card"
      >
        <div className="w-full h-full rounded-[3px] border border-amber-300/35 flex items-center justify-center">
          <div className="w-2.5 h-2.5 rotate-45 border border-amber-300/50 bg-amber-400/15" />
        </div>
      </div>
    );
  }

  if (!card) return null;

  const isRed = card.suit === 'h' || card.suit === 'd';
  const rankText = rankToDisplay(card.rank);
  const suitSymbol = SUIT_SYMBOLS[card.suit];

  return (
    <div
      className={`${sizeCls} bg-white border select-none shrink-0 flex flex-col justify-between p-1.5 shadow-md transition-transform duration-150 ${
        highlighted
          ? 'border-amber-400 ring-2 ring-amber-400/80 -translate-y-1 shadow-amber-500/20'
          : 'border-slate-300'
      } ${dimmed ? 'opacity-45 grayscale-[30%]' : ''}`}
      aria-label={`${rankText} of ${card.suit}`}
    >
      <div
        className={`leading-none font-bold font-mono tracking-tight flex flex-col items-center w-fit ${
          isRed ? 'text-red-600' : 'text-slate-900'
        }`}
      >
        <span>{rankText}</span>
        <span className={size === 'xs' ? 'text-[9px]' : size === 'sm' ? 'text-[10px]' : 'text-xs'}>
          {suitSymbol}
        </span>
      </div>

      <div
        className={`self-center leading-none ${
          size === 'xs'
            ? 'text-sm'
            : size === 'sm'
              ? 'text-lg'
              : size === 'md'
                ? 'text-2xl'
                : 'text-3xl'
        } ${isRed ? 'text-red-600' : 'text-slate-900'}`}
      >
        {suitSymbol}
      </div>

      {size !== 'xs' && (
        <div
          className={`leading-none font-bold font-mono tracking-tight self-end rotate-180 flex flex-col items-center w-fit ${
            isRed ? 'text-red-600' : 'text-slate-900'
          }`}
        >
          <span>{rankText}</span>
        </div>
      )}
    </div>
  );
};
