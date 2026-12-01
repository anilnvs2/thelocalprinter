"use client";

import { useState } from "react";
import {
  ArrowRight,
  CalendarDays,
  CheckCircle2,
  Gift,
  Sparkles,
  X,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { Button } from "../ui/button";
import SubscriptionPlans from "./SubscriptionPlans";

const formatDate = (value) =>
  value
    ? new Date(value).toLocaleDateString("en-IN", {
        weekday: "short",
        day: "2-digit",
        month: "short",
        year: "numeric",
      })
    : "";

/**
 * Shown once after a user's very first successful login, when the backend
 * started their 1-day free trial (`trialJustStarted`).
 *
 * Step 1 — login success + free-trial announcement with the trial end date.
 * Step 2 — "Check our subscription" reveals the 3 admin plan cards inline.
 */
const FirstLoginTrialModal = ({ open, onOpenChange, trialEndsAt }) => {
  const [showPlans, setShowPlans] = useState(false);

  const handleOpenChange = (next) => {
    if (!next) setShowPlans(false);
    onOpenChange?.(next);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className={
          showPlans
            ? "max-w-2xl max-h-[85vh] overflow-y-auto"
            : "max-w-md"
        }
      >
        {showPlans ? (
          <div className="space-y-4">
            <DialogHeader>
              <DialogTitle className="text-xl flex items-center gap-2">
                <Sparkles className="h-5 w-5 text-orange-600" />
                Subscription Plans
              </DialogTitle>
              <DialogDescription>
                Choose a plan to keep using the site after your free trial ends.
              </DialogDescription>
            </DialogHeader>
            <SubscriptionPlans />
            <div className="flex justify-end pt-1">
              <Button variant="ghost" size="sm" onClick={() => setShowPlans(false)}>
                ← Back
              </Button>
            </div>
          </div>
        ) : (
          <div className="text-center space-y-5 py-2">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 dark:bg-emerald-500/15">
              <CheckCircle2 className="h-9 w-9 text-emerald-600 dark:text-emerald-400" />
            </div>

            <DialogHeader className="space-y-2">
              <DialogTitle className="text-2xl font-bold tracking-tight">
                Login Successful!
              </DialogTitle>
              <DialogDescription className="text-base text-muted-foreground">
                Welcome to The Local Printer — you&apos;re logged in successfully.
              </DialogDescription>
            </DialogHeader>

            <div className="rounded-xl border border-blue-200/60 bg-blue-50/80 dark:border-blue-500/30 dark:bg-blue-500/10 px-4 py-4 text-left space-y-3">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-100 dark:bg-blue-500/20">
                  <Gift className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                </span>
                <div className="text-sm">
                  <p className="font-semibold text-blue-900 dark:text-blue-200">
                    Your free trial has started!
                  </p>
                  <p className="text-blue-800/90 dark:text-blue-300/90 mt-1 leading-relaxed">
                    You can use the website free for 1 day. Enjoy full access
                    while your trial lasts — no payment needed right now.
                  </p>
                </div>
              </div>

              {trialEndsAt && (
                <div className="flex items-center gap-2 rounded-lg bg-white/70 dark:bg-black/20 px-3 py-2 text-sm text-blue-900 dark:text-blue-200 ring-1 ring-blue-200/50 dark:ring-blue-500/20">
                  <CalendarDays className="h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                  <span>
                    Free trial ends on{" "}
                    <strong>{formatDate(trialEndsAt)}</strong>
                  </span>
                </div>
              )}
            </div>

            <p className="text-sm text-muted-foreground leading-relaxed">
              After your free trial ends, you&apos;ll need a subscription to
              keep using the site. Check our plans below — pick what works
              best for you.
            </p>

            <div className="space-y-2 pt-1">
              <Button
                className="w-full h-11 bg-orange-600 hover:bg-orange-700 text-white shadow-md shadow-orange-600/20 gap-2"
                onClick={() => setShowPlans(true)}
              >
                Check Our Subscription
                <ArrowRight className="h-4 w-4" />
              </Button>
              <Button
                variant="outline"
                className="w-full h-11 gap-2"
                onClick={() => handleOpenChange(false)}
              >
                Continue to Website
                <X className="h-4 w-4" />
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default FirstLoginTrialModal;
