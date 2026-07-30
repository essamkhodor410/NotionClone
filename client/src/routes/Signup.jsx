import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../store/AuthContext.jsx';
import { AuthLayout } from '../components/AuthLayout.jsx';
import { UsernameField, isUsernameReady } from '../components/UsernameField.jsx';
import { AlertCircle } from '../components/Icons.jsx';

export default function Signup() {
  const navigate = useNavigate();
  const { signIn } = useAuth();

  const [form, setForm] = useState({
    username: '', displayName: '', email: '', password: '',
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const set = (key) => (e) => {
    setForm((f) => ({ ...f, [key]: e.target.value }));
    // Clear the error for a field as soon as the user edits it —
    // leaving it up while they fix it reads as the app not keeping up.
    setFieldErrors((errs) => ({ ...errs, [key]: null }));
    setFormError(null);
  };

  const canSubmit =
    isUsernameReady(form.username) &&
    form.email.includes('@') &&
    form.password.length >= 8 &&
    !submitting;

  async function handleSubmit(e) {
    e.preventDefault();
    if (!canSubmit) return;

    setSubmitting(true);
    setFormError(null);

    try {
      const { token, user } = await api.signup({
        username: form.username.trim().toLowerCase(),
        displayName: form.displayName.trim(),
        email: form.email.trim(),
        password: form.password,
      });
      signIn(token, user);
      navigate('/app', { replace: true });
    } catch (err) {
      if (err.field) setFieldErrors({ [err.field]: err.message });
      else setFormError(err.message);
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title="Create your workspace"
      subtitle="Pick a username. That is how teammates will invite you to projects."
    >
      <form className="auth-fields" onSubmit={handleSubmit} noValidate>
        {formError && (
          <div className="auth-error" role="alert">
            <AlertCircle size={16} />
            <span>{formError}</span>
          </div>
        )}

        <UsernameField
          value={form.username}
          onChange={(username) => {
            setForm((f) => ({ ...f, username }));
            setFieldErrors((errs) => ({ ...errs, username: null }));
          }}
          error={fieldErrors.username}
          autoFocus
        />

        <div className="field">
          <label htmlFor="displayName">Display name</label>
          <input
            id="displayName"
            className="input"
            value={form.displayName}
            onChange={set('displayName')}
            autoComplete="name"
            placeholder="Sarah Kim"
          />
          <span className="field-hint">Optional. Defaults to your username.</span>
        </div>

        <div className="field">
          <label htmlFor="email">Email</label>
          <input
            id="email"
            type="email"
            className="input"
            value={form.email}
            onChange={set('email')}
            autoComplete="email"
            placeholder="sarah@company.com"
            aria-invalid={Boolean(fieldErrors.email)}
          />
          {fieldErrors.email && <span className="field-error">{fieldErrors.email}</span>}
        </div>

        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            className="input"
            value={form.password}
            onChange={set('password')}
            autoComplete="new-password"
            placeholder="At least 8 characters"
            aria-invalid={Boolean(fieldErrors.password)}
          />
          {fieldErrors.password
            ? <span className="field-error">{fieldErrors.password}</span>
            : <span className="field-hint">At least 8 characters.</span>}
        </div>

        <button type="submit" className="btn btn-primary btn-block" disabled={!canSubmit}>
          {submitting ? <span className="spinner" /> : 'Create account'}
        </button>
      </form>

      <p className="auth-alt">
        Already have an account? <Link to="/login">Sign in</Link>
      </p>
    </AuthLayout>
  );
}
