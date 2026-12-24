/** The brand mark: a cheerful little receipt out for a walk, drawn as a single-weight ink line. */
export function Mascot({ className, ink = "#1C5A99", paper = "#FBFDFF" }: { className?: string; ink?: string; paper?: string }) {
  return (
    <svg viewBox="0 0 200 190" className={className} fill="none" stroke={ink} strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <ellipse cx="98" cy="176" rx="58" ry="7" fill={ink} stroke="none" />
      <path d="M83 134c-2 12-9 20-17 27" />
      <path d="M70 156c-9-5-20-1-22 7-1 6 5 9 12 8 8-1 14-5 15-9 0-3-2-5-5-6z" fill={paper} />
      <path d="M116 134c3 11 7 19 12 27" />
      <path d="M122 158c0 8 1 12 4 13 7 2 20 2 24-2 3-6-6-13-17-14-6-1-11 0-11 3z" fill={paper} />
      <path d="M56 24c0-6 4-9 10-9l74-3c6 0 9 3 9 9l3 113-15-10-13 12-15-11-14 12-14-11-14 12-13-9z" fill={paper} />
      <path d="M57 74c-13 2-22 10-25 22M151 72c12-3 20-12 21-24" />
      <path d="M84 50v7M119 49v7" strokeWidth="6" />
      <path d="M92 67c5 8 15 8 20-1" />
      <path d="M76 65h1M127 63h1" strokeWidth="7" opacity=".35" />
      <path d="M74 88l57-2M75 101l34-1M121 100l11-1" strokeWidth="3" />
      <path d="M137 24l2 32M144 30l1 20" strokeWidth="2" opacity=".7" />
      <path d="M170 156l9 4M173 146l10 1M22 84l-7-6M36 80l-3-9" strokeWidth="3" />
    </svg>
  );
}

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <Mascot className="size-12 shrink-0" ink={light ? "#FBFDFF" : "#1C5A99"} paper={light ? "#1C5A99" : "#FBFDFF"} />
      <span className={`font-display text-[22px] leading-[0.95] font-semibold ${light ? "text-white" : "text-blue"}`}>
        Fiza,s
        <br />
        Dashboard
      </span>
    </span>
  );
}

const cloudBank = (y: number, seed: number, size: number) =>
  Array.from({ length: Math.ceil(860 / (size * 0.95)) + 1 }, (_, i) => {
    const wobble = Math.sin(i * 2.4 + seed) * 0.5 + Math.sin(i * 0.9 + seed * 2) * 0.5;
    return { x: i * size * 0.95 - 30, y: y - wobble * size * 0.7, r: size * (0.82 + wobble * 0.22) };
  });

const HOUSES = [
  [560, 742, 1], [668, 716, 1.15], [470, 812, 1], [592, 826, 1.2], [724, 812, 1.1], [388, 884, 1], [506, 902, 1.2], [642, 912, 1.3], [764, 906, 1.2], [300, 950, 1.05], [414, 970, 1.2], [560, 990, 1.3], [708, 1004, 1.35],
];

function House({ x, y, s }: { x: number; y: number; s: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <path d="M-34 0h68v34h-68z" fill="#2C5F95" />
      <path d="M-46 2C-34-4-24-14-18-24h36c6 10 16 20 28 26z" fill="#5798D7" stroke="#E6F1FA" strokeWidth="1.500" />
      <path d="M-30-6l10-14M-14-4l5-18M2-4v-18M17-5l-5-17M31-6L19-20" stroke="#9CC3EA" strokeWidth="1.200" />
      <path d="M-24 10h12v13h-12zM-4 10h12v13H-4z" fill="#FFF6C9" />
      <path d="M16 10h10v13H16z" fill="#BFDAF3" />
    </g>
  );
}

