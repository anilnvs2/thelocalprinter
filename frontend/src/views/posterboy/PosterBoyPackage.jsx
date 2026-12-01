"use client";

import { Package } from "lucide-react";
import SubscriptionPlans from "../../components/subscription/SubscriptionPlans";

const PosterBoyPackage = () => {
  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">My Package</h1>
        <p className="text-sm text-muted-foreground">
          Choose a subscription plan — pricing and benefits are set by the
          admin.
        </p>
      </div>

      <div className="rounded-xl border border-border bg-card px-5 py-4 flex items-center gap-3">
        <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
          <Package className="h-5 w-5 text-primary" />
        </div>
        <div>
          <h2 className="font-semibold text-foreground">Poster Boy Subscription</h2>
          <p className="text-xs text-muted-foreground">
            Unlock search and contact access across the platform
          </p>
        </div>
      </div>

      <SubscriptionPlans />
    </div>
  );
};

export default PosterBoyPackage;
