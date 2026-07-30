import { useEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { Check, X } from './Icons.jsx';

/**
 * Username field with live availability checking.
 *
 * Two details worth pointing at:
 *  - every keystroke aborts the previous request, so a slow response
 *    for "sar" can never land after the one for "sarah" and show the
 *    wrong verdict;
 *  - the check is debounced at 400ms, which is roughly the gap between
 *    typing and pausing. Any faster and it fires mid-word.
 */
export function UsernameField({ value, onChange, error, autoFocus }) {
  const [status, setStatus] = useState('idle'); // idle | checking | available | taken | invalid
  const [reason, setReason] = useState(null);
  const abortRef = useRef(null);

  useEffect(() => {
    const username = value.trim().toLowerCase();

    if (abortRef.current) abortRef.current.abort();

    if (!username) {
      setStatus('idle');
      setReason(null);
      return;
    }
    if (username.length < 3) {
      setStatus('invalid');
      setReason('At least 3 characters.');
      return;
    }
    if (!/^[a-z0-9_]+$/.test(username)) {
      setStatus('invalid');
      setReason('Lowercase letters, numbers and underscores only.');
      return;
    }

    setStatus('checking');
    setReason(null);

    const controller = new AbortController();
    abortRef.current = controller;

    const timer = setTimeout(async () => {
      try {
        const res = await api.checkUsername(username, controller.signal);
        if (controller.signal.aborted) return;
        setStatus(res.available ? 'available' : 'taken');
        setReason(res.reason);
      } catch (err) {
        if (err.name !== 'AbortError') setStatus('idle');
      }
    }, 400);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [value]);

  const message = error || reason;
  const invalid = Boolean(error) || status === 'taken' || status === 'invalid';

  return (
    <div className="field">
      <label htmlFor="username">Username</label>

      <div className="username-wrap">
        <span className="username-at">@</span>
        <input
          id="username"
          className="input"
          value={value}
          autoFocus={autoFocus}
          autoComplete="username"
          spellCheck={false}
          placeholder="sarah"
          aria-invalid={invalid}
          aria-describedby="username-msg"
          onChange={(e) => onChange(e.target.value.toLowerCase().replace(/\s/g, ''))}
        />
        <span className="username-status" data-state={status}>
          {status === 'checking' && <span className="spinner" />}
          {status === 'available' && <Check size={15} />}
          {status === 'taken' && <X size={15} />}
        </span>
      </div>

      <span
        id="username-msg"
        className={
          invalid ? 'field-error' : status === 'available' ? 'field-ok' : 'field-hint'
        }
      >
        {message ||
          (status === 'available'
            ? `@${value} is available`
            : 'This is how teammates will invite you.')}
      </span>
    </div>
  );
}

/** Exposed so Signup can block submit until the name is known-good. */
export function isUsernameReady(value) {
  const v = value.trim().toLowerCase();
  return v.length >= 3 && /^[a-z0-9_]+$/.test(v);
}
