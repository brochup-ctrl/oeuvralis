import type { Metadata } from "next";
import { notFound } from "next/navigation";
import firebaseConfig from "@/lib/firebase-applet-config.json";
import { ArtistProfile, Artwork, getArtworkImageSrc, normalizeArtistSlug } from "@/lib/types";
import ArtworkDetailClient from "@/components/ArtworkDetailClient";

const PORTAL_BASE = (
  process.env.PUBLIC_PORTAL_URL || "https://oeuvralis-quebec.cloud.run"
).replace(/\/$/, "");

const SHOWCASE_FALLBACK: Record<string, Artwork> = {
  "oeu-101": {
    id: "oeu-101",
    titre: "Matin d'octobre sur Charlevoix",
    artiste: "Claire-Hélène Tremblay",
    annee: "2023",
    medium_fr: "Huile sur toile de lin",
    medium_en: "Oil on linen canvas",
    dimensions_cm: "91 × 66 cm (36 × 26 po)",
    prix_cad: 3450,
    region_qc: "Baie-Saint-Paul, QC",
    provenance_fr: "Atelier de l'artiste • Succession privée vérifiée",
    provenance_en: "Artist's studio • Verified private estate",
    indice_confiance: 94,
    validation_humaine_requise: true,
    categorie: "paysage",
    image_key: "charlevoix",
    status: "available",
  },
  "oeu-102": {
    id: "oeu-102",
    titre: "Équilibre boréal IV",
    artiste: "Marc-Antoine Lavoie",
    annee: "2024",
    medium_fr: "Acrylique, pigments minéraux et feuille d'or sur panneau",
    medium_en: "Acrylic, mineral pigments & gold leaf on panel",
    dimensions_cm: "102 × 76 cm (40 × 30 po)",
    prix_cad: 2150,
    region_qc: "Montréal (Mile End), QC",
    provenance_fr: "Galerie Saint-Laurent (étiquette au verso)",
    provenance_en: "Galerie Saint-Laurent (verso gallery label)",
    indice_confiance: 91,
    validation_humaine_requise: false,
    categorie: "abstrait",
    image_key: "boreal",
    status: "available",
  },
  "oeu-103": {
    id: "oeu-103",
    titre: "Brume sur le fleuve Saint-Laurent",
    artiste: "Jean-François Bouchard",
    annee: "2021",
    medium_fr: "Huile au couteau sur toile",
    medium_en: "Palette knife oil on canvas",
    dimensions_cm: "76 × 61 cm (30 × 24 po)",
    prix_cad: 1850,
    region_qc: "Kamouraska, QC",
    provenance_fr: "Collection particulière, Québec",
    provenance_en: "Private collection, Quebec City",
    indice_confiance: 89,
    validation_humaine_requise: false,
    categorie: "paysage",
    image_key: "fleuve",
    status: "available",
  },
  "oeu-104": {
    id: "oeu-104",
    titre: "Nocturne sur le Mont-Royal",
    artiste: "Sophie Desjardins",
    annee: "2022",
    medium_fr: "Technique mixte et fusain sur toile marouflée",
    medium_en: "Mixed media & charcoal on mounted canvas",
    dimensions_cm: "81 × 81 cm (32 × 32 po)",
    prix_cad: 2900,
    region_qc: "Westmount, QC",
    provenance_fr: "Inventaire notarial — Succession Desjardins",
    provenance_en: "Notarial inventory — Desjardins Estate",
    indice_confiance: 87,
    validation_humaine_requise: true,
    categorie: "contemporain",
    image_key: "montroyal",
    status: "available",
  },
  "oeu-105": {
    id: "oeu-105",
    titre: "Les érables rouges des Laurentides",
    artiste: "Gilles-Émile Gagnon",
    annee: "1998",
    medium_fr: "Huile sur panneau de masonite encadré",
    medium_en: "Oil on framed masonite board",
    dimensions_cm: "61 × 46 cm (24 × 18 po)",
    prix_cad: 1480,
    region_qc: "Val-David, QC",
    provenance_fr: "Collection familiale, Laurentides",
    provenance_en: "Family collection, Laurentians",
    indice_confiance: 92,
    validation_humaine_requise: false,
    categorie: "patrimoine",
    image_key: "laurentides",
    status: "available",
  },
  "oeu-106": {
    id: "oeu-106",
    titre: "Architecture de lumière — Vieux-Port",
    artiste: "Nadia Benali",
    annee: "2025",
    medium_fr: "Huile et glacis sur toile",
    medium_en: "Oil and glaze on canvas",
    dimensions_cm: "122 × 91 cm (48 × 36 po)",
    prix_cad: 4200,
    region_qc: "Montréal, QC",
    provenance_fr: "Atelier direct avec facture d'origine",
    provenance_en: "Direct from studio with original invoice",
    indice_confiance: 96,
    validation_humaine_requise: true,
    categorie: "contemporain",
    image_key: "vieuxport",
    status: "available",
  },
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function readFsVal(field: any): unknown {
  if (!field || typeof field !== "object") return undefined;
  if ("stringValue" in field) return field.stringValue;
  if ("integerValue" in field) return Number(field.integerValue);
  if ("doubleValue" in field) return Number(field.doubleValue);
  if ("booleanValue" in field) return Boolean(field.booleanValue);
  return undefined;
}

async function fetchPublicArtwork(id: string): Promise<Artwork | null> {
  if (!/^[a-zA-Z0-9_-]{3,80}$/.test(id)) return null;

  try {
    const projectId = firebaseConfig.projectId;
    const dbId = firebaseConfig.firestoreDatabaseId || "oeuvralis-db";
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/artworks/${encodeURIComponent(id)}`;
    const res = await fetch(url, { cache: "no-store" });
    if (res.ok) {
      const doc = await res.json();
      const f = doc?.fields || {};
      const status = String(readFsVal(f.status) || "");
      if (status === "available" || status === "sold") {
        return {
          id,
          titre: String(readFsVal(f.titre) || "Sans titre"),
          artiste: String(readFsVal(f.artiste) || "Artiste"),
          annee: String(readFsVal(f.annee) || ""),
          medium_fr: String(readFsVal(f.medium_fr) || ""),
          medium_en: String(readFsVal(f.medium_en) || readFsVal(f.medium_fr) || ""),
          dimensions_cm: String(readFsVal(f.dimensions_cm) || ""),
          prix_cad: Number(readFsVal(f.prix_cad) || 0),
          region_qc: String(readFsVal(f.region_qc) || "Québec, QC"),
          provenance_fr: String(readFsVal(f.provenance_fr) || ""),
          provenance_en: String(readFsVal(f.provenance_en) || readFsVal(f.provenance_fr) || ""),
          indice_confiance: Number(readFsVal(f.indice_confiance) || 85),
          validation_humaine_requise: Boolean(readFsVal(f.validation_humaine_requise)),
          categorie: String(readFsVal(f.categorie) || "contemporain"),
          image_key: String(readFsVal(f.image_key) || "charlevoix"),
          image_url: readFsVal(f.image_url) ? String(readFsVal(f.image_url)) : null,
          framed_image_url: readFsVal(f.framed_image_url) ? String(readFsVal(f.framed_image_url)) : null,
          verso_image_url: readFsVal(f.verso_image_url) ? String(readFsVal(f.verso_image_url)) : null,
          signature_image_url: readFsVal(f.signature_image_url) ? String(readFsVal(f.signature_image_url)) : null,
          extra_images: Array.isArray(f.extra_images?.arrayValue?.values)
            ? f.extra_images.arrayValue.values
                // eslint-disable-next-line @typescript-eslint/no-explicit-any
                .map((v: any) => readFsVal(v))
                .filter((u: unknown): u is string => typeof u === "string" && u.length > 0)
            : undefined,
          has_original_frame:
            f.has_original_frame !== undefined ? Boolean(readFsVal(f.has_original_frame)) : undefined,
          framed_dimensions: readFsVal(f.framed_dimensions) ? String(readFsVal(f.framed_dimensions)) : undefined,
          frame_composition: readFsVal(f.frame_composition) ? String(readFsVal(f.frame_composition)) : undefined,
          artist_status: readFsVal(f.artist_status) ? String(readFsVal(f.artist_status)) : undefined,
          artist_website: readFsVal(f.artist_website) ? String(readFsVal(f.artist_website)) : undefined,
          artist_catalog_ref: readFsVal(f.artist_catalog_ref)
            ? String(readFsVal(f.artist_catalog_ref))
            : undefined,
          status,
        };
      }
    }
  } catch {
    // fallback to showcase if Firestore unavailable
  }

  return SHOWCASE_FALLBACK[id] || null;
}

async function fetchPublicArtistProfile(artistName: string): Promise<ArtistProfile | null> {
  const slug = normalizeArtistSlug(artistName);
  if (!slug) return null;
  try {
    const projectId = firebaseConfig.projectId;
    const dbId = firebaseConfig.firestoreDatabaseId || "oeuvralis-db";
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/${encodeURIComponent(dbId)}/documents/artistProfiles/${encodeURIComponent(slug)}`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    const doc = await res.json();
    const f = doc?.fields || {};
    return {
      id: slug,
      name: String(readFsVal(f.name) || artistName),
      recognized: Boolean(readFsVal(f.recognized)),
      status: readFsVal(f.status) ? String(readFsVal(f.status)) : undefined,
      photo_url: readFsVal(f.photo_url) ? String(readFsVal(f.photo_url)) : undefined,
      website: readFsVal(f.website) ? String(readFsVal(f.website)) : undefined,
      catalog_ref: readFsVal(f.catalog_ref) ? String(readFsVal(f.catalog_ref)) : undefined,
      recognition: readFsVal(f.recognition) ? String(readFsVal(f.recognition)) : undefined,
      roots: readFsVal(f.roots) ? String(readFsVal(f.roots)) : undefined,
      exhibitions: readFsVal(f.exhibitions) ? String(readFsVal(f.exhibitions)) : undefined,
      approach: readFsVal(f.approach) ? String(readFsVal(f.approach)) : undefined,
      updatedAt: String(readFsVal(f.updatedAt) || ""),
    };
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  const art = await fetchPublicArtwork(id);
  if (!art) {
    return { title: "Œuvre introuvable — Oeuvralis" };
  }

  const priceFormatted = `${art.prix_cad.toLocaleString("fr-CA")} $ CA`;
  const title = `${art.artiste} — ${art.titre} (${priceFormatted}) | Oeuvralis`;
  const description = `${art.medium_fr} · ${art.dimensions_cm} · ${art.region_qc}${art.has_original_frame || art.framed_image_url ? " · Cadre d'origine inclus" : ""}. Disponible sur Oeuvralis Québec.`;
  const imgSrc = getArtworkImageSrc(art);
  const fullImgUrl = imgSrc.startsWith("http") ? imgSrc : `${PORTAL_BASE}${imgSrc}`;
  const pageUrl = `${PORTAL_BASE}/oeuvre/${encodeURIComponent(id)}`;

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      url: pageUrl,
      siteName: "Oeuvralis — Marché québécois des arts visuels",
      type: "website",
      images: [{ url: fullImgUrl, alt: `${art.titre} — ${art.artiste}` }],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [fullImgUrl],
    },
  };
}

export default async function ArtworkSharePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const artwork = await fetchPublicArtwork(id);
  if (!artwork) {
    notFound();
  }
  const artistProfile = await fetchPublicArtistProfile(artwork.artiste);
  return <ArtworkDetailClient artwork={artwork} artistProfile={artistProfile} />;
}
