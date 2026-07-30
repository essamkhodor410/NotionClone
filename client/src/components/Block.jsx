import { useEffect, useRef } from 'react';
import { Grip, Plus, Check } from './Icons.jsx';

// ── Caret helpers ────────────────────────────────────────────────
// contentEditable gives us DOM Ranges; the editor thinks in plain
// character offsets. These two convert between the worlds.

export function getCaretOffset(el) {
  const sel = window.getSelection();
  if (!sel || sel.rangeCount === 0 || !el.contains(sel.anchorNode)) return null;
  const range = sel.getRangeAt(0).cloneRange();
  range.selectNodeContents(el);
  range.setEnd(sel.getRangeAt(0).endContainer, sel.getRangeAt(0).endOffset);
  return range.toString().length;
}

export function setCaretOffset(el, offset) {
  const sel = window.getSelection();
  const range = document.createRange();
  let remaining = offset;
  let placed = false;

  const walk = (node) => {
    if (placed) return;
    if (node.nodeType === Node.TEXT_NODE) {
      const len = node.textContent.length;
      if (remaining <= len) {
        range.setStart(node, remaining);
        placed = true;
      } else {
        remaining -= len;
      }
      return;
    }
    for (const child of node.childNodes) walk(child);
  };

  walk(el);

  // Empty block, or an offset past the end: fall back to the end.
  if (!placed) range.selectNodeContents(el);
  range.collapse(placed ? true : false);

  sel.removeAllRanges();
  sel.addRange(range);
}

