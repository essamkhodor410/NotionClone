import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { getSocket } from '../lib/socket.js';
import { Block, setCaretOffset } from './Block.jsx';
import { SlashMenu } from './SlashMenu.jsx';
import { EditorSkeleton, EmptyState } from './Primitives.jsx';
import { AlertCircle } from './Icons.jsx';

const SAVE_DEBOUNCE = 260;

function uuid() {
  return crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export function Editor({ pageId, currentUser, onTitleChange, onPeersChange }) {
  const [blocks, setBlocks] = useState([]);
  const [title, setTitle] = useState('');
  const [role, setRole] = useState('editor');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [slash, setSlash] = useState(null);
  const [peers, setPeers] = useState([]);

  const readOnly = role === 'viewer';

  const socket = getSocket();
  const blockEls = useRef(new Map());
  const saveTimers = useRef(new Map());
  const titleTimer = useRef(null);
  // Block to focus once React has committed the next render.
  const pendingFocus = useRef(null);
  const titleRef = useRef(null);

  const registerRef = useCallback((id, el) => {
    if (el) blockEls.current.set(id, el);
    else blockEls.current.delete(id);
  }, []);

  // ── Load ────────────────────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setSlash(null);

    (async () => {
      try {
        const data = await api.getPage(pageId);
        if (cancelled) return;
        setBlocks(data.blocks);
        setTitle(data.page.title === 'Untitled' ? '' : data.page.title);
        setRole(data.role);
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [pageId]);

  // ── Room membership ─────────────────────────────────────────────
  useEffect(() => {
    if (!pageId) return;

    socket.emit('page:join', { pageId });
    // Rejoin after a dropped connection, otherwise the socket comes
    // back but silently stops receiving this page's events.
    const rejoin = () => socket.emit('page:join', { pageId });
    socket.on('connect', rejoin);

    return () => {
      socket.emit('page:leave', { pageId });
      socket.off('connect', rejoin);
      setPeers([]);
      onPeersChange?.([]);
    };
  }, [pageId, socket, onPeersChange]);

  // ── Inbound events ──────────────────────────────────────────────
  useEffect(() => {
    function onBlockUpdated({ pageId: pid, blockId, type, content, checked }) {
      if (pid !== pageId) return;
      setBlocks((list) =>
        list.map((b) =>
          b.id === blockId
            ? {
                ...b,
                ...(type !== undefined ? { type } : {}),
                ...(content !== undefined ? { content } : {}),
                ...(checked !== undefined ? { checked } : {}),
              }
            : b
        )
      );
    }

    function onBlockCreated({ pageId: pid, block }) {
      if (pid !== pageId) return;
      setBlocks((list) => {
        if (list.some((b) => b.id === block.id)) return list;
        // Insert by position rather than after an index: the sender's
        // index means nothing once our local list has diverged.
        return [...list, block].sort((a, b) => a.position - b.position);
      });
    }

    function onBlockDeleted({ pageId: pid, blockId }) {
      if (pid !== pageId) return;
      setBlocks((list) => list.filter((b) => b.id !== blockId));
    }

    function onTitleChanged({ pageId: pid, title: next }) {
      if (pid !== pageId) return;
      // Don't yank the field out from under someone mid-word.
      if (document.activeElement === titleRef.current) return;
      setTitle(next);
      onTitleChange?.(next);
    }

    function onPresence({ pageId: pid, users }) {
      if (pid !== pageId) return;
      const others = users.filter((u) => u.id !== currentUser.id);
      setPeers(others);
      onPeersChange?.(others);
    }

    function onAccessError({ message }) { setError(message); }

    socket.on('block:updated', onBlockUpdated);
    socket.on('block:created', onBlockCreated);
    socket.on('block:deleted', onBlockDeleted);
    socket.on('page:title-changed', onTitleChanged);
    socket.on('presence:sync', onPresence);
    socket.on('error:access', onAccessError);

    return () => {
      socket.off('block:updated', onBlockUpdated);
      socket.off('block:created', onBlockCreated);
      socket.off('block:deleted', onBlockDeleted);
      socket.off('page:title-changed', onTitleChanged);
      socket.off('presence:sync', onPresence);
      socket.off('error:access', onAccessError);
    };
  }, [pageId, socket, currentUser.id, onTitleChange, onPeersChange]);

  // Focus lands after commit, so the node actually exists.
  useLayoutEffect(() => {
    const target = pendingFocus.current;
    if (!target) return;
    pendingFocus.current = null;

    const el = blockEls.current.get(target.id);
    if (!el) return;
    el.focus();
    setCaretOffset(el, target.offset ?? 0);
  }, [blocks]);

  useEffect(() => () => {
    for (const t of saveTimers.current.values()) clearTimeout(t);
    clearTimeout(titleTimer.current);
  }, []);

  // ── Outbound: content ───────────────────────────────────────────
  // Optimistic local state, debounced network write. Typing never waits
  // on a round trip, and a fast typist sends one message per pause
  // instead of one per keystroke.
  const pushContent = useCallback((blockId, content) => {
    setBlocks((list) => list.map((b) => (b.id === blockId ? { ...b, content } : b)));

    clearTimeout(saveTimers.current.get(blockId));
    saveTimers.current.set(
      blockId,
      setTimeout(() => {
        socket.emit('block:update', { pageId, blockId, content });
        saveTimers.current.delete(blockId);
      }, SAVE_DEBOUNCE)
    );

    if (slash?.blockId === blockId) {
      if (!content.startsWith('/')) setSlash(null);
      else setSlash((s) => ({ ...s, query: content.slice(1) }));
    }
  }, [pageId, socket, slash]);

  const changeType = useCallback((blockId, type, content = undefined) => {
    setBlocks((list) =>
      list.map((b) =>
        b.id === blockId ? { ...b, type, ...(content !== undefined ? { content } : {}) } : b
      )
    );
    socket.emit('block:update', { pageId, blockId, type, ...(content !== undefined ? { content } : {}) });

    if (type !== 'divider') pendingFocus.current = { id: blockId, offset: 0 };
    setSlash(null);
  }, [pageId, socket]);

  const toggleCheck = useCallback((blockId, checked) => {
    setBlocks((list) => list.map((b) => (b.id === blockId ? { ...b, checked } : b)));
    socket.emit('block:update', { pageId, blockId, checked });
  }, [pageId, socket]);

  // ── Outbound: structure ─────────────────────────────────────────
  const insertAfter = useCallback((afterId, content = '', type = 'paragraph') => {
    const id = uuid();

    setBlocks((list) => {
      const i = list.findIndex((b) => b.id === afterId);
      const prev = list[i];
      const next = list[i + 1];
      // Mirror the server's fractional positioning so the optimistic
      // ordering matches what comes back.
      const position = next
        ? (prev.position + next.position) / 2
        : (prev?.position ?? 0) + 1000;

      const copy = [...list];
      copy.splice(i + 1, 0, { id, type, content, checked: false, position });
      return copy;
    });

    socket.emit('block:create', { pageId, blockId: id, afterId, type, content });
    pendingFocus.current = { id, offset: 0 };
  }, [pageId, socket]);

  const removeBlock = useCallback((blockId) => {
    setBlocks((list) => {
      if (list.length <= 1) return list; // never leave a page with no caret
      const i = list.findIndex((b) => b.id === blockId);
      const prev = list[i - 1];
      if (prev) pendingFocus.current = { id: prev.id, offset: (prev.content || '').length };
      return list.filter((b) => b.id !== blockId);
    });
    socket.emit('block:delete', { pageId, blockId });
  }, [pageId, socket]);

  /** Backspace at offset 0 with text: append it to the previous block. */
  const mergeBack = useCallback((blockId, text) => {
    setBlocks((list) => {
      const i = list.findIndex((b) => b.id === blockId);
      if (i <= 0) return list;

      const prev = list[i - 1];
      if (prev.type === 'divider') return list;

      const merged = (prev.content || '') + text;
      pendingFocus.current = { id: prev.id, offset: (prev.content || '').length };

      socket.emit('block:update', { pageId, blockId: prev.id, content: merged });
      socket.emit('block:delete', { pageId, blockId });

      const el = blockEls.current.get(prev.id);
      if (el) el.textContent = merged;

      return list
        .map((b) => (b.id === prev.id ? { ...b, content: merged } : b))
        .filter((b) => b.id !== blockId);
    });
  }, [pageId, socket]);

  const navigate = useCallback((index, direction) => {
    const target = blocks[index + direction];
    if (!target) return;
    const el = blockEls.current.get(target.id);
    if (!el) return;
    el.focus();
    setCaretOffset(el, direction === -1 ? (target.content || '').length : 0);
  }, [blocks]);

  const focusBlock = useCallback((blockId) => {
    socket.emit('presence:focus', { pageId, blockId });
  }, [pageId, socket]);

  const openSlash = useCallback((blockId, position) => {
    setSlash({ blockId, position, query: '' });
  }, []);

  const pickCommand = useCallback((type) => {
    if (!slash) return;
    const { blockId } = slash;

    const el = blockEls.current.get(blockId);
    if (el) el.textContent = '';

    if (type === 'divider') {
      changeType(blockId, 'divider', '');
      insertAfter(blockId, '', 'paragraph');
    } else {
      changeType(blockId, type, '');
    }
    setSlash(null);
  }, [slash, changeType, insertAfter]);

  // ── Title ───────────────────────────────────────────────────────
  function handleTitle(e) {
    const next = e.target.value;
    setTitle(next);
    onTitleChange?.(next || 'Untitled');

    clearTimeout(titleTimer.current);
    titleTimer.current = setTimeout(() => {
      socket.emit('page:title', { pageId, title: next });
    }, SAVE_DEBOUNCE);
  }

  function handleTitleKey(e) {
    // Enter from the title drops into the first block, like a real doc.
    if (e.key === 'Enter') {
      e.preventDefault();
      const first = blocks[0];
      if (!first) return;
      const el = blockEls.current.get(first.id);
      if (el) { el.focus(); setCaretOffset(el, 0); }
    }
  }

  // Map blockId -> the peer sitting in it, for the cursor flags.
  const peerByBlock = new Map();
  for (const p of peers) if (p.blockId) peerByBlock.set(p.blockId, p);

  if (loading) return <EditorSkeleton />;

  if (error) {
    return (
      <EmptyState
        icon={<AlertCircle size={20} />}
        title="Can't open this page"
        description={error}
      />
    );
  }

  let numbered = 0;

  return (
    <>
      <div className="editor">
        <textarea
          ref={titleRef}
          className="page-title"
          value={title}
          rows={1}
          placeholder="Untitled"
          readOnly={readOnly}
          onChange={handleTitle}
          onKeyDown={handleTitleKey}
          onInput={(e) => {
            // Grow with content instead of scrolling inside itself.
            e.target.style.height = 'auto';
            e.target.style.height = `${e.target.scrollHeight}px`;
          }}
          aria-label="Page title"
        />

        {blocks.map((block, i) => {
          numbered = block.type === 'numbered' ? numbered + 1 : 0;
          return (
            <Block
              key={block.id}
              block={block}
              index={i}
              numberedIndex={numbered}
              readOnly={readOnly}
              peer={peerByBlock.get(block.id)}
              onChange={pushContent}
              onTypeChange={changeType}
              onToggleCheck={toggleCheck}
              onEnter={insertAfter}
              onMergeBack={mergeBack}
              onDelete={removeBlock}
              onNavigate={navigate}
              onSlash={openSlash}
              onFocusBlock={focusBlock}
              registerRef={registerRef}
            />
          );
        })}

        {/* Clicking the space under the last block appends one, the way
            a document should behave rather than a list of inputs. */}
        {!readOnly && (
          <div
            style={{ height: 160, cursor: 'text' }}
            onClick={() => {
              const last = blocks[blocks.length - 1];
              if (!last) return;
              if (last.content === '' && last.type === 'paragraph') {
                blockEls.current.get(last.id)?.focus();
              } else {
                insertAfter(last.id, '', 'paragraph');
              }
            }}
          />
        )}
      </div>

      {slash && (
        <SlashMenu
          position={slash.position}
          query={slash.query}
          onPick={pickCommand}
          onClose={() => setSlash(null)}
        />
      )}
    </>
  );
}
