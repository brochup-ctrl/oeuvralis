import type { Artwork, EscrowIntent } from "./types";

export const ESCROW_STAGES = [
  "funds_held_in_escrow",
  "artwork_shipped_insured",
  "inspection_period_48h",
  "funds_released_to_seller",
] as const;

const globalStore = globalThis as unknown as {
  __oeuvralisArtworks?: (Artwork & { status?: string })[];
  __oeuvralisEscrow?: Map<string, EscrowIntent>;
};

export function getArtworksStore(): (Artwork & { status?: string })[] {
  if (!globalStore.__oeuvralisArtworks) {
    globalStore.__oeuvralisArtworks = [
      {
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
        source_b2b: false,
        status: "available",
      },
      {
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
        source_b2b: false,
        status: "available",
      },
      {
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
        source_b2b: false,
        status: "available",
      },
      {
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
        source_b2b: true,
        status: "available",
      },
      {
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
        source_b2b: false,
        status: "available",
      },
      {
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
        source_b2b: false,
        status: "available",
      },
    ];
  }
  return globalStore.__oeuvralisArtworks;
}

export function getEscrowStore(): Map<string, EscrowIntent> {
  if (!globalStore.__oeuvralisEscrow) {
    globalStore.__oeuvralisEscrow = new Map<string, EscrowIntent>();
  }
  return globalStore.__oeuvralisEscrow;
}
