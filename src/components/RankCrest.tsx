import { RANKS } from "@/features/progression/ranks";

/** Original vector characters, drawn for Habit League. No external image assets. */
export function RankCrest({ level = 0, size = 112, className = "" }: { level?: number; size?: number; className?: string }) {
  const rank = RANKS[Math.min(4, Math.max(0, level))];
  return (
    <svg viewBox="0 0 160 172" width={size} height={size * 172 / 160} fill="none" className={`rank-crest ${className}`} role="img" aria-label={`${rank.name} crest`}>
      <path d="M80 12 137 37v57c0 30-30 52-57 65-27-13-57-35-57-65V37Z" fill={rank.color} stroke="#383248" strokeWidth="3" />
      <path d="M80 22 128 43v49c0 25-24 45-48 57-24-12-48-32-48-57V43Z" fill={rank.light} stroke="#fff" strokeOpacity=".65" strokeWidth="2" />
      {level >= 2 && <g fill={rank.color} stroke="#383248" strokeWidth="2"><path d="M29 73 8 61l7 29 17 9M131 73l21-12-7 29-17 9" /></g>}
      {level === 0 ? <g stroke="#383248" strokeWidth="3" strokeLinecap="round">
        <path d="M80 65V45" /><path d="M80 53C56 54 54 36 56 32c18 0 24 11 24 21Z" fill="#71aa83" /><path d="M81 47c-1-16 12-23 25-21 1 14-10 23-25 21Z" fill="#a6cb83" />
      </g> : <g fill={rank.color} stroke="#383248" strokeWidth="3" strokeLinejoin="round">
        <path d={level === 2 ? "M48 81 43 26q15-10 20 37M97 65q5-44 21-39l-6 56" : "M45 82 38 40l31 23M94 64l29-24-7 43"} />
      </g>}
      <path d="M42 89c0-26 17-38 38-38s38 12 38 38c0 24-17 40-38 40S42 113 42 89Z" fill={level === 0 ? "#f0f6d4" : "#fff8ed"} stroke="#383248" strokeWidth="3" />
      {level === 1 && <path d="m45 75 25 16-16 17c-12-8-14-19-9-33Zm70 0L90 91l16 17c12-8 14-19 9-33Z" fill={rank.color} />}
      <ellipse cx="61" cy="100" rx="8" ry="4" fill="#e7a4a0" opacity=".6" /><ellipse cx="100" cy="100" rx="8" ry="4" fill="#e7a4a0" opacity=".6" />
      <path d="M65 86v5m30-5v5" stroke="#383248" strokeWidth="5" strokeLinecap="round" />
      <path d="M74 103q6 7 12 0" stroke="#383248" strokeWidth="3" strokeLinecap="round" />
      {level >= 3 && <path d="m80 56 4 8 9 1-7 6 2 9-8-4-8 4 2-9-7-6 9-1Z" fill={level === 4 ? "#e9b43f" : rank.color} />}
      {level === 4 && <path d="m58 27-4-19 17 9L80 3l9 14 17-9-4 19Z" fill="#f4cf63" stroke="#383248" strokeWidth="3" strokeLinejoin="round" />}
      <path d="m52 129 28 10 28-10v15l-28 13-28-13Z" fill={rank.color} stroke="#383248" strokeWidth="2" />
      <path d="m80 135 2 5 5 1-4 3 1 5-4-2-4 2 1-5-4-3 5-1Z" fill="#fff8ed" />
      <path d="m21 20 2 5 5 2-5 2-2 5-2-5-5-2 5-2Zm119 99 2 5 5 2-5 2-2 5-2-5-5-2 5-2Z" fill={rank.color} />
    </svg>
  );
}
