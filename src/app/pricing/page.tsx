"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, BadgeCheck, Check, CreditCard, LoaderCircle, ShieldCheck, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AccountMenu, AuthDialog } from "../components/account-menu";
import { SectionErrorBoundary } from "../components/section-error-boundary";
import { SiteFooter } from "../components/site-footer";
import { getAuthToken, useAuth } from "../lib/auth-context";
import {
  formattedPlanPrice,
  type BillingCurrency,
  type BillingTerm,
  type PlanId,
} from "../lib/plan-catalog";

const plans = [
  { id: "free", name: "Free Trial", credits: "3 free video credits", detail: "Try the complete studio and export your first ideas.", features: ["Six ready-made templates", "Full editor and brand kit", "ClipCraft watermark included"], featured: false },
  { id: "starter", name: "Starter", credits: "20 videos / month", detail: "A consistent creative rhythm, with no watermark.", features: ["20 video exports each month", "No ClipCraft watermark", "Cloud project sync", "Cancel any time"], featured: false },
  { id: "pro", name: "Pro", credits: "60 videos / month", detail: "More room for launches, experiments, and growth.", features: ["60 video exports each month", "10 AI Avatar videos each month", "No ClipCraft watermark", "Cloud project sync"], featured: true },
] as const;

const terms: { id: BillingTerm; label: string; caption: string }[] = [
  { id: "monthly", label: "Monthly", caption: "Billed monthly" },
  { id: "six_month", label: "6-Month", caption: "Save 20%" },
  { id: "yearly", label: "Yearly", caption: "Save 40%" },
];

export default function PricingPage() {
  return (
    <SectionErrorBoundary source="checkout">
      <PricingPageContent />
    </SectionErrorBoundary>
  );
}

