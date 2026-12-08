// 단순한 선 아이콘(SVG). 외부 아이콘 라이브러리 없음.
const S = ({ children, size = 24, stroke = 2, ...rest }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" {...rest}>
    {children}
  </svg>
)

export const Icon = {
  growth: (p) => (
    <S {...p}>
      <path d="M4 20h4v-5h4v-5h4V5h4" />
      <path d="M15 5h5v5" />
    </S>
  ),
  job: (p) => (
    <S {...p}>
      <rect x="3" y="7" width="18" height="13" rx="2" />
      <path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
      <path d="M3 12h18" />
    </S>
  ),
  shop: (p) => (
    <S {...p}>
      <path d="M4 9l1.5-5h13L20 9" />
      <path d="M4 9h16v2a2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0 2.5 2.5 0 0 1-5 0z" transform="translate(0.5 0)" />
      <path d="M5 13v7h14v-7" />
      <path d="M10 20v-4h4v4" />
    </S>
  ),
  workshop: (p) => (
    <S {...p}>
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
      <path d="M14 17.5h7M17.5 14v7" />
    </S>
  ),
  mission: (p) => (
    <S {...p}>
      <rect x="5" y="4" width="14" height="17" rx="2" />
      <path d="M9 4V3h6v1" />
      <path d="M8.5 12l2.5 2.5 4.5-5" />
    </S>
  ),
  codex: (p) => (
    <S {...p}>
      <path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" />
      <path d="M4 21V5" />
      <path d="M9 8h6M9 12h4" />
    </S>
  ),
  research: (p) => (
    <S {...p}>
      <path d="M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.8 3h10.4a2 2 0 0 0 1.8-3l-5-9V3" />
      <path d="M7.5 15h9" />
    </S>
  ),
  moon: (p) => (
    <S {...p}>
      <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" />
    </S>
  ),
  gear: (p) => (
    <S {...p}>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" />
    </S>
  ),
  close: (p) => (
    <S {...p}>
      <path d="M6 6l12 12M18 6L6 18" />
    </S>
  ),
  sound: (p) => (
    <S {...p}>
      <path d="M4 9h4l5-4v14l-5-4H4z" />
      <path d="M16 9a4 4 0 0 1 0 6" />
    </S>
  ),
  mute: (p) => (
    <S {...p}>
      <path d="M4 9h4l5-4v14l-5-4H4z" />
      <path d="M17 9l4 6M21 9l-4 6" />
    </S>
  ),
  bell: (p) => (
    <S {...p}>
      <path d="M6 16V11a6 6 0 0 1 12 0v5l2 2H4z" />
      <path d="M10 20a2 2 0 0 0 4 0" />
    </S>
  ),
  lock: (p) => (
    <S {...p}>
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </S>
  ),
  check: (p) => (
    <S {...p}>
      <path d="M5 12l5 5 9-10" />
    </S>
  ),
  arrow: (p) => (
    <S {...p}>
      <path d="M5 12h14M13 6l6 6-6 6" />
    </S>
  ),
  clock: (p) => (
    <S {...p}>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </S>
  ),
}

// 부품 계열 픽토그램 (채움형)
export function CatGlyph({ cat, size = 28, color = '#23252b' }) {
  const c = color
  switch (cat) {
    case 'memory':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24">
          <rect x="5" y="6" width="14" height="12" rx="2" fill={c} />
          {[8, 12, 16].map((x) => (
            <g key={x}>
              <rect x={x - 1} y="3" width="2" height="3" fill={c} />
              <rect x={x - 1} y="18" width="2" height="3" fill={c} />
            </g>
          ))}
          <rect x="9" y="10" width="6" height="4" rx="1" fill="rgba(255,255,255,.55)" />
        </svg>
      )
    case 'power':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24">
          <rect x="7" y="5" width="10" height="16" rx="2" fill={c} />
          <rect x="10" y="2.5" width="4" height="3" rx="1" fill={c} />
          <path d="M12.8 8l-3 5h2.6l-1.2 4 3.4-5.4h-2.6z" fill="rgba(255,255,255,.75)" />
        </svg>
      )
    case 'stabilizer':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="8" fill="none" stroke={c} strokeWidth="4" />
        </svg>
      )
    case 'interface':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24">
          <rect x="6" y="13" width="12" height="8" rx="2" fill={c} />
          <rect x="11" y="5" width="2" height="9" fill={c} />
          <circle cx="12" cy="4.5" r="2.5" fill={c} />
        </svg>
      )
    case 'compute':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24">
          <rect x="3" y="3" width="18" height="18" rx="3" fill={c} />
          {[7.5, 12, 16.5].flatMap((x) => [7.5, 12, 16.5].map((y) => <circle key={`${x}${y}`} cx={x} cy={y} r="1.8" fill="rgba(255,255,255,.7)" />))}
        </svg>
      )
    case 'core':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24">
          <path d="M12 2l7 10-7 10-7-10z" fill={c} />
          <path d="M12 2l3 10-3 10" fill="rgba(255,255,255,.35)" />
        </svg>
      )
    case 'shell':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24">
          <path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z" fill={c} />
          <path d="M4 7.5l8 4.5 8-4.5M12 12v9" stroke="rgba(255,255,255,.6)" strokeWidth="1.5" fill="none" />
        </svg>
      )
    case 'software':
      return (
        <svg width={size} height={size} viewBox="0 0 24 24">
          <rect x="3" y="4" width="18" height="16" rx="2" fill={c} />
          <path d="M9 10l-2.5 2.5L9 15M15 10l2.5 2.5L15 15" stroke="rgba(255,255,255,.8)" strokeWidth="1.8" fill="none" />
        </svg>
      )
    default:
      return null
  }
}
