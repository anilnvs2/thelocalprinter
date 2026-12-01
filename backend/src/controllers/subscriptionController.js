const crypto = require("crypto");
const https = require("https");
const Settings = require("../models/Settings");
const User = require("../models/User");
const { resolveUserCoupon } = require("./couponController");
const {
  PLAN_DEFS,
  normalizePlanValue,
} = require("../utils/subscriptionPlans");
const { isTrialActive, ensureTrialStarted } = require("../utils/trial");

const DAY_MS = 24 * 60 * 60 * 1000;

const isSubscriptionActive = (subscription) =>
  !!(
    subscription &&
    subscription.status === "active" &&
    subscription.endDate &&
    new Date(subscription.endDate).getTime() > Date.now()
  );

const safeEqual = (a, b) => {
  const bufA = Buffer.from(String(a ?? ""));
  const bufB = Buffer.from(String(b ?? ""));
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

const getPlanMap = async () => {
  const settings = await Settings.find({
    key: { $in: PLAN_DEFS.map((d) => d.key) },
  });
  const map = {};
  settings.forEach((s) => {
    map[s.key] = s.value;
  });
  return map;
};

const buildPlan = (def, value) => {
  const normalized = normalizePlanValue(value, def);
  return {
    id: def.id,
    label: normalized.label || def.label,
    months: def.months,
    durationDays: def.durationDays,
    price: normalized.price,
    benefits: normalized.benefits,
    recommended: def.recommended,
  };
};

// Marks a Razorpay order as consumed for this user's subscription. The
// orderId filter makes the write idempotent so the client-side /verify call
// and the Razorpay webhook can both run (in either order) without extending
// the subscription twice. Renewals stack on top of a still-active endDate.
const activateSubscriptionForOrder = async ({
  user,
  def,
  plan,
  orderId,
  paymentId,
  amount,
}) => {
  const now = new Date();
  const base = isSubscriptionActive(user.subscription)
    ? new Date(user.subscription.endDate)
    : now;
  const endDate = new Date(base.getTime() + def.durationDays * DAY_MS);

  const filter = {
    _id: user._id,
    $or: [
      { "subscription.orderId": null },
      { "subscription.orderId": { $ne: orderId } },
    ],
  };
  const updated = await User.findOneAndUpdate(
    filter,
    {
      $set: {
        subscription: {
          planId: def.id,
          planLabel: plan.label,
          durationDays: def.durationDays,
          amount,
          status: "active",
          startDate: now,
          endDate,
          orderId,
          paymentId: paymentId || null,
          paymentStatus: "paid",
        },
      },
    },
    { new: true }
  ).select("subscription");

  if (!updated) {
    const fresh = await User.findById(user._id).select("subscription");
    return { alreadyActivated: true, subscription: fresh?.subscription || null };
  }
  return { alreadyActivated: false, subscription: updated.subscription };
};

// Consumes the coupon attached to an order after activation. Idempotent:
// resolveUserCoupon rejects already-used codes, and duplicate usage rows
// are ignored, so verify + webhook can both call this safely.
const consumeOrderCoupon = async (couponCode, userId, role) => {
  if (!couponCode) return;
  try {
    const { coupon } = await resolveUserCoupon(couponCode, userId, role);
    if (!coupon) return;
    const CouponUsage = require("../models/CouponUsage");
    await CouponUsage.create({
      coupon: coupon._id,
      user: userId,
      usedAt: new Date(),
    });
  } catch (error) {
    if (error.code !== 11000) {
      console.error("consumeOrderCoupon error:", error.message);
    }
  }
};

const createRazorpayOrder = ({ amount, currency, receipt, notes }) =>
  new Promise((resolve, reject) => {
    const payload = JSON.stringify({ amount, currency, receipt, notes });
    const auth = Buffer.from(
      `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`
    ).toString("base64");

    const request = https.request(
      {
        hostname: "api.razorpay.com",
        path: "/v1/orders",
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(payload),
          Authorization: `Basic ${auth}`,
        },
      },
      (response) => {
        let body = "";
        response.on("data", (chunk) => {
          body += chunk;
        });
        response.on("end", () => {
          let parsed;
          try {
            parsed = JSON.parse(body || "{}");
          } catch (err) {
            return reject(new Error("Invalid response from payment gateway"));
          }
          if (response.statusCode >= 200 && response.statusCode < 300) {
            resolve(parsed);
          } else {
            reject(
              new Error(
                parsed?.error?.description ||
                  "Failed to create payment order"
              )
            );
          }
        });
      }
    );

    request.on("error", reject);
    request.write(payload);
    request.end();
  });

