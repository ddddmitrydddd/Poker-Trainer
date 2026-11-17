import React from 'react';
import { X, Shuffle } from 'lucide-react';
import { Card } from '../types/poker';
import { makeCard, RANKS, rankToDisplay, SUIT_SYMBOLS, SUITS } from '../engine/cards';

interface CardPickerModalProps {
  isOpen: boolean;
  title: string;
  currentCard: Card | null;
  usedCardIds: Set<string>;
  onSelect: (card: Card | null) => void;
  onClose: () => void;
}

export const CardPickerModal: React.FC<CardPickerModalProps> = ({
  isOpen,
  title,
  currentCard,
  usedCardIds,
  onSelect,
  onClose,
}) => {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="w-full max-w-2xl rounded-xl bg-[#141a21] border border-slate-700/80 shadow-2xl p-5">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-800">
          <div>
            <h3 className="text-lg font-semibold text-white">{title}</h3>
            <p className="text-xs text-slate-400 mt-0.5">
              Select a specific card or leave unassigned for random dealing.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                onSelect(null);
                onClose();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Shuffle className="w-3.5 h-3.5" />
              Set Random
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              aria-label="Close card picker"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="mt-4 space-y-2.5 overflow-x-auto">
          {SUITS.map((suit) => {
            const isRed = suit === 'h' || suit === 'd';
            return (
              <div key={suit} className="grid grid-cols-13 gap-1.5 min-w-[540px]">
                {RANKS.map((rank) => {
                  const card = makeCard(rank, suit);
                  const isCurrent = currentCard?.id === card.id;
                  const isUsedElsewhere = usedCardIds.has(card.id) && !isCurrent;

                  return (
                    <button
                      key={card.id}
                      type="button"
                      disabled={isUsedElsewhere}
                      onClick={() => {
                        onSelect(card);
                        onClose();
                      }}
                      className={`h-11 rounded-md border font-mono text-xs font-semibold flex flex-col items-center justify-center transition-all cursor-pointer ${
                        isCurrent
                          ? 'bg-amber-500 text-slate-950 border-amber-300 ring-2 ring-amber-400/50'
                          : isUsedElsewhere
                            ? 'bg-slate-900/50 text-slate-600 border-slate-800 cursor-not-allowed opacity-40'
                            : 'bg-white hover:bg-amber-50 border-slate-300 hover:border-amber-400 shadow-sm'
                      }`}
                    >
                      <span
                        className={
                          isCurrent
                            ? 'text-slate-950'
                            : isUsedElsewhere
                              ? 'text-slate-600'
                              : isRed
                                ? 'text-red-600'
                                : 'text-slate-900'
                        }
                      >
                        {rankToDisplay(rank)}
                      </span>
                      <span
                        className={`text-[10px] leading-none ${
                          isCurrent
                            ? 'text-slate-950'
                            : isUsedElsewhere
                              ? 'text-slate-600'
                              : isRed
                                ? 'text-red-600'
                                : 'text-slate-900'
                        }`}
                      >
                        {SUIT_SYMBOLS[suit]}
                      </span>
                    </button>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
