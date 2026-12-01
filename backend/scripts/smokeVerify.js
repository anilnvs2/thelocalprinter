/* Verify endpoint negative-path tests. Run: node scripts/smokeVerify.js */
require("dotenv").config();
const http = require("http");
const jwt = require("jsonwebtoken");

const run = async () => {
  await require("../src/config/db")();
  const User = require("../src/models/User");
  const { generatePublicId } = require("../src/utils/publicId");
  const app = require("../src/app");

  await User.deleteMany({ email: { $regex: /^smoke-sub-.*@test\.local$/ } });
  const user = await User.create({
    fullName: "Smoke V",
    email: `smoke-sub-v${Date.now()}@test.local`,
    password: "xxxxxxxxxx",
    role: "USER",
    approvalStatus: "approved",
    isActive: true,
    publicId: await generatePublicId("USER"),
  });
  const token = jwt.sign({ userId: user._id, role: user.role }, process.env.JWT_SECRET, { expiresIn: "1h" });

  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;

  const call = async (name, path, method = "GET", body = null) => {
    try {
      const res = await fetch(base + path, {
        method,
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: body ? JSON.stringify(body) : null,
        signal: AbortSignal.timeout(20000),
      });
      const t = await res.text();
      console.log(`[${res.status}] ${name} :: ${t.slice(0, 350)}`);
      return res.status;
    } catch (e) {
      console.log(`[ERR] ${name} :: ${e.message}`);
      return 0;
    }
  };

  await call("verify missing fields", "/api/subscription/verify", "POST", {});
  await call("verify bad signature", "/api/subscription/verify", "POST", {
    planId: "1_month",
    razorpay_order_id: "order_invalid",
    razorpay_payment_id: "pay_invalid",
    razorpay_signature: "deadbeef",
  });
  await call("verify valid-looking sig but unknown order", "/api/subscription/verify", "POST", {
    planId: "1_month",
    razorpay_order_id: "order_U6K7M4npHvr2py",
    razorpay_payment_id: "pay_test",
    razorpay_signature: require("crypto")
      .createHmac("sha256", process.env.RAZORPAY_KEY_SECRET || "")
      .update("order_U6K7M4npHvr2py|pay_test")
      .digest("hex"),
  });

  await User.deleteOne({ _id: user._id });
  console.log("cleaned");
  server.close();
  setTimeout(() => process.exit(0), 300);
};

run().catch((e) => {
  console.error("FATAL", e);
  process.exit(1);
});
