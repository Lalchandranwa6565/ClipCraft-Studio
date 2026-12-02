export type PlanId = "starter" | "pro";
export type BillingTerm = "monthly" | "six_month" | "yearly";
export type BillingCurrency = "USD" | "INR";
export type PaidPlan = {
  creditsPerMonth: number;
  avatarVideosPerMonth: number;
  amountMinor: Record<BillingCurrency, Record<BillingTerm, number>>;
};

export const planCatalog: Record<PlanId, PaidPlan> = {
  starter: {
    creditsPerMonth: 20,
    avatarVideosPerMonth: 0,
    amountMinor: {
      USD: { monthly: 1200, six_month: 5800, yearly: 8600 },
      INR: { monthly: 49900, six_month: 239900, yearly: 358800 },
    },
  },
  pro: {
    creditsPerMonth: 60,
    avatarVideosPerMonth: 10,
    amountMinor: {
      USD: { monthly: 2900, six_month: 13900, yearly: 21600 },
      INR: { monthly: 129900, six_month: 623500, yearly: 958800 },
    },
  },
};

export const billingTermMonths: Record<BillingTerm, number> = {
  monthly: 1,
  six_month: 6,
  yearly: 12,
};

export function addUtcMonths(date: Date, months: number) {
  const day = date.getUTCDate();
  const result = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  const lastDay = new Date(Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0)).getUTCDate();
  result.setUTCDate(Math.min(day, lastDay));
  return result;
}

export function formattedPlanPrice(plan: PlanId, currency: BillingCurrency, term: BillingTerm) {
  const amount = planCatalog[plan].amountMinor[currency][term];
  if (currency === "USD") {
    const dollars = amount / 100;
    return `$${Number.isInteger(dollars) ? dollars : dollars.toFixed(2)}`;
  }
  return `₹${(amount / 100).toLocaleString("en-IN", {
    minimumFractionDigits: amount % 100 ? 2 : 0,
    maximumFractionDigits: 2,
  })}`;
}
