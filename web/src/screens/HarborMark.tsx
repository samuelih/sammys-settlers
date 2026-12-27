/** A rising sun above two waves, flanked by grain. */
export function HarborMark(): JSX.Element {
  return (
    <svg aria-hidden="true" width="96" height="32" viewBox="-48 -29 96 32"
      stroke="currentColor" fill="none" strokeLinecap="round">
      <path d="M-13-7a13 13 0 0 1 26 0M-8-7a8 8 0 0 1 16 0" />
      <path d="M-16-5q4-3 8 0t8 0 8 0 8 0M-12-1q3-2 6 0t6 0 6 0 6 0" />
      {[-1, 1].map((side) => (
        <g key={side} transform={`scale(${side} 1)`}>
          <path d="M0-28v5M8-25l-2 3M15-22l-4 4M19-15l-4 2M18-5Q34-5 46-19" />
          <path fill="currentColor" stroke="none"
            d="M20-5Q28-6 27-15Q21-12 20-5M29-9Q37-13 35-21Q30-18 29-9M25-6Q32-1 40-10Q31-9 25-6" />
        </g>
      ))}
    </svg>
  );
}
