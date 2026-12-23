import React, { useState, useEffect } from 'react';
import { signInWithPopup, User } from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import {
  BootstrapStatus,
  claimSuperuser,
  getAuthBootstrapStatus,
  loginWithCredentials,
  signupCustomer,
} from '../services/authApi';
import type { SessionAccount } from '../types/store';
import { isVerifiedOwnerUser, runOwnerAuthVaultSync } from '../utils/authVaultSync';
import {
  X,
  Lock,
  UserPlus,
  LogIn,
  ShieldCheck,
  AlertTriangle,
  KeyRound,
  Eye,
  EyeOff,
} from 'lucide-react';

interface AuthModalProps {
  isOpen: boolean;
  initialMode?: 'login' | 'signup';
  onClose: () => void;
  onAuthSuccess: (user: SessionAccount, token: string) => void;
  onGoogleLoginSuccess?: (user: User) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  initialMode = 'login',
  onClose,
  onAuthSuccess,
  onGoogleLoginSuccess,
}) => {
  const [mode, setMode] = useState<'login' | 'signup' | 'claim_superuser'>(initialMode);
  const [bootstrapStatus, setBootstrapStatus] = useState<BootstrapStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRestoringVault, setIsRestoringVault] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // Login form
  const [identifier, setIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Customer Sign Up form
  const [fullName, setFullName] = useState('');
  const [signupUsername, setSignupUsername] = useState('');
  const [signupEmail, setSignupEmail] = useState('');
  const [signupPassword, setSignupPassword] = useState('');
  const [signupConfirmPassword, setSignupConfirmPassword] = useState('');

  // First-Run Superuser Claim form
  const [claimUsername, setClaimUsername] = useState('ndlovumtha');
  const [claimPassword, setClaimPassword] = useState('');
  const [claimConfirmPassword, setClaimConfirmPassword] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    setError(null);
    setNotice(null);
    setMode(initialMode);
    getAuthBootstrapStatus()
      .then((status) => {
        setBootstrapStatus(status);
        if (status.suggestedUsername) {
          setClaimUsername(status.suggestedUsername);
        }
      })
      .catch(() => {
        setBootstrapStatus(null);
      });
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);
    try {
      const { user, token } = await loginWithCredentials({
        identifier,
        password: loginPassword,
      });
      setLoginPassword('');
      onAuthSuccess(user, token);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Login failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSignupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (signupPassword !== signupConfirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setIsSubmitting(true);
    try {
      const { user, token } = await signupCustomer({
        fullName,
        username: signupUsername,
        email: signupEmail,
        password: signupPassword,
      });
      setSignupPassword('');
      setSignupConfirmPassword('');
      onAuthSuccess(user, token);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Registration failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleClaimSuperuserSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (claimPassword !== claimConfirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setIsSubmitting(true);
    try {
      const { user, token } = await claimSuperuser({
        username: claimUsername,
        password: claimPassword,
      });
      setClaimPassword('');
      setClaimConfirmPassword('');
      onAuthSuccess(user, token);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Superuser setup failed.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
    setIsSubmitting(true);
    try {
      const res = await signInWithPopup(auth, googleProvider);
      onGoogleLoginSuccess?.(res.user);
      onClose();
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setError(msg);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRestoreSavedAccounts = async () => {
    setError(null);
    setNotice(null);
    setIsRestoringVault(true);
    try {
      let targetUser = auth.currentUser;
      if (!isVerifiedOwnerUser(targetUser)) {
        const res = await signInWithPopup(auth, googleProvider);
        targetUser = res.user;
        onGoogleLoginSuccess?.(res.user);
      }
      if (!isVerifiedOwnerUser(targetUser)) {
        setError('Please sign in with the verified store owner Google account to restore saved accounts.');
        return;
      }
      const summary = await runOwnerAuthVaultSync(targetUser);
      const freshStatus = await getAuthBootstrapStatus();
      setBootstrapStatus(freshStatus);
      if (summary.restoredSuperuser || summary.hasSuperuserInCloud) {
        const parts: string[] = [];
        if (summary.restoredSuperuser) parts.push('superuser');
        if (summary.restoredUsers > 0) parts.push(`${summary.restoredUsers} account(s)`);
        if (summary.restoredProfiles > 0) parts.push(`${summary.restoredProfiles} rights profile(s)`);
        setNotice(
          parts.length > 0
            ? `Restored ${parts.join(', ')} from Cloud Firestore. You can now log in with your existing password.`
            : 'Saved accounts are already restored and up to date. Log in with your existing password.'
        );
        setMode('login');
      } else {
        setNotice(
          'No saved superuser backup was found in Cloud Firestore yet. Initialize the superuser once below and it will be saved automatically.'
        );
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to restore saved accounts.';
      if (!msg.includes('popup-closed-by-user')) {
        setError(msg);
      }
    } finally {
      setIsRestoringVault(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-[#0B1B3B]/70 backdrop-blur-md flex items-center justify-center p-4">
      <div
        className="relative bg-white border border-slate-200 rounded-2xl w-full max-w-md shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 bg-[#0B1B3B] text-white flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 bg-white rounded-lg p-1.5 flex items-center justify-center shrink-0 shadow-sm">
              <img
                src="/assets/aistudio/Logo_c65ddf9c.png"
                alt="Offside Apparell Logo"
                className="w-full h-full object-contain"
              />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white uppercase tracking-tight">
                {mode === 'signup'
                  ? 'Create Customer Account'
                  : mode === 'claim_superuser'
                  ? 'Initialize Superuser Account'
                  : 'Offside Apparell Account Login'}
              </h3>
              <p className="text-[11px] text-slate-300 font-mono">
                {mode === 'signup'
                  ? 'Track Orders & Checkout Faster'
                  : mode === 'claim_superuser'
                  ? 'One-Time First-Run Operations Claim'
                  : 'Customer, Staff & Operations Access'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close Login Modal"
            className="p-1 text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Mode Switch Tabs */}
        {mode !== 'claim_superuser' && (
          <div className="grid grid-cols-2 border-b border-slate-200 bg-[#F6F8FC] text-xs font-mono uppercase">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setMode('login');
              }}
              className={`py-3 font-bold tracking-wider transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'text-[#0B1B3B] border-b-2 border-[#D62328] bg-white'
                  : 'text-slate-500 hover:text-[#0B1B3B]'
              }`}
            >
              Log In
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setMode('signup');
              }}
              className={`py-3 font-bold tracking-wider transition-colors cursor-pointer ${
                mode === 'signup'
                  ? 'text-[#0B1B3B] border-b-2 border-[#D62328] bg-white'
                  : 'text-slate-500 hover:text-[#0B1B3B]'
              }`}
            >
              Sign Up
            </button>
          </div>
        )}

        {/* Body */}
        <div className="p-6 space-y-5">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-[#D62328] text-xs font-mono flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs font-mono flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
              <span>{notice}</span>
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLoginSubmit} className="space-y-4 text-xs">
              <div>
                <label className="block text-slate-600 uppercase font-mono text-[11px] font-semibold mb-1">
                  Username or Email
                </label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="username or customer@offsideapparell.co.zw"
                  autoComplete="username"
                  className="w-full bg-[#F6F8FC] border border-slate-200 rounded-lg text-[#0B1B3B] px-3 py-2.5 text-xs font-mono focus:outline-none focus:border-[#0B1B3B]"
                />
              </div>

              <div>
                <label className="block text-slate-600 uppercase font-mono text-[11px] font-semibold mb-1">
                  Password
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Enter your password"
                    autoComplete="current-password"
                    className="w-full bg-[#F6F8FC] border border-slate-200 rounded-lg text-[#0B1B3B] pl-3 pr-9 py-2.5 text-xs font-mono focus:outline-none focus:border-[#0B1B3B]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-[#0B1B3B] cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 bg-[#0B1B3B] hover:bg-[#D62328] text-white font-bold uppercase tracking-wider text-xs rounded-lg transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                <LogIn className="w-4 h-4" />
                <span>{isSubmitting ? 'Signing In...' : 'Log In'}</span>
              </button>

              <div className="relative flex py-1 items-center">
                <div className="flex-grow border-t border-slate-200" />
                <span className="shrink mx-3 text-[10px] font-mono uppercase text-slate-400">
                  Or Continue With
                </span>
                <div className="flex-grow border-t border-slate-200" />
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={isSubmitting}
                className="w-full py-2.5 bg-[#F6F8FC] hover:bg-slate-100 text-[#0B1B3B] border border-slate-200 rounded-lg font-mono font-semibold uppercase tracking-wider text-xs transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="currentColor"
                    d="M21.35 11.1h-9.17v2.73h6.51c-.33 3.81-3.5 5.44-6.5 5.44C8.36 19.27 5 16.25 5 12c0-4.1 3.2-7.27 7.2-7.27 3.09 0 4.9 1.97 4.9 1.97L19 4.72S16.56 2 12.1 2C6.42 2 2.03 6.8 2.03 12c0 5.05 4.13 10 10.22 10 5.35 0 9.25-3.67 9.25-9.09 0-1.15-.15-1.81-.15-1.81Z"
                  />
                </svg>
                <span>Sign in with Google</span>
              </button>

              {bootstrapStatus?.needsSuperuserClaim && (
                <div className="pt-2 border-t border-slate-200 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setMode('claim_superuser');
                    }}
                    className="text-[11px] font-mono font-semibold text-[#D62328] hover:underline cursor-pointer"
                  >
                    Restore Saved Accounts or Initialize Superuser (@{bootstrapStatus.suggestedUsername})
                  </button>
                </div>
              )}
            </form>
          )}

          {mode === 'signup' && (
            <form onSubmit={handleSignupSubmit} className="space-y-3.5 text-xs">
              <div>
                <label className="block text-slate-600 uppercase font-mono text-[11px] font-semibold mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Tendai Moyo"
                  className="w-full bg-[#F6F8FC] border border-slate-200 rounded-lg text-[#0B1B3B] px-3 py-2 text-xs focus:outline-none focus:border-[#0B1B3B]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-600 uppercase font-mono text-[11px] font-semibold mb-1">
                    Username *
                  </label>
                  <input
                    type="text"
                    required
                    value={signupUsername}
                    onChange={(e) => setSignupUsername(e.target.value)}
                    placeholder="tmoyo"
                    autoComplete="username"
                    className="w-full bg-[#F6F8FC] border border-slate-200 rounded-lg text-[#0B1B3B] px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#0B1B3B]"
                  />
                </div>
                <div>
                  <label className="block text-slate-600 uppercase font-mono text-[11px] font-semibold mb-1">
                    Email *
                  </label>
                  <input
                    type="email"
                    required
                    value={signupEmail}
                    onChange={(e) => setSignupEmail(e.target.value)}
                    placeholder="customer@offsideapparell.co.zw"
                    autoComplete="email"
                    className="w-full bg-[#F6F8FC] border border-slate-200 rounded-lg text-[#0B1B3B] px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#0B1B3B]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-slate-600 uppercase font-mono text-[11px] font-semibold mb-1">
                  Password (Min 8 characters) *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={signupPassword}
                  onChange={(e) => setSignupPassword(e.target.value)}
                  placeholder="Create a strong password"
                  autoComplete="new-password"
                  className="w-full bg-[#F6F8FC] border border-slate-200 rounded-lg text-[#0B1B3B] px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#0B1B3B]"
                />
              </div>

              <div>
                <label className="block text-slate-600 uppercase font-mono text-[11px] font-semibold mb-1">
                  Confirm Password *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={signupConfirmPassword}
                  onChange={(e) => setSignupConfirmPassword(e.target.value)}
                  placeholder="Repeat password"
                  autoComplete="new-password"
                  className="w-full bg-[#F6F8FC] border border-slate-200 rounded-lg text-[#0B1B3B] px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#0B1B3B]"
                />
              </div>

              <button
                type="submit"
                disabled={isSubmitting}
                className="w-full py-3 bg-[#D62328] hover:bg-[#B31B20] text-white font-bold uppercase tracking-wider text-xs rounded-lg transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                <UserPlus className="w-4 h-4" />
                <span>{isSubmitting ? 'Creating Account...' : 'Create Customer Account'}</span>
              </button>
            </form>
          )}

          {mode === 'claim_superuser' && (
            <form onSubmit={handleClaimSuperuserSubmit} className="space-y-4 text-xs">
              <div className="p-3.5 bg-blue-50 border border-blue-200 rounded-xl space-y-2.5">
                <div className="text-[11px] text-[#0B1B3B] leading-relaxed">
                  <strong>Already set up before?</strong> Restore your saved superuser, staff accounts,
                  customer accounts, and hashed credentials from Cloud Firestore instead of re-initializing.
                </div>
                <button
                  type="button"
                  onClick={() => void handleRestoreSavedAccounts()}
                  disabled={isRestoringVault || isSubmitting}
                  className="w-full py-2.5 bg-[#0B1B3B] hover:bg-[#D62328] text-white font-bold uppercase tracking-wider text-[11px] rounded-lg transition-colors flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  <span>
                    {isRestoringVault ? 'Restoring Saved Accounts...' : 'Restore Saved Accounts with Google'}
                  </span>
                </button>
              </div>

              <div className="p-3 bg-[#F6F8FC] border border-slate-200 rounded-xl text-slate-600 leading-relaxed text-[11px]">
                First time setting up? Set the initial password for the Superuser operations account (
                <span className="font-mono font-bold text-[#D62328]">@{claimUsername}</span>). Once claimed,
                this setup locks permanently and automatically backs up to Cloud Firestore when you sign in as owner.
              </div>

              <div>
                <label className="block text-slate-600 uppercase font-mono text-[11px] font-semibold mb-1">
                  Superuser Username
                </label>
                <input
                  type="text"
                  required
                  value={claimUsername}
                  onChange={(e) => setClaimUsername(e.target.value)}
                  className="w-full bg-[#F6F8FC] border border-slate-200 rounded-lg text-[#0B1B3B] px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#0B1B3B]"
                />
              </div>

              <div>
                <label className="block text-slate-600 uppercase font-mono text-[11px] font-semibold mb-1">
                  Superuser Password (Min 8 characters) *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={claimPassword}
                  onChange={(e) => setClaimPassword(e.target.value)}
                  placeholder="Set Superuser password"
                  autoComplete="new-password"
                  className="w-full bg-[#F6F8FC] border border-slate-200 rounded-lg text-[#0B1B3B] px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#0B1B3B]"
                />
              </div>

              <div>
                <label className="block text-slate-600 uppercase font-mono text-[11px] font-semibold mb-1">
                  Confirm Password *
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={claimConfirmPassword}
                  onChange={(e) => setClaimConfirmPassword(e.target.value)}
                  placeholder="Confirm Superuser password"
                  autoComplete="new-password"
                  className="w-full bg-[#F6F8FC] border border-slate-200 rounded-lg text-[#0B1B3B] px-3 py-2 text-xs font-mono focus:outline-none focus:border-[#0B1B3B]"
                />
              </div>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setError(null);
                    setMode('login');
                  }}
                  className="px-4 py-2.5 bg-[#F6F8FC] border border-slate-200 rounded-lg text-[#0B1B3B] font-mono uppercase text-xs cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="flex-1 py-2.5 bg-[#0B1B3B] hover:bg-[#D62328] text-white font-bold uppercase tracking-wider text-xs rounded-lg transition-all cursor-pointer disabled:opacity-50"
                >
                  {isSubmitting ? 'Initializing...' : 'Initialize & Log In'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-3 bg-[#F6F8FC] border-t border-slate-200 flex items-center justify-between text-[11px] text-slate-500 font-mono">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#D62328]" />
            <span>Scrypt Salted &amp; Token Verified</span>
          </span>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-500 hover:text-[#0B1B3B] font-semibold transition-colors uppercase cursor-pointer"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
};