const fetchRazorpayOrder = (orderId) =>
  new Promise((resolve, reject) => {
    const auth = Buffer.from(
      `${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`
    ).toString("base64");

    const request = https.request(
      {
        hostname: "api.razorpay.com",
        path: `/v1/orders/${encodeURIComponent(orderId)}`,
        method: "GET",
        headers: {
          Authorization: `Basic ${auth}`,
        },
      },
      (response) => {
        let body = "";
        response.on("data", (chunk) => {
          body += chunk;
        });
        response.on("end", () => {
          let parsed;
          try {
            parsed = JSON.parse(body || "{}");
          } catch (err) {
            return reject(new Error("Invalid response from payment gateway"));
          }
          if (response.statusCode >= 200 && response.statusCode < 300) {
            resolve(parsed);
          } else {
            reject(
              new Error(
                parsed?.error?.description || "Failed to fetch payment order"
              )
            );
          }
        });
      }
    );

    request.on("error", reject);
    request.end();
  });

// GET /api/subscription/plans — public (used by the search gate)
exports.getPlans = async (req, res) => {
  try {
    const map = await getPlanMap();
    const plans = PLAN_DEFS.map((def) => buildPlan(def, map[def.key]));

    res.status(200).json({
      success: true,
      data: {
        plans,
        keyId: process.env.RAZORPAY_KEY_ID || null,
      },
    });
  } catch (error) {
    console.error("getPlans error:", error);
    res.status(500).json({
      success: false,
      message: "Server error fetching subscription plans",
    });
  }
};

// GET /api/subscription/status — logged-in user
exports.getStatus = async (req, res) => {
  try {
    const user = await User.findById(req.user.userId).select(
      "subscription trialEligible trialStartedAt trialEndsAt"
    );
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    // First authenticated use starts the one-day free trial.
    await ensureTrialStarted(user);

    const subscriptionActive = isSubscriptionActive(user.subscription);
    const trialActive = isTrialActive(user);

    res.status(200).json({
      success: true,
      data: {
        active: subscriptionActive || trialActive,
        subscriptionActive,
        trialActive,
        trialEligible: user.trialEligible,
        trialStartedAt: user.trialStartedAt || null,
        trialEndsAt: user.trialEndsAt || null,
        subscription: user.subscription || null,
      },
    });
  } catch (error) {
    console.error("getStatus error:", error);
    res.status(500).json({
      success: false,
      message: "Server error fetching subscription status",
    });
  }
};