/** A quiet mountain morning in the brand colours, for the sign-in poster. */
export function Landscape({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 800 1080" preserveAspectRatio="xMidYMax slice" className={className} aria-hidden="true">
      <defs><linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop stopColor="#5798D7" /><stop offset=".65" stopColor="#CFE3F6" /></linearGradient></defs>
      <rect width="800" height="1080" fill="url(#sky)" />
      {Array.from({ length: 26 }, (_, i) => {
        const y = 150 + i * 17, x = (i * 173) % 620 - 60, w = 150 + ((i * 97) % 260);
        return <path key={i} d={`M${x} ${y}q${w / 4}-5 ${w / 2} 0t${w / 2} 0q-${w / 4} 7-${w / 2} 5t-${w / 2}-5z`} fill={i > 14 ? "#A9CDEF" : "#73AADF"} />;
      })}
      <circle cx="172" cy="446" r="47" fill="#B5D5F2" />
      <circle cx="172" cy="446" r="38" fill="#FFFFFF" />
      <path d="M40 760C200 690 330 560 440 420c24-28 40-40 62-41 24-1 42 8 62 34 80 110 170 190 300 250v420H40z" fill="#3F7DBD" />
      <path d="M322 552c50-52 84-94 118-132 24-28 40-40 62-41 24-1 42 8 62 34 40 56 84 104 134 146-22-6-34-18-50-16-12 10-10 40-24 44-18-12-20-52-40-62-14 14-10 66-26 74-18-20-16-70-36-84-16 18-14 82-34 90-14-22-10-74-30-90-18 14-24 62-46 70-10-14-4-40-20-46-24 2-44 14-70 13z" fill="#F7FBFF" />
      <path d="M502 392c-6 40-22 80-30 132M528 396c2 40 18 84 26 140M556 420c14 40 40 76 56 116M470 412c-20 32-52 66-74 104" stroke="#9CC3EA" strokeWidth="2.500" fill="none" strokeLinecap="round" />
      {[
        { y: 700, seed: 1, size: 46, fill: "#CFE3F6", line: "#9CC3EA" },
        { y: 772, seed: 3.1, size: 58, fill: "#F7FBFF", line: "#B5D2EE" },
        { y: 862, seed: 5.4, size: 70, fill: "#D9E09A", line: "#B9C255" },
        { y: 966, seed: 2.2, size: 84, fill: "#B9C255", line: "#D9E09A" },
      ].map((bank, n) => (
        <g key={bank.y} style={{ animation: `sail ${11 + n * 3}s ease-in-out ${n % 2 ? "-6s" : "-2s"} infinite ${n % 2 ? "alternate" : "alternate-reverse"}` }}>
          {cloudBank(bank.y, bank.seed, bank.size).map((c, i) => (
            <g key={i}>
              <circle cx={c.x} cy={c.y} r={c.r} fill={bank.fill} />
              <path d={`M${c.x - c.r * 0.72} ${c.y - c.r * 0.5}A${c.r * 0.88} ${c.r * 0.88} 0 0 1 ${c.x + c.r * 0.6} ${c.y - c.r * 0.64}`} stroke={bank.line} strokeWidth="2" fill="none" strokeLinecap="round" />
            </g>
          ))}
          <rect x="-20" y={bank.y + bank.size * 0.2} width="840" height="400" fill={bank.fill} />
        </g>
      ))}
      <path d="M180 1080c60-60 140-90 200-170 60-84 130-130 190-190 60-58 130-120 230-150v510z" fill="#8C9737" />
      {HOUSES.map(([x, y]) => [-52, 0, 50].map((d, i) => <circle key={`${x}${d}`} cx={x + d} cy={y + 34 - (i % 2) * 8} r={26} fill="#77822A" />))}
      <g transform="translate(706 560)">
        <path d="M-26 40h52v120h-52z" fill="#2C5F95" />
        <path d="M0-46v44M-5-34H5M-5-24H5M-5-14H5" stroke="#E6F1FA" strokeWidth="4" strokeLinecap="round" />
        {[0, 50, 100].map((y, i) => (
          <g key={y}>
            <path d={`M${-54 - i * 6} ${y + 24}C${-36 - i * 4} ${y + 18}-24 ${y + 8}-18 ${y - 4}h36c6 12 18 22 ${36 + i * 6 - 0} 28z`} fill="#5798D7" stroke="#E6F1FA" strokeWidth="1.500" />
            <path d={`M-16 ${y + 30}h10v14h-10zM6 ${y + 30}h10v14H6z`} fill="#FFF6C9" />
          </g>
        ))}
      </g>
      {HOUSES.map(([x, y, s]) => <House key={`${x}-${y}`} x={x} y={y} s={s} />)}
    </svg>
  );
}
