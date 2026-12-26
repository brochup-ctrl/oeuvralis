import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import sharp from "sharp";

const ARTWORK_ANALYSIS_SCHEMA = {
  type: "object",
  properties: {
    artiste_detecte: { type: "string" },
    titre: { type: "string" },
    medium: { type: "string" },
    dimensions_estimees: { type: "string" },
    ocr_annotations: { type: "array", items: { type: "string" } },
    etat_physique: { type: "string" },
    anomalies_visibles: { type: "array", items: { type: "string" } },
    indice_confiance: { type: "integer", minimum: 0, maximum: 100 },
    fourchette_prix_cad: {
      type: "object",
      properties: {
        min: { type: "number" },
        max: { type: "number" },
      },
      required: ["min", "max"],
    },
    notes_evaluation: { type: "string" },
  },
  required: [
    "artiste_detecte",
    "titre",
    "medium",
    "dimensions_estimees",
    "ocr_annotations",
    "etat_physique",
    "anomalies_visibles",
    "indice_confiance",
    "fourchette_prix_cad",
    "notes_evaluation",
  ],
};

function buildDemoFallback(lang: string, artistHint: string, hasBack: boolean, reason: string) {
  const isFr = lang === "fr";
  return {
    mode: "demo" as const,
    model: process.env.GEMINI_MODEL || "gemini-helium",
    avertissement_legal: isFr
      ? "Analyse préliminaire IA : ne constitue pas un certificat officiel d'authenticité ni une évaluation agréée. Une validation par un évaluateur humain partenaire est requise au-delà de 2 500 $ CA ou en cas d'anomalie."
      : "Preliminary AI analysis: does not constitute an official certificate of authenticity or certified appraisal. Human appraiser review is required above CAD $2,500 or when anomalies are detected.",
    artiste_detecte: artistHint || (isFr ? "Artiste québécois (signature à confirmer)" : "Quebec artist (signature to confirm)"),
    titre: isFr ? "Sans titre (Composition analysée en mode démo)" : "Untitled (Demo mode analysis)",
    medium: isFr ? "Huile sur toile tendue sur châssis bois" : "Oil on stretched canvas",
    dimensions_estimees: "76 × 61 cm (30 × 24 po)",
    ocr_annotations: [
      isFr ? "Signature manuscrite détectée en bas à droite (mode démo)" : "Handwritten signature detected bottom-right (demo mode)",
      hasBack
        ? isFr ? "Étiquette de galerie détectée au verso" : "Gallery label detected on verso"
        : isFr ? "Aucun verso fourni" : "No verso photo provided",
    ],
    etat_physique: isFr
      ? "Très bon état apparent ; métadonnées EXIF/GPS supprimées (Loi 25)."
      : "Very good apparent condition; EXIF/GPS metadata stripped (Law 25).",
    anomalies_visibles: [
      isFr ? "Légère usure de bordure (vérification visuelle recommandée)" : "Minor edge wear (visual check recommended)",
    ],
    indice_confiance: 78,
    fourchette_prix_cad: { min: 1800, max: 2950 },
    validation_humaine_requise: true,
    notes_evaluation: reason,
  };
}

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const frontFile = form.get("front_image");
    const backFile = form.get("back_image");
    const artistHint = String(form.get("artist_hint") || "").trim();
    const lang = String(form.get("lang") || "fr");

    if (!(frontFile instanceof File)) {
      return NextResponse.json({ detail: "front_image is required" }, { status: 400 });
    }

    // Strip EXIF/GPS from seller uploads (Quebec Law 25)
    const cleanFront = await sharp(Buffer.from(await frontFile.arrayBuffer()))
      .rotate()
      .jpeg({ quality: 90 })
      .toBuffer();

    const cleanBack =
      backFile instanceof File
        ? await sharp(Buffer.from(await backFile.arrayBuffer())).rotate().jpeg({ quality: 90 }).toBuffer()
        : null;

    const apiKey = (process.env.GEMINI_API_KEY || "").trim();
    const modelName = process.env.GEMINI_MODEL || "gemini-helium";

    if (!apiKey || apiKey === "votre_cle_ici") {
      return NextResponse.json(
        buildDemoFallback(
          lang,
          artistHint,
          Boolean(cleanBack),
          lang === "fr"
            ? "Résultat en mode démo (clé GEMINI_API_KEY non configurée sur ce service)."
            : "Demo mode output (GEMINI_API_KEY not configured on this service)."
        )
      );
    }

    const ai = new GoogleGenAI({ apiKey });
    const targetLang = lang === "fr" ? "français (Québec)" : "English (Canada)";
    const prompt =
      `Tu es un assistant expert du marché secondaire des arts visuels au Québec pour Oeuvralis. Réponds en ${targetLang}. ` +
      "Analyse la photo du recto (et du verso si fournie) : OCR des signatures/étiquettes, médium, dimensions estimées, état physique, anomalies visibles, indice de confiance (0 à 100) et fourchette de prix en CAD. " +
      `Ne certifie jamais légalement l'authenticité. Indice vendeur : '${artistHint || "aucun"}'.`;

    const inputItems: Array<Record<string, unknown>> = [
      { type: "text", text: prompt },
      { type: "image", data: cleanFront.toString("base64"), mime_type: "image/jpeg" },
    ];
    if (cleanBack) {
      inputItems.push({ type: "image", data: cleanBack.toString("base64"), mime_type: "image/jpeg" });
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const interaction = await (ai as any).interactions.create({
      model: modelName,
      input: inputItems,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: ARTWORK_ANALYSIS_SCHEMA,
      },
    });

    const parsed = JSON.parse(interaction.output_text || "{}");
    const maxPrice = Number(parsed?.fourchette_prix_cad?.max || 0);
    const confidence = Number(parsed?.indice_confiance || 0);
    const anomalies = Array.isArray(parsed?.anomalies_visibles) ? parsed.anomalies_visibles : [];
    const validationHumaine = maxPrice >= 2500 || confidence < 70 || anomalies.length > 0;

    return NextResponse.json({
      mode: "live",
      model: modelName,
      avertissement_legal:
        lang === "fr"
          ? "Analyse préliminaire IA : ne constitue pas un certificat officiel d'authenticité ni une évaluation agréée."
          : "Preliminary AI analysis: does not constitute an official certificate of authenticity or certified appraisal.",
      validation_humaine_requise: validationHumaine,
      ...parsed,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "unknown";
    if (msg.includes("API_KEY_INVALID") || msg.includes("401") || msg.includes("403") || msg.includes("API key")) {
      return NextResponse.json(
        buildDemoFallback(
          "fr",
          "",
          false,
          "Bascule automatique en mode démo : clé GEMINI_API_KEY non valide ou absente."
        )
      );
    }
    return NextResponse.json({ detail: `Erreur analyse IA : ${msg}` }, { status: 500 });
  }
}
