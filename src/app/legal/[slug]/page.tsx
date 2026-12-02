import { notFound } from "next/navigation";
import Link from "next/link";
import { SiteFooter } from "../../components/site-footer";

const policies: Record<string, { title: string; updated: string; sections: { title: string; body: string[] }[] }> = {
  terms: {
    title: "Terms & Conditions",
    updated: "December 2, 2026",
    sections: [
      { title: "Using ClipCraft Studio", body: ["These terms govern your use of ClipCraft Studio, including the browser-based editor, account, subscriptions, credits, and integrations. By using the service, you agree to these terms. If you use the service for an organization, you confirm that you may accept these terms on its behalf.", "You must be at least 18, or the age of legal majority where you live. Keep your sign-in credentials private and tell us promptly if you suspect unauthorized access."] },
      { title: "Plans, credits, and billing", body: ["Free Trial includes 3 video credits with a ClipCraft watermark. Starter includes 20 videos per month without a watermark. Pro includes 60 videos and 10 AI Avatar videos per month without a watermark. Monthly, six-month, and yearly prices are USD $12 / $58 / $86 for Starter and USD $29 / $139 / $216 for Pro; INR ₹499 / ₹2,399 / ₹3,588 for Starter and ₹1,299 / ₹6,235 / ₹9,588 for Pro. The six-month and yearly totals are charged upfront; monthly video and Avatar allowances refresh during the prepaid term and unused allowances do not roll over. The super admin account receives unlimited access at no charge.", "One video allowance is charged when an export starts. Pro Avatar generations also use one of the included monthly Avatar allowances. If a browser or device error interrupts rendering after it starts, contact support with your project and account details; allowances are not automatically refunded by the browser. Allowances are account-bound, are not cash, cannot be transferred, and do not have a cash redemption value. Payment is confirmed by the selected provider before paid allowances are activated. Applicable taxes may be added by the payment provider."] },
      { title: "Subscription renewal and cancellation", body: ["Paid plans renew automatically at the displayed monthly, six-month, or yearly interval until cancelled. You authorize the selected payment provider to charge your payment method for each renewal. You can request cancellation from the Billing & Plans page; cancellation normally takes effect at the end of the current paid term, and access continues until then. Cancelling prevents future renewals but does not automatically refund a completed billing period."] },
      { title: "Your content and acceptable use", body: ["You retain rights you hold in the materials you upload and in your project. You are responsible for having the rights, permissions, and legal basis needed to use all logos, recordings, footage, music, likenesses, scripts, and other content you provide or generate. Do not use the service to infringe rights, impersonate someone without permission, deceive viewers, or create unlawful or harmful content.", "The service and third-party AI, storage, authentication, and payment integrations are provided subject to their availability. Generated content may be inaccurate, non-unique, or unsuitable for your intended use. See the AI Content Disclaimer."] },
      { title: "Availability, suspension, and liability", body: ["We may update or discontinue features, or suspend access where reasonably necessary to protect users, comply with law, or prevent abuse. Nothing in these terms limits rights or remedies that cannot legally be excluded. To the extent permitted by law, the service is provided without warranties and we are not liable for indirect or consequential losses. Our aggregate liability for claims relating to the service is limited to the amount you paid us in the 12 months before the claim, except where applicable law does not allow that limit."] },
      { title: "Contact and changes", body: ["We may update these terms by posting a revised version and updating the date above. Material changes will be communicated where required by law. Questions can be sent through Contact Support in the site footer. These terms do not remove consumer rights that apply in your jurisdiction."] },
    ],
  },
  privacy: {
    title: "Privacy Policy",
    updated: "December 2, 2026",
    sections: [
      { title: "Information we process", body: ["When you create an account, Firebase Authentication processes your email address and account identifiers; Google sign-in may also provide your name and profile image. We store your account profile, credit balance, subscription/payment references, and project metadata in Firebase Firestore. Project media and exported videos that you sync are stored in Firebase Storage. The editor may also retain project files locally in this browser’s IndexedDB.", "When you use AI, text-to-speech, avatar, or payment features, the information necessary to fulfil that request is sent to the provider you select. Provider API keys entered for voice or avatar services are sent to our server only to relay that request and are not written to project history. Payments are processed by PayPal or Razorpay; we do not store full payment card numbers."] },
      { title: "Purposes and legal bases", body: ["We use information to provide and secure accounts, synchronize project history, administer credits and subscriptions, prevent fraud, respond to support requests, and meet legal obligations. Authorized administrators may review account, credit, subscription, and export records to operate the service, resolve support issues, and manage plans. Administrative changes are recorded for accountability. Depending on your location, these activities rely on contract performance, legitimate interests, consent, or legal obligations."] },
      { title: "Service providers and international transfers", body: ["Firebase/Google Cloud provides authentication, database, and storage services; PayPal and Razorpay process payments; and AI providers process requests you initiate. These providers handle data under their own privacy notices and service terms. Data may be processed in countries other than yours with protections required by applicable law."] },
      { title: "Retention and your choices", body: ["Account, payment, and security records are retained for as long as needed to provide the service and satisfy legal/accounting obligations. You can delete local browser data through your browser settings. To request account or cloud project deletion, contact support from the email associated with your account; some transaction records may need to be retained where required by law.", "You may have rights to access, correct, export, restrict, or delete personal information, or object to certain processing. Contact support to exercise these rights. You may also have the right to complain to your local data protection authority."] },
      { title: "Security and children", body: ["We use Firebase security rules and server-side authorization for account credits and billing records. No internet service can guarantee absolute security; protect your account and do not share access tokens or provider keys. ClipCraft Studio is not directed to children under 13 (or a higher age where local law requires)."] },
      { title: "Diagnostics and error alerts", body: ["To maintain the service, we may record critical application, AI-provider, and payment-processing errors, including a redacted error message, technical stack trace, affected page or API route, and occurrence time. These diagnostic reports are restricted to authorized administrators and are used to investigate reliability issues. When configured, Resend emails a copy of a critical report to the super admin. Do not include passwords, payment details, or provider API keys in content submitted to support; diagnostic logging applies automatic secret redaction, but no automated filter can guarantee removal of every sensitive value."] },
      { title: "Policy updates", body: ["We may revise this policy as the service changes. We will post the revised version here and update its date. Contact support with privacy questions or requests."] },
    ],
  },
  refunds: {
    title: "Refund & Cancellation Policy",
    updated: "December 2, 2026",
    sections: [
      { title: "Subscriptions", body: ["Starter and Pro are available as monthly, six-month prepaid, or yearly prepaid subscriptions and renew at the selected interval unless cancelled. You can request cancellation through Billing & Plans while signed in. Cancellation stops future renewals and, unless required otherwise by law, paid access remains available until the end of the current paid term. A cancellation does not automatically trigger a refund for a period already started."] },
      { title: "Digital credits and exports", body: ["Video and AI Avatar allowances are digital usage entitlements, not money or stored value. One video allowance is charged when an export starts; each Pro Avatar generation also consumes one monthly Avatar allowance. If a browser or device error interrupts rendering after it starts, contact support; allowances are not automatically refunded by the browser. Once a paid term has started or an allowance has been used, the digital service is generally non-refundable, except where consumer law requires a refund or other remedy.", "Monthly video and Avatar allowances refresh during prepaid terms, expire at the end of each monthly allowance period, and do not roll over. Allowances cannot be transferred or redeemed for cash. Where a payment is duplicated, unauthorized, or materially incorrect, contact support promptly so we can investigate with the payment provider."] },
      { title: "How to request help", body: ["Email the address shown under Contact Support with your account email, payment provider, transaction/reference ID, date, and a concise description. Do not include full card numbers or passwords. We will review the request and respond as promptly as practicable. Refunds that are approved are returned through the original payment method; processing times depend on the provider and bank.", "This policy does not limit mandatory cancellation, withdrawal, refund, or other consumer rights in your jurisdiction. Where local law gives you a right that conflicts with this policy, local law applies."] },
    ],
  },
  cookies: {
    title: "Cookie Policy",
    updated: "December 2, 2026",
    sections: [
      { title: "How the site uses cookies and browser storage", body: ["Firebase Authentication and its supporting services may use cookies or browser storage necessary to keep you signed in and protect the account. ClipCraft also uses browser IndexedDB and local object URLs for editing and project files. These are storage technologies rather than advertising trackers.", "We do not currently use ClipCraft advertising or cross-site tracking cookies. Payment providers may use their own cookies or similar technologies when you continue to their checkout pages; their policies govern those technologies."] },
      { title: "Managing storage", body: ["You can sign out from the profile menu. Browser settings let you remove cookies and site data, but clearing site data can remove locally stored project files and sign you out. Blocking essential storage may prevent authentication, project syncing, or checkout from working."] },
      { title: "Updates and contact", body: ["If the technologies we use materially change, we will update this policy. For questions, contact support using the link in the footer."] },
    ],
  },
  "ai-content": {
    title: "AI Content Disclaimer",
    updated: "December 2, 2026",
    sections: [
      { title: "Generated media is not guaranteed", body: ["Scripts, voiceovers, captions, and avatar videos may be generated or processed by third-party AI providers. Results can be inaccurate, incomplete, biased, non-unique, or otherwise inappropriate for your intended use. ClipCraft does not guarantee factual accuracy, originality, suitability, performance, or legal compliance of generated content. Review and edit every output before publishing or relying on it."] },
      { title: "Your responsibility and permissions", body: ["You are responsible for prompts and source materials you submit, for reviewing outputs, and for ensuring their use complies with applicable law, platform policies, and third-party rights. Obtain appropriate consent and permissions before using a real person's voice, likeness, personal information, trademarks, or copyrighted material. Do not create deceptive impersonations, fabricate endorsements, or present synthetic media as genuine testimony without clear disclosure.", "You are responsible for providing clear disclosure when required or appropriate, including disclosure that a presenter, voice, or testimonial is AI-generated. Do not use generated media to mislead consumers, violate privacy, harass, defame, or facilitate unlawful conduct."] },
      { title: "Third-party providers", body: ["When you request an AI feature, the relevant text, selected settings, and other request data may be transmitted to the provider you chose. Provider availability, terms, privacy practices, retention, and charges are controlled by that provider. An avatar or voice generation request may incur a separate charge or consume provider credits beyond ClipCraft subscription credits."] },
      { title: "No professional advice", body: ["AI output is not legal, medical, financial, or other professional advice. Seek qualified advice where appropriate. Contact support if you believe content or a feature has been misused."] },
    ],
  },
};

export function generateStaticParams() {
  return Object.keys(policies).map((slug) => ({ slug }));
}

export default async function LegalPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const policy = policies[slug];
  if (!policy) notFound();
  const supportEmail = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "support@clipcraft.studio";
  return <main className="legal-page">
    <header className="legal-header"><Link href="/" className="legal-brand">ClipCraft <span>Studio</span></Link><Link href="/pricing">Pricing</Link></header>
    <article className="legal-document"><Link className="legal-back" href="/">← Back to ClipCraft Studio</Link><span className="section-kicker">CLEAR, HUMAN, AND UP FRONT</span><h1>{policy.title}</h1><p className="legal-updated">Last updated {policy.updated}</p>
      {policy.sections.map((section) => <section key={section.title}><h2>{section.title}</h2>{section.body.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}</section>)}
      <p className="legal-help">Questions? Email <a href={`mailto:${supportEmail}`}>{supportEmail}</a> or use Contact Support in the site footer.</p>
    </article>
    <SiteFooter />
  </main>;
}
