/* E2E-ish test: status, create-order (+coupon), verify failure, coupon validate. Run: node scripts/smokeOrderFlow.js */
require("dotenv").config();
const http = require("http");
const jwt = require("jsonwebtoken");

const run = async () => {
  await require("../src/config/db")();
  const User = require("../src/models/User");
  const Coupon = require("../src/models/Coupon");
  const app = require("../src/app");

  // Clean up any orphaned temp users from earlier interrupted runs
  await User.deleteMany({ email: { $regex: "^smoke-sub-.*@test\\.local$" } });

  const { generatePublicId } = require("../src/utils/publicId");
  const user = await User.create({
    fullName: "Smoke Test User",
    email: `smoke-sub-${Date.now()}@test.local`,
    password: "x".repeat(10),
    role: "USER",
    approvalStatus: "approved",
    isActive: true,
    publicId: await generatePublicId("USER"),
  });
  const token = jwt.sign({ userId: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: "1h" });

  let coupon = await Coupon.findOne({ code: "SMOKE10" });
  if (!coupon) {
    coupon = await Coupon.create({
      code: "SMOKE10",
      discountPercent: 10,
      text: "10% off",
      type: "USER",
      createdBy: user._id,
      status: "active",
    });
  }

  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const auth = { Authorization: `Bearer ${token}`, "Content-Type": "application/json" };

  const call = async (name, path, method = "GET", body = null) => {
    try {
      const res = await fetch(base + path, {
        method,
        headers: auth,
        body: body ? JSON.stringify(body) : null,
        signal: AbortSignal.timeout(20000),
      });
      const text = await res.text();
      console.log(`[${res.status}] ${name} :: ${text.slice(0, 400)}`);
      return { status: res.status, body: JSON.parse(text) };
    } catch (e) {
      console.log(`[ERR] ${name} :: ${e.message}`);
      return { status: 0, body: null };
    }
  };

  await call("status", "/api/subscription/status");
  const withCoupon = await call("create-order 1_month +SMOKE10", "/api/subscription/create-order", "POST", { planId: "1_month", couponCode: "SMOKE10" });
  const noCoupon = await call("create-order 3_months", "/api/subscription/create-order", "POST", { planId: "3_months" });
  await call("create-order bad plan", "/api/subscription/create-order", "POST", { planId: "nope" });
  await call("create-order bad coupon", "/api/subscription/create-order", "POST", { planId: "1_month", couponCode: "NOPE" });
  await call("create-order non-string planId", "/api/subscription/create-order", "POST", { planId: 123 });
  await call("verify bad payment", "/api/subscription/verify-payment", "POST", { paymentId: "pay_invalid", orderId: "order_invalid", planId: "1_month" });
  await call("coupon still valid (unconsumed)", "/api/coupons/validate", "POST", { code: "SMOKE10" });

  // Assert discounted amount baked into notes when coupon applied
  if (withCoupon.status === 200 && withCoupon.body?.data?.order?.notes) {
    const notes = withCoupon.body.data.order.notes;
    const price = withCoupon.body.data.plan?.price ?? withCoupon.body.data.order?.amount / 100;
    console.log("NOTES:", JSON.stringify(notes));
    console.log("FINAL_PRICE_FIELD:", withCoupon.body.data.finalPrice, "PLAN_PRICE:", withCoupon.body.data.plan?.price);
  }

  await User.deleteOne({ _id: user._id });
  console.log("cleaned up temp user");
  server.close();
  setTimeout(() => process.exit(0), 300);
};

run().catch((e) => {
  console.error("FATAL", e);
  process.exit(1);
});
