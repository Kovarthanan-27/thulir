export function ThulirLogo({ size = 34, light = false }: { size?: number; light?: boolean }) {
  return (
    <span className="logo-lockup">
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true">
        <defs>
          <linearGradient id="thulirDrop" x1="16" y1="6" x2="48" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="52%" stopColor="#14b8a6" />
            <stop offset="100%" stopColor="#0d5c4e" />
          </linearGradient>
        </defs>
        <path
          d="M32 4C32 4 12 25.5 12 40C12 51.046 20.954 60 32 60C43.046 60 52 51.046 52 40C52 25.5 32 4 32 4Z"
          fill="url(#thulirDrop)"
        />
        <path
          d="M32 47V27M32 37C32 31 37 26 42 25C41 31 37 36 32 37ZM32 41C32 35 27 30 22 29C23 35 27 40 32 41Z"
          stroke="#f8fffd"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
      <span className={light ? 'logo-wordmark light' : 'logo-wordmark'}>Thulir</span>
    </span>
  );
}
