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
    cadre: {
      type: "object",
      properties: {
        present: { type: "boolean" },
        composition: { type: "string" },
        etat_cadre: { type: "string" },
        valeur_estimee_cad: {
          type: "object",
          properties: {
            min: { type: "number" },
            max: { type: "number" },
          },
          required: ["min", "max"],
        },
      },
      required: ["present", "composition", "etat_cadre", "valeur_estimee_cad"],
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
    "cadre",
    "notes_evaluation",
  ],
};

export async function POST(req: NextRequest) {
  try {
    const form = await req.formData();
    const frontFile = form.get("front_image");
    const backFile = form.get("back_image");
    const artistHint = String(form.get("artist_hint") || "").trim();
    const lang = String(form.get("lang") || "fr");
    const isFramed = String(form.get("is_framed") || "auto"); // auto | yes | no
    const frameComposition = String(form.get("frame_composition") || "").trim();
    const frameManualValueRaw = String(form.get("frame_manual_value_cad") || "").trim();
    const frameManualValue = frameManualValueRaw ? Number(frameManualValueRaw) : null;

    if (!(frontFile instanceof File)) {
      return NextResponse.json({ detail: "front_image is required" }, { status: 400 });
    }

    const apiKey = (process.env.GEMINI_API_KEY || "").trim();
    const modelName = process.env.GEMINI_MODEL || "gemini-helium";

    if (!apiKey || apiKey === "votre_cle_ici") {
      return NextResponse.json(
        {
          detail:
            lang === "fr"
              ? "Service d'analyse Gemini Vision en attente d'activation : aucune clé GEMINI_API_KEY de production n'est configurée sur ce service. Vous pouvez toutefois utiliser l'estimateur manuel du cadre ci-dessous."
              : "Gemini Vision analysis service pending activation: no production GEMINI_API_KEY is configured on this service. You can still use the manual frame estimator below.",
        },
        { status: 503 }
      );
    }

    // Strip EXIF/GPS from seller uploads (Quebec Law 25)
    const cleanFront = await sharp(Buffer.from(await frontFile.arrayBuffer()))
      .rotate()
      .jpeg({ quality: 90 })
      .toBuffer();

    const cleanBack =
      backFile instanceof File
        ? await sharp(Buffer.from(await backFile.arrayBuffer()))
            .rotate()
            .jpeg({ quality: 90 })
            .toBuffer()
        : null;

    const ai = new GoogleGenAI({ apiKey });
    const targetLang = lang === "fr" ? "français (Québec)" : "English (Canada)";
    const frameDirective =
      isFramed === "no"
        ? "Le vendeur indique que l'œuvre n'est PAS encadrée (cadre.present = false, valeur_estimee_cad = 0)."
        : isFramed === "yes"
          ? `Le vendeur indique que l'œuvre EST encadrée. Composition précisée : '${frameComposition || "à identifier visuellement"}'. Évalue la composition, l'état et la valeur marchande estimée du cadre seul en CAD.`
          : `Détermine visuellement si l'œuvre est encadrée (cadre.present). Si oui, identifie la composition du cadre (${frameComposition || "bois massif, feuille d'or, métal, résine, etc."}), son état et sa valeur estimée séparée en CAD.`;

    const prompt =
      `Tu es un assistant expert du marché secondaire des arts visuels au Québec pour Oeuvralis. Réponds en ${targetLang}. ` +
      "Analyse la photo du recto (et du verso si fournie) : OCR des signatures/étiquettes, médium, dimensions estimées, état physique, anomalies visibles, indice de confiance (0 à 100) et fourchette de prix de l'œuvre seule en CAD. " +
      `${frameDirective} ` +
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

    // Apply explicit user overrides for frame if provided
    if (isFramed === "no") {
      parsed.cadre = {
        present: false,
        composition: lang === "fr" ? "Aucun cadre" : "Unframed",
        etat_cadre: "N/A",
        valeur_estimee_cad: { min: 0, max: 0 },
        source: "manuel",
      };
    } else if (parsed.cadre) {
      parsed.cadre.source = frameManualValue !== null && !Number.isNaN(frameManualValue) ? "manuel" : "ia";
      if (frameComposition) parsed.cadre.composition = frameComposition;
      if (frameManualValue !== null && !Number.isNaN(frameManualValue) && frameManualValue >= 0) {
        parsed.cadre.present = true;
        parsed.cadre.valeur_estimee_cad = { min: frameManualValue, max: frameManualValue };
      }
    }

    const maxPrice = Number(parsed?.fourchette_prix_cad?.max || 0) + Number(parsed?.cadre?.valeur_estimee_cad?.max || 0);
    const confidence = Number(parsed?.indice_confiance || 0);
    const anomalies = Array.isArray(parsed?.anomalies_visibles) ? parsed.anomalies_visibles : [];
    const validationHumaine = maxPrice >= 2500 || confidence < 70 || anomalies.length > 0;

    return NextResponse.json({
      mode: "live",
      model: modelName,
      avertissement_legal:
        lang === "fr"
          ? "Analyse préliminaire IA : ne constitue pas un certificat officiel d'authenticité ni une évaluation agréée. Une validation par un évaluateur humain partenaire est requise au-delà de 2 500 $ CA ou en cas d'anomalie."
          : "Preliminary AI analysis: does not constitute an official certificate of authenticity or certified appraisal. Human appraiser review is required above CAD $2,500 or when anomalies are detected.",
      validation_humaine_requise: validationHumaine,
      ...parsed,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "unknown";
    if (msg.includes("API_KEY_INVALID") || msg.includes("401") || msg.includes("403")) {
      return NextResponse.json(
        {
          detail:
            "Clé GEMINI_API_KEY refusée par Google AI Studio. Vérifiez le secret de production configuré sur Cloud Run.",
        },
        { status: 503 }
      );
    }
    return NextResponse.json({ detail: `Erreur analyse IA : ${msg}` }, { status: 500 });
  }
}
