import { useState } from 'react';
import { Cloud, LogOut, Mail, X } from 'lucide-react';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import { syncNow } from '../db/sync';

interface AuthSheetProps {
  open: boolean;
  onClose: () => void;
  userEmail: string | null;
  onToast: (message: string, tone?: 'success' | 'info') => void;
}

export function AuthSheet({ open, onClose, userEmail, onToast }: AuthSheetProps) {
  const [mode, setMode] = useState<'signin' | 'signup' | 'magic'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!supabase) return;
    setErrorMsg(null);
    setLoading(true);

    try {
      if (mode === 'magic') {
        const { error } = await supabase.auth.signInWithOtp({
          email: email.trim(),
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        onToast('Magic link sent — check your email', 'success');
        onClose();
        return;
      }

      if (mode === 'signup') {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
        });
        if (error) throw error;
        if (data.user && data.session) {
          await syncNow(data.user.id);
          onToast('Account created & local history synced', 'success');
          onClose();
        } else {
          onToast('Check your email to confirm your account', 'info');
          onClose();
        }
        return;
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });
      if (error) throw error;
      if (data.user) {
        await syncNow(data.user.id);
        onToast('Signed in & cloud synced', 'success');
        onClose();
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    onToast('Signed out — local cache kept safely', 'info');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/75 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Cloud Sync Account"
        className="w-full max-w-[430px] rounded-t-[28px] bg-[#141414] border-t border-x border-[#262626] p-5 pb-8 pb-safe animate-slide-up"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-[#333333] rounded-full mx-auto mb-4" />

        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#10B981]/15 flex items-center justify-center text-[#10B981]">
              <Cloud size={18} strokeWidth={2} />
            </div>
            <div>
              <h2 className="text-[17px] font-semibold text-[#F5F5F5]">Cloud Sync</h2>
              <p className="text-[12px] text-[#8A8A8A]">Supabase PostgreSQL backup</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 -mr-1.5 rounded-full flex items-center justify-center text-[#8A8A8A] hover:text-white active:bg-[#262626]"
          >
            <X size={20} strokeWidth={1.75} />
          </button>
        </div>

        {!isSupabaseConfigured ? (
          <div className="rounded-2xl bg-[#0F0F0F] border border-[#262626] p-4 space-y-2 text-[13px] text-[#A3A3A3]">
            <p className="font-semibold text-[#F5F5F5]">Cloud keys not configured yet</p>
            <p>
              Add <code className="text-[#10B981]">VITE_SUPABASE_URL</code> and{' '}
              <code className="text-[#10B981]">VITE_SUPABASE_ANON_KEY</code> to Vercel
              Environment Variables and redeploy. Your local data stays safely stored on
              this device in the meantime.
            </p>
          </div>
        ) : userEmail ? (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[#0F0F0F] border border-[#262626] p-4">
              <p className="text-[11px] uppercase tracking-wider font-semibold text-[#10B981]">
                Connected Account
              </p>
              <p className="text-[15px] font-medium text-[#F5F5F5] mt-1 truncate">
                {userEmail}
              </p>
              <p className="text-[12px] text-[#8A8A8A] mt-1">
                Changes sync automatically across your iPhone and laptop.
              </p>
            </div>

            <button
              type="button"
              onClick={handleSignOut}
              className="w-full h-12 rounded-2xl bg-[#1F1212] border border-[#3F1D1D] text-[#EF4444] font-semibold text-[14px] flex items-center justify-center gap-2 active:scale-[0.98]"
            >
              <LogOut size={16} strokeWidth={1.9} />
              <span>Sign Out</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="grid grid-cols-3 p-1 rounded-2xl bg-[#0F0F0F] border border-[#262626]">
              {(
                [
                  { id: 'signin', label: 'Sign In' },
                  { id: 'signup', label: 'Sign Up' },
                  { id: 'magic', label: 'Magic Link' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setMode(t.id);
                    setErrorMsg(null);
                  }}
                  className={`min-h-[36px] rounded-xl text-[12px] font-semibold transition-all ${
                    mode === t.id ? 'bg-[#262626] text-[#F5F5F5]' : 'text-[#8A8A8A]'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div>
              <label className="block text-[12px] font-medium text-[#8A8A8A] mb-1.5">
                Email
              </label>
              <input
                type="email"
                required
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full h-12 px-4 rounded-2xl bg-[#0A0A0A] border border-[#262626] text-[#F5F5F5] placeholder-[#525252] focus:outline-none focus:border-[#10B981]"
              />
            </div>

            {mode !== 'magic' && (
              <div>
                <label className="block text-[12px] font-medium text-[#8A8A8A] mb-1.5">
                  Password
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full h-12 px-4 rounded-2xl bg-[#0A0A0A] border border-[#262626] text-[#F5F5F5] placeholder-[#525252] focus:outline-none focus:border-[#10B981]"
                />
              </div>
            )}

            {errorMsg && (
              <p className="text-[12.5px] text-[#EF4444] bg-[#1F1212] border border-[#3F1D1D] rounded-xl px-3 py-2">
                {errorMsg}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full h-12 rounded-2xl bg-[#10B981] hover:bg-[#059669] active:scale-[0.98] text-[#052E1E] font-semibold text-[15px] flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {mode === 'magic' && <Mail size={16} strokeWidth={2} />}
              <span>
                {loading
                  ? 'Please wait...'
                  : mode === 'magic'
                    ? 'Send Magic Link'
                    : mode === 'signup'
                      ? 'Create Account & Sync'
                      : 'Sign In & Sync'}
              </span>
            </button>

            <p className="text-[11.5px] text-center text-[#737373]">
              Existing local expenses are automatically backed up when you sign in.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}
