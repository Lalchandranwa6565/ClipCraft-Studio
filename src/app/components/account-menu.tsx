"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, ChevronDown, CreditCard, LoaderCircle, LogOut, Shield, UserRound, X } from "lucide-react";
import { useAuth } from "../lib/auth-context";

export function AccountMenu({ onOpenAuth, onSignedOut }: { onOpenAuth: () => void; onSignedOut?: () => void }) {
  const { user, credits, plan, isAdmin, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const [signingOut, setSigningOut] = useState(false);

  if (!user) {
    return <button className="account-sign-in" onClick={onOpenAuth}><UserRound size={14} /> Sign in</button>;
  }

  return (
    <div className="account-menu-wrap">
      <button className="account-trigger" onClick={() => { setOpen((value) => !value); setError(""); }} aria-expanded={open} aria-label="Open account menu">
        {user.photoURL ? <Image className="account-avatar" src={user.photoURL} alt="" width={28} height={28} unoptimized /> : <span className="account-avatar account-avatar-fallback"><UserRound size={14} /></span>}
        <span className={`account-credit-pill ${isAdmin ? "account-admin-pill" : ""}`}><span />{isAdmin ? "Admin Unlimited" : `${credits} credits`}</span><ChevronDown size={13} />
      </button>
      {open && <div className="account-dropdown">
        <div className="account-identity">{user.photoURL ? <Image className="account-avatar account-avatar-large" src={user.photoURL} alt="" width={36} height={36} unoptimized /> : <span className="account-avatar account-avatar-large account-avatar-fallback"><UserRound size={16} /></span>}<div><b>{user.displayName || "ClipCraft creator"}</b><small>{user.email}</small></div><button className="account-close" onClick={() => setOpen(false)} aria-label="Close account menu"><X size={14} /></button></div>
        <div className="account-balance"><span>{isAdmin ? "Admin access" : "Available credits"}</span><b>{isAdmin ? "∞" : credits}</b><small>{isAdmin ? "Unlimited Pro & AI Avatar access" : plan === "free" ? "Free plan" : `${plan === "starter" ? "Starter" : "Pro"} plan`}</small></div>
        <a href="/pricing"><CreditCard size={14} /> Billing & plans <ArrowUpRight size={13} /></a>
        {isAdmin && <Link href="/admin" onClick={() => setOpen(false)}><Shield size={14} /> Admin Panel <ArrowUpRight size={13} /></Link>}
        {error && <p className="account-menu-error">{error}</p>}
        <button className="account-logout" disabled={signingOut} onClick={async () => { setSigningOut(true); try { await signOut(); onSignedOut?.(); setOpen(false); } catch { setError("Could not sign out. Please try again."); } finally { setSigningOut(false); } }}>{signingOut ? <LoaderCircle size={14} className="spin" /> : <LogOut size={14} />} {signingOut ? "Signing out…" : "Sign out"}</button>
      </div>}
    </div>
  );
}

export function AuthDialog({ onClose }: { onClose: () => void }) {
  const { configured, defaultFreeTrialCredits, signInGoogle, signInEmail, signUpEmail, resetPassword } = useAuth();
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [busyAction, setBusyAction] = useState<"google" | "auth" | "reset" | "">("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setNotice("");
    setBusy(true);
    setBusyAction("auth");
    try {
      if (creating) {
        await signUpEmail(email.trim(), password);
        setNotice("Your account is ready. Check your inbox to verify your email.");
      } else {
        await signInEmail(email.trim(), password);
        onClose();
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Authentication failed. Please try again.");
    } finally {
      setBusy(false);
      setBusyAction("");
    }
  }

  async function sendResetLink() {
    setError("");
    setNotice("");
    if (!email.trim()) {
      setError("Enter your email address first.");
      return;
    }
    setBusy(true);
    setBusyAction("reset");
    try {
      await resetPassword(email.trim());
      setNotice("If an account exists for this address, a password reset email is on its way.");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not send the password reset email.");
    } finally {
      setBusy(false);
      setBusyAction("");
    }
  }

  return <div className="auth-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="auth-dialog" role="dialog" aria-modal="true" aria-labelledby="auth-title">
      <button className="auth-close" onClick={onClose} aria-label="Close sign in"><X size={17} /></button>
      <span className="auth-mark"><UserRound size={17} /></span>
      <span className="section-kicker">YOUR CREATIVE SPACE</span>
      <h2 id="auth-title">{creating ? "Create your account" : "Welcome back"}</h2>
      <p>{creating ? `Start with ${defaultFreeTrialCredits} free video credits. No card needed.` : "Sign in to sync your projects and credits."}</p>
      {!configured && <div className="auth-setup-note">Authentication needs Firebase web app settings. Add the NEXT_PUBLIC_FIREBASE_* values from your Firebase project.</div>}
      <button className="auth-google-button" disabled={!configured || busy} onClick={async () => { setBusy(true); setBusyAction("google"); setError(""); try { await signInGoogle(); onClose(); } catch (reason) { setError(reason instanceof Error ? reason.message : "Google sign-in failed."); } finally { setBusy(false); setBusyAction(""); } }}>
        {busyAction === "google" ? <LoaderCircle size={15} className="spin" /> : <span className="google-g">G</span>} {busyAction === "google" ? "Connecting…" : "Continue with Google"}
      </button>
      <div className="auth-divider"><span /> or continue with email <span /></div>
      <form onSubmit={submit}>
        <label htmlFor="auth-email">Email address</label><input id="auth-email" type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} />
        <label htmlFor="auth-password">Password</label><input id="auth-password" type="password" autoComplete={creating ? "new-password" : "current-password"} minLength={8} required value={password} onChange={(event) => setPassword(event.target.value)} />
        {!creating && <button className="forgot-password" type="button" onClick={() => void sendResetLink()} disabled={!configured || busy}>{busyAction === "reset" ? <><LoaderCircle size={12} className="spin" /> Sending reset link…</> : "Forgot your password?"}</button>}
        {error && <p className="auth-error" role="alert">{error}</p>}
        {notice && <p className="auth-notice" role="status">{notice}</p>}
        <button className="auth-submit" disabled={!configured || busy}>{busyAction === "auth" ? <><LoaderCircle size={14} className="spin" /> One moment…</> : creating ? "Create account" : "Sign in"}</button>
      </form>
      <button className="auth-mode-toggle" onClick={() => { setCreating((value) => !value); setError(""); setNotice(""); }}>{creating ? "Already have an account? " : "New to ClipCraft? "}<b>{creating ? "Sign in" : "Create one"}</b></button>
      <small>By continuing, you agree to our <Link href="/legal/terms">Terms</Link> and <Link href="/legal/privacy">Privacy Policy</Link>.</small>
    </section>
  </div>;
}
