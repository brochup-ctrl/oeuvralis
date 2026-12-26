import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { ESCROW_STAGES, getArtworksStore, getEscrowStore } from "@/lib/serverStore";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    if (!body.loi25_consent) {
      return NextResponse.json(
        { detail: "Le consentement explicite Loi 25 est requis avant de créer un dossier d'entiercement." },
        { status: 400 }
      );
    }

    const artwork = getArtworksStore().find((a) => a.id === body.artwork_id);
    if (!artwork) {
      return NextResponse.json({ detail: "Œuvre introuvable dans le catalogue." }, { status: 404 });
    }
    if (artwork.status === "pending_review") {
      return NextResponse.json(
        { detail: "Cette œuvre est en attente de contre-expertise humaine (pending_review) et ne peut pas encore être acquise." },
        { status: 409 }
      );
    }

    const amount = Number(artwork.prix_cad);
    const feeRate = Number(process.env.ESCROW_FEE_RATE || 0.1);
    const platformFee = Math.round(amount * feeRate * 100) / 100;
    const sellerPayout = Math.round((amount - platformFee) * 100) / 100;
    const intentId = `pi_test_oeu_${crypto.randomBytes(5).toString("hex")}`;
    const nowIso = new Date().toISOString();

    const record = {
      intent_id: intentId,
      provider: "Stripe Connect (Mode Test — Entiercement Canada)",
      artwork_id: artwork.id,
      artwork_title: artwork.titre,
      artist: artwork.artiste,
      buyer_name: String(body.buyer_name || ""),
      buyer_email: String(body.buyer_email || ""),
      shipping_city: String(body.shipping_city || "Montréal, QC"),
      amount_cad: amount,
      platform_fee_cad: platformFee,
      seller_payout_cad: sellerPayout,
      status: ESCROW_STAGES[0],
      stage_index: 0,
      stages: [...ESCROW_STAGES],
      created_at: nowIso,
      updated_at: nowIso,
    };

    getEscrowStore().set(intentId, record);
    return NextResponse.json(record);
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Erreur entiercement" },
      { status: 400 }
    );
  }
}
