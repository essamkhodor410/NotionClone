/**
 * Every icon is a 24x24 stroke glyph at strokeWidth 1.75, sized by the
 * `size` prop. Uniform weight is what keeps a mixed icon set from
 * looking assembled from three different libraries.
 */

const base = (size) => ({
  width: size,
  height: size,
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
  'aria-hidden': true,
  focusable: false,
});

export const Plus = ({ size = 16 }) => (
  <svg {...base(size)}><path d="M12 5v14M5 12h14" /></svg>
);

export const Search = ({ size = 16 }) => (
  <svg {...base(size)}><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
);

export const FileText = ({ size = 16 }) => (
  <svg {...base(size)}>
    <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
    <path d="M14 3v5h5M9 13h6M9 17h4" />
  </svg>
);

export const Book = ({ size = 16 }) => (
  <svg {...base(size)}>
    <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
    <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
  </svg>
);

export const Users = ({ size = 16 }) => (
  <svg {...base(size)}>
    <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
    <circle cx="9" cy="7" r="4" />
    <path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75" />
  </svg>
);

export const UserPlus = ({ size = 16 }) => (
  <svg {...base(size)}>
    <path d="M15 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
    <circle cx="8.5" cy="7" r="4" />
    <path d="M19 8v6M22 11h-6" />
  </svg>
);

export const Trash = ({ size = 16 }) => (
  <svg {...base(size)}>
    <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2" />
    <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M10 11v6M14 11v6" />
  </svg>
);

export const Dots = ({ size = 16 }) => (
  <svg {...base(size)}>
    <circle cx="12" cy="5" r="1.4" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
    <circle cx="12" cy="19" r="1.4" fill="currentColor" stroke="none" />
  </svg>
);

export const Grip = ({ size = 16 }) => (
  <svg {...base(size)}>
    <circle cx="9" cy="6" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="15" cy="6" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="9" cy="12" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="15" cy="12" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="9" cy="18" r="1.3" fill="currentColor" stroke="none" />
    <circle cx="15" cy="18" r="1.3" fill="currentColor" stroke="none" />
  </svg>
);

export const Check = ({ size = 16 }) => (
  <svg {...base(size)} strokeWidth={2.5}><path d="m4 12 5.5 5.5L20 7" /></svg>
);

export const X = ({ size = 16 }) => (
  <svg {...base(size)}><path d="M18 6 6 18M6 6l12 12" /></svg>
);

export const AlertCircle = ({ size = 16 }) => (
  <svg {...base(size)}>
    <circle cx="12" cy="12" r="9" /><path d="M12 7.5v5M12 16.5h.01" />
  </svg>
);

export const LogOut = ({ size = 16 }) => (
  <svg {...base(size)}>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" />
  </svg>
);

export const Menu = ({ size = 16 }) => (
  <svg {...base(size)}><path d="M3 6h18M3 12h18M3 18h18" /></svg>
);

export const ChevronDown = ({ size = 16 }) => (
  <svg {...base(size)}><path d="m6 9 6 6 6-6" /></svg>
);

export const Sparkle = ({ size = 16 }) => (
  <svg {...base(size)}>
    <path d="M12 3v4M12 17v4M3 12h4M17 12h4M6.5 6.5l2.5 2.5M15 15l2.5 2.5M17.5 6.5 15 9M9 15l-2.5 2.5" />
  </svg>
);

// ── Block type glyphs for the slash menu ──────────────────────────

export const TypeH1 = ({ size = 16 }) => (
  <svg {...base(size)}><path d="M4 6v12M12 6v12M4 12h8M17 18v-8l-2.5 1.8" /></svg>
);

export const TypeH2 = ({ size = 16 }) => (
  <svg {...base(size)}>
    <path d="M4 6v12M11 6v12M4 12h7" />
    <path d="M15 10a2 2 0 1 1 3.6 1.2L15 18h4" />
  </svg>
);

export const TypeH3 = ({ size = 16 }) => (
  <svg {...base(size)}>
    <path d="M4 6v12M11 6v12M4 12h7" />
    <path d="M15 10a2 2 0 1 1 2.8 1.9A2.1 2.1 0 1 1 15 16.2" />
  </svg>
);

export const TypeText = ({ size = 16 }) => (
  <svg {...base(size)}><path d="M5 6h14M9 6v12M12 12h7M15 12v6" /></svg>
);

export const TypeBullet = ({ size = 16 }) => (
  <svg {...base(size)}>
    <circle cx="5" cy="7" r="1.4" fill="currentColor" stroke="none" />
    <circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none" />
    <circle cx="5" cy="17" r="1.4" fill="currentColor" stroke="none" />
    <path d="M10 7h10M10 12h10M10 17h10" />
  </svg>
);

export const TypeNumber = ({ size = 16 }) => (
  <svg {...base(size)}>
    <path d="M4 8V5L2.8 5.8M2.5 11h2.8L2.5 14.5h2.8M2.5 17.5h2.8v3H2.5" />
    <path d="M10 7h10M10 12h10M10 18h10" />
  </svg>
);

export const TypeTodo = ({ size = 16 }) => (
  <svg {...base(size)}>
    <rect x="3" y="4.5" width="7" height="7" rx="1.5" />
    <rect x="3" y="13" width="7" height="7" rx="1.5" />
    <path d="M14 8h7M14 16.5h7" />
  </svg>
);

export const TypeQuote = ({ size = 16 }) => (
  <svg {...base(size)}><path d="M5 5v14M10 8h9M10 12h9M10 16h6" /></svg>
);

export const TypeCode = ({ size = 16 }) => (
  <svg {...base(size)}><path d="m8 8-5 4 5 4M16 8l5 4-5 4M13.5 5l-3 14" /></svg>
);

export const TypeDivider = ({ size = 16 }) => (
  <svg {...base(size)}><path d="M3 12h18M6 7h12M6 17h12" opacity="0.45" /><path d="M3 12h18" /></svg>
);

export const Wave = Sparkle;
