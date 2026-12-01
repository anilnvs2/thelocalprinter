/* Smoke test for subscription/payment fixes. Run: node scripts/smokeSubscription.js */
require("dotenv").config();
const http = require("http");
const crypto = require("crypto");
const app = require("../src/app");

const check = async (base, name, path, method = "GET", body = null, headers = {}) => {
  try {
    const res = await fetch(base + path, {
      method,
      headers: { "Content-Type": "application/json", ...headers },
      body: body == null ? null : typeof body === "string" ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
    const text = await res.text();
    console.log(`[${res.status}] ${name} :: ${text.slice(0, 220)}`);
    return res.status;
  } catch (e) {
    console.log(`[ERR] ${name} :: ${e.message}`);
    return 0;
  }
};

const run = async () => {
  const server = http.createServer(app);
  await new Promise((r) => server.listen(0, r));
  const base = `http://127.0.0.1:${server.address().port}`;
  console.log("Test server on", base);

  await check(base, "health", "/api/health");
  await check(base, "plans (admin 3 cards)", "/api/subscription/plans");

  // Webhook: bad signature must be rejected with 400
  await check(base, "webhook bad signature", "/api/subscription/webhook", "POST",
    { event: "payment.captured" }, { "x-razorpay-signature": "deadbeef" });

  // Webhook: no signature -> 400
  await check(base, "webhook no signature", "/api/subscription/webhook", "POST",
    { event: "payment.captured" });

  // Webhook: valid signature, ignored event type -> 200
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET || process.env.RAZORPAY_KEY_SECRET || "test";
  const ignoredPayload = JSON.stringify({ event: "refund.processed", payload: {} });
  const ignoredSig = crypto.createHmac("sha256", secret).update(ignoredPayload).digest("hex");
  await check(base, "webhook valid sig, ignored event", "/api/subscription/webhook", "POST",
    ignoredPayload, { "x-razorpay-signature": ignoredSig });

  // Contact reveal paywall: no auth -> 401 LOGIN_REQUIRED
  await check(base, "contact reveal no auth -> 401", "/api/user/public/poster-boys/000000000000000000000000/contact", "POST", {});

  // Contact reveal with garbage token -> 401 (not 500)
  await check(base, "contact reveal bad token -> 401", "/api/user/public/poster-boys/000000000000000000000000/contact", "POST", {},
    { Authorization: "Bearer garbage.token.here" });

  // Keyword search without auth -> 401 LOGIN_REQUIRED (middleware wired)
  await check(base, "search no auth -> 401", "/api/user/public/businesses?search=print", "GET");

  // Legacy package endpoints still respond (used by nothing now, but not broken)
  await check(base, "user package no auth -> 401", "/api/user/package", "GET");

  server.close();
  // Allow any open handles (mongoose) to not block: force exit.
  setTimeout(() => process.exit(0), 500);
};

run().catch((e) => {
  console.error("FATAL", e);
  process.exit(1);
});
