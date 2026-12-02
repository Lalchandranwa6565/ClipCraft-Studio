# ClipCraft Studio

ClipCraft Studio is a Next.js App Router and Tailwind CSS application for creating promotional app videos. It includes a three-panel editor, templates, in-browser rendering, AI scripts, voiceovers, AI presenter integrations, music, cloud project sync, account credits, recurring plans, and legal/support pages.

## Local development

```bash
npm install
cp .env.example .env.local
npm run dev
```

Set the environment variables described below before testing authentication, cloud sync, credits, or checkout. The editor and local IndexedDB history can be explored without Firebase; account-based features require a configured Firebase project.

## Vercel environment variables

Set these in Vercel Project Settings → Environment Variables. The following are required for Firebase authentication, cloud data, and account features:

```text
NEXT_PUBLIC_FIREBASE_API_KEY
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
NEXT_PUBLIC_FIREBASE_PROJECT_ID
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
NEXT_PUBLIC_FIREBASE_APP_ID
FIREBASE_PROJECT_ID
FIREBASE_CLIENT_EMAIL
FIREBASE_PRIVATE_KEY
```

`APP_BASE_URL` is required for checkout return links and must be your canonical HTTPS origin in production.

Set these feature-specific variables as needed; `APP_BASE_URL` is mandatory when checkout is enabled, and each provider’s credentials and six plan IDs are mandatory for that provider:

```text
NEXT_PUBLIC_SUPPORT_EMAIL
GEMINI_API_KEY
RESEND_API_KEY
RESEND_FROM_EMAIL
APP_BASE_URL
PAYPAL_ENV
PAYPAL_CLIENT_ID
PAYPAL_CLIENT_SECRET
PAYPAL_STARTER_MONTHLY_PLAN_ID
PAYPAL_STARTER_SIX_MONTH_PLAN_ID
PAYPAL_STARTER_YEARLY_PLAN_ID
PAYPAL_PRO_MONTHLY_PLAN_ID
PAYPAL_PRO_SIX_MONTH_PLAN_ID
PAYPAL_PRO_YEARLY_PLAN_ID
PAYPAL_WEBHOOK_ID
RAZORPAY_KEY_ID
RAZORPAY_KEY_SECRET
RAZORPAY_STARTER_MONTHLY_PLAN_ID
RAZORPAY_STARTER_SIX_MONTH_PLAN_ID
RAZORPAY_STARTER_YEARLY_PLAN_ID
RAZORPAY_PRO_MONTHLY_PLAN_ID
RAZORPAY_PRO_SIX_MONTH_PLAN_ID
RAZORPAY_PRO_YEARLY_PLAN_ID
RAZORPAY_WEBHOOK_SECRET
```

Configure all six plan IDs for each payment provider you enable. Set `PAYPAL_ENV=live` for production PayPal checkout. Google TTS, ElevenLabs, HeyGen, and Tavus keys are entered by users in the studio; they are not Vercel environment variables.

Configure `RESEND_API_KEY` and a verified `RESEND_FROM_EMAIL` to email the super admin critical-error alerts. If `RESEND_FROM_EMAIL` is omitted, the Resend onboarding sender is used (which may only deliver to verified recipients).

## Firebase setup

1. Create a Firebase project and register a web app. Put its web config in the `NEXT_PUBLIC_FIREBASE_*` variables in `.env.local`.
2. Enable Google and Email/Password providers in Firebase Authentication.
3. Create Firestore and Firebase Storage. Deploy the checked-in rules with the Firebase CLI: `firebase deploy --only firestore:rules,storage`.
4. Create a server service account with least-privilege Firestore access and configure `FIREBASE_PROJECT_ID`, `FIREBASE_CLIENT_EMAIL`, and `FIREBASE_PRIVATE_KEY`. Keep these server-only credentials private.
5. Add Firebase authorized domains (including your production domain and localhost during development).

The server creates a user document on first authenticated account initialization and grants 3 free credits exactly once. Client users can read their own profile and project documents but cannot write wallet, export, or billing records. Account credits, payment grants, and export debits are handled by authenticated server routes and verified provider webhooks. Signed-in projects and rendered media are stored under that user's Firebase Storage and Firestore paths; a local IndexedDB copy is also retained.

