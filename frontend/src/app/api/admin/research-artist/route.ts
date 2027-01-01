import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { verifyAdminRequest } from "@/lib/adminAuth";

const RESEARCH_MODEL = process.env.GEMINI_RESEARCH_MODEL || "gemini-3.5-flash";

export async function POST(req: NextRequest) {
  const authCheck = await verifyAdminRequest(req);
  if (!authCheck.ok) {
    return NextResponse.json({ detail: authCheck.detail }, { status: authCheck.status });
  }

  try {
    const body = await req.json();
    const artist = String(body.artist || "").trim();
    const title = String(body.title || "").trim();
    const medium = String(body.medium || "").trim();
    const dimensions = String(body.dimensions || "").trim();
    const edition = String(body.edition || "").trim();

    if (!artist) {
      return NextResponse.json({ detail: "Le nom de l'artiste est requis pour la recherche de cote." }, { status: 400 });
    }

    const apiKey = (process.env.GEMINI_API_KEY || "").trim();
    if (!apiKey) {
      return NextResponse.json({ detail: "Clé GEMINI_API_KEY non configurée." }, { status: 503 });
    }

    const ai = new GoogleGenAI({ apiKey });
    const prompt = [
      `Tu es un expert en évaluation d'œuvres d'art pour le marché québécois et international (Oeuvralis).`,
      `Effectue une recherche approfondie sur l'artiste : "${artist}".`,
      title ? `Œuvre examinée : "${title}".` : "",
      medium ? `Médium / technique : "${medium}".` : "",
      dimensions ? `Dimensions : "${dimensions}".` : "",
      edition ? `Édition / tirage : "${edition}".` : "",
      "",
      "Réponds en français clair et structuré (Markdown propre) avec :",
      "1. **Biographie & reconnaissance** (dates, nationalité, courant artistique, collections/musées, présence sur le marché québécois/canadien ou international).",
      "2. **Cote & ventes comparables récentes** (maisons d'enchères comme Heffel, BYDealers, Cowley Abbott, Iegor, MutualArt, Artprice, Invaluable, galeries — distingue clairement les œuvres originales uniques vs les gravures/lithographies/éditions numérotées).",
      "3. **Fourchette de valeur recommandée en $ CA** pour cette œuvre spécifique (en expliquant l'impact de la technique, du format, du tirage et du cadre).",
      "4. **Points de vigilance pour l'administrateur** (signature, authenticité, certificat, état du papier/toile).",
    ]
      .filter(Boolean)
      .join("\n");

    const response = await ai.models.generateContent({
      model: RESEARCH_MODEL,
      contents: prompt,
      config: {
        tools: [{ googleSearch: {} }],
      },
    });

    const reportText = response.text || "";
    // Extract grounded web sources if present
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
      artist,
      model: RESEARCH_MODEL,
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
