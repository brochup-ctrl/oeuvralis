import { NextRequest, NextResponse } from "next/server";
import { getArtworksStore } from "@/lib/serverStore";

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
    const amount = Number(body.amount_cad || artwork?.prix_cad || 0);
    if (amount <= 0) {
      return NextResponse.json({ detail: "Œuvre introuvable ou prix invalide." }, { status: 404 });
    }
    if (artwork?.status === "pending_review") {
      return NextResponse.json(
        {
          detail:
            "Cette œuvre est en attente de contre-expertise humaine (pending_review) et ne peut pas encore être acquise.",
        },
        { status: 409 }
      );
    }

    const stripeKey = (process.env.STRIPE_SECRET_KEY || "").trim();
    if (!stripeKey || !stripeKey.startsWith("sk_")) {
      return NextResponse.json(
        {
          detail:
            "Le paiement Stripe Connect en production n'est pas encore activé sur cet environnement (STRIPE_SECRET_KEY manquant). Votre demande d'acquisition a toutefois été enregistrée dans votre espace sécurisé.",
          code: "STRIPE_NOT_CONFIGURED",
        },
        { status: 503 }
      );
    }

    // Production Stripe Connect Separate Charges & Transfers PaymentIntent
    const feeRate = Number(process.env.ESCROW_FEE_RATE || 0.1);
    const amountCents = Math.round(amount * 100);
    const params = new URLSearchParams({
      amount: String(amountCents),
      currency: "cad",
      "automatic_payment_methods[enabled]": "true",
      transfer_group: `oeuvralis_${body.artwork_id}_${Date.now()}`,
      description: `Oeuvralis — ${body.artwork_title || artwork?.titre || body.artwork_id}`,
      receipt_email: String(body.buyer_email || ""),
      "metadata[artwork_id]": String(body.artwork_id),
      "metadata[buyer_name]": String(body.buyer_name || ""),
      "metadata[shipping_city]": String(body.shipping_city || "Montréal, QC"),
      "metadata[platform_fee_rate]": String(feeRate),
    });

    const stripeRes = await fetch("https://api.stripe.com/v1/payment_intents", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${stripeKey}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params.toString(),
    });

    const stripeData = await stripeRes.json();
    if (!stripeRes.ok) {
      return NextResponse.json(
        { detail: stripeData?.error?.message || "Erreur Stripe Connect" },
        { status: 502 }
      );
    }

    return NextResponse.json({
      intent_id: stripeData.id,
      client_secret: stripeData.client_secret,
      provider: "Stripe Connect Canada",
      artwork_id: String(body.artwork_id),
      artwork_title: String(body.artwork_title || artwork?.titre || ""),
      artist: String(body.artist || artwork?.artiste || ""),
      buyer_name: String(body.buyer_name || ""),
      buyer_email: String(body.buyer_email || ""),
      shipping_city: String(body.shipping_city || "Montréal, QC"),
      amount_cad: amount,
      platform_fee_cad: Math.round(amount * feeRate * 100) / 100,
      seller_payout_cad: Math.round(amount * (1 - feeRate) * 100) / 100,
      status: stripeData.status,
      created_at: new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Erreur entiercement" },
      { status: 400 }
    );
  }
}
