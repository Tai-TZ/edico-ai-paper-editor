import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { BookOpen, Check, Zap, Loader2, X, Shield } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocale } from "@/components/locale-context";
import { marketingCopy } from "@/lib/marketing-i18n";
import type { UiLanguage } from "@/lib/researcher-profile";
import { type BillingStatus, type UserTier, createCheckout } from "@/lib/api/billing-api";
import { useEditorEntryPath } from "@/hooks/use-editor-entry-path";
import { QrCheckoutDialog } from "@/components/billing/qr-checkout-dialog";

type PlanConfig = {
  id: UserTier;
  tier: string;
  price: string;
  priceSub: string;
  tagline: string;
  cta: string;
  features: string[];
};

function buildPlans(locale: UiLanguage): PlanConfig[] {
  const { free, pro } = marketingCopy(locale).plans;
  return [
    { ...free, id: "free" },
    { ...pro, id: "pro" },
  ];
}

function PlanCta({
  isCurrentPlan,
  isUpgradeable,
  isGuestUpgrade,
  isFreeEntry,
  upgrading,
  cta,
  currentPlanCta,
  upgradingLabel,
  onUpgrade,
}: {
  isCurrentPlan: boolean;
  isUpgradeable: boolean;
  isGuestUpgrade: boolean;
  isFreeEntry: boolean;
  upgrading: boolean;
  cta: string;
  currentPlanCta: string;
  upgradingLabel: string;
  onUpgrade: () => void;
}) {
  const entryPath = useEditorEntryPath();
  const base =
    "inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-md px-4 text-base font-medium transition-colors";

  if (isCurrentPlan) {
    return (
      <button
        type="button"
        disabled
        aria-current="true"
        className={cn(base, "cursor-default bg-secondary text-muted-foreground")}
      >
        <Check className="h-3.5 w-3.5" strokeWidth={2.5} />
        {currentPlanCta}
      </button>
    );
  }

  if (isUpgradeable) {
    return (
      <button
        type="button"
        onClick={onUpgrade}
        disabled={upgrading}
        className={cn(
          base,
          "border border-primary bg-primary text-primary-foreground disabled:opacity-60 hover:bg-primary/90",
        )}
      >
        {upgrading ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            {upgradingLabel}
          </>
        ) : (
          <>{cta}</>
        )}
      </button>
    );
  }

  if (isGuestUpgrade) {
    return (
      <Link
        to="/signin"
        className={cn(
          base,
          "border border-primary bg-primary text-primary-foreground hover:bg-primary/90",
        )}
      >
        {cta}
      </Link>
    );
  }

  if (isFreeEntry) {
    return (
      <Link
        to={entryPath}
        className={cn(
          base,
          "border border-border bg-transparent hover:border-border hover:bg-secondary hover:text-foreground",
        )}
      >
        {cta}
      </Link>
    );
  }

  return (
    <button
      type="button"
      disabled
      className={cn(base, "border border-border text-muted-foreground cursor-default")}
    >
      {cta}
    </button>
  );
}

function QuotaUsageBarSkeleton() {
  return (
    <div
      className="flex flex-col gap-4 border border-border bg-foreground/[0.02] p-5 sm:flex-row sm:items-center sm:justify-between sm:gap-6 rounded-xl"
      aria-hidden
    >
      <div className="min-w-0 flex-1 space-y-2">
        <Skeleton className="h-3 w-36" />
        <Skeleton className="h-7 w-24" />
      </div>
      <div className="w-full space-y-2 sm:max-w-[200px] sm:flex-1">
        <div className="flex justify-between">
          <Skeleton className="h-3 w-12" />
          <Skeleton className="h-3 w-16" />
        </div>
        <Skeleton className="h-1.5 w-full rounded-full" />
      </div>
    </div>
  );
}

type Props = {
  billingStatus: BillingStatus | null | undefined;
  billingLoading?: boolean;
  billingError?: boolean;
  onUpgradeSuccess?: (updated: BillingStatus) => void;
};

