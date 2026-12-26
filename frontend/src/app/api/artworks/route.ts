import crypto from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { getArtworksStore } from "@/lib/serverStore";

export async function GET(req: NextRequest) {
  const category = req.nextUrl.searchParams.get("category");
  const search = req.nextUrl.searchParams.get("search");
  let items = getArtworksStore();

  if (category && category !== "all") {
    items = items.filter((a) => a.categorie === category);
  }
  if (search) {
    const q = search.toLowerCase().trim();
    items = items.filter(
      (a) =>
        a.titre.toLowerCase().includes(q) ||
        a.artiste.toLowerCase().includes(q) ||
        a.region_qc.toLowerCase().includes(q) ||
        a.medium_fr.toLowerCase().includes(q)
    );
  }
  return NextResponse.json({ count: items.length, artworks: items });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const prix = Number(body.prix_cad) || 1500;
    const confidence = Number(body.indice_confiance ?? 88);
    const needsHuman = Boolean(body.validation_humaine_requise) || prix >= 2500 || confidence < 70;
    const artwork = {
      id: `oeu-${crypto.randomBytes(3).toString("hex")}`,
      titre: String(body.titre || "Sans titre"),
      artiste: String(body.artiste || "Artiste québécois"),
      annee: String(body.annee || new Date().getFullYear()),
      medium_fr: String(body.medium_fr || "Huile sur toile"),
      medium_en: String(body.medium_en || body.medium_fr || "Oil on canvas"),
      dimensions_cm: String(body.dimensions_cm || "76 × 61 cm"),
      prix_cad: prix,
      region_qc: String(body.region_qc || "Montréal, QC"),
      provenance_fr: String(body.provenance_fr || "Collection privée québécoise"),
      provenance_en: String(body.provenance_en || body.provenance_fr || "Private Quebec collection"),
      indice_confiance: confidence,
      validation_humaine_requise: needsHuman,
      status: needsHuman ? "pending_review" : "available",
      categorie: body.source_b2b ? "patrimoine" : "contemporain",
      image_key: body.source_b2b ? "montroyal" : "charlevoix",
      image_url: body.image_url || null,
      source_b2b: Boolean(body.source_b2b),
    };
    getArtworksStore().unshift(artwork);
    return NextResponse.json({ status: "published", artwork }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { detail: err instanceof Error ? err.message : "Invalid payload" },
      { status: 400 }
    );
  }
}
