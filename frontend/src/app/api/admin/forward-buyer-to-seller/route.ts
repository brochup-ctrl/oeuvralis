import { NextRequest, NextResponse } from "next/server";
import { verifyAdminRequest } from "@/lib/adminAuth";
import { ADMIN_EMAIL, PORTAL_BASE_URL, sendCustomEmail } from "@/lib/mailer";

function esc(val: unknown): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export async function POST(req: NextRequest) {
  const authCheck = await verifyAdminRequest(req);
  if (!authCheck.ok) {
    return NextResponse.json({ detail: authCheck.detail }, { status: authCheck.status });
  }

  try {
    const body = await req.json();
    const {
      sellerEmail,
      sellerName,
      artworkTitle,
      artist,
      askingPriceCad,
      offerCad,
      buyerName,
      buyerEmail,
      buyerPhone,
      shippingCity,
      message,
    } = body;

    if (!sellerEmail || !buyerName || !buyerEmail || !artworkTitle) {
      return NextResponse.json(
        { detail: "Courriel vendeur, œuvre et coordonnées acheteur requis." },
        { status: 400 }
      );
    }

    const subject = `[Oeuvralis] Offre d'achat reçue pour « ${artworkTitle} » (${offerCad || askingPriceCad || 0} $ CA)`;

    const text = [
      `Bonjour ${sellerName || ""},`,
      "",
      `Bonne nouvelle ! Un acheteur intéressé par votre œuvre publiée sur Oeuvralis vous soumet une offre d'achat et a autorisé la transmission de ses coordonnées afin que vous puissiez communiquer directement avec lui pour finaliser la transaction.`,
      "",
      `--- ŒUVRE ---`,
      `Œuvre : ${artworkTitle} — ${artist || "-"}`,
      `Prix affiché : ${askingPriceCad || 0} $ CA`,
      `Offre de l'acheteur : ${offerCad || askingPriceCad || 0} $ CA`,
      "",
      `--- COORDONNÉES DE L'ACHETEUR (AUTORISÉES LOI 25) ---`,
      `Nom : ${buyerName}`,
      `Courriel : ${buyerEmail}`,
      `Téléphone : ${buyerPhone || "Non précisé"}`,
      `Ville : ${shippingCity || "Non précisée"}`,
      `Message : ${message || "Aucun message additionnel"}`,
      "",
      "Vous pouvez répondre directement à ce courriel pour joindre l'acheteur et convenir ensemble du paiement et de la remise de l'œuvre.",
      "Merci de nous informer dès que l'œuvre est vendue afin que nous puissions afficher la mention « Vendue » sur Oeuvralis.",
      "",
      `Oeuvralis · ${PORTAL_BASE_URL}`,
    ].join("\n");

    const html = `
      <div style="font-family: Georgia, serif; color: #121316; max-width: 620px; margin: 0 auto; padding: 24px; border: 1px solid #e5e1d8; background: #faf8f4;">
        <p style="font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase; color: #9a7438; margin: 0;">OEUVRALIS · MISE EN RELATION VENDEUR / ACHETEUR</p>
        <h2 style="margin: 8px 0 16px; font-weight: 600;">Un acheteur souhaite acquérir votre œuvre</h2>
        <p style="font-family: sans-serif; font-size: 14px; color: #4a4843;">
          Bonjour ${esc(sellerName || "")},<br/>
          L'acheteur ci-dessous a complété une offre d'achat sur Oeuvralis et a explicitement autorisé le transfert de ses coordonnées afin que vous puissiez le contacter directement pour finaliser la vente.
        </p>
        <table style="width: 100%; border-collapse: collapse; font-family: sans-serif; font-size: 13px; margin: 16px 0;">
          <tr><td style="padding: 6px 0; color: #706d66;">Œuvre</td><td style="padding: 6px 0; font-weight: 600;">${esc(artworkTitle)} — ${esc(artist || "-")}</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Prix affiché</td><td style="padding: 6px 0;">${esc(askingPriceCad || 0)} $ CA</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Offre proposée</td><td style="padding: 6px 0; font-weight: 600; color: #9a7438;">${esc(offerCad || askingPriceCad || 0)} $ CA</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Acheteur</td><td style="padding: 6px 0; font-weight: 600;">${esc(buyerName)}</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Courriel acheteur</td><td style="padding: 6px 0;"><a href="mailto:${esc(buyerEmail)}">${esc(buyerEmail)}</a></td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Téléphone</td><td style="padding: 6px 0; font-weight: 600;">${esc(buyerPhone || "Non précisé")}</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Ville</td><td style="padding: 6px 0;">${esc(shippingCity || "Non précisée")}</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Message</td><td style="padding: 6px 0;">${esc(message || "—")}</td></tr>
        </table>
        <p style="font-family: sans-serif; font-size: 13px; color: #4a4843;">
          Cliquez sur <strong>Répondre</strong> pour écrire directement à l'acheteur et convenir des modalités de paiement et de livraison.
        </p>
      </div>
    `;

    const result = await sendCustomEmail({
      to: String(sellerEmail).trim(),
      cc: ADMIN_EMAIL,
      replyTo: String(buyerEmail).trim(),
      subject,
      text,
      html,
    });

    console.info(
      JSON.stringify({
        event: "OEUVRALIS_BUYER_FORWARDED_TO_SELLER",
        sent: result.sent,
        sellerEmail,
        buyerEmail,
        artworkTitle,
        offerCad,
      })
    );

    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Erreur transfert au vendeur" },
      { status: 500 }
    );
  }
}
