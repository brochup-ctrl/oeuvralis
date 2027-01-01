import { NextResponse } from "next/server";

export async function GET() {
  const geminiKey = (process.env.GEMINI_API_KEY || "").trim();
  const stripeKey = (process.env.STRIPE_SECRET_KEY || "").trim();
  const geminiConfigured = Boolean(geminiKey && geminiKey !== "votre_cle_ici");
  const stripeConfigured = Boolean(stripeKey && stripeKey.startsWith("sk_"));

  return NextResponse.json({
    status: "ok",
    environment: "production",
    service: "Oeuvralis API",
    watermark: process.env.WATERMARK_TEXT || "SIMULATION",
    gemini_model: process.env.GEMINI_MODEL || "gemini-helium",
    gemini_configured: geminiConfigured,
    stripe_configured: stripeConfigured,
    firestore_database: "oeuvralis-db",
    loi25_compliance: "active",
  });
}