// ── Markdown-style shortcuts ─────────────────────────────────────
// Matched on space, the way the real thing works: "## " becomes a
// heading, but "##hashtag" is left alone.
const SHORTCUTS = [
  [/^# $/, 'heading1'],
  [/^## $/, 'heading2'],
  [/^### $/, 'heading3'],
  [/^[-*] $/, 'bulleted'],
  [/^1\. $/, 'numbered'],
  [/^\[\] $/, 'todo'],
  [/^\[ \] $/, 'todo'],
  [/^> $/, 'quote'],
  [/^``` $/, 'code'],
];

const PLACEHOLDERS = {
  paragraph: "Type '/' for commands",
  heading1: 'Heading 1',
  heading2: 'Heading 2',
  heading3: 'Heading 3',
  bulleted: 'List item',
  numbered: 'List item',
  todo: 'To-do',
  quote: 'Quote',
  code: 'Code',
};

export function Block({
  block,
  index,
  numberedIndex,
  readOnly,
  peer,
  onChange,
  onTypeChange,
  onToggleCheck,
  onEnter,
  onMergeBack,
  onDelete,
  onNavigate,
  onSlash,
  onFocusBlock,
  registerRef,
}) {
  const ref = useRef(null);
  const lastSent = useRef(block.content ?? '');

  // Write content into the DOM only when it differs and the user is not
  // in this block. Skipping the check would reset the caret to position
  // zero on every remote keystroke from a collaborator.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const incoming = block.content ?? '';
    if (el.textContent === incoming) return;
    if (document.activeElement === el) return;
    el.textContent = incoming;
  }, [block.content]);

  useEffect(() => {
    registerRef(block.id, ref.current);
    return () => registerRef(block.id, null);
  }, [block.id, registerRef]);

  function handleInput() {
    const el = ref.current;
    const text = el.textContent;

    // Shortcut fires on the space that completes the pattern.
    for (const [pattern, type] of SHORTCUTS) {
      if (pattern.test(text)) {
        el.textContent = '';
        onTypeChange(block.id, type, '');
        return;
      }
    }

    // "/" on an otherwise empty block opens the command menu.
    if (text === '/') {
      const rect = el.getBoundingClientRect();
      onSlash(block.id, { x: rect.left, y: rect.bottom + 6 });
    }

    lastSent.current = text;
    onChange(block.id, text);
    el.dataset.empty = text.length === 0;
  }

  function handleKeyDown(e) {
    const el = ref.current;
    const text = el.textContent;
    const caret = getCaretOffset(el) ?? 0;

    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      // Split at the caret: text after it moves into the new block.
      const before = text.slice(0, caret);
      const after = text.slice(caret);

      if (before !== text) {
        el.textContent = before;
        onChange(block.id, before);
      }
      // A second Enter on an empty list item exits the list rather than
      // adding another bullet — the behaviour people expect from Word on.
      const isList = ['bulleted', 'numbered', 'todo'].includes(block.type);
      if (isList && text === '') {
        onTypeChange(block.id, 'paragraph', '');
        return;
      }
      const inheritType = isList ? block.type : 'paragraph';
      onEnter(block.id, after, after ? 'paragraph' : inheritType);
      return;
    }

    if (e.key === 'Backspace' && caret === 0) {
      // Turn a styled empty block back into a paragraph before deleting
      // it, so one Backspace un-styles and the next removes.
      if (block.type !== 'paragraph' && text === '') {
        e.preventDefault();
        onTypeChange(block.id, 'paragraph', '');
        return;
      }
      e.preventDefault();
      if (text === '') onDelete(block.id);
      else onMergeBack(block.id, text);
      return;
    }

    if (e.key === 'ArrowUp' && caret === 0) {
      e.preventDefault();
      onNavigate(index, -1);
      return;
    }
    if (e.key === 'ArrowDown' && caret === text.length) {
      e.preventDefault();
      onNavigate(index, 1);
      return;
    }

    if (e.key === 'Escape') el.blur();
  }

  // Paste as plain text. Without this, pasting from a browser drops
  // foreign markup straight into the document.
  function handlePaste(e) {
    e.preventDefault();
    const text = e.clipboardData.getData('text/plain');
    document.execCommand('insertText', false, text);
  }

  if (block.type === 'divider') {
    return (
      <div className="block-row block-divider-row" data-block-id={block.id}>
        {peer && <PeerFlag peer={peer} />}
        <hr className="block-divider" />
      </div>
    );
  }

  const marker =
    block.type === 'bulleted' ? '\u2022' :
    block.type === 'numbered' ? `${numberedIndex}.` : null;

  return (
    <div className="block-row" data-block-id={block.id} data-peer={peer ? 'true' : undefined}>
      {peer && <PeerFlag peer={peer} />}

      {!readOnly && (
        <div className="block-handle">
          <button
            className="icon-btn"
            style={{ width: 20, height: 20 }}
            onClick={() => onEnter(block.id, '', 'paragraph')}
            aria-label="Add block below"
            tabIndex={-1}
          >
            <Plus size={14} />
          </button>
          <button
            className="icon-btn"
            style={{ width: 20, height: 20 }}
            onClick={() => onDelete(block.id)}
            aria-label="Delete block"
            tabIndex={-1}
          >
            <Grip size={14} />
          </button>
        </div>
      )}

      {block.type === 'todo' && (
        <button
          className="block-checkbox"
          data-checked={block.checked}
          onClick={() => onToggleCheck(block.id, !block.checked)}
          disabled={readOnly}
          role="checkbox"
          aria-checked={block.checked}
          aria-label="Toggle to-do"
        >
          <Check size={11} />
        </button>
      )}

      {marker && <span className="block-marker" aria-hidden="true">{marker}</span>}

      <div
        ref={ref}
        className={`block block-${block.type}`}
        data-checked={block.type === 'todo' ? block.checked : undefined}
        data-empty={!block.content}
        data-placeholder={PLACEHOLDERS[block.type] || ''}
        contentEditable={!readOnly}
        suppressContentEditableWarning
        spellCheck
        role="textbox"
        aria-multiline="false"
        onInput={handleInput}
        onKeyDown={handleKeyDown}
        onPaste={handlePaste}
        onFocus={() => onFocusBlock(block.id)}
      />
    </div>
  );
}

function PeerFlag({ peer }) {
  return (
    <>
      <span className="block-peer-flag" style={{ background: peer.avatarColor }} />
      <span className="block-peer-name" style={{ background: peer.avatarColor }}>
        {peer.displayName?.split(' ')[0] || peer.username}
      </span>
    </>
  );
}
