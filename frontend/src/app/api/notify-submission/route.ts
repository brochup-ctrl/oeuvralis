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
      artworkId,
      artiste,
      titre,
      categorie,
      medium,
      dimensions,
      prixCad,
      regionQc,
      provenance,
      sellerEmail,
      sellerName,
      sellerPhone,
      sellerNotes,
      imageUrl,
      versoImageUrl,
      signatureImageUrl,
    } = body;

    const subject = `[Oeuvralis] Nouvelle œuvre à valider : ${artiste || "Artiste"} — ${titre || "Sans titre"} (${prixCad || 0} $ CA)`;
    const fullImageUrl = imageUrl ? `${PORTAL_BASE_URL}${imageUrl}` : "Aucune photo téléversée";
    const fullVersoUrl = versoImageUrl ? `${PORTAL_BASE_URL}${versoImageUrl}` : "";
    const fullSigUrl = signatureImageUrl ? `${PORTAL_BASE_URL}${signatureImageUrl}` : "";

    const text = [
      "Nouvelle soumission d'œuvre sur Oeuvralis (statut : pending_review — en attente de votre validation).",
      "",
      `ID Firestore : ${artworkId || "-"}`,
      `Vendeur : ${sellerName || "Non précisé"} (${sellerEmail || "Non précisé"})`,
      `Téléphone vendeur : ${sellerPhone || "Non précisé"}`,
      sellerNotes ? `Notes / disponibilités vendeur : ${sellerNotes}` : "",
      `Catégorie : ${categorie || "-"}`,
      `Artiste : ${artiste || "-"}`,
      `Titre : ${titre || "-"}`,
      `Médium / Matériaux : ${medium || "-"}`,
      `Dimensions : ${dimensions || "-"}`,
      `Prix demandé : ${prixCad || 0} $ CA`,
      `Région : ${regionQc || "-"}`,
      `Provenance : ${provenance || "-"}`,
      `Photo principale (recto) : ${fullImageUrl}`,
      fullVersoUrl ? `Photo verso / étiquette : ${fullVersoUrl}` : "",
      fullSigUrl ? `Photo gros plan signature : ${fullSigUrl}` : "",
      "",
      "Prochaines étapes :",
      "1. Répondez à ce courriel pour échanger avec le vendeur, confirmer l'authentification et envoyer les instructions de virement Interac.",
      "2. Ouvrez votre onglet Admin pour optimiser les photos (Nano Banana 3), rechercher la cote et approuver la publication :",
      PORTAL_BASE_URL,
    ]
      .filter(Boolean)
      .join("\n");

    const html = `
      <div style="font-family: Georgia, serif; color: #121316; max-width: 620px; margin: 0 auto; padding: 24px; border: 1px solid #e5e1d8; background: #faf8f4;">
        <p style="font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase; color: #9a7438; margin: 0;">OEUVRALIS · VALIDATION REQUISE</p>
        <h2 style="margin: 8px 0 16px; font-weight: 600;">Nouvelle œuvre soumise à la revente</h2>
        <p style="font-family: sans-serif; font-size: 14px; color: #4a4843;">
          Cette œuvre est enregistrée en statut <strong>pending_review</strong> et reste masquée du catalogue jusqu'à votre approbation et la réception du virement Interac.
        </p>
        <table style="width: 100%; border-collapse: collapse; font-family: sans-serif; font-size: 13px; margin: 16px 0;">
          <tr><td style="padding: 6px 0; color: #706d66;">Vendeur</td><td style="padding: 6px 0; font-weight: 600;">${esc(sellerName || "-")} (${esc(sellerEmail || "-")})</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Téléphone</td><td style="padding: 6px 0; font-weight: 600;">${esc(sellerPhone || "Non précisé")}</td></tr>
          ${sellerNotes ? `<tr><td style="padding: 6px 0; color: #706d66;">Notes vendeur</td><td style="padding: 6px 0;">${esc(sellerNotes)}</td></tr>` : ""}
          <tr><td style="padding: 6px 0; color: #706d66;">Artiste</td><td style="padding: 6px 0; font-weight: 600;">${esc(artiste || "-")}</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Titre</td><td style="padding: 6px 0;">${esc(titre || "-")}</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Catégorie / Médium</td><td style="padding: 6px 0;">${esc(categorie || "-")} — ${esc(medium || "-")}</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Dimensions</td><td style="padding: 6px 0;">${esc(dimensions || "-")}</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Prix demandé</td><td style="padding: 6px 0; font-weight: 600; color: #9a7438;">${esc(prixCad || 0)} $ CA</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Provenance</td><td style="padding: 6px 0;">${esc(provenance || "-")}</td></tr>
        </table>
        <p style="margin-top: 20px;">
          <a href="${PORTAL_BASE_URL}" style="display: inline-block; background: #121316; color: #ffffff; padding: 12px 20px; text-decoration: none; font-family: sans-serif; font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase;">
            Ouvrir le Studio Admin Oeuvralis
          </a>
        </p>
      </div>
    `;

    const result = await sendAdminEmail({
      subject,
      text,
      html,
      replyTo: sellerEmail ? String(sellerEmail).trim() : undefined,
    });

    console.info(
      JSON.stringify({
        event: "OEUVRALIS_SUBMISSION_PENDING_REVIEW",
        sent: result.sent,
        provider: result.provider || "log_only",
        to: ADMIN_EMAIL,
        artworkId,
        artiste,
        titre,
        prixCad,
        sellerEmail,
      })
    );

    return NextResponse.json({
      ...result,
      queuedInAdminPanel: true,
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Erreur notification" },
      { status: 500 }
    );
  }
}
