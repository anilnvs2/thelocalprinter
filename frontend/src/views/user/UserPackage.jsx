"use client";

import { useState, useEffect, useCallback } from "react";
import { Loader2, Package, Ticket } from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../components/ui/tabs";
import { CouponCard } from "../../components/admin/CouponCard";
import { EmptyCouponAnimation } from "../../components/shared/empty-coupon-animation";
import SubscriptionPlans from "../../components/subscription/SubscriptionPlans";
import api from "../../services/api";

const UserPackage = () => {
  const [coupons, setCoupons] = useState([]);
  const [couponsLoading, setCouponsLoading] = useState(true);
  const [couponsError, setCouponsError] = useState("");

  const [appliedCoupon, setAppliedCoupon] = useState(null);
  const [applyingCoupon, setApplyingCoupon] = useState(false);
  const [applyError, setApplyError] = useState("");
  const [appliedNotice, setAppliedNotice] = useState("");

  const fetchCoupons = useCallback(async () => {
    try {
      setCouponsLoading(true);
      setCouponsError("");
      const res = await api.get("/coupons/my");
      setCoupons(res.data.data.coupons || []);
    } catch (err) {
      setCouponsError(err.response?.data?.message || "Failed to load coupons");
    } finally {
      setCouponsLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCoupons();
  }, [fetchCoupons]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        fetchCoupons();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => document.removeEventListener("visibilitychange", handleVisibility);
  }, [fetchCoupons]);

  // Coupon is validated as a pure check — no usage is recorded until the
  // matching subscription payment succeeds server-side.
  const handleApplyCoupon = async (coupon) => {
    try {
      setApplyingCoupon(true);
      setApplyError("");
      setAppliedNotice("");
      const res = await api.post("/coupons/validate", { code: coupon.code });
      const valid = res.data.coupon;
      setAppliedCoupon({
        code: valid.code,
        discountPercent: valid.discountPercent,
        text: valid.text,
      });
      setAppliedNotice(
        `${valid.discountPercent}% off will be applied to your plan price at checkout.`
      );
    } catch (err) {
      setApplyError(err.response?.data?.message || "Failed to apply coupon");
      setAppliedCoupon(null);
    } finally {
      setApplyingCoupon(false);
    }
  };

  const handleRemoveCoupon = () => {
    setAppliedCoupon(null);
    setApplyError("");
    setAppliedNotice("");
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">My Package</h1>
        <p className="text-sm text-muted-foreground">
          Choose a subscription plan — pricing and benefits are set by the
          admin.
        </p>
      </div>

      <Tabs defaultValue="subscription" className="space-y-6">
        <TabsList>
          <TabsTrigger value="subscription" className="gap-2">
            <Package className="h-4 w-4" />
            Subscription
          </TabsTrigger>
          <TabsTrigger value="coupon" className="gap-2">
            <Ticket className="h-4 w-4" />
            Coupon
          </TabsTrigger>
        </TabsList>

        {/* Subscription Tab — admin-configured 3 plan cards + live payment */}
        <TabsContent value="subscription" className="space-y-4">
          {appliedCoupon && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 flex items-center justify-between gap-3 text-sm">
              <p className="text-emerald-700 dark:text-emerald-400 font-medium">
                Coupon <span className="font-bold">{appliedCoupon.code}</span>{" "}
                applied — {appliedCoupon.discountPercent}% off
              </p>
              <button
                type="button"
                onClick={handleRemoveCoupon}
                className="text-xs font-semibold text-muted-foreground hover:text-foreground underline underline-offset-2"
              >
                Remove
              </button>
            </div>
          )}
          <SubscriptionPlans
            coupon={appliedCoupon}
            onActivated={fetchCoupons}
          />
        </TabsContent>

        {/* Coupon Tab */}
        <TabsContent value="coupon">
          {couponsLoading ? (
            <div className="flex flex-col items-center justify-center py-12 gap-3 text-muted-foreground">
              <Loader2 size={24} className="animate-spin" />
              <span className="text-sm">Loading coupons...</span>
            </div>
          ) : couponsError ? (
            <div className="flex flex-col items-center justify-center py-12 text-destructive">
              <p className="text-sm">{couponsError}</p>
            </div>
          ) : coupons.length === 0 ? (
            <EmptyCouponAnimation />
          ) : (
            <div className="space-y-4">
              {applyError && (
                <div className="rounded-lg border border-destructive/50 bg-destructive/10 px-4 py-3 text-sm text-destructive">
                  {applyError}
                </div>
              )}
              {appliedNotice && !applyError && (
                <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-700 dark:text-emerald-400">
                  {appliedNotice}
                </div>
              )}
              {coupons.map((coupon) => (
                <CouponCard
                  key={coupon._id}
                  coupon={coupon}
                  onApply={handleApplyCoupon}
                  applying={applyingCoupon && appliedCoupon?.code === coupon.code}
                />
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default UserPackage;
