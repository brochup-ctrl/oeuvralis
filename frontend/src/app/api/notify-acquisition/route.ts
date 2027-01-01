import { NextRequest, NextResponse } from "next/server";
import { ADMIN_EMAIL, PORTAL_BASE_URL, sendAdminEmail } from "@/lib/mailer";

function esc(val: unknown): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const {
      orderId,
      artworkId,
      artworkTitle,
      artist,
      amountCad,
      dimensions,
      buyerName,
      buyerEmail,
      buyerPhone,
      shippingCity,
      message,
    } = body;

    if (!buyerName || !buyerEmail || !artworkTitle) {
      return NextResponse.json(
        { detail: "Nom, courriel et œuvre requis." },
        { status: 400 }
      );
    }

    const subject = `[Oeuvralis] Demande d'acquisition : ${artist || "Artiste"} — ${artworkTitle} (${amountCad || 0} $ CA)`;

    const text = [
      "Nouvelle demande d'acquisition / réservation sur Oeuvralis.",
      "",
      `Œuvre : ${artworkTitle} — ${artist || "-"}`,
      `ID Œuvre : ${artworkId || "-"}`,
      `Dimensions : ${dimensions || "-"}`,
      `Prix affiché : ${amountCad || 0} $ CA`,
      orderId ? `Référence Firestore : ${orderId}` : "",
      "",
      "--- COORDONNÉES DE L'ACHETEUR ---",
      `Nom : ${buyerName}`,
      `Courriel : ${buyerEmail}`,
      `Téléphone : ${buyerPhone || "Non précisé"}`,
      `Ville / Livraison : ${shippingCity || "Non précisé"}`,
      `Message : ${message || "Aucun message additionnel"}`,
      "",
      "Répondez directement à ce courriel pour convenir du paiement (virement Interac / virement bancaire) et de la livraison assurée.",
      PORTAL_BASE_URL,
    ]
      .filter(Boolean)
      .join("\n");

    const html = `
      <div style="font-family: Georgia, serif; color: #121316; max-width: 620px; margin: 0 auto; padding: 24px; border: 1px solid #e5e1d8; background: #faf8f4;">
        <p style="font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase; color: #9a7438; margin: 0;">OEUVRALIS · DEMANDE D'ACQUISITION</p>
        <h2 style="margin: 8px 0 16px; font-weight: 600;">Un acheteur souhaite réserver une œuvre</h2>
        <table style="width: 100%; border-collapse: collapse; font-family: sans-serif; font-size: 13px; margin: 16px 0;">
          <tr><td style="padding: 6px 0; color: #706d66;">Œuvre</td><td style="padding: 6px 0; font-weight: 600;">${esc(artworkTitle)} — ${esc(artist || "-")}</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Prix affiché</td><td style="padding: 6px 0; font-weight: 600; color: #9a7438;">${esc(amountCad || 0)} $ CA</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Dimensions</td><td style="padding: 6px 0;">${esc(dimensions || "-")}</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Acheteur</td><td style="padding: 6px 0; font-weight: 600;">${esc(buyerName)}</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Courriel</td><td style="padding: 6px 0;"><a href="mailto:${esc(buyerEmail)}">${esc(buyerEmail)}</a></td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Téléphone</td><td style="padding: 6px 0;">${esc(buyerPhone || "Non précisé")}</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Ville / Livraison</td><td style="padding: 6px 0;">${esc(shippingCity || "Non précisé")}</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Message</td><td style="padding: 6px 0;">${esc(message || "—")}</td></tr>
        </table>
        <p style="font-family: sans-serif; font-size: 13px; color: #4a4843;">
          Cliquez sur <strong>Répondre</strong> pour contacter directement l'acheteur et finaliser la réservation (virement Interac ou virement bancaire).
        </p>
      </div>
    `;

    const result = await sendAdminEmail({
      subject,
      text,
      html,
      replyTo: String(buyerEmail).trim(),
    });

    console.info(
      JSON.stringify({
        event: "OEUVRALIS_ACQUISITION_INQUIRY",
        sent: result.sent,
        provider: result.provider || "log_only",
        to: ADMIN_EMAIL,
        artworkId,
        artworkTitle,
        amountCad,
        buyerName,
        buyerEmail,
        shippingCity,
      })
    );

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Erreur notification acquisition" },
      { status: 500 }
    );
  }
}
