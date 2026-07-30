import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { useToast } from '../store/ToastContext.jsx';
import { Avatar } from './Primitives.jsx';
import { X, Check, AlertCircle, UserPlus, Trash } from './Icons.jsx';

/**
 * Invite by username.
 *
 * The lookup runs as you type and shows who you're about to grant
 * access to before you commit. Granting someone access to a private
 * document on the strength of a typed handle is exactly the moment to
 * confirm you found the right person.
 */
export function ShareDialog({ project, members, currentUser, onClose, onMembersChange }) {
  const toast = useToast();

  const [username, setUsername] = useState('');
  const [role, setRole] = useState('editor');
  const [lookup, setLookup] = useState(null); // null | {found, alreadyMember, user}
  const [checking, setChecking] = useState(false);
  const [sending, setSending] = useState(false);

  const abortRef = useRef(null);
  const dialogRef = useRef(null);
  const isOwner = project.role === 'owner';

  // Esc closes; focus moves into the dialog on open.
  useEffect(() => {
    function onKey(e) { if (e.key === 'Escape') onClose(); }
    document.addEventListener('keydown', onKey);
    dialogRef.current?.querySelector('input')?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    const handle = username.trim().toLowerCase();

    abortRef.current?.abort();

    if (handle.length < 3) {
      setLookup(null);
      setChecking(false);
      return;
    }

    setChecking(true);
    const controller = new AbortController();
    abortRef.current = controller;

    const timer = setTimeout(async () => {
      try {
        const res = await api.lookupUser(project.id, handle, controller.signal);
        if (controller.signal.aborted) return;
        setLookup(res);
      } catch (err) {
        if (err.name !== 'AbortError') setLookup(null);
      } finally {
        if (!controller.signal.aborted) setChecking(false);
      }
    }, 350);

    return () => { clearTimeout(timer); controller.abort(); };
  }, [username, project.id]);

  const canSend = lookup?.found && !lookup.alreadyMember && !sending;

  async function handleInvite(e) {
    e.preventDefault();
    if (!canSend) return;

    setSending(true);
    try {
      const { member } = await api.invite(project.id, username.trim().toLowerCase(), role);
      onMembersChange([...members, member]);
      toast(`@${member.username} now has access`, 'success');
      setUsername('');
      setLookup(null);
    } catch (err) {
      toast(err.message, 'error');
    } finally {
      setSending(false);
    }
  }

  async function handleRemove(userId, handle) {
    try {
      await api.removeMember(project.id, userId);
      onMembersChange(members.filter((m) => m.id !== userId));
      toast(`Removed @${handle}`);
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={dialogRef}
        className="dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-title"
      >
        <div className="dialog-head">
          <div style={{ flex: 1 }}>
            <h2 id="share-title">Share “{project.name}”</h2>
            <p>People you add can open this project. Nothing else in your workspace.</p>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="dialog-body">
          <form onSubmit={handleInvite}>
            <div className="invite-row">
              <div className="username-wrap">
                <span className="username-at">@</span>
                <input
                  className="input"
                  value={username}
                  onChange={(e) => setUsername(e.target.value.toLowerCase().replace(/\s/g, ''))}
                  placeholder="username"
                  spellCheck={false}
                  autoComplete="off"
                  aria-label="Username to invite"
                />
                <span className="username-status">
                  {checking && <span className="spinner" />}
                </span>
              </div>

              <select
                className="select"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                aria-label="Access level"
              >
                <option value="editor">Can edit</option>
                <option value="viewer">Can view</option>
              </select>

              <button type="submit" className="btn btn-primary" disabled={!canSend}>
                {sending ? <span className="spinner" /> : 'Invite'}
              </button>
            </div>

            {/* Three distinct outcomes, each said plainly. */}
            {username.trim().length >= 3 && !checking && lookup && (
              lookup.found ? (
                <div className="lookup-card" data-state={lookup.alreadyMember ? 'member' : 'found'}>
                  <Avatar
                    name={lookup.user.displayName}
                    color={lookup.user.avatarColor}
                    size="lg"
                  />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div className="lookup-name">{lookup.user.displayName}</div>
                    <div className="lookup-handle">@{lookup.user.username}</div>
                  </div>
                  {lookup.alreadyMember ? (
                    <span className="member-role">Already in</span>
                  ) : (
                    <span style={{ color: 'var(--success)', display: 'flex' }}>
                      <Check size={16} />
                    </span>
                  )}
                </div>
              ) : (
                <div className="lookup-card" data-state="missing">
                  <AlertCircle size={16} />
                  <span style={{ fontSize: 14 }}>
                    No account with the username @{username.trim()}
                  </span>
                </div>
              )
            )}
          </form>

          <div style={{ marginTop: 22 }}>
            <div className="sidebar-label" style={{ padding: 0 }}>
              {members.length} {members.length === 1 ? 'person' : 'people'}
            </div>

            <div className="member-list">
              {members.map((m) => {
                const isSelf = m.id === currentUser.id;
                const removable = m.role !== 'owner' && (isOwner || isSelf);

                return (
                  <div key={m.id} className="member-row">
                    <Avatar name={m.display_name} color={m.avatar_color} size="lg" />
                    <div style={{ minWidth: 0 }}>
                      <div className="lookup-name">
                        {m.display_name}{isSelf && ' (you)'}
                      </div>
                      <div className="lookup-handle">@{m.username}</div>
                    </div>
                    <span className="member-role">{m.role}</span>
                    {removable && (
                      <button
                        className="icon-btn"
                        onClick={() => handleRemove(m.id, m.username)}
                        aria-label={isSelf ? 'Leave project' : `Remove @${m.username}`}
                        title={isSelf ? 'Leave project' : `Remove @${m.username}`}
                      >
                        <Trash size={14} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="dialog-foot">
          <span style={{ marginRight: 'auto', fontSize: 13, color: 'var(--text-faint)',
                         display: 'flex', alignItems: 'center', gap: 6 }}>
            <UserPlus size={14} />
            Invites take effect immediately
          </span>
          <button className="btn btn-secondary" onClick={onClose}>Done</button>
        </div>
      </div>
    </div>
  );
}