// POST /api/subscription/create-order — logged-in user
exports.createOrder = async (req, res) => {
  try {
    const { planId, couponCode } = req.body;
    const def = PLAN_DEFS.find((d) => d.id === planId);
    if (!def) {
      return res.status(400).json({
        success: false,
        message: "Invalid subscription plan",
      });
    }

    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) {
      return res.status(500).json({
        success: false,
        message: "Payment gateway is not configured",
      });
    }

    const setting = await Settings.findOne({ key: def.key });
    const plan = buildPlan(def, setting?.value);
    if (!plan.price || plan.price <= 0) {
      return res.status(400).json({
        success: false,
        message: "This plan is not available for purchase",
      });
    }

    // Optional coupon: validated here and re-checked on verify/webhook. The
    // discount is baked into the Razorpay order amount so the gateway only
    // ever charges the final price.
    let finalPrice = plan.price;
    let appliedCoupon = null;
    if (couponCode) {
      const { coupon, message } = await resolveUserCoupon(
        couponCode,
        String(req.user.userId),
        req.user.role
      );
      if (!coupon) {
        return res.status(400).json({ success: false, message });
      }
      const discountAmount = Math.round(
        (plan.price * coupon.discountPercent) / 100
      );
      finalPrice = plan.price - discountAmount;
      appliedCoupon = {
        code: coupon.code,
        discountPercent: coupon.discountPercent,
        discountAmount,
      };
    }

    const order = await createRazorpayOrder({
      amount: Math.round(finalPrice * 100),
      currency: "INR",
      receipt: `sub_${String(req.user.userId).slice(-8)}_${Date.now()}`,
      notes: {
        planId: def.id,
        userId: String(req.user.userId),
        couponCode: appliedCoupon ? appliedCoupon.code : "",
        amount: String(Math.round(finalPrice * 100)),
      },
    });

    res.status(200).json({
      success: true,
      data: { order, plan, finalPrice, coupon: appliedCoupon },
    });
  } catch (error) {
    console.error("createOrder error:", error);
    res.status(500).json({
      success: false,
      message: error.message || "Failed to create payment order",
    });
  }
};

// POST /api/subscription/verify — logged-in user
exports.verifyPayment = async (req, res) => {
  try {
    const {
      planId,
      razorpay_order_id,
      razorpay_payment_id,
      razorpay_signature,
    } = req.body;

    if (
      !planId ||
      !razorpay_order_id ||
      !razorpay_payment_id ||
      !razorpay_signature
    ) {
      return res.status(400).json({
        success: false,
        message: "Missing payment verification details",
      });
    }

    const def = PLAN_DEFS.find((d) => d.id === planId);
    if (!def) {
      return res.status(400).json({
        success: false,
        message: "Invalid subscription plan",
      });
    }

    if (!process.env.RAZORPAY_KEY_SECRET) {
      return res.status(500).json({
        success: false,
        message: "Payment gateway is not configured",
      });
    }

    const expectedSignature = crypto
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET)
      .update(`${razorpay_order_id}|${razorpay_payment_id}`)
      .digest("hex");

    if (expectedSignature !== razorpay_signature) {
      return res.status(400).json({
        success: false,
        message: "Payment verification failed",
      });
    }

    const user = await User.findById(req.user.userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const setting = await Settings.findOne({ key: def.key });
    const plan = buildPlan(def, setting?.value);

    // Bind the paid order to this user and plan so a cheaper order cannot be
    // used to activate an expensive plan.
    let razorpayOrder;
    try {
      razorpayOrder = await fetchRazorpayOrder(razorpay_order_id);
    } catch (err) {
      return res.status(400).json({
        success: false,
        message: "Could not verify payment order",
      });
    }

    const notes = razorpayOrder?.notes || {};
    const expectedAmount = notes.amount
      ? Number(notes.amount)
      : Math.round(plan.price * 100);
    if (
      notes.planId !== def.id ||
      notes.userId !== String(req.user.userId) ||
      Number(razorpayOrder?.amount) !== expectedAmount
    ) {
      return res.status(400).json({
        success: false,
        message: "Payment order does not match this subscription plan",
      });
    }

    const { alreadyActivated, subscription } =
      await activateSubscriptionForOrder({
        user,
        def,
        plan,
        orderId: razorpay_order_id,
        paymentId: razorpay_payment_id,
        amount: expectedAmount / 100,
      });

    // Coupon usage is recorded only after the subscription is on the account.
    if (!alreadyActivated && notes.couponCode) {
      await consumeOrderCoupon(
        notes.couponCode,
        String(req.user.userId),
        user.role
      );
    }

    res.status(200).json({
      success: true,
      message: alreadyActivated
        ? "Subscription already activated"
        : "Subscription activated successfully",
      data: {
        active: true,
        subscription,
      },
    });
  } catch (error) {
    console.error("verifyPayment error:", error);
    res.status(500).json({
      success: false,
      message: "Server error verifying payment",
    });
  }
};

