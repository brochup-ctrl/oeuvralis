import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import firebaseConfig from "@/lib/firebase-applet-config.json";

const ALLOWED_B2B_EMAIL = (process.env.B2B_ADMIN_EMAIL || "brochu.p@gmail.com").toLowerCase();

async function verifyB2BAuth(req: NextRequest): Promise<{ ok: true; email: string } | { ok: false; status: number; detail: string }> {
  const authHeader = req.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    return { ok: false, status: 401, detail: "Authentification requise pour accéder à l'espace B2B Notaires." };
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    return { ok: false, status: 401, detail: "Jeton d'authentification manquant." };
  }

  try {
    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!verifyRes.ok) {
      return { ok: false, status: 401, detail: "Session expirée ou jeton invalide. Veuillez vous reconnecter." };
    }
    const data = await verifyRes.json();
    const user = data?.users?.[0];
    const email = String(user?.email || "").toLowerCase();
    const verified = Boolean(user?.emailVerified);
    if (!email || !verified || email !== ALLOWED_B2B_EMAIL) {
      return { ok: false, status: 403, detail: "Accès refusé : cet espace B2B est réservé au compte administrateur autorisé." };
    }
    return { ok: true, email };
  } catch {
    return { ok: false, status: 401, detail: "Impossible de vérifier la session Firebase Auth." };
  }
}

interface InventoryItemPayload {
  reference: string;
  artiste: string;
  titre: string;
  medium: string;
  dimensions: string;
  etat_physique: string;
  indice_confiance: number;
  estimation_min_cad: number;
  estimation_max_cad: number;
  validation_humaine_requise?: boolean;
}

// WinAnsi safe sanitizer for pdf-lib StandardFonts
function safePdfText(input: string): string {
  return String(input || "")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u00D7/g, "x")
    .replace(/\u202F|\u00A0/g, " ")
    .replace(/[^\x20-\xFF]/g, "");
}

