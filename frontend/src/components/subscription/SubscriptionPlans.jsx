"use client";

import { useCallback, useEffect, useState } from "react";
import {
  CheckCircle,
  Loader2,
  ShieldCheck,
  Sparkles,
  Clock,
  BadgeCheck,
} from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import {
  createSubscriptionOrder,
  getSubscriptionPlans,
  getSubscriptionStatus,
  loadRazorpayScript,
  verifySubscriptionPayment,
} from "../../services/subscriptionService";

const formatPrice = (value) =>
  `\u20B9${Number(value || 0).toLocaleString("en-IN")}`;

const formatDate = (value) =>
  value
    ? new Date(value).toLocaleDateString("en-IN", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "";

/**
 * Admin-configured plan cards (1/3/12 months) with live Razorpay checkout.
 * Used on the user, vendor and poster-boy package pages so all three roles
 * see exactly what the admin set under Settings → Subscription → Search Plans.
 *
 * Props:
 *  - coupon: applied coupon { code, discountPercent } or null
 *  - onActivated: called after a successful payment so the parent can refresh
 */
const SubscriptionPlans = ({ coupon = null, onActivated }) => {
  const { user, refreshUser } = useAuth();

  const [plans, setPlans] = useState([]);
  const [keyId, setKeyId] = useState(null);
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [processing, setProcessing] = useState(null);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await getSubscriptionStatus();
      setStatus(res?.data || null);
      return res?.data || null;
    } catch {
      return null;
    }
  }, []);

  const fetchPlans = useCallback(async () => {
    try {
      setError("");
      const res = await getSubscriptionPlans();
      setPlans(res?.data?.plans || []);
      setKeyId(res?.data?.keyId || null);
    } catch (err) {
      setError(err.response?.data?.message || "Failed to load subscription plans.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    Promise.all([fetchPlans(), fetchStatus()]).catch(() => {});
  }, [fetchPlans, fetchStatus]);

  // Discounted preview while a coupon is applied; the server recomputes the
  // authoritative amount inside create-order.
  const discountedPrice = (price) => {
    if (!coupon?.discountPercent) return Number(price || 0);
    return Math.max(
      0,
      Math.round((Number(price || 0) * (100 - coupon.discountPercent)) / 100)
    );
  };

  const handleSubscribe = async (plan) => {
    setError("");
    if (!keyId) {
      setError("Payment gateway is not configured. Please try again later.");
      return;
    }

    setProcessing(plan.id);
    try {
      await loadRazorpayScript();
      const res = await createSubscriptionOrder(
        plan.id,
        coupon?.code || undefined
      );
      const order = res?.data?.order;
      const orderPlan = res?.data?.plan || plan;
      const payable = res?.data?.finalPrice ?? discountedPrice(plan.price);

      if (!order?.id) {
        throw new Error("Could not create payment order");
      }

      const razorpay = new window.Razorpay({
        key: keyId,
        amount: order.amount,
        currency: order.currency || "INR",
        name: "The Local Printer",
        description: `${orderPlan.label} subscription`,
        order_id: order.id,
        prefill: {
          name: user?.fullName || "",
          email: user?.email || "",
          contact: user?.phone || user?.whatsappNumber || "",
        },
        theme: { color: "#EA580C" },
        handler: async (response) => {
          try {
            await verifySubscriptionPayment({
              planId: plan.id,
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            await fetchStatus();
            await refreshUser?.();
            onActivated?.();
          } catch (err) {
            setError(
              err.response?.data?.message ||
                "Payment succeeded but activation failed. Our webhook will complete it shortly — please refresh in a minute."
            );
          } finally {
            setProcessing(null);
          }
        },
        modal: {
          ondismiss: () => setProcessing(null),
        },
      });

      razorpay.on("payment.failed", (response) => {
        setError(
          response?.error?.description || "Payment failed. Please try again."
        );
        setProcessing(null);
      });

      razorpay.open();
    } catch (err) {
      setError(
        err.response?.data?.message ||
          err.message ||
          "Could not start payment. Please try again."
      );
      setProcessing(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-14 text-muted-foreground gap-3">
        <Loader2 className="h-6 w-6 animate-spin text-brand-orange" />
        <span className="text-sm font-medium">Loading plans...</span>
      </div>
    );
  }

  const subscriptionActive = !!status?.subscriptionActive;
  const trialActive = !!status?.trialActive;

  return (
    <div className="space-y-5">
      {/* Current status banner */}
      {subscriptionActive && status?.subscription ? (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 flex items-start gap-3">
          <BadgeCheck className="h-5 w-5 shrink-0 text-emerald-600 mt-0.5" />
          <div className="text-sm">
            <p className="font-semibold text-emerald-700 dark:text-emerald-400">
              {status.subscription.planLabel || "Active plan"} is active
            </p>
            <p className="text-muted-foreground mt-0.5">
              Valid until {formatDate(status.subscription.endDate)}
              {trialActive ? " · Trial also running" : ""}
            </p>
          </div>
        </div>
      ) : trialActive ? (
        <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 px-4 py-3 flex items-start gap-3">
          <Clock className="h-5 w-5 shrink-0 text-blue-600 mt-0.5" />
          <div className="text-sm">
            <p className="font-semibold text-blue-700 dark:text-blue-400">
              Free trial active
            </p>
            <p className="text-muted-foreground mt-0.5">
              Ends {formatDate(status?.trialEndsAt)} — subscribe to keep access
              after the trial.
            </p>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border border-orange-500/30 bg-orange-500/10 px-4 py-3 flex items-start gap-3">
          <ShieldCheck className="h-5 w-5 shrink-0 text-orange-600 mt-0.5" />
          <div className="text-sm">
            <p className="font-semibold text-orange-700 dark:text-orange-400">
              No active subscription
            </p>
            <p className="text-muted-foreground mt-0.5">
              Choose a plan below to unlock search and contact access.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-600 text-center dark:border-red-900 dark:bg-red-950/40 dark:text-red-400">
          {error}
        </div>
      )}

      {plans.length === 0 ? (
        <div className="text-center py-12 text-muted-foreground font-medium text-sm">
          Subscription plans are not available right now. Please try again
          later.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {plans.map((plan) => {
            const isProcessing = processing === plan.id;
            const price = discountedPrice(plan.price);
            const showStrike =
              coupon?.discountPercent && price < Number(plan.price || 0);
            return (
              <div
                key={plan.id}
                className={`relative flex flex-col rounded-2xl border bg-card p-5 shadow-sm transition-all ${
                  plan.recommended
                    ? "border-brand-orange shadow-md ring-1 ring-brand-orange/30"
                    : "border-border"
                }`}
              >
                {plan.recommended && (
                  <span className="absolute -top-3 left-1/2 -translate-x-1/2 bg-brand-orange text-white text-[10px] font-extrabold uppercase tracking-wide px-3 py-1 rounded-full flex items-center gap-1">
                    <Sparkles className="w-3 h-3" /> Recommended
                  </span>
                )}

                <h3 className="text-lg font-extrabold text-foreground">
                  {plan.label}
                </h3>
                <p className="text-xs font-medium text-muted-foreground mt-1">
                  Access for {plan.durationDays} days
                </p>

                <div className="mt-4 flex items-end gap-2 flex-wrap">
                  <span className="text-3xl font-extrabold text-foreground leading-none">
                    {formatPrice(price)}
                  </span>
                  {showStrike && (
                    <span className="text-sm font-semibold text-muted-foreground line-through mb-0.5">
                      {formatPrice(plan.price)}
                    </span>
                  )}
                  <span className="text-xs font-semibold text-muted-foreground mb-0.5">
                    / {plan.months === 1 ? "month" : `${plan.months} months`}
                  </span>
                </div>
                {coupon?.discountPercent && showStrike && (
                  <p className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 mt-1">
                    {coupon.discountPercent}% OFF with code {coupon.code}
                  </p>
                )}

                <ul className="mt-4 space-y-2.5 flex-1">
                  {(plan.benefits || []).map((benefit, i) => (
                    <li key={i} className="flex items-start gap-2">
                      <CheckCircle className="w-4 h-4 mt-0.5 shrink-0 text-emerald-500" />
                      <span className="text-[13px] font-medium text-muted-foreground">
                        {benefit}
                      </span>
                    </li>
                  ))}
                </ul>

                <button
                  type="button"
                  onClick={() => handleSubscribe(plan)}
                  disabled={!!processing}
                  className={`mt-5 w-full h-11 rounded-full font-bold text-sm transition-all flex items-center justify-center gap-2 disabled:opacity-60 disabled:cursor-not-allowed ${
                    plan.recommended
                      ? "bg-brand-orange text-white hover:bg-brand-orange/90 shadow-md"
                      : "bg-brand-navy text-white hover:bg-[#122538] dark:bg-foreground dark:text-background dark:hover:bg-foreground/90"
                  }`}
                >
                  {isProcessing ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Processing...
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      Subscribe
                    </>
                  )}
                </button>
              </div>
            );
          })}
        </div>
      )}

      <p className="text-center text-xs font-medium text-muted-foreground">
        Secure payment powered by Razorpay. Your subscription activates
        instantly after payment.
      </p>
    </div>
  );
};

export default SubscriptionPlans;
