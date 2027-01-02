export type Lang = "fr" | "en";

export type PortalTab = "catalogue" | "simulator" | "analyzer" | "b2b" | "admin";

export interface Artwork {
  id: string;
  titre: string;
  artiste: string;
  annee: string;
  medium_fr: string;
  medium_en: string;
  dimensions_cm: string;
  prix_cad: number;
  region_qc: string;
  provenance_fr: string;
  provenance_en: string;
  indice_confiance: number;
  validation_humaine_requise: boolean;
  categorie: string;
  image_key: string;
  image_url?: string | null;
  framed_image_url?: string | null;
  verso_image_url?: string | null;
  signature_image_url?: string | null;
  extra_images?: string[];
  has_original_frame?: boolean;
  framed_dimensions?: string;
  frame_composition?: string;
  artist_recognized?: boolean;
  artist_photo_url?: string | null;
  artist_status?: string;
  artist_website?: string;
  artist_catalog_ref?: string;
  artist_recognition?: string;
  artist_roots?: string;
  artist_exhibitions?: string;
  artist_approach?: string;
  source_b2b?: boolean;
  status?: string;
  sellerEmail?: string;
  sellerName?: string;
  sellerPhone?: string;
  sellerNotes?: string;
  createdAt?: string;
}

export interface FrameEvaluation {
  present: boolean;
  composition: string;
  etat_cadre: string;
  valeur_estimee_cad: {
    min: number;
    max: number;
  };
  source: "ia" | "manuel";
}

export interface AnalysisResult {
  mode: "live" | "demo";
  model?: string;
  artiste_detecte: string;
  titre: string;
  medium: string;
  dimensions_estimees: string;
  ocr_annotations: string[];
  etat_physique: string;
  anomalies_visibles: string[];
  indice_confiance: number;
  fourchette_prix_cad: {
    min: number;
    max: number;
  };
  cadre?: FrameEvaluation;
  validation_humaine_requise: boolean;
  notes_evaluation: string;
  avertissement_legal: string;
}

export interface ArtworkSaleDraft {
  artiste: string;
  titre: string;
  medium: string;
  dimensions: string;
  dimensionsHorsTout?: string;
  prixCad: number;
  indiceConfiance: number;
  frameIncluded: boolean;
  frameComposition: string;
  provenanceNotes: string;
  photoFile: File | null;
  photoPreviewUrl: string | null;
}

export interface B2BInventoryItem {
  id: string;
  reference: string;
  artiste: string;
  titre: string;
  medium: string;
  dimensions: string;
  etat_physique: string;
  indice_confiance: number;
  estimation_min_cad: number;
  estimation_max_cad: number;
  validation_humaine_requise: boolean;
  published_id?: string;
}

export interface SellerProfile {
  id: string; // matches artworkId
  ownerUid: string;
  artworkId: string;
  artworkTitle: string;
  artist: string;
  prix_cad: number;
  sellerName: string;
  sellerEmail: string;
  sellerPhone?: string;
  sellerCity?: string;
  sellerNotes?: string;
  feePercent: number;
  feeAmountCad: number;
  feeStatus: "unpaid" | "invoiced" | "paid" | "waived";
  updatedAt: string;
}

export interface BuyerOffer {
  id: string;
  buyerUid?: string;
  artworkId: string;
  artworkTitle: string;
  artist: string;
  askingPriceCad: number;
  offerCad: number;
  buyerName: string;
  buyerEmail: string;
  buyerPhone?: string;
  shippingCity?: string;
  message?: string;
  transferConsent: boolean;
  status: "new" | "forwarded" | "closed";
  createdAt: string;
}

export interface EscrowIntent {
  intent_id: string;
  provider: string;
  artwork_id: string;
  artwork_title: string;
  artist: string;
  buyer_name: string;
  buyer_email: string;
  shipping_city: string;
  amount_cad: number;
  platform_fee_cad: number;
  seller_payout_cad: number;
  status: string;
  stage_index: number;
  stages: string[];
  created_at: string;
  updated_at: string;
}

export interface HealthStatus {
  status: string;
  service: string;
  watermark: string;
  gemini_model: string;
  gemini_configured: boolean;
  loi25_compliance: string;
  stripe_mode: string;
}

export function getArtworkImageSrc(artwork: Artwork): string {
  if (artwork.image_url) return artwork.image_url;
  const map: Record<string, string> = {
    charlevoix: "/images/charlevoix.jpg",
    boreal: "/images/boreal.jpg",
    fleuve: "/images/fleuve.jpg",
    montroyal: "/images/montroyal.jpg",
    laurentides: "/images/laurentides.jpg",
    vieuxport: "/images/vieuxport.jpg",
  };
  return map[artwork.image_key] || "/images/charlevoix.jpg";
}

export interface ArtworkGalleryItem {
  url: string;
  label_fr: string;
  label_en: string;
  kind: "canvas" | "framed" | "signature" | "verso" | "extra";
}

export function getArtworkGallery(artwork: Artwork): ArtworkGalleryItem[] {
  const items: ArtworkGalleryItem[] = [];
  const seen = new Set<string>();
  const push = (
    url: string | null | undefined,
    label_fr: string,
    label_en: string,
    kind: ArtworkGalleryItem["kind"]
  ) => {
    if (!url || seen.has(url)) return;
    seen.add(url);
    items.push({ url, label_fr, label_en, kind });
  };

  push(getArtworkImageSrc(artwork), "Toile seule", "Canvas Only", "canvas");
  push(artwork.framed_image_url, "Avec cadre d'origine", "Original Frame", "framed");
  push(artwork.signature_image_url, "Signature", "Signature", "signature");
  push(artwork.verso_image_url, "Verso / Étiquette", "Back / Label", "verso");
  if (Array.isArray(artwork.extra_images)) {
    artwork.extra_images.forEach((u, idx) => {
      push(u, `Vue ${idx + 2}`, `View ${idx + 2}`, "extra");
    });
  }
  return items;
}

export interface ArtistProfile {
  id: string; // normalized artist slug
  name: string;
  recognized: boolean;
  status?: string;
  photo_url?: string;
  website?: string;
  catalog_ref?: string;
  recognition?: string;
  roots?: string;
  exhibitions?: string;
  approach?: string;
  updatedAt: string;
}

export function normalizeArtistSlug(name: string): string {
  return (name || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 100);
}

export function hasArtistProfile(artwork: Artwork, profile?: ArtistProfile | null): boolean {
  if (profile) {
    return Boolean(
      profile.photo_url ||
        profile.website ||
        profile.catalog_ref ||
        profile.status ||
        profile.recognition ||
        profile.roots ||
        profile.exhibitions ||
        profile.approach
    );
  }
  return Boolean(
    artwork.artist_recognized ||
      artwork.artist_photo_url ||
      artwork.artist_website ||
      artwork.artist_catalog_ref ||
      artwork.artist_recognition ||
      artwork.artist_roots ||
      artwork.artist_exhibitions ||
      artwork.artist_approach
  );
}


