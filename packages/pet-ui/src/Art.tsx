const paths = {
  chat: 'M6 18l-3 3v-9a9 9 0 1 1 4 7M7.5 11.6h.1m4.3 0h.1m4.4 0h.1',
  settings:
    'M4 6h5m4 0h7M4 12h9m4 0h3M4 18h2m4 0h10M13 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm4 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Zm-7 6a2 2 0 1 1-4 0 2 2 0 0 1 4 0Z',
  close: 'M6 6l12 12M6 18L18 6',
  send: 'M3 10 21 3l-7 18-3.3-7.7L3 10Zm7.7 3.3L21 3',
  coat: 'M8 3c1 4 7 4 8 0l6 4-3 5-2-1v10H7V11l-2 1-3-5Z',
  mail: 'M3 5h18v14H3ZM3 6l9 7 9-7',
  stop: 'M6 6h12v12H6z',
  leaf: 'M4 20 15 9M7 17C1 5 17 7 20 3c0 12-5 17-13 14Z',
};
export function Icon({ name }: { name: keyof typeof paths }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      width="21"
      height="21"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[name]} />
    </svg>
  );
}

export function Blossom() {
  return (
    <svg aria-hidden="true" className="blossom" viewBox="0 0 40 40" width="32" height="32">
      {Array.from({ length: 7 }, (_, i) => (
        <ellipse
          cx="20"
          cy="10"
          rx="5.6"
          ry="9"
          fill="currentColor"
          transform={'rotate(' + (i * 360) / 7 + ' 20 20)'}
          key={i}
        />
      ))}
      <circle cx="20" cy="20" r="6" fill="#ffbe49" />
    </svg>
  );
}

export function Stationery() {
  return (
    <svg viewBox="0 0 180 116" width="172" aria-hidden="true">
      <ellipse cx="92" cy="103" rx="62" ry="6" fill="#e9e6d8" />
      <g transform="rotate(-8 90 60)" stroke="#366958" strokeWidth="1.7" strokeLinejoin="round">
        <path d="M39 46 82 14Q90 8 99 14l42 32v51H39Z" fill="#8bc3ac" />
        <rect x="53" y="26" width="74" height="62" rx="5" fill="#fffdf5" />
        <path
          d="M67 41h29m-29 8h45m-45 8h22"
          fill="none"
          stroke="#a8b9a7"
          strokeLinecap="round"
          strokeWidth="2.5"
        />
        <path d="M39 46 91 76l50-30v51H39Z" fill="#b3dfc8" />
        <path d="M39 97 85 66q6-4 12 0l44 31Z" fill="#ccead2" />
        <circle cx="91" cy="70" r="10" fill="#e97c58" stroke="#be5b40" />
        <path d="M91 75c-13-8-3-13 0-7 4-6 13-1 0 7" fill="#fff4d6" stroke="none" />
      </g>
      <path
        d="M22 43v16m-8-8h16m117-31v14m-7-7h14m3 49v8m-4-4h8"
        stroke="#e6a435"
        strokeWidth="2.7"
        strokeLinecap="round"
      />
      <path d="M30 76q-19-7-20-17 16 1 20 17m109-24q-5-11 15-15-2 13-15 15" fill="#699e73" />
    </svg>
  );
}