export function PricingCards({
  billingStatus,
  billingLoading = false,
  billingError = false,
  onUpgradeSuccess,
}: Props) {
  const { locale } = useLocale();
  const plans = useMemo(() => buildPlans(locale), [locale]);
  const planCopy = useMemo(() => marketingCopy(locale).plans, [locale]);
  const [upgrading, setUpgrading] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [qrData, setQrData] = useState<{
    confirmUrl: string;
    qrPngB64: string;
    expiresInMinutes: number;
  } | null>(null);
  const currentTier = billingStatus?.tier ?? null;
  const showQuota = billingLoading || billingStatus != null;

  const handleUpgrade = async () => {
    setUpgrading(true);
    const result = await createCheckout();
    setUpgrading(false);

    if (!result.ok) {
      toast.error(
        result.reason === "checkout_disabled" ? planCopy.checkoutUnavailable : result.error,
      );
      return;
    }

    setQrData({
      confirmUrl: result.confirmUrl,
      qrPngB64: result.qrPngB64,
      expiresInMinutes: result.expiresInMinutes,
    });
    setQrOpen(true);
  };

  return (
    <div className="flex flex-col gap-8">
      {showQuota &&
        (billingLoading ? (
          <QuotaUsageBarSkeleton />
        ) : (
          billingStatus && <QuotaUsageBar status={billingStatus} copy={planCopy} locale={locale} />
        ))}

      <div className="mx-auto grid w-full max-w-3xl items-stretch gap-5 sm:grid-cols-2">
        {plans.map((plan) => {
          const isCurrentPlan = plan.id === currentTier;
          // When billing errored but user is authenticated, allow upgrade attempt
          // (server will reject if already Pro); never show "sign in" to a logged-in user.
          const isUpgradeable =
            plan.id === "pro" && (currentTier === "free" || (billingError && currentTier === null));
          const isGuestUpgrade = plan.id === "pro" && currentTier === null && !billingError;
          // Pro users can still open the editor: show the link, not a disabled button.
          const isFreeEntry = plan.id === "free" && !isCurrentPlan;

          return (
            <article
              key={plan.id}
              className="flex flex-col rounded-xl bg-card p-6 shadow-sm sm:p-8"
            >
              <h2 className="text-lg font-semibold">{plan.tier}</h2>
              <p className="mt-3 flex flex-wrap items-baseline gap-x-2">
                <span className="text-4xl font-semibold tracking-tight tabular-nums">
                  {plan.price}
                </span>
                <span className="text-sm text-muted-foreground">{plan.priceSub}</span>
              </p>
              <p className="mt-3 text-base leading-relaxed text-muted-foreground">{plan.tagline}</p>
              <ul className="mt-6 mb-8 flex flex-col gap-3">
                {plan.features.map((feature) => (
                  <li key={feature} className="flex items-start gap-2.5 text-base leading-snug">
                    <Check
                      aria-hidden
                      className="mt-0.5 h-4 w-4 shrink-0 text-primary"
                      strokeWidth={2.5}
                    />
                    {feature}
                  </li>
                ))}
              </ul>
              <div className="mt-auto">
                <PlanCta
                  isCurrentPlan={isCurrentPlan}
                  isUpgradeable={isUpgradeable}
                  isGuestUpgrade={isGuestUpgrade}
                  isFreeEntry={isFreeEntry}
                  upgrading={upgrading}
                  cta={plan.cta}
                  currentPlanCta={planCopy.currentPlanCta}
                  upgradingLabel={planCopy.upgrading}
                  onUpgrade={handleUpgrade}
                />
              </div>
            </article>
          );
        })}
      </div>

      <p className="text-center text-sm text-muted-foreground">{planCopy.footnote}</p>

      {qrData && (
        <QrCheckoutDialog
          open={qrOpen}
          confirmUrl={qrData.confirmUrl}
          qrPngB64={qrData.qrPngB64}
          expiresInMinutes={qrData.expiresInMinutes}
          onSuccess={(billing) => {
            setQrOpen(false);
            toast.success(
              locale === "vi" ? "Tài khoản đã được nâng cấp lên Pro!" : "Account upgraded to Pro!",
            );
            onUpgradeSuccess?.(billing);
          }}
          onClose={() => setQrOpen(false)}
        />
      )}
    </div>
  );
}

function QuotaUsageBar({
  status,
  copy,
  locale,
}: {
  status: BillingStatus;
  copy: ReturnType<typeof marketingCopy>["plans"];
  locale: UiLanguage;
}) {
  const pct =
    status.defense_turns_limit > 0
      ? Math.min(100, (status.defense_turns_used / status.defense_turns_limit) * 100)
      : 0;
  const isFull = status.defense_turns_remaining === 0;
  const remaining = status.defense_turns_limit - status.defense_turns_used;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 bg-card p-5 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:gap-6 rounded-xl">
      <div className="min-w-0 flex-1">
        <p className="text-xs text-muted-foreground">{copy.quotaLabel}</p>
        <p className="mt-1 font-display text-xl font-bold tracking-tight">
          {status.defense_turns_used}
          <span className="tabular-nums text-sm font-normal text-muted-foreground">
            {" "}
            / {status.defense_turns_limit}
            <span className="ml-1.5 text-xs">{copy.quotaPeriodDaily}</span>
          </span>
        </p>
      </div>

      <div className="w-full sm:max-w-[200px] sm:flex-1">
        <div className="mb-2 flex justify-between text-xs">
          <span className="text-muted-foreground">{locale === "vi" ? "Đã dùng" : "Used"}</span>
          <span className={cn(isFull ? "text-destructive" : "text-muted-foreground")}>
            {isFull
              ? locale === "vi"
                ? "Hết lượt"
                : "Limit reached"
              : locale === "vi"
                ? `Còn ${remaining}`
                : `${remaining} left`}
          </span>
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-foreground/10">
          <div
            className={cn(
              "h-full rounded-full transition-all duration-500",
              isFull ? "bg-destructive" : pct > 80 ? "bg-amber-500" : "bg-primary",
            )}
            style={{ width: `${pct}%` }}
          />
        </div>
        {isFull && <p className="mt-2 text-xs text-destructive">{copy.quotaFull}</p>}
      </div>
    </div>
  );
}