function PricingPageContent() {
  const { user, plan, credits, isAdmin, defaultFreeTrialCredits, subscription, refreshAccount } = useAuth();
  const router = useRouter();
  const [authOpen, setAuthOpen] = useState(false);
  const [busy, setBusy] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [currency, setCurrency] = useState<BillingCurrency>("USD");
  const [term, setTerm] = useState<BillingTerm>("monthly");

  useEffect(() => {
    let messageTimeout: number | undefined;
    if (new URLSearchParams(window.location.search).get("checkout") === "complete") {
      messageTimeout = window.setTimeout(() => setMessage("Checkout completed. Your credits appear here once the payment provider confirms your payment."));
      void refreshAccount();
    } else if (new URLSearchParams(window.location.search).get("checkout") === "cancelled") {
      messageTimeout = window.setTimeout(() => setMessage("Checkout was cancelled. No subscription was started."));
    }
    const refresh = () => { void refreshAccount().catch(() => undefined); };
    window.addEventListener("focus", refresh);
    return () => {
      if (messageTimeout) window.clearTimeout(messageTimeout);
      window.removeEventListener("focus", refresh);
    };
  }, [refreshAccount]);

  async function checkout(planId: PlanId) {
    if (!user) {
      setAuthOpen(true);
      return;
    }
    if (isAdmin) {
      setMessage("Admin Unlimited access is already active. No checkout is needed.");
      return;
    }
    const provider = currency === "USD" ? "paypal" : "razorpay";
    setBusy(`${provider}-${planId}`);
    setError("");
    setMessage("");
    try {
      const token = await getAuthToken();
      const response = await fetch("/api/payments/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ provider, plan: planId, currency, term }),
      });
      const result = (await response.json()) as { approvalUrl?: string; error?: string };
      if (!response.ok || !result.approvalUrl) throw new Error(result.error || "Could not start checkout.");
      window.location.assign(result.approvalUrl);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not start checkout.");
      setBusy("");
    }
  }

  async function cancelSubscription() {
    if (!subscription) return;
    if (!window.confirm("Cancel renewal? Your paid access remains active until the end of the current billing period.")) return;
    setBusy("cancel");
    setError("");
    try {
      const token = await getAuthToken();
      const response = await fetch("/api/payments/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ provider: subscription.provider, subscriptionId: subscription.id }),
      });
      const result = (await response.json()) as { message?: string; error?: string };
      if (!response.ok) throw new Error(result.error || "Could not cancel subscription.");
      setMessage(result.message || "Cancellation requested.");
      await refreshAccount();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not cancel subscription.");
    } finally {
      setBusy("");
    }
  }

  const termLabel = term === "monthly" ? "monthly" : term === "six_month" ? "every 6 months" : "yearly";

  return <main className="pricing-page">
    <header className="pricing-header"><Link className="brand-lockup" href="/"><span className="brand-mark">C</span><span>clipcraft<span className="brand-muted">studio</span></span></Link><div><Link href="/">Studio</Link><AccountMenu onOpenAuth={() => setAuthOpen(true)} /></div></header>
    <section className="pricing-hero"><Link className="legal-back" href="/"><ArrowLeft size={13} /> Back to studio</Link><span className="section-kicker">SIMPLE PLANS. GOOD VIDEOS.</span><h1>A little more room<br />to <i>make.</i></h1><p>Choose your video volume, billing cycle, and currency. Monthly allowances refresh throughout prepaid terms.</p><div className="pricing-trust"><span><ShieldCheck size={14} /> Secure checkout</span><span><CreditCard size={14} /> Cancel anytime</span><span><Sparkles size={14} /> No card for Free</span></div></section>
    <section className="pricing-controls" aria-label="Pricing options">
      <div className="pricing-term-toggle" role="group" aria-label="Billing cycle">
        {terms.map((option) => <button key={option.id} className={term === option.id ? "pricing-choice-active" : ""} aria-pressed={term === option.id} onClick={() => setTerm(option.id)}><span>{option.label}</span><small>{option.caption}</small></button>)}
      </div>
      <div className="pricing-currency-toggle" role="group" aria-label="Currency">
        <button className={currency === "USD" ? "pricing-choice-active" : ""} aria-pressed={currency === "USD"} onClick={() => setCurrency("USD")}>USD ($)</button>
        <button className={currency === "INR" ? "pricing-choice-active" : ""} aria-pressed={currency === "INR"} onClick={() => setCurrency("INR")}>INR (₹)</button>
      </div>
    </section>
    <section className="pricing-plans" aria-label="Subscription plans">
      {plans.map((item) => <article key={item.id} className={`pricing-card ${item.featured ? "pricing-featured" : ""}`}>
        {item.featured && <span className="pricing-popular"><Sparkles size={11} /> MOST ROOM TO CREATE</span>}
        <div className="pricing-card-title"><h2>{item.name}</h2>{user && plan === item.id && <span className="current-plan"><Check size={11} /> Current</span>}</div>
        <div className="pricing-price"><b>{item.id === "free" ? currency === "USD" ? "$0" : "₹0" : formattedPlanPrice(item.id, currency, term)}</b>{item.id !== "free" && <span>{term === "monthly" ? "/ month" : `total · ${termLabel}`}</span>}</div>
        {item.id !== "free" && <p className="pricing-inr">{currency === "USD" ? "Charged by PayPal in USD" : "Charged by Razorpay in INR"}{term !== "monthly" && " · monthly video allowance renews during the term"}</p>}
        <strong className="pricing-credit-count">{item.id === "free" ? `${defaultFreeTrialCredits} free video credits` : item.credits}</strong><p className="pricing-detail">{item.detail}</p>
        <ul>{item.features.map((feature) => <li key={feature}><Check size={14} />{feature}</li>)}</ul>
        {item.id === "free" ? <button className="pricing-free-button" onClick={() => user ? router.push("/") : setAuthOpen(true)}>{isAdmin ? "Admin Unlimited access" : user ? `${credits} credits available` : `Start with ${defaultFreeTrialCredits} free credits`} <ArrowRight size={14} /></button> : <div className="pricing-checkouts">
          <button className={currency === "USD" ? "paypal-button" : "razorpay-button"} onClick={() => void checkout(item.id)} disabled={!!busy || isAdmin}>{busy === `${currency === "USD" ? "paypal" : "razorpay"}-${item.id}` ? <LoaderCircle size={14} className="spin" /> : currency === "USD" ? <span className="paypal-p">P</span> : <CreditCard size={14} />} {currency === "USD" ? "PayPal" : "UPI / Card"} · {formattedPlanPrice(item.id, currency, term)}</button>
        </div>}
      </article>)}
    </section>
    {isAdmin && <section className="subscription-management"><div><span className="section-kicker">SUPER ADMIN ACCESS</span><h2>Admin Unlimited · all features enabled</h2><p>Your plan, exports, and AI Avatar usage are unlimited at no charge.</p></div><Link href="/admin">Open Admin Panel <ArrowRight size={14} /></Link></section>}
    {user && subscription && !isAdmin && <section className="subscription-management"><div><span className="section-kicker">YOUR SUBSCRIPTION</span><h2>{plan === "pro" ? "Pro" : "Starter"} plan · {credits} videos this month</h2><p>{subscription.cancelAtPeriodEnd ? "Renewal is stopped. Your paid access remains until the current term ends." : "Your plan renews automatically until you cancel."}</p></div>{!subscription.cancelAtPeriodEnd && <button onClick={() => void cancelSubscription()} disabled={!!busy}>{busy === "cancel" ? <><LoaderCircle size={14} className="spin" /> Requesting…</> : "Cancel renewal"}</button>}</section>}
    {(message || error) && <div className={error ? "pricing-message pricing-error" : "pricing-message"} role={error ? "alert" : "status"}>{error || message}</div>}
    <section className="pricing-faq"><span className="section-kicker">THE LITTLE DETAILS</span><h2>Good to know.</h2><div><b>What counts as a video?</b><p>Each export uses one video allowance. Starter includes 20 per month; Pro includes 60 exports and 10 AI Avatar generations monthly. Monthly allowances refresh during prepaid six-month and yearly terms.</p></div><div><b>How are long terms billed?</b><p>Six-month and yearly options are charged upfront for the full displayed total. Your monthly video and Avatar allowances refresh through the paid term and unused allowances do not roll over.</p></div><div><b>Can I cancel?</b><p>Yes. Cancel from this page while signed in. Your subscription stops renewing, and access remains until the current paid term ends.</p></div><div><b>What happens to my projects?</b><p>Signed-in projects sync to your private Firebase account. You can also keep editing locally in this browser.</p></div></section>
    <div className="pricing-compliance"><p>Prices may exclude taxes. Billing and cancellation are handled by your selected payment provider. Read the <Link href="/legal/terms">Terms</Link>, <Link href="/legal/refunds">Refund & Cancellation Policy</Link>, and <Link href="/legal/privacy">Privacy Policy</Link>.</p><span><BadgeCheck size={13} /> Payment details are handled by PayPal or Razorpay.</span></div>
    <SiteFooter />
    {authOpen && <AuthDialog onClose={() => setAuthOpen(false)} />}
  </main>;
}
