import { useCallback, useEffect, useState } from 'react';
import { BottomTabBar } from './components/BottomTabBar';
import { Toast } from './components/Toast';
import { AuthSheet } from './components/AuthSheet';
import { HomeScreen } from './screens/HomeScreen';
import { AnalysisScreen } from './screens/AnalysisScreen';
import { CalendarScreen } from './screens/CalendarScreen';
import { getSetting, setSetting } from './db/database';
import { syncNow } from './db/sync';
import { supabase } from './lib/supabase';
import type { TabId, ThemeMode } from './types';

export interface ToastOptions {
  tone?: 'success' | 'info';
  actionLabel?: string;
  onAction?: () => void;
  durationMs?: number;
}

const THEME_STORAGE_KEY = 'trackly_theme';

function applyThemeToDOM(mode: ThemeMode) {
  const root = document.documentElement;
  if (mode === 'light') {
    root.classList.remove('dark');
    root.classList.add('light');
  } else {
    root.classList.remove('light');
    root.classList.add('dark');
  }
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) {
    meta.setAttribute('content', mode === 'light' ? '#F5F6F8' : '#0A0A0A');
  }
}

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('home');
  const [ready, setReady] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      return saved === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });
  const [toast, setToast] = useState<{
    message: string;
    tone: 'success' | 'info';
    actionLabel?: string;
    onAction?: () => void;
    durationMs: number;
  } | null>(null);

  const showToast = useCallback((message: string, opts?: ToastOptions | 'success' | 'info') => {
    if (typeof opts === 'string' || !opts) {
      setToast({
        message,
        tone: opts === 'info' ? 'info' : 'success',
        durationMs: 2400,
      });
    } else {
      setToast({
        message,
        tone: opts.tone ?? 'success',
        actionLabel: opts.actionLabel,
        onAction: opts.onAction,
        durationMs: opts.durationMs ?? (opts.onAction ? 5000 : 2400),
      });
    }
  }, []);

  useEffect(() => {
    applyThemeToDOM(theme);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage errors
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => {
      const next: ThemeMode = prev === 'dark' ? 'light' : 'dark';
      setSetting('theme', next).catch(() => {});
      return next;
    });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), toast.durationMs);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    let mounted = true;

    // Ask iOS Safari / browsers to treat IndexedDB as persistent storage
    if (typeof navigator !== 'undefined' && navigator.storage?.persist) {
      navigator.storage.persist().catch(() => {});
    }

    getSetting<ThemeMode | null>('theme', null)
      .then((storedTheme) => {
        if (mounted && (storedTheme === 'dark' || storedTheme === 'light')) {
          setTheme(storedTheme);
        }
      })
      .catch(() => {
        // Ignore settings errors in restricted environments
      })
      .finally(() => {
        if (mounted) setReady(true);
      });

    return () => {
      mounted = false;
    };
  }, []);

  // Supabase Auth listener + pull-on-open / pull-on-reconnect sync
  useEffect(() => {
    if (!supabase) return;

    supabase.auth.getSession().then(({ data }) => {
      const user = data.session?.user;
      setUserEmail(user?.email ?? null);
      if (user) syncNow(user.id).catch(() => {});
    });

    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      const user = session?.user ?? null;
      setUserEmail(user?.email ?? null);
      if (user) syncNow(user.id).catch(() => {});
    });

    const handleOnline = () => {
      syncNow().catch(() => {});
    };
    window.addEventListener('online', handleOnline);

    return () => {
      sub.subscription.unsubscribe();
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  const handleTabChange = (tab: TabId) => {
    setActiveTab(tab);
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  };

  return (
    <div className="min-h-dvh w-full bg-[#0A0A0A] flex justify-center">
      <main className="w-full max-w-[430px] min-h-dvh bg-[#0A0A0A] relative pb-[84px]">
        {!ready ? (
          <div className="min-h-dvh flex items-center justify-center">
            <div className="w-7 h-7 rounded-full border-2 border-[#262626] border-t-[#10B981] animate-spin" />
          </div>
        ) : (
          <>
            {activeTab === 'home' && (
              <HomeScreen
                onToast={showToast}
                theme={theme}
                onToggleTheme={toggleTheme}
              />
            )}
            {activeTab === 'analysis' && (
              <AnalysisScreen
                onToast={showToast}
                theme={theme}
                onToggleTheme={toggleTheme}
                userEmail={userEmail}
                onOpenAuth={() => setAuthOpen(true)}
              />
            )}
            {activeTab === 'calendar' && (
              <CalendarScreen
                onToast={showToast}
                theme={theme}
                onToggleTheme={toggleTheme}
              />
            )}
          </>
        )}
      </main>

      <Toast
        message={toast?.message ?? null}
        tone={toast?.tone}
        actionLabel={toast?.actionLabel}
        onAction={
          toast?.onAction
            ? () => {
                const fn = toast.onAction;
                setToast(null);
                fn?.();
              }
            : undefined
        }
      />
      <AuthSheet
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        userEmail={userEmail}
        onToast={showToast}
      />
      <BottomTabBar activeTab={activeTab} onChange={handleTabChange} />
    </div>
  );
}

export default App;
