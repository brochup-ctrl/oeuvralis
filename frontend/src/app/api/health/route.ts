import { NextResponse } from "next/server";

export async function GET() {
  const apiKey = (process.env.GEMINI_API_KEY || "").trim();
  const geminiConfigured = Boolean(apiKey && apiKey !== "votre_cle_ici");
  return NextResponse.json({
    status: "ok",
    service: "Oeuvralis API (Cloud Run)",
    watermark: process.env.WATERMARK_TEXT || "SIMULATION",
    gemini_model: process.env.GEMINI_MODEL || "gemini-helium",
    gemini_configured: geminiConfigured,
    loi25_compliance: "active",
    stripe_mode: process.env.STRIPE_MODE || "test",
  });
}
