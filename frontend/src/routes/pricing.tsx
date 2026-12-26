import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { PricingCards } from "@/components/billing/pricing-cards";
import { syncWorkspaceBillingCache } from "@/components/workspace/workspace-billing";
import { MarketingLayout } from "@/components/marketing/marketing-layout";
import { type BillingStatus, fetchBillingStatus } from "@/lib/api/billing-api";
import { getAccessToken } from "@/lib/auth-store";
import { useLocale } from "@/components/locale-context";
import { marketingCopy } from "@/lib/marketing-i18n";

export const Route = createFileRoute("/pricing")({
  head: () => ({
    meta: [
      { title: "Pricing - Edico" },
      {
        name: "description",
        content: "Choose Free or Pro to unlock more Defense Rehearsal turns and advanced features.",
      },
    ],
  }),
  component: PricingPage,
});

const pageCopy = {
  vi: {
    lede: "Hai gói dùng chung một trình soạn thảo. Pro có thêm lượt tập phản biện và chỗ cho cả nhóm.",
    signupLink: "Đăng ký miễn phí",
    loginLink: "đăng nhập",
    authNote: (signup: React.ReactNode, login: React.ReactNode) => (
      <>
        {signup}&nbsp;hoặc&nbsp;{login}&nbsp;để quản lý gói dịch vụ.
      </>
    ),
  },
  en: {
    lede: "Both plans use the same editor. Pro adds defense rehearsal turns and room for a whole team.",
    signupLink: "Sign up for free",
    loginLink: "sign in",
    authNote: (signup: React.ReactNode, login: React.ReactNode) => (
      <>
        {signup}&nbsp;or&nbsp;{login}&nbsp;to manage your plan.
      </>
    ),
  },
};

function PricingPage() {
  const { locale } = useLocale();
  const t = locale === "vi" ? pageCopy.vi : pageCopy.en;
  const plans = useMemo(() => marketingCopy(locale).plans, [locale]);
  const [billing, setBilling] = useState<BillingStatus | null>(null);
  const [loading, setLoading] = useState(false);
  const [billingLoadFailed, setBillingLoadFailed] = useState(false);
  // Known only in the browser: read after the first render, which must match the server's.
  const [isLoggedIn, setIsLoggedIn] = useState(false);

  useEffect(() => {
    if (!getAccessToken()) return;
    setIsLoggedIn(true);
    setLoading(true);
    setBillingLoadFailed(false);
    fetchBillingStatus()
      .then(setBilling)
      .catch(() => setBillingLoadFailed(true))
      .finally(() => setLoading(false));
  }, []);

  return (
    <MarketingLayout>
      <article>
        <div className="max-w-4xl mx-auto px-4 py-16 lg:py-24">
          <header className="text-center">
            <h1 className="mx-auto max-w-[20ch] text-3xl leading-tight font-semibold tracking-tight text-balance sm:text-5xl">
              {plans.sectionTitle}
            </h1>
            <p className="mx-auto mt-5 max-w-xl text-lg leading-relaxed text-muted-foreground">
              {t.lede}
            </p>
          </header>

          <div className="mt-14 lg:mt-16">
            <PricingCards
              billingStatus={isLoggedIn ? billing : undefined}
              billingLoading={isLoggedIn && loading}
              billingError={isLoggedIn && billingLoadFailed}
              onUpgradeSuccess={(updated) => {
                syncWorkspaceBillingCache(updated);
                setBillingLoadFailed(false);
                setBilling(updated);
              }}
            />

            {!isLoggedIn && (
              <p className="mt-12 text-center text-sm text-muted-foreground">
                {t.authNote(
                  <Link
                    to="/signup"
                    className="font-medium text-foreground underline underline-offset-4 hover:text-[color:var(--editorial-accent)]"
                  >
                    {t.signupLink}
                  </Link>,
                  <Link
                    to="/signin"
                    className="font-medium text-foreground underline underline-offset-4 hover:text-[color:var(--editorial-accent)]"
                  >
                    {t.loginLink}
                  </Link>,
                )}
              </p>
            )}
          </div>
        </div>
      </article>
    </MarketingLayout>
  );
}
