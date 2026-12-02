"use client";

import { useState } from "react";
import { ArrowUpRight, Mail, MessageCircle, X } from "lucide-react";
import Link from "next/link";

const legalLinks = [
  ["Terms & Conditions", "/legal/terms"],
  ["Privacy Policy", "/legal/privacy"],
  ["Refunds & Cancellation", "/legal/refunds"],
  ["Cookie Policy", "/legal/cookies"],
  ["AI Content Disclaimer", "/legal/ai-content"],
] as const;

export function SiteFooter() {
  const [supportOpen, setSupportOpen] = useState(false);
  const email = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "support@clipcraft.studio";
  return <>
    <footer className="site-footer">
      <Link className="brand-lockup" href="/"><span className="brand-mark">C</span><span>clipcraft<span className="brand-muted">studio</span></span></Link>
      <div className="site-footer-links">{legalLinks.map(([label, href]) => <Link key={href} href={href}>{label}</Link>)}<Link href="/pricing">Pricing</Link><button onClick={() => setSupportOpen(true)}>Contact support</button></div>
      <small>© 2026 ClipCraft Studio. All rights reserved.</small>
    </footer>
    {supportOpen && <div className="auth-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setSupportOpen(false); }}>
      <section className="support-dialog" role="dialog" aria-modal="true" aria-labelledby="support-title">
        <button className="auth-close" onClick={() => setSupportOpen(false)} aria-label="Close support"><X size={17} /></button>
        <span className="auth-mark"><MessageCircle size={17} /></span><span className="section-kicker">WE’RE HERE TO HELP</span>
        <h2 id="support-title">Talk to a human.</h2><p>Questions about billing, account access, credits, or something you made? Send our support team a note.</p>
        <a className="support-email-link" href={`mailto:${email}?subject=${encodeURIComponent("ClipCraft Studio support")}`}><Mail size={15} /> Email {email} <ArrowUpRight size={14} /></a>
        <small>Please include the email address on your ClipCraft account. Never send passwords, API keys, or payment card details by email.</small>
      </section>
    </div>}
  </>;
}
