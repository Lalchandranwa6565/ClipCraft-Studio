"use client";

import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
  type User,
} from "firebase/auth";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { firebaseAuth, firebaseConfigured } from "./firebase-client";

type AccountProfile = {
  credits: number;
  plan: "free" | "starter" | "pro";
  isAdmin: boolean;
  maintenanceMode: boolean;
  avatarVideosRemaining: number;
  defaultFreeTrialCredits: number;
  subscription: { id: string; provider: "paypal" | "razorpay"; cancelAtPeriodEnd: boolean } | null;
};
type AuthContextValue = {
  user: User | null;
  credits: number;
  plan: AccountProfile["plan"];
  isAdmin: boolean;
  maintenanceMode: boolean;
  avatarVideosRemaining: number;
  defaultFreeTrialCredits: number;
  subscription: AccountProfile["subscription"];
  ready: boolean;
  configured: boolean;
  signInGoogle: () => Promise<void>;
  signInEmail: (email: string, password: string) => Promise<void>;
  signUpEmail: (email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
  refreshAccount: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [credits, setCredits] = useState(0);
  const [plan, setPlan] = useState<AccountProfile["plan"]>("free");
  const [isAdmin, setIsAdmin] = useState(false);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [avatarVideosRemaining, setAvatarVideosRemaining] = useState(0);
  const [defaultFreeTrialCredits, setDefaultFreeTrialCredits] = useState(3);
  const [subscription, setSubscription] = useState<AccountProfile["subscription"]>(null);
  const [ready, setReady] = useState(!firebaseConfigured);

  const refreshAccount = useCallback(async () => {
    if (!firebaseAuth?.currentUser) {
      setCredits(0);
      setPlan("free");
      setIsAdmin(false);
      setAvatarVideosRemaining(0);
      setSubscription(null);
      return;
    }
    const token = await firebaseAuth.currentUser.getIdToken();
    const response = await fetch("/api/account", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    });
    const result = (await response.json()) as AccountProfile & { error?: string };
    if (!response.ok) throw new Error(result.error || "Could not load your account.");
    setCredits(result.credits);
    setPlan(result.plan);
    setIsAdmin(result.isAdmin === true);
    setMaintenanceMode(result.maintenanceMode === true);
    setAvatarVideosRemaining(result.avatarVideosRemaining ?? 0);
    setDefaultFreeTrialCredits(result.defaultFreeTrialCredits ?? 3);
    setSubscription(result.subscription ?? null);
  }, []);

  useEffect(() => {
    void fetch("/api/status")
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load service status.");
        const status = (await response.json()) as { maintenanceMode?: boolean; defaultFreeTrialCredits?: number };
        setMaintenanceMode(status.maintenanceMode === true);
        setDefaultFreeTrialCredits(status.defaultFreeTrialCredits ?? 3);
      })
      .catch((error: unknown) => console.error("Could not load service status.", error));
  }, []);

  useEffect(() => {
    if (!firebaseAuth) return;
    return onAuthStateChanged(firebaseAuth, async (nextUser) => {
      setUser(nextUser);
      if (!nextUser) {
        setCredits(0);
        setPlan("free");
        setIsAdmin(false);
        setAvatarVideosRemaining(0);
        setSubscription(null);
        setReady(true);
        return;
      }
      try {
        await refreshAccount();
      } catch (error) {
        console.error("Could not initialize the signed-in account.", error);
      } finally {
        setReady(true);
      }
    });
  }, [refreshAccount]);

  const value = useMemo<AuthContextValue>(() => ({
    user,
    credits,
    plan,
    isAdmin,
    maintenanceMode,
    avatarVideosRemaining,
    defaultFreeTrialCredits,
    subscription,
    ready,
    configured: firebaseConfigured,
    async signInGoogle() {
      if (!firebaseAuth) throw new Error("Firebase Authentication is not configured.");
      await signInWithPopup(firebaseAuth, new GoogleAuthProvider());
    },
    async signInEmail(email, password) {
      if (!firebaseAuth) throw new Error("Firebase Authentication is not configured.");
      await signInWithEmailAndPassword(firebaseAuth, email, password);
    },
    async signUpEmail(email, password) {
      if (!firebaseAuth) throw new Error("Firebase Authentication is not configured.");
      const credential = await createUserWithEmailAndPassword(firebaseAuth, email, password);
      await sendEmailVerification(credential.user);
    },
    async resetPassword(email) {
      if (!firebaseAuth) throw new Error("Firebase Authentication is not configured.");
      await sendPasswordResetEmail(firebaseAuth, email);
    },
    async signOut() {
      if (firebaseAuth) await firebaseSignOut(firebaseAuth);
    },
    refreshAccount,
  }), [avatarVideosRemaining, credits, defaultFreeTrialCredits, isAdmin, maintenanceMode, plan, ready, refreshAccount, subscription, user]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within AuthProvider.");
  return context;
}

export async function getAuthToken() {
  const currentUser = firebaseAuth?.currentUser;
  if (!currentUser) throw new Error("Sign in to continue.");
  return currentUser.getIdToken();
}