// POST /api/subscription/webhook — Razorpay server-to-server callback.
// Covers the case where the user pays but closes the tab before the client
// /verify call runs. Signature is HMAC-SHA256 of the raw body with the
// webhook secret (falls back to the key secret when no separate secret is
// configured). Activation is idempotent with /verify via the orderId filter.
exports.webhook = async (req, res) => {
  try {
    const secret =
      process.env.RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_KEY_SECRET;
    if (!secret) {
      return res
        .status(500)
        .json({ success: false, message: "Webhook secret not configured" });
    }

    const signature = req.headers["x-razorpay-signature"];
    const rawBody = Buffer.isBuffer(req.body)
      ? req.body
      : Buffer.from(typeof req.body === "string" ? req.body : "", "utf8");
    const expected = crypto
      .createHmac("sha256", secret)
      .update(rawBody)
      .digest("hex");
    if (!signature || !safeEqual(expected, signature)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid webhook signature" });
    }

    let event;
    try {
      event = JSON.parse(rawBody.toString("utf8"));
    } catch (err) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid webhook payload" });
    }

    const eventType = event?.event;
    if (
      eventType !== "payment.captured" &&
      eventType !== "order.paid"
    ) {
      return res
        .status(200)
        .json({ success: true, message: "Event ignored" });
    }

    const orderId =
      eventType === "payment.captured"
        ? event?.payload?.payment?.entity?.order_id ||
          event?.payload?.order?.entity?.id
        : event?.payload?.order?.entity?.id;
    const paymentId = event?.payload?.payment?.entity?.id || null;
    if (!orderId) {
      return res
        .status(200)
        .json({ success: true, message: "No order id in event" });
    }

    // Trust only our own Razorpay order notes — re-fetch the order instead
    // of reading plan/user from the event payload.
    let razorpayOrder;
    try {
      razorpayOrder = await fetchRazorpayOrder(orderId);
    } catch (err) {
      return res
        .status(500)
        .json({ success: false, message: "Could not fetch payment order" });
    }

    const notes = razorpayOrder?.notes || {};
    const planId = notes.planId;
    const userId = notes.userId;
    if (!planId || !userId) {
      return res
        .status(200)
        .json({ success: true, message: "Not a subscription order" });
    }

    const def = PLAN_DEFS.find((d) => d.id === planId);
    if (!def) {
      return res
        .status(200)
        .json({ success: true, message: "Unknown plan, ignored" });
    }

    const user = await User.findById(userId);
    if (!user) {
      return res
        .status(200)
        .json({ success: true, message: "User not found, ignored" });
    }

    const setting = await Settings.findOne({ key: def.key });
    const plan = buildPlan(def, setting?.value);
    const expectedAmount = notes.amount
      ? Number(notes.amount)
      : Math.round(plan.price * 100);
    if (Number(razorpayOrder?.amount) !== expectedAmount) {
      return res.status(200).json({
        success: true,
        message: "Amount mismatch, ignored",
      });
    }

    const { alreadyActivated, subscription } =
      await activateSubscriptionForOrder({
        user,
        def,
        plan,
        orderId,
        paymentId,
        amount: expectedAmount / 100,
      });

    if (!alreadyActivated && notes.couponCode) {
      await consumeOrderCoupon(notes.couponCode, userId, user.role);
    }

    return res.status(200).json({
      success: true,
      message: alreadyActivated
        ? "Already processed"
        : "Subscription activated",
      data: { subscription },
    });
  } catch (error) {
    console.error("subscription webhook error:", error);
    return res
      .status(500)
      .json({ success: false, message: "Webhook processing failed" });
  }
};

exports.isSubscriptionActive = isSubscriptionActive;
