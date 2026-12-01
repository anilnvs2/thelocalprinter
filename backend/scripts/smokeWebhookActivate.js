/* Full webhook activation + idempotency + coupon consume test.
   Run: node scripts/smokeWebhookActivate.js */
require("dotenv").config();
const http = require("http");
const crypto = require("crypto");
const jwt = require("jsonwebtoken");

const run = async () => {
  await require("../src/config/db")();
  const User = require("../src/models/User");
  const Coupon = require("../src/models/Coupon");
  const { generatePublicId } = require("../src/utils/publicId");
  const app = require("../src/app");

  await User.deleteMany({ email: { $regex: /^smoke-wh-.*@test\.local$/ } });
  const user = await User.create({
    fullName: "Smoke Webhook",
    email: `smoke-wh-${Date.now()}@test.local`,
    password: "xxxxxxxxxx",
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

  const call = async (name, path, method = "GET", body = null, headers = {}) => {
    try {
      const res = await fetch(base + path, {
        method,
        headers: { ...auth, ...headers },
        body: body == null ? null : typeof body === "string" ? body : JSON.stringify(body),
        signal: AbortSignal.timeout(20000),
      });
      const t = await res.text();
      console.log(`[${res.status}] ${name} :: ${t.slice(0, 400)}`);
      let parsed = null;
      try { parsed = JSON.parse(t); } catch {}
      return { status: res.status, body: parsed, text: t };
    } catch (e) {
      console.log(`[ERR] ${name} :: ${e.message}`);
      return { status: 0, body: null };
    }
  };

  // 1. create order with coupon
  const orderRes = await call("create-order 1_month +SMOKE10", "/api/subscription/create-order", "POST", { planId: "1_month", couponCode: "SMOKE10" });
  const orderId = orderRes.body?.data?.order?.id;
  if (!orderId) throw new Error("no order id");
  console.log("orderId:", orderId, "amount:", orderRes.body.data.order.amount);

  // 2. webhook payment.captured with valid signature (raw body)
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_KEY_SECRET;
  const payload = JSON.stringify({
    event: "payment.captured",
    payload: { payment: { entity: { id: "pay_smoke_test_123", order_id: orderId } } },
  });
  const sig = crypto.createHmac("sha256", secret).update(payload).digest("hex");
  const wh1 = await call("webhook #1 activates", "/api/subscription/webhook", "POST", payload, {
    "Content-Type": "application/json",
    "x-razorpay-signature": sig,
    Authorization: "",
  });

  // 3. status should now be active
  await call("status after webhook", "/api/subscription/status");

  // 4. webhook again -> idempotent
  const wh2 = await call("webhook #2 idempotent", "/api/subscription/webhook", "POST", payload, {
    "Content-Type": "application/json",
    "x-razorpay-signature": sig,
    Authorization: "",
  });

  // 5. coupon should be consumed now
  await call("coupon after activation", "/api/coupons/validate", "POST", { code: "SMOKE10" });

  // 6. user subscription record
  const u = await User.findById(user._id).lean();
  console.log("USER SUB:", JSON.stringify(u.subscription, null, 2));

  // assertions
  const ok =
    wh1.status === 200 &&
    wh1.body?.message === "Subscription activated" &&
    wh2.status === 200 &&
    wh2.body?.message === "Already processed" &&
    u.subscription?.orderId === orderId &&
    u.subscription?.active !== false;
  console.log(ok ? "ALL WEBHOOK ASSERTIONS PASSED" : "WEBHOOK ASSERTIONS FAILED");

  await User.deleteOne({ _id: user._id });
  console.log("cleaned temp user");
  server.close();
  setTimeout(() => process.exit(ok ? 0 : 1), 300);
};

run().catch((e) => {
  console.error("FATAL", e);
  process.exit(1);
});
