"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Activity, ArrowLeft, ChevronLeft, ChevronRight, Copy, Film, LoaderCircle, Shield, Users, Wallet } from "lucide-react";
import { getAuthToken, useAuth } from "../lib/auth-context";
import { AccountMenu } from "../components/account-menu";
import { SiteFooter } from "../components/site-footer";

type AdminUser = {
  uid: string;
  email: string;
  displayName: string;
  plan: "free" | "starter" | "pro";
  credits: number;
  avatarVideosRemaining: number;
  adminUnlimited: boolean;
};
type AdminErrorLog = {
  id: string;
  source: string;
  url: string;
  message: string;
  stack: string;
  count: number;
  alertStatus: string;
  lastSeenAt: string;
};
type DashboardData = {
  overview: { totalUsers: number; totalVideos: number; activeSubscribers: number; revenueMinor: { USD: number; INR: number } };
  settings: { freeTrialCredits: number; maintenanceMode: boolean };
  systemHealth: { emailAlertsConfigured: boolean };
  recentErrors: AdminErrorLog[];
  users: AdminUser[];
  nextCursor: string | null;
};

function formatRevenue(minor: number, currency: "USD" | "INR") {
  const amount = minor / 100;
  return new Intl.NumberFormat(currency === "USD" ? "en-US" : "en-IN", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  }).format(amount);
}

