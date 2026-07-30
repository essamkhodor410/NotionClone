import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './store/AuthContext.jsx';
import { ToastProvider } from './store/ToastContext.jsx';
import Login from './routes/Login.jsx';
import Signup from './routes/Signup.jsx';
import Workspace from './routes/Workspace.jsx';

/** Blocks render until the stored token has been checked. */
function Gate({ children, whenSignedIn }) {
  const { user, booting } = useAuth();

  if (booting) {
    return (
      <div style={{ display: 'grid', placeItems: 'center', minHeight: '100dvh' }}>
        <span className="spinner" style={{ color: 'var(--text-faint)' }} />
      </div>
    );
  }

  if (whenSignedIn && !user) return <Navigate to="/login" replace />;
  if (!whenSignedIn && user) return <Navigate to="/app" replace />;
  return children;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ToastProvider>
          <Routes>
            <Route path="/login"  element={<Gate><Login /></Gate>} />
            <Route path="/signup" element={<Gate><Signup /></Gate>} />
            <Route path="/app"    element={<Gate whenSignedIn><Workspace /></Gate>} />
            <Route path="*"       element={<Navigate to="/app" replace />} />
          </Routes>
        </ToastProvider>
      </AuthProvider>
    </BrowserRouter>
  );
}
