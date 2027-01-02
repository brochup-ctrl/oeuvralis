import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { Storage } from "@google-cloud/storage";
import sharp from "sharp";
import { verifyAdminRequest } from "@/lib/adminAuth";

const RESEARCH_MODEL = process.env.GEMINI_RESEARCH_MODEL || "gemini-3.5-flash";
const BUCKET_NAME = process.env.GCS_MEDIA_BUCKET || "oeuvralis-media-939863183871";
const storage = new Storage();

export interface ArtistCandidate {
  full_name: string;
  match_likelihood: string;
  life_status: string;
  region: string;
  style_summary: string;
  website: string;
  canadian_directories: string;
  estimated_cad_range: string;
  recognition?: string;
  roots?: string;
  exhibitions?: string;
  approach?: string;
}

function extractJsonBlock(raw: string): Record<string, unknown> | null {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : raw.trim();
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return null;
  }
}

export async function POST(req: NextRequest) {
  const authCheck = await verifyAdminRequest(req);
  if (!authCheck.ok) {
    return NextResponse.json({ detail: authCheck.detail }, { status: authCheck.status });
  }

  try {
    let artist = "";
    let title = "";
    let medium = "";
    let dimensions = "";
    let edition = "";
    let imageBuf: Buffer | null = null;

    const contentType = req.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      artist = String(form.get("artist") || "").trim();
      title = String(form.get("title") || "").trim();
      medium = String(form.get("medium") || "").trim();
      dimensions = String(form.get("dimensions") || "").trim();
      edition = String(form.get("edition") || "").trim();

      const imgFile = form.get("image");
      const imgUrl = String(form.get("image_url") || "").trim();
      if (imgFile instanceof File && imgFile.size > 0) {
        imageBuf = Buffer.from(await imgFile.arrayBuffer());
      } else if (imgUrl && /^\/api\/media\/artworks\/[a-f0-9]{32}\.jpg$/.test(imgUrl)) {
        const objectPath = imgUrl.replace(/^\/api\/media\//, "");
        const [buf] = await storage.bucket(BUCKET_NAME).file(objectPath).download();
        imageBuf = buf;
      }
    } else {
      const body = await req.json();
      artist = String(body.artist || "").trim();
      title = String(body.title || "").trim();
      medium = String(body.medium || "").trim();
      dimensions = String(body.dimensions || "").trim();
      edition = String(body.edition || "").trim();
    }

    if (!artist && !imageBuf) {
      return NextResponse.json(
        { detail: "Indiquez un nom/signature d'artiste ou chargez une photo de l'œuvre pour l'identification." },
        { status: 400 }
      );
    }

    const apiKey = (process.env.GEMINI_API_KEY || "").trim();
    if (!apiKey) {
      return NextResponse.json({ detail: "Clé GEMINI_API_KEY non configurée." }, { status: 503 });
    }

    const prompt = [
      "Tu es un historien de l'art et évaluateur spécialisé dans le marché secondaire de l'art québécois, canadien et international (Oeuvralis).",
      imageBuf
        ? "Examine attentivement la photo jointe (notamment la signature, le sujet, la palette et la touche picturale)."
        : "",
      artist ? `Nom ou signature partielle fournie : "${artist}".` : "Aucun nom fourni — lis la signature sur la photo.",
      title ? `Titre / sujet : "${title}".` : "",
      medium ? `Médium / technique : "${medium}".` : "",
      dimensions ? `Dimensions : "${dimensions}".` : "",
      edition ? `Édition / tirage : "${edition}".` : "",
      "",
      "MISSION :",
      "1. Si la signature est partielle (ex. seulement un nom de famille comme « Chabot »), identifie jusqu'à 4 artistes connus (priorité Québec / Canada, puis international) qui signent ainsi et dont le style correspond le mieux à l'œuvre (ex. Yvette Chabot, Cécile Chabot, etc.).",
      "2. Pour CHAQUE candidat proposé, recherche sur le Web :",
      "   - Son nom complet et statut (Vivant(e) ou Décédé(e) avec années naissance–décès si connues)",
      "   - Son site Web officiel ou fiche galerie / musée vérifiée (URL commençant par https://, sinon chaîne vide)",
      "   - Ses mentions dans les répertoires et albums d'artistes reconnus au Canada et au Québec : **Guide Vallée**, **Répertoire des artistes au Canada (RCIP / CHIN)**, **Colin S. MacDonald (A Dictionary of Canadian Artists)**, **Magazin'Art**, **Musée national des beaux-arts du Québec (MNBAQ)**, **Musée des beaux-arts du Canada (MBAC)**, **Institut des arts figuratifs (IAF)**, **RAAV**, **Heffel / BYDealers / Cowley Abbott / Iegor**.",
      "   - Une fourchette de valeur estimée en $ CA pour ce format/médium.",
      "   - Pour préparer sa fiche artiste publique (4 sections synthétiques en français, 2 à 4 phrases chacune, factuelles) :",
      "     * recognition : Reconnaissance officielle & institutionnelle (prix, bourses, collections muséales, académies, répertoires)",
      "     * roots : Lieux d'ancrage & rayonnement (régions du Québec/Canada, ateliers, rayonnement international)",
      "     * exhibitions : Expositions & carrière (expositions solos/collectives marquantes, galeries, jalons)",
      "     * approach : Démarche artistique (thèmes, technique, palette, signature stylistique)",
      "",
      "Réponds STRICTEMENT avec un bloc JSON valide (dans ```json ... ```) respectant exactement cette structure :",
      "```json",
      "{",
      '  "signature_read": "Texte lu sur la signature ou nom recherché",',
      '  "candidates": [',
      "    {",
      '      "full_name": "Prénom Nom",',
      '      "match_likelihood": "Élevée | Moyenne | Possible",',
      '      "life_status": "Vivante / Décédée (1925–2016) / Inconnu",',
      '      "region": "Québec, Canada",',
      '      "style_summary": "Courte explication du style, sujets typiques et correspondance avec la signature",',
      '      "website": "https://... ou vide",',
      '      "canadian_directories": "Ex. Répertoriée dans Guide Vallée, RCIP/CHIN (Artistes au Canada), Magazin\'Art, MNBAQ...",',
      '      "estimated_cad_range": "Ex. 450 $ – 1 100 $ CA",',
      '      "recognition": "Reconnaissance officielle et institutionnelle...",',
      '      "roots": "Lieux d\'ancrage et rayonnement...",',
      '      "exhibitions": "Expositions et jalons de carrière...",',
      '      "approach": "Démarche artistique..."',
      "    }",
      "  ],",
      '  "report": "Rapport détaillé en français (biographie du candidat principal, ventes comparables aux enchères, distinction original vs reproduction/gravure, conseils d\'authentification et recommandation de prix en $ CA)."',
      "}",
      "```",
    ]
      .filter(Boolean)
      .join("\n");

    const parts: Array<
      { text: string } | { inlineData: { data: string; mimeType: string } }
    > = [{ text: prompt }];

    if (imageBuf) {
      const prepared = await sharp(imageBuf)
        .rotate()
        .resize({ width: 1280, height: 1280, fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 88 })
        .toBuffer();
      parts.push({ inlineData: { data: prepared.toString("base64"), mimeType: "image/jpeg" } });
    }

    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: RESEARCH_MODEL,
      contents: [{ role: "user", parts }],
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const rawText = response.text || "";
    const parsed = extractJsonBlock(rawText);

    const candidates: ArtistCandidate[] = Array.isArray(parsed?.candidates)
      ? (parsed.candidates as Array<Record<string, unknown>>).slice(0, 5).map((c) => ({
          full_name: String(c.full_name || ""),
          match_likelihood: String(c.match_likelihood || "Possible"),
          life_status: String(c.life_status || "Inconnu"),
          region: String(c.region || ""),
          style_summary: String(c.style_summary || ""),
          website: typeof c.website === "string" && /^https?:\/\//i.test(c.website.trim()) ? c.website.trim() : "",
          canadian_directories: String(c.canadian_directories || ""),
          estimated_cad_range: String(c.estimated_cad_range || ""),
          recognition: String(c.recognition || ""),
          roots: String(c.roots || ""),
          exhibitions: String(c.exhibitions || ""),
          approach: String(c.approach || ""),
        }))
      : [];

    const reportText =
      typeof parsed?.report === "string" && parsed.report.trim()
        ? parsed.report.trim()
        : rawText;

    const signatureRead =
      typeof parsed?.signature_read === "string" ? parsed.signature_read : artist;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const chunks: any[] =
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (response.candidates?.[0] as any)?.groundingMetadata?.groundingChunks || [];
    const sources = chunks
      .filter((c) => c?.web?.uri)
      .map((c) => ({
        title: String(c.web.title || c.web.uri),
        uri: String(c.web.uri),
      }))
      .slice(0, 8);

    return NextResponse.json({
      artist: artist || signatureRead,
      signature_read: signatureRead,
      model: RESEARCH_MODEL,
      candidates,
      report: reportText,
      sources,
    });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Erreur recherche cote artiste" },
      { status: 500 }
    );
  }
}
