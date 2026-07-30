import { useEffect, useRef, useState } from 'react';
import {
  TypeText, TypeH1, TypeH2, TypeH3, TypeBullet,
  TypeNumber, TypeTodo, TypeQuote, TypeCode, TypeDivider,
} from './Icons.jsx';

const COMMANDS = [
  { type: 'paragraph', name: 'Text', desc: 'Plain paragraph', icon: TypeText, keys: 'text paragraph plain body' },
  { type: 'heading1', name: 'Heading 1', desc: 'Large section heading', icon: TypeH1, keys: 'h1 heading title large' },
  { type: 'heading2', name: 'Heading 2', desc: 'Medium section heading', icon: TypeH2, keys: 'h2 heading subtitle' },
  { type: 'heading3', name: 'Heading 3', desc: 'Small section heading', icon: TypeH3, keys: 'h3 heading small' },
  { type: 'bulleted', name: 'Bulleted list', desc: 'Unordered list', icon: TypeBullet, keys: 'bullet list unordered ul' },
  { type: 'numbered', name: 'Numbered list', desc: 'Ordered list', icon: TypeNumber, keys: 'number list ordered ol' },
  { type: 'todo', name: 'To-do', desc: 'Checkbox item', icon: TypeTodo, keys: 'todo task checkbox check' },
  { type: 'quote', name: 'Quote', desc: 'Callout quotation', icon: TypeQuote, keys: 'quote blockquote cite' },
  { type: 'code', name: 'Code', desc: 'Monospaced block', icon: TypeCode, keys: 'code snippet mono pre' },
  { type: 'divider', name: 'Divider', desc: 'Horizontal rule', icon: TypeDivider, keys: 'divider rule line hr separator' },
];

/**
 * Opens at the caret and is driven entirely from the keyboard: the
 * block below keeps focus, and this listens on the document. That is
 * what lets you keep typing to filter without a focus handoff.
 *
 * No open/close animation on the selection itself — this is a
 * keyboard action people repeat dozens of times a session, and
 * animating it would make the editor feel laggy.
 */
export function SlashMenu({ position, query, onPick, onClose }) {
  const [active, setActive] = useState(0);
  const listRef = useRef(null);

  const q = query.trim().toLowerCase();
  const results = q
    ? COMMANDS.filter((c) => c.keys.includes(q) || c.name.toLowerCase().includes(q))
    : COMMANDS;

  // Reset the highlight whenever the result set changes, so Enter never
  // fires a command that scrolled out from under the selection.
  useEffect(() => { setActive(0); }, [q]);

  function onKey(e) {
    // preventDefault alone isn't enough: the event would still reach
    // Block.jsx's onKeyDown, whose Enter splits the block and whose
    // ArrowDown moves the caret to the next one.
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      e.stopPropagation();
      setActive((i) => (i + 1) % Math.max(results.length, 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      setActive((i) => (i - 1 + results.length) % Math.max(results.length, 1));
    } else if (e.key === 'Enter' || e.key === 'Tab') {
      if (!results.length) return;
      e.preventDefault();
      e.stopPropagation();
      onPick(results[active].type);
    }
  }/*
    // Capture phase: the block's own Enter handler must not also fire.
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [results, active, onPick, onClose]);*/

  // Keep the highlighted row in view during arrow-key runs.
  useEffect(() => {
    listRef.current?.querySelector('[data-active="true"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  useEffect(() => {
    function onScroll(e) {
      // Capture phase catches scrolls on every descendant, so a wheel
      // gesture inside the menu — or the programmatic scrollIntoView
      // during arrow navigation — would otherwise dismiss it.
      if (listRef.current && e.target instanceof Node && listRef.current.contains(e.target)) {
        return;
      }
      onClose();
    }
    function onResize() { onClose(); }

    window.addEventListener('scroll', onScroll, true);
    window.addEventListener('resize', onResize);
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      window.removeEventListener('resize', onResize);
    };
  }, [onClose]);

  // Flip above the caret when there is not enough room below.
  const spaceBelow = window.innerHeight - position.y;
  const top = spaceBelow < 320 ? Math.max(8, position.y - 316) : position.y;
  const left = Math.min(position.x, window.innerWidth - 284);

  return (
    <div
      ref={listRef}
      className="slash-menu"
      style={{ top, left }}
      role="listbox"
      aria-label="Insert block"
    >
      {results.length === 0 ? (
        <div className="slash-empty">No blocks match “{query}”</div>
      ) : (
        <>
          <div className="slash-group">Basic blocks</div>
          {results.map((cmd, i) => {
            const Icon = cmd.icon;
            return (
              <button
                key={cmd.type}
                className="slash-item"
                data-active={i === active}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => { e.preventDefault(); onPick(cmd.type); }}
              >
                <span className="slash-glyph"><Icon size={17} /></span>
                <span>
                  <span className="slash-name" style={{ display: 'block' }}>{cmd.name}</span>
                  <span className="slash-desc">{cmd.desc}</span>
                </span>
              </button>
            );
          })}
        </>
      )}
    </div>
  );
}
