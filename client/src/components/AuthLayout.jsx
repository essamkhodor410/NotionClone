import { useEffect, useState } from 'react';
import { Avatar } from './Primitives.jsx';

const PEERS = [
  { name: 'Rana Haddad', color: '#c2410c' },
  { name: 'Omar Nassar', color: '#0e7490' },
];

/**
 * The right-hand panel of the auth screens.
 *
 * A login page normally spends this space on a logo and a tagline. It
 * runs a scripted two-cursor edit instead: the product's whole claim is
 * "you see other people type", so showing that is more honest than
 * writing the sentence.
 *
 * Purely decorative and aria-hidden. It loops on a timer rather than
 * per-keystroke state, so the cost is one re-render every 2.4 seconds.
 */
function Showcase() {
  const [step, setStep] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setStep((s) => (s + 1) % 3), 2400);
    return () => clearInterval(id);
  }, []);

  const lines = [
    { text: 'Ship the redesign by Friday', peer: 0 },
    { text: 'Agreed — I will take the header', peer: 1 },
    { text: 'Adding the spec below', peer: 0 },
  ];
  const active = lines[step];
  const peer = PEERS[active.peer];

  return (
    <aside className="auth-showcase" aria-hidden="true">
      <div>
        <div className="showcase-card">
          <div className="showcase-chrome">
            <div className="showcase-dots"><i /><i /><i /></div>
            <div className="showcase-peers">
              {PEERS.map((p) => (
                <Avatar key={p.name} name={p.name} color={p.color} />
              ))}
            </div>
          </div>

          <div className="showcase-body">
            <div className="showcase-title">Q3 planning</div>
            <div className="showcase-line" style={{ width: '88%' }} />
            <div className="showcase-line" style={{ width: '64%' }} />

            <div style={{ margin: '18px 0 14px' }}>
              <span
                key={step}
                className="showcase-typed"
                data-label={peer.name.split(' ')[0]}
                style={{
                  boxShadow: `-1.5px 0 0 ${peer.color}`,
                  background: `${peer.color}14`,
                }}
              >
                {active.text}
              </span>
            </div>

            <div className="showcase-line" style={{ width: '76%' }} />
            <div className="showcase-line" style={{ width: '52%', marginBottom: 0 }} />
          </div>
        </div>

        <p className="showcase-caption">
          <strong>Everyone sees the same page.</strong> Edits, cursors and new
          blocks arrive over a socket as they happen — no refresh, no merge step.
        </p>
      </div>
    </aside>
  );
}

export function AuthLayout({ title, subtitle, children }) {
  return (
    <div className="auth">
      <div className="auth-form-side">
        <div className="auth-inner">
          <div className="auth-mark">
            <span className="auth-mark-glyph" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none"
                   stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"
                   strokeLinejoin="round">
                <path d="M5 4h9l5 5v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z" />
                <path d="M13 4v6h6" />
              </svg>
            </span>
            Workspace
          </div>

          <h1>{title}</h1>
          <p className="auth-sub">{subtitle}</p>

          {children}
        </div>
      </div>

      <Showcase />
    </div>
  );
}
