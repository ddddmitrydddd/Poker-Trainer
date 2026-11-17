import React, { useState } from 'react';

interface CoachAvatarProps {
  size?: 'sm' | 'md' | 'lg';
  active?: boolean;
  className?: string;
}

const SIZE_MAP: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'w-9 h-9',
  md: 'w-12 h-12',
  lg: 'w-16 h-16',
};

export const CoachAvatar: React.FC<CoachAvatarProps> = ({
  size = 'md',
  active = false,
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);

  return (
    <div
      className={`${SIZE_MAP[size]} rounded-full overflow-hidden shrink-0 border-2 transition-all bg-[#18212b] flex items-center justify-center ${
        active
          ? 'border-amber-400 ring-2 ring-amber-400/40 shadow-md shadow-amber-500/20'
          : 'border-slate-600'
      } ${className}`}
    >
      {!imgFailed ? (
        <img
          src="/src/assets/images/poker_coach_mustache_1794939572501.jpg"
          alt="Mustache Poker Pro Coach"
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="w-full h-full object-cover object-top"
        />
      ) : (
        <svg viewBox="0 0 64 64" className="w-full h-full" aria-label="Poker Coach Icon">
          <rect width="64" height="64" fill="#18212b" />
          <circle cx="32" cy="26" r="13" fill="#e2b48a" />
          <rect x="20" y="20" width="10" height="6" rx="2" fill="#0f172a" />
          <rect x="34" y="20" width="10" height="6" rx="2" fill="#0f172a" />
          <line x1="30" y1="22" x2="34" y2="22" stroke="#94a3b8" strokeWidth="1.5" />
          <path
            d="M14 35 C20 30, 27 31, 32 34 C37 31, 44 30, 50 35 C46 40, 38 39, 32 36 C26 39, 18 40, 14 35 Z"
            fill="#4b3423"
          />
        </svg>
      )}
    </div>
  );
};