export default function AdminPage() {
  const { user, ready, isAdmin, refreshAccount } = useAuth();
  const router = useRouter();
  const [data, setData] = useState<DashboardData | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [cursor, setCursor] = useState<string | null>(null);
  const [history, setHistory] = useState<(string | null)[]>([null]);
  const [freeTrialCredits, setFreeTrialCredits] = useState(3);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [creditChanges, setCreditChanges] = useState<Record<string, string>>({});
  const [planChanges, setPlanChanges] = useState<Record<string, AdminUser["plan"]>>({});
  const [copyingErrorId, setCopyingErrorId] = useState("");
  const [copyNotice, setCopyNotice] = useState("");

  const loadDashboard = useCallback(async (pageCursor: string | null) => {
    if (!isAdmin) return;
    setBusy(true);
    setError("");
    try {
      const token = await getAuthToken();
      const url = new URL("/api/admin", window.location.origin);
      if (pageCursor) url.searchParams.set("cursor", pageCursor);
      const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
      const result = await response.json() as DashboardData & { error?: string };
      if (!response.ok) throw new Error(result.error || "Could not load admin data.");
      setData(result);
      setFreeTrialCredits(result.settings.freeTrialCredits);
      setMaintenanceMode(result.settings.maintenanceMode);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load admin data.");
    } finally {
      setBusy(false);
    }
  }, [isAdmin]);

  useEffect(() => {
    if (ready && (!user || !isAdmin)) router.replace("/");
  }, [isAdmin, ready, router, user]);

  useEffect(() => {
    if (!isAdmin) return;
    const timer = window.setTimeout(() => void loadDashboard(cursor), 0);
    return () => window.clearTimeout(timer);
  }, [cursor, isAdmin, loadDashboard]);

  async function submitAction(payload: Record<string, unknown>, successMessage: string) {
    setBusy(true);
    setError("");
    try {
      const token = await getAuthToken();
      const response = await fetch("/api/admin", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(payload),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Admin change could not be saved.");
      setError(successMessage);
      await refreshAccount();
      await loadDashboard(cursor);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Admin change could not be saved.");
      setBusy(false);
    }
  }

  async function copyErrorReport(report: AdminErrorLog) {
    setCopyingErrorId(report.id);
    setCopyNotice("");
    const text = [
      `Source: ${report.source}`,
      `URL: ${report.url}`,
      `Last seen: ${report.lastSeenAt || "unknown"}`,
      `Occurrences: ${report.count}`,
      "",
      "Error:",
      report.message,
      "",
      "Stack trace:",
      report.stack || "(not available)",
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopyNotice("Error report copied to clipboard.");
    } catch {
      setCopyNotice("Clipboard access failed. Expand the stack trace and copy the report manually.");
    } finally {
      setCopyingErrorId("");
    }
  }

  if (!ready || !user || !isAdmin) {
    return <main className="admin-page"><div className="admin-loading"><LoaderCircle className="spin" size={20} /> Checking admin access…</div></main>;
  }

  return <main className="admin-page">
    <header className="admin-header">
      <Link className="brand-lockup" href="/"><span className="brand-mark">C</span><span>clipcraft<span className="brand-muted">studio</span></span></Link>
      <div><Link href="/">Studio</Link><AccountMenu onOpenAuth={() => router.push("/")} /></div>
    </header>
    <section className="admin-content">
      <div className="admin-page-title"><div><Link className="admin-back" href="/"><ArrowLeft size={13} /> Studio</Link><span className="section-kicker">SUPER ADMIN</span><h1><Shield size={29} /> Business dashboard</h1><p>Manage accounts, plan access, credits, and global service settings.</p></div><span className="admin-secure-pill"><i /> Verified admin</span></div>
      {error && <div className="admin-feedback" role="status">{error}</div>}
      <section className="admin-overview" aria-label="Business overview">
        <article><span><Users size={15} /> TOTAL USERS</span><b>{data?.overview.totalUsers ?? "—"}</b><small>Registered accounts</small></article>
        <article><span><Film size={15} /> VIDEOS GENERATED</span><b>{data?.overview.totalVideos ?? "—"}</b><small>Completed exports</small></article>
        <article><span><Activity size={15} /> ACTIVE SUBSCRIBERS</span><b>{data?.overview.activeSubscribers ?? "—"}</b><small>Current paid plans</small></article>
        <article className="admin-revenue-card"><span><Wallet size={15} /> RECORDED REVENUE</span><b>{data ? formatRevenue(data.overview.revenueMinor.USD, "USD") : "—"}</b><small>{data ? `${formatRevenue(data.overview.revenueMinor.INR, "INR")} INR` : "PayPal · Razorpay"}</small></article>
      </section>

      <section className="admin-errors-section" aria-labelledby="admin-errors-title">
        <div className="admin-errors-heading">
          <div>
            <span className="section-kicker">SYSTEM HEALTH</span>
            <h2 id="admin-errors-title"><Activity size={18} /> System Health &amp; Error Logs</h2>
            <p>Recent critical application and payment errors, with sensitive values redacted.</p>
          </div>
          <span className={`admin-alert-status ${data?.systemHealth.emailAlertsConfigured ? "configured" : ""}`}>
            <i /> Email alerts {data?.systemHealth.emailAlertsConfigured ? "configured" : "not configured"}
          </span>
        </div>
        <div className="admin-errors-toolbar">
          <span>Showing the latest {data?.recentErrors.length ?? 0} reports</span>
          <button onClick={() => data?.recentErrors[0] && void copyErrorReport(data.recentErrors[0])} disabled={!data?.recentErrors.length || !!copyingErrorId}>
            {copyingErrorId && data?.recentErrors[0]?.id === copyingErrorId ? <LoaderCircle size={13} className="spin" /> : <Copy size={13} />}
            {copyingErrorId && data?.recentErrors[0]?.id === copyingErrorId ? "Copying…" : "Copy Error Report"}
          </button>
        </div>
        {copyNotice && <p className="admin-copy-notice" role="status">{copyNotice}</p>}
        {!data?.recentErrors.length
          ? <div className="admin-errors-empty">{busy ? "Loading recent error reports…" : "No critical errors have been recorded."}</div>
          : <div className="admin-error-list">{data.recentErrors.map((report) => (
            <article className="admin-error-card" key={report.id}>
              <div className="admin-error-card-heading">
                <div><b>{report.source}</b><small>{report.url} · {report.lastSeenAt ? new Date(report.lastSeenAt).toLocaleString() : "Time unavailable"} · {report.count} occurrence{report.count === 1 ? "" : "s"}</small></div>
                <span className={`admin-error-alert alert-${report.alertStatus}`}>{report.alertStatus.replaceAll("_", " ")}</span>
                <button onClick={() => void copyErrorReport(report)} disabled={!!copyingErrorId}>
                  {copyingErrorId === report.id ? <LoaderCircle size={12} className="spin" /> : <Copy size={12} />}
                  {copyingErrorId === report.id ? "Copying…" : "Copy"}
                </button>
              </div>
              <p>{report.message}</p>
              <details><summary>View stack trace</summary><pre>{report.stack || "(not available)"}</pre></details>
            </article>
          ))}</div>}
      </section>

      <section className="admin-settings">
        <div className="admin-section-heading"><div><span className="section-kicker">PLATFORM CONFIGURATION</span><h2>Global settings</h2></div></div>
        <div className="admin-settings-row">
          <label htmlFor="trial-credits">Default Free Trial credits <small>Applied to new accounts only.</small></label>
          <input id="trial-credits" type="number" min="0" max="1000" value={freeTrialCredits} onChange={(event) => setFreeTrialCredits(Number(event.target.value))} />
          <label className="admin-maintenance-toggle"><input type="checkbox" checked={maintenanceMode} onChange={(event) => setMaintenanceMode(event.target.checked)} /><span><b>Maintenance mode</b><small>Temporarily pauses exports, AI video generation, and checkout for users.</small></span></label>
          <button onClick={() => void submitAction({ action: "settings", freeTrialCredits, maintenanceMode }, "Global settings saved.")} disabled={busy}>{busy ? <><LoaderCircle size={13} className="spin" /> Saving…</> : "Save settings"}</button>
        </div>
      </section>

      <section className="admin-users-section">
        <div className="admin-section-heading"><div><span className="section-kicker">ACCOUNT CONTROLS</span><h2>User management</h2><p>Admin plan overrides are free and remain active until changed here.</p></div><span className="admin-result-count">{data?.overview.totalUsers ?? 0} accounts</span></div>
        <div className="admin-table-wrap">
          <table className="admin-users-table">
            <thead><tr><th>User</th><th>Plan</th><th>Video credits</th><th>AI Avatar videos</th><th>Adjust credits</th><th>Set plan</th></tr></thead>
            <tbody>{data?.users.map((account) => <tr key={account.uid}>
              <td><b>{account.displayName || "ClipCraft creator"}</b><small>{account.email || "No email on file"}</small></td>
              <td><span className={`admin-plan-tag plan-${account.plan}`}>{account.adminUnlimited ? "Admin Unlimited" : account.plan === "free" ? "Free Trial" : account.plan}</span></td>
              <td>{account.adminUnlimited ? "∞" : account.credits}</td>
              <td>{account.adminUnlimited ? "∞" : account.avatarVideosRemaining}</td>
              <td><div className="admin-action-cell"><input aria-label={`Credit adjustment for ${account.email}`} type="number" min="1" max="10000" placeholder="± credits" value={creditChanges[account.uid] ?? ""} onChange={(event) => setCreditChanges((current) => ({ ...current, [account.uid]: event.target.value }))} disabled={account.adminUnlimited} /><button disabled={busy || account.adminUnlimited || !Number.isInteger(Number(creditChanges[account.uid])) || !Number(creditChanges[account.uid])} onClick={() => { const delta = Number(creditChanges[account.uid]); void submitAction({ action: "credits", uid: account.uid, delta }, `Credit balance updated for ${account.email}.`); }}>{busy ? <LoaderCircle size={12} className="spin" /> : "Apply"}</button></div></td>
              <td><div className="admin-action-cell"><select aria-label={`Plan for ${account.email}`} value={planChanges[account.uid] ?? account.plan} onChange={(event) => setPlanChanges((current) => ({ ...current, [account.uid]: event.target.value as AdminUser["plan"] }))} disabled={account.adminUnlimited}><option value="free">Free Trial</option><option value="starter">Starter</option><option value="pro">Pro</option></select><button disabled={busy || account.adminUnlimited || (planChanges[account.uid] ?? account.plan) === account.plan} onClick={() => void submitAction({ action: "plan", uid: account.uid, plan: planChanges[account.uid] ?? account.plan }, `Plan updated for ${account.email}.`)}>{busy ? <LoaderCircle size={12} className="spin" /> : "Set"}</button></div></td>
            </tr>)}</tbody>
          </table>
          {!data?.users.length && <div className="admin-empty">No user accounts to display.</div>}
        </div>
        <div className="admin-pagination"><button onClick={() => { const previous = history.length > 1 ? history.at(-2) ?? null : null; setHistory((items) => items.slice(0, -1)); setCursor(previous); }} disabled={history.length < 2 || busy}><ChevronLeft size={14} /> Previous</button><span>Page {history.length}</span><button onClick={() => { if (!data?.nextCursor) return; setHistory((items) => [...items, data.nextCursor]); setCursor(data.nextCursor); }} disabled={!data?.nextCursor || busy}>Next <ChevronRight size={14} /></button></div>
      </section>
    </section>
    <SiteFooter />
  </main>;
}
