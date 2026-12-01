const express = require("express");
const {
  authenticateUser,
  authorizeRole,
} = require("../middlewares/auth");
const {
  getPlans,
  getStatus,
  createOrder,
  verifyPayment,
  webhook,
} = require("../controllers/subscriptionController");

const router = express.Router();

router.get("/plans", getPlans);
router.get("/status", authenticateUser, getStatus);

router.post(
  "/create-order",
  authenticateUser,
  authorizeRole("USER", "VENDOR", "POSTER_BOY"),
  createOrder
);
router.post(
  "/verify",
  authenticateUser,
  authorizeRole("USER", "VENDOR", "POSTER_BOY"),
  verifyPayment
);

// Razorpay calls this — signature-verified, no JWT. Body must stay raw, so
// app.js mounts express.raw for this path before the JSON parser.
router.post("/webhook", webhook);

module.exports = router;
