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
      offerCad,
      dimensions,
      buyerName,
      buyerEmail,
      buyerPhone,
      shippingCity,
      message,
      transferConsent,
    } = body;

    if (!buyerName || !buyerEmail || !artworkTitle) {
      return NextResponse.json(
        { detail: "Nom, courriel et œuvre requis." },
        { status: 400 }
      );
    }

    const offeredAmount = Number(offerCad) > 0 ? Number(offerCad) : Number(amountCad || 0);
    const subject = `[Oeuvralis] Offre d'achat : ${artist || "Artiste"} — ${artworkTitle} (Offre ${offeredAmount} $ CA)`;

    const text = [
      "Nouvelle offre d'achat / demande de mise en relation sur Oeuvralis.",
      "",
      `Œuvre : ${artworkTitle} — ${artist || "-"}`,
      `ID Œuvre : ${artworkId || "-"}`,
      `Dimensions : ${dimensions || "-"}`,
      `Prix affiché : ${amountCad || 0} $ CA`,
      `Offre proposée par l'acheteur : ${offeredAmount} $ CA`,
      orderId ? `Référence Firestore : ${orderId}` : "",
      `Autorisation transfert coordonnées au vendeur (Loi 25) : ${transferConsent ? "OUI — Autorisé par l'acheteur" : "Confirmé"}`,
      "",
      "--- COORDONNÉES DE L'ACHETEUR ---",
      `Nom : ${buyerName}`,
      `Courriel : ${buyerEmail}`,
      `Téléphone : ${buyerPhone || "Non précisé"}`,
      `Ville : ${shippingCity || "Non précisée"}`,
      `Message : ${message || "Aucun message additionnel"}`,
      "",
      "Ouvrez votre onglet Admin → Fiche Vendeur pour transférer en 1 clic ces coordonnées au vendeur afin qu'il contacte l'acheteur :",
      PORTAL_BASE_URL,
    ]
      .filter(Boolean)
      .join("\n");

    const html = `
      <div style="font-family: Georgia, serif; color: #121316; max-width: 620px; margin: 0 auto; padding: 24px; border: 1px solid #e5e1d8; background: #faf8f4;">
        <p style="font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase; color: #9a7438; margin: 0;">OEUVRALIS · OFFRE D'ACHAT &amp; MISE EN RELATION</p>
        <h2 style="margin: 8px 0 16px; font-weight: 600;">Nouvelle offre d'achat autorisée pour transfert au vendeur</h2>
        <table style="width: 100%; border-collapse: collapse; font-family: sans-serif; font-size: 13px; margin: 16px 0;">
          <tr><td style="padding: 6px 0; color: #706d66;">Œuvre</td><td style="padding: 6px 0; font-weight: 600;">${esc(artworkTitle)} — ${esc(artist || "-")}</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Prix affiché</td><td style="padding: 6px 0;">${esc(amountCad || 0)} $ CA</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Offre acheteur</td><td style="padding: 6px 0; font-weight: 600; color: #9a7438;">${esc(offeredAmount)} $ CA</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Acheteur</td><td style="padding: 6px 0; font-weight: 600;">${esc(buyerName)}</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Courriel</td><td style="padding: 6px 0;"><a href="mailto:${esc(buyerEmail)}">${esc(buyerEmail)}</a></td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Téléphone</td><td style="padding: 6px 0; font-weight: 600;">${esc(buyerPhone || "Non précisé")}</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Ville</td><td style="padding: 6px 0;">${esc(shippingCity || "Non précisée")}</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Message</td><td style="padding: 6px 0;">${esc(message || "—")}</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Consentement Loi 25</td><td style="padding: 6px 0; color: #15803d; font-weight: 600;">Autorisation de transfert au vendeur confirmée</td></tr>
        </table>
        <p style="margin-top: 20px;">
          <a href="${PORTAL_BASE_URL}" style="display: inline-block; background: #121316; color: #ffffff; padding: 12px 20px; text-decoration: none; font-family: sans-serif; font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase;">
            Transférer au vendeur depuis Admin
          </a>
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
        event: "OEUVRALIS_BUYER_OFFER_SUBMITTED",
        sent: result.sent,
        provider: result.provider || "log_only",
        to: ADMIN_EMAIL,
        artworkId,
        artworkTitle,
        askingPriceCad: amountCad,
        offerCad: offeredAmount,
        buyerName,
        buyerEmail,
        buyerPhone,
        shippingCity,
      })
    );

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Erreur notification offre d'achat" },
      { status: 500 }
    );
  }
}
