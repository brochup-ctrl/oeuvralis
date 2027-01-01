import { NextRequest, NextResponse } from "next/server";
import nodemailer from "nodemailer";

const ADMIN_EMAIL = (process.env.B2B_ADMIN_EMAIL || "brochu.p@gmail.com").trim();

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
      imageUrl,
    } = body;

    const subject = `[Oeuvralis] Nouvelle œuvre à valider : ${artiste || "Artiste"} — ${titre || "Sans titre"} (${prixCad || 0} $ CA)`;
    const portalBase = process.env.PUBLIC_PORTAL_URL || "https://oeuvralis-quebec.cloud.run";
    const fullImageUrl = imageUrl ? `${portalBase}${imageUrl}` : "Aucune photo téléversée";

    const textBody = [
      "Nouvelle soumission d'œuvre sur Oeuvralis (statut : pending_review — en attente de votre validation).",
      "",
      `ID Firestore : ${artworkId || "-"}`,
      `Vendeur : ${sellerName || "Non précisé"} (${sellerEmail || "Non précisé"})`,
      `Catégorie : ${categorie || "-"}`,
      `Artiste : ${artiste || "-"}`,
      `Titre : ${titre || "-"}`,
      `Médium / Matériaux : ${medium || "-"}`,
      `Dimensions : ${dimensions || "-"}`,
      `Prix demandé : ${prixCad || 0} $ CA`,
      `Région : ${regionQc || "-"}`,
      `Provenance : ${provenance || "-"}`,
      `Photo (EXIF/GPS nettoyé) : ${fullImageUrl}`,
      "",
      `Ouvrez votre Espace B2B & Validation pour compléter l'analyse, collecter votre dû et approuver la publication :`,
      portalBase,
    ].join("\n");

    const htmlBody = `
      <div style="font-family: Georgia, serif; color: #121316; max-width: 620px; margin: 0 auto; padding: 24px; border: 1px solid #e5e1d8; background: #faf8f4;">
        <p style="font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase; color: #9a7438; margin: 0;">OEUVRALIS · VALIDATION REQUISE</p>
        <h2 style="margin: 8px 0 16px; font-weight: 600;">Nouvelle œuvre soumise à la revente</h2>
        <p style="font-family: sans-serif; font-size: 14px; color: #4a4843;">
          Cette œuvre est enregistrée en statut <strong>pending_review</strong> et n'est pas encore visible au catalogue public.
        </p>
        <table style="width: 100%; border-collapse: collapse; font-family: sans-serif; font-size: 13px; margin: 16px 0;">
          <tr><td style="padding: 6px 0; color: #706d66;">Vendeur</td><td style="padding: 6px 0; font-weight: 600;">${sellerName || "-"} (${sellerEmail || "-"})</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Artiste</td><td style="padding: 6px 0; font-weight: 600;">${artiste || "-"}</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Titre</td><td style="padding: 6px 0;">${titre || "-"}</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Catégorie / Médium</td><td style="padding: 6px 0;">${categorie || "-"} — ${medium || "-"}</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Dimensions</td><td style="padding: 6px 0;">${dimensions || "-"}</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Prix demandé</td><td style="padding: 6px 0; font-weight: 600; color: #9a7438;">${prixCad || 0} $ CA</td></tr>
          <tr><td style="padding: 6px 0; color: #706d66;">Provenance</td><td style="padding: 6px 0;">${provenance || "-"}</td></tr>
        </table>
        <p style="margin-top: 20px;">
          <a href="${portalBase}" style="display: inline-block; background: #121316; color: #ffffff; padding: 12px 20px; text-decoration: none; font-family: sans-serif; font-size: 12px; letter-spacing: 0.12em; text-transform: uppercase;">
            Ouvrir la file de validation Oeuvralis
          </a>
        </p>
      </div>
    `;

    // Option 1: Resend API (if RESEND_API_KEY is mounted via Secret Manager)
    const resendKey = (process.env.RESEND_API_KEY || "").trim();
    if (resendKey) {
      const fromAddr = process.env.EMAIL_FROM || "Oeuvralis <onboarding@resend.dev>";
      const r = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${resendKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: fromAddr,
          to: [ADMIN_EMAIL],
          reply_to: sellerEmail || undefined,
          subject,
          text: textBody,
          html: htmlBody,
        }),
      });
      if (r.ok) {
        return NextResponse.json({ sent: true, provider: "resend", to: ADMIN_EMAIL });
      }
    }

    // Option 2: SMTP / Gmail App Password (if SMTP_USER & SMTP_PASS are mounted)
    const smtpUser = (process.env.SMTP_USER || "").trim();
    const smtpPass = (process.env.SMTP_PASS || "").trim();
    if (smtpUser && smtpPass) {
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST || "smtp.gmail.com",
        port: Number(process.env.SMTP_PORT || 465),
        secure: Number(process.env.SMTP_PORT || 465) === 465,
        auth: { user: smtpUser, pass: smtpPass },
      });
      await transporter.sendMail({
        from: process.env.EMAIL_FROM || `"Oeuvralis" <${smtpUser}>`,
        to: ADMIN_EMAIL,
        replyTo: sellerEmail || undefined,
        subject,
        text: textBody,
        html: htmlBody,
      });
      return NextResponse.json({ sent: true, provider: "smtp", to: ADMIN_EMAIL });
    }

    // Fallback: log structured event to Cloud Logging so no submission is lost before SMTP/Resend is mounted
    console.info(
      JSON.stringify({
        event: "OEUVRALIS_SUBMISSION_PENDING_REVIEW",
        to: ADMIN_EMAIL,
        artworkId,
        artiste,
        titre,
        prixCad,
        sellerEmail,
      })
    );

    return NextResponse.json({
      sent: false,
      queuedInAdminPanel: true,
      to: ADMIN_EMAIL,
      note: "Soumission enregistrée dans votre file de validation (configurez SMTP_USER/SMTP_PASS ou RESEND_API_KEY dans Secret Manager pour l'envoi courriel automatique).",
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Erreur notification" },
      { status: 500 }
    );
  }
}
