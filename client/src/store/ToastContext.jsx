import { createContext, useContext, useState, useCallback, useRef } from 'react';
import { Check, AlertCircle } from '../components/Icons.jsx';

const ToastContext = createContext(null);

let nextId = 0;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timers = useRef(new Map());

  const dismiss = useCallback((id) => {
    // Mark as leaving, let the exit animation run, then unmount.
    setToasts((list) => list.map((t) => (t.id === id ? { ...t, leaving: true } : t)));
    setTimeout(() => {
      setToasts((list) => list.filter((t) => t.id !== id));
      timers.current.delete(id);
    }, 150);
  }, []);

  const toast = useCallback((message, variant = 'default') => {
    const id = ++nextId;
    setToasts((list) => [...list, { id, message, variant, leaving: false }]);
    timers.current.set(id, setTimeout(() => dismiss(id), 3600));
    return id;
  }, [dismiss]);

  return (
    <ToastContext.Provider value={{ toast }}>
      {children}
      <div className="toaster" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className="toast" data-variant={t.variant} data-leaving={t.leaving}>
            {t.variant === 'success' && <Check size={15} />}
            {t.variant === 'error' && <AlertCircle size={15} />}
            <span>{t.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside <ToastProvider>');
  return ctx.toast;
}
