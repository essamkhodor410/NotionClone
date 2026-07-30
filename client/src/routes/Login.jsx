import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useAuth } from '../store/AuthContext.jsx';
import { AuthLayout } from '../components/AuthLayout.jsx';
import { AlertCircle } from '../components/Icons.jsx';

export default function Login() {
  const navigate = useNavigate();
  const { signIn } = useAuth();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    if (!identifier || !password || submitting) return;

    setSubmitting(true);
    setError(null);

    try {
      const { token, user } = await api.login({ identifier, password });
      signIn(token, user);
      navigate('/app', { replace: true });
    } catch (err) {
      setError(err.message);
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout
      title="Sign in"
      subtitle="Pick up where your team left off."
    >
      <form className="auth-fields" onSubmit={handleSubmit} noValidate>
        {error && (
          <div className="auth-error" role="alert">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}

        <div className="field">
          <label htmlFor="identifier">Username or email</label>
          <input
            id="identifier"
            className="input"
            value={identifier}
            onChange={(e) => { setIdentifier(e.target.value); setError(null); }}
            autoComplete="username"
            autoFocus
            spellCheck={false}
            placeholder="sarah"
            aria-invalid={Boolean(error)}
          />
        </div>

        <div className="field">
          <label htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            className="input"
            value={password}
            onChange={(e) => { setPassword(e.target.value); setError(null); }}
            autoComplete="current-password"
            placeholder="Your password"
            aria-invalid={Boolean(error)}
          />
        </div>

        <button
          type="submit"
          className="btn btn-primary btn-block"
          disabled={!identifier || !password || submitting}
        >
          {submitting ? <span className="spinner" /> : 'Sign in'}
        </button>
      </form>

      <p className="auth-alt">
        No account yet? <Link to="/signup">Create one</Link>
      </p>
    </AuthLayout>
  );
}