export async function POST(req: NextRequest) {
  try {
    const authCheck = await verifyB2BAuth(req);
    if (!authCheck.ok) {
      return NextResponse.json({ detail: authCheck.detail }, { status: authCheck.status });
    }
    const body = await req.json();
    const isFr = body.lang !== "en";
    const items: InventoryItemPayload[] = Array.isArray(body.items) ? body.items : [];
    const now = new Date();
    const dateCompact = now.toISOString().slice(0, 10).replace(/-/g, "");
    const docUid = `OEU-B2B-${dateCompact}-${crypto.randomBytes(2).toString("hex").toUpperCase()}`;
    const timestampStr = now.toLocaleString(isFr ? "fr-CA" : "en-CA", {
      timeZone: "America/Toronto",
      dateStyle: "short",
      timeStyle: "medium",
    });

    const pdf = await PDFDocument.create();
    pdf.setTitle(`Oeuvralis B2B Inventory ${docUid}`);
    pdf.setAuthor("Oeuvralis Quebec");
    const page = pdf.addPage([612, 792]);
    const fontRegular = await pdf.embedFont(StandardFonts.Helvetica);
    const fontBold = await pdf.embedFont(StandardFonts.HelveticaBold);

    const dark = rgb(0.08, 0.11, 0.14);
    const gold = rgb(0.54, 0.43, 0.23);
    const muted = rgb(0.32, 0.36, 0.42);

    let y = 744;
    page.drawText(
      safePdfText(
        isFr
          ? "OEUVRALIS - Dossier d'inventaire et d'estimation preliminaire (B2B)"
          : "OEUVRALIS - Preliminary Art Inventory & Valuation Dossier (B2B)"
      ),
      { x: 44, y, size: 14, font: fontBold, color: dark }
    );
    y -= 20;
    page.drawText(
      safePdfText(
        `${isFr ? "Numero de dossier" : "Dossier ID"}: ${docUid}   |   ${isFr ? "Horodatage" : "Timestamp"}: ${timestampStr} (QC)`
      ),
      { x: 44, y, size: 9, font: fontBold, color: gold }
    );

    y -= 24;
    page.drawText(
      safePdfText(
        `${isFr ? "Mandat" : "Mandate"}: ${String(body.dossier_type || "succession").toUpperCase()}   |   ${isFr ? "Ref." : "Ref."}: ${body.reference_dossier || "-"}`
      ),
      { x: 44, y, size: 9.5, font: fontRegular, color: dark }
    );
    y -= 15;
    page.drawText(
      safePdfText(
        `${isFr ? "Etude / Cabinet" : "Firm"}: ${body.etude_ou_cabinet || "-"}   |   ${isFr ? "Responsable" : "Officer"}: ${body.responsable || "-"}`
      ),
      { x: 44, y, size: 9.5, font: fontRegular, color: dark }
    );

    y -= 24;
    page.drawRectangle({ x: 44, y: y - 4, width: 524, height: 20, color: dark });
    page.drawText(
      safePdfText(
        isFr
          ? "Ref.     Artiste & Titre                        Medium / Dim.          IA      Estimation ($ CA)"
          : "Ref.     Artist & Title                         Medium / Dim.          AI      Estimate (CAD)"
      ),
      { x: 50, y: y + 2, size: 8.5, font: fontBold, color: rgb(0.95, 0.91, 0.81) }
    );

    y -= 22;
    let totalMin = 0;
    let totalMax = 0;

    for (const item of items) {
      totalMin += Number(item.estimation_min_cad || 0);
      totalMax += Number(item.estimation_max_cad || 0);
      const line = safePdfText(
        `${(item.reference || "").padEnd(8)} ${(item.artiste + " - " + item.titre).slice(0, 34).padEnd(36)} ${(item.medium + " " + item.dimensions).slice(0, 22).padEnd(24)} ${String(item.indice_confiance)}%   ${Number(item.estimation_min_cad).toLocaleString("fr-CA")} - ${Number(item.estimation_max_cad).toLocaleString("fr-CA")} $`
      );
      page.drawText(line, { x: 48, y, size: 8.2, font: fontRegular, color: dark });
      y -= 16;
      if (y < 120) break;
    }

    y -= 10;
    page.drawRectangle({ x: 44, y: y - 5, width: 524, height: 22, color: rgb(0.95, 0.93, 0.89) });
    page.drawText(
      safePdfText(
        `${isFr ? "TOTAL ESTIME (PRELIMINAIRE)" : "ESTIMATED TOTAL (PRELIMINARY)"} : ${totalMin.toLocaleString("fr-CA")} $ - ${totalMax.toLocaleString("fr-CA")} $ CAD`
      ),
      { x: 50, y: y + 2, size: 9.5, font: fontBold, color: dark }
    );

    if (body.notes) {
      y -= 28;
      page.drawText(
        safePdfText(`${isFr ? "Notes" : "Notes"}: ${String(body.notes).slice(0, 110)}`),
        { x: 44, y, size: 8.5, font: fontRegular, color: muted }
      );
    }

    y -= 32;
    const legal1 = safePdfText(
      isFr
        ? "Avis juridique (Loi 25 Quebec) : Ce document horodate constitue un inventaire preliminaire assiste par IA (Oeuvralis)."
        : "Legal Notice (Quebec Law 25): This timestamped dossier is an AI-assisted preliminary inventory (Oeuvralis)."
    );
    const legal2 = safePdfText(
      isFr
        ? "Il ne constitue pas un certificat legal d'authenticite. Contre-expertise humaine recommandee au-dela de 2 500 $ CA."
        : "It does not constitute a legal certificate of authenticity. Human appraisal recommended above CAD $2,500."
    );
    page.drawText(legal1, { x: 44, y, size: 8, font: fontRegular, color: muted });
    page.drawText(legal2, { x: 44, y: y - 12, size: 8, font: fontRegular, color: muted });

    const bytes = await pdf.save();
    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${docUid}.pdf"`,
        "X-Oeuvralis-Dossier-Id": docUid,
        "X-Oeuvralis-Timestamp": timestampStr,
      },
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "PDF generation failed" },
      { status: 500 }
    );
  }
}