## Plans and payment provider setup

The pricing page offers monthly, six-month prepaid, and yearly prepaid options. Rates are shown in USD through PayPal or INR through Razorpay:

| Plan | Monthly | 6-month total | Yearly total | Monthly allowance |
| --- | --- | --- | --- | --- |
| Free Trial | $0 / ₹0 | $0 / ₹0 | $0 / ₹0 | 3 signup videos; watermark included |
| Starter | $12 / ₹499 | $58 / ₹2,399 | $86 / ₹3,588 | 20 videos; no watermark |
| Pro | $29 / ₹1,299 | $139 / ₹6,235 | $216 / ₹9,588 | 60 videos + 10 AI Avatar videos; no watermark |

Six-month and yearly options charge the displayed total upfront; video and AI Avatar allowances renew monthly during the paid term and unused allowances do not roll over. Create and activate plans in each provider dashboard with the exact prices and intervals shown. Checkout verifies the configured provider plan's price and interval before starting. Configure all six PayPal USD plan IDs and six Razorpay INR plan IDs below. Razorpay subscriptions are created with the provider's maximum supported duration (up to 100 years) and can be cancelled earlier from Billing & Plans.

Configure `.env.local` using `.env.example`:

- PayPal: API client ID and secret, monthly/six-month/yearly plan IDs for Starter and Pro, `PAYPAL_ENV=sandbox` or `live`, and the webhook ID. Register `https://YOUR_DOMAIN/api/webhooks/paypal` for `BILLING.SUBSCRIPTION.PAYMENT.COMPLETED` and subscription cancellation events; configure the webhook ID returned by PayPal.
- Razorpay: API key ID/secret, monthly/six-month/yearly plan IDs for Starter and Pro, webhook secret. Register `https://YOUR_DOMAIN/api/webhooks/razorpay` and subscribe to `subscription.charged` and `subscription.cancelled`.
- `APP_BASE_URL` must be your canonical HTTPS origin in production; it is used for payment return URLs.

Verified payments are recorded once per unique provider payment; the dashboard reports USD and INR revenue separately. Checkout uses server-configured plan IDs only; the browser cannot select an amount or write wallet balances. Test with provider sandbox/test credentials and test webhook delivery before enabling live checkout. Payment providers may impose taxes, verification, country, or account requirements.

One video allowance is debited when an export starts. Pro Avatar generations also consume one of the 10 monthly Avatar allowances. The super admin account `ranwalalchand9@gmail.com` has unlimited free access and is authorized server-side. The `/admin` dashboard is restricted to that verified account and provides user, credit, plan, trial, and maintenance controls. Browser-side rendering cannot be independently verified by the server, so interrupted exports are not automatically refunded by a client call; contact support if a technical failure needs review. Re-downloading an existing saved file does not create a new export. Allowances do not roll over. See the Terms and Refund & Cancellation Policy.

## Other integrations

- **Gemini scripts:** configure `GEMINI_API_KEY` server-side.
- **Google Cloud TTS / ElevenLabs / HeyGen / Tavus:** users enter their own provider keys in the studio. The keys are sent to same-origin server routes for the requested operation and are not written to project history. Provider usage may incur separate charges.
- Background music consists of locally synthesized Web Audio loops. Voiceover captions are estimated from narration length.

## Legal and support

Dedicated pages are available for [Terms](/legal/terms), [Privacy](/legal/privacy), [Refunds & Cancellation](/legal/refunds), [Cookies](/legal/cookies), and the [AI Content Disclaimer](/legal/ai-content). The site footer provides a support contact modal. Configure `NEXT_PUBLIC_SUPPORT_EMAIL` with a monitored address before launch. Have counsel review policies for your business entity, operating regions, and actual data practices.

## Video export

Canvas and MediaRecorder render video locally in real time. WebM export requires a supported browser (for example, current Chrome or Edge). AI presenter generation is performed by HeyGen or Tavus and may consume their paid credits independently of ClipCraft credits.
