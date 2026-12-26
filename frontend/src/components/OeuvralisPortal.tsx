"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Building2,
  Eye,
  Frame,
  Globe,
  Lock,
  ScanSearch,
  Search,
  ShieldCheck,
  Store,
  X,
} from "lucide-react";
import { dictionary, formatCAD } from "@/lib/i18n";
import {
  Artwork,
  B2BInventoryItem,
  HealthStatus,
  Lang,
  PortalTab,
  getArtworkImageSrc,
} from "@/lib/types";
import WallSimulator from "./WallSimulator";
import ArtworkAnalyzer from "./ArtworkAnalyzer";
import B2BModule from "./B2BModule";
import EscrowDialog from "./EscrowDialog";

const FALLBACK_ARTWORKS: Artwork[] = [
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
  },
];

const INITIAL_B2B_ITEMS: B2BInventoryItem[] = [
  {
    id: "lot-init-1",
    reference: "LOT-001",
    artiste: "Henriette Arsenault",
    titre: "Hiver sur l'Île d'Orléans",
    medium: "Huile sur toile, cadre en noyer",
    dimensions: "76 × 61 cm",
    etat_physique: "Très bon état ; vernis homogène",
    indice_confiance: 91,
    estimation_min_cad: 2200,
    estimation_max_cad: 3100,
    validation_humaine_requise: true,
  },
  {
    id: "lot-init-2",
    reference: "LOT-002",
    artiste: "Robert Côté",
    titre: "Composition géométrique n° 7",
    medium: "Acrylique sur panneau de bois",
    dimensions: "61 × 51 cm",
    etat_physique: "Bon état ; légère marque en bordure droite",
    indice_confiance: 84,
    estimation_min_cad: 1100,
    estimation_max_cad: 1650,
    validation_humaine_requise: false,
  },
];

const CATEGORY_KEYS = ["all", "paysage", "abstrait", "contemporain", "patrimoine"] as const;

export default function OeuvralisPortal() {
  const [lang, setLang] = useState<Lang>("fr");
  const [activeTab, setActiveTab] = useState<PortalTab>("catalogue");
  const [artworks, setArtworks] = useState<Artwork[]>(FALLBACK_ARTWORKS);
  const [selectedArtwork, setSelectedArtwork] = useState<Artwork>(FALLBACK_ARTWORKS[0]);
  const [escrowArtwork, setEscrowArtwork] = useState<Artwork | null>(null);
  const [b2bItems, setB2BItems] = useState<B2BInventoryItem[]>(INITIAL_B2B_ITEMS);
  const [health, setHealth] = useState<HealthStatus | null>(null);

  const [category, setCategory] = useState<(typeof CATEGORY_KEYS)[number]>("all");
  const [query, setQuery] = useState<string>("");

  const loi25DialogRef = useRef<HTMLDialogElement | null>(null);
  const uid = useId();

  const t = dictionary[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    fetch("/api/health")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => data && setHealth(data))
      .catch(() => null);

    fetch("/api/artworks")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.artworks?.length) {
          setArtworks(data.artworks);
          setSelectedArtwork(data.artworks[0]);
        }
      })
      .catch(() => null);
  }, []);

  const filteredArtworks = useMemo(() => {
    return artworks.filter((a) => {
      const catOk = category === "all" || a.categorie === category;
      const q = query.trim().toLowerCase();
      const queryOk =
        !q ||
        a.titre.toLowerCase().includes(q) ||
        a.artiste.toLowerCase().includes(q) ||
        a.region_qc.toLowerCase().includes(q) ||
        a.medium_fr.toLowerCase().includes(q) ||
        a.medium_en.toLowerCase().includes(q);
      return catOk && queryOk;
    });
  }, [artworks, category, query]);

  const handleTryOnWall = (art: Artwork) => {
    setSelectedArtwork(art);
    setActiveTab("simulator");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleAddB2BItem = (item: B2BInventoryItem) => {
    setB2BItems((prev) => [item, ...prev]);
  };

  const handleMarkB2BPublished = (itemId: string, newArtwork: Artwork) => {
    setB2BItems((prev) =>
      prev.map((it) => (it.id === itemId ? { ...it, published_id: newArtwork.id } : it))
    );
    setArtworks((prev) => [newArtwork, ...prev]);
  };

  const navItems: { id: PortalTab; label: string; icon: React.ReactNode }[] = [
    { id: "catalogue", label: t.nav.catalogue, icon: <Store className="h-4 w-4" aria-hidden="true" /> },
    { id: "simulator", label: t.nav.simulator, icon: <Frame className="h-4 w-4" aria-hidden="true" /> },
    { id: "analyzer", label: t.nav.analyzer, icon: <ScanSearch className="h-4 w-4" aria-hidden="true" /> },
    { id: "b2b", label: t.nav.b2b, icon: <Building2 className="h-4 w-4" aria-hidden="true" /> },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-[#0e1114] text-[#f4f1ea]">
      {/* Sticky Gallery Header */}
      <header className="sticky top-0 z-40 border-b border-[#28313b] bg-[#0e1114]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setActiveTab("catalogue")}
              className="text-left"
            >
              <span className="font-serif-display block text-2xl font-semibold tracking-[0.18em] text-[#c9a86a] uppercase">
                Oeuvralis
              </span>
              <span className="block text-[11px] tracking-wide text-[#9a958b]">
                {t.brandTagline}
              </span>
            </button>
          </div>

          <nav aria-label="Navigation principale" className="flex flex-wrap items-center gap-1.5">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex min-h-[40px] items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-medium transition ${
                    active
                      ? "bg-[#c9a86a] text-[#0e1114] font-semibold"
                      : "text-[#d6d0c4] hover:bg-[#1c232b] hover:text-[#f4f1ea]"
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2.5">
            {health && (
              <span
                title={health.gemini_configured ? `Gemini ${health.gemini_model}` : "Mode démo"}
                className="hidden items-center gap-1.5 rounded-full border border-[#28313b] bg-[#151a20] px-3 py-1 text-[11px] text-[#9a958b] xl:inline-flex"
              >
                <span
                  className={`h-2 w-2 rounded-full ${
                    health.gemini_configured ? "bg-emerald-400" : "bg-amber-400"
                  }`}
                  aria-hidden="true"
                />
                {health.gemini_configured ? "Gemini Vision" : "API Démo"}
              </span>
            )}

            <button
              type="button"
              onClick={() => setLang((prev) => (prev === "fr" ? "en" : "fr"))}
              aria-label={lang === "fr" ? "Switch to English" : "Passer en français"}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#28313b] bg-[#151a20] px-3 py-1.5 text-xs font-semibold text-[#e0c794] transition hover:border-[#c9a86a]"
            >
              <Globe className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{lang === "fr" ? "EN" : "FR"}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        {activeTab === "catalogue" && (
          <div className="space-y-10">
            {/* Editorial Hero */}
            <section className="grid grid-cols-1 items-center gap-8 rounded-2xl border border-[#28313b] bg-[#151a20] p-6 sm:p-10 lg:grid-cols-[1.2fr_0.8fr]">
              <div className="space-y-5">
                <h1 className="text-4xl font-semibold leading-[1.12] tracking-tight text-[#f4f1ea] sm:text-5xl">
                  {t.hero.title}
                </h1>
                <p className="max-w-2xl text-sm leading-relaxed text-[#b7b1a6] sm:text-base">
                  {t.hero.subtitle}
                </p>
                <div className="flex flex-wrap gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => setActiveTab("simulator")}
                    className="inline-flex min-h-[46px] items-center gap-2 rounded-lg bg-[#c9a86a] px-5 py-2.5 text-sm font-semibold text-[#0e1114] transition hover:bg-[#d8b87a]"
                  >
                    <Frame className="h-4 w-4" aria-hidden="true" />
                    {t.hero.ctaSimulator}
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab("analyzer")}
                    className="inline-flex min-h-[46px] items-center gap-2 rounded-lg border border-[#c9a86a]/50 bg-[#1c232b] px-5 py-2.5 text-sm font-medium text-[#f4f1ea] transition hover:border-[#c9a86a]"
                  >
                    <ScanSearch className="h-4 w-4 text-[#c9a86a]" aria-hidden="true" />
                    {t.hero.ctaAnalyzer}
                  </button>
                </div>
              </div>

              <div className="relative overflow-hidden rounded-xl border border-[#28313b] bg-[#0e1114]">
                <img
                  src="/images/charlevoix.jpg"
                  alt="Matin d'octobre sur Charlevoix — Claire-Hélène Tremblay"
                  className="aspect-[4/3] w-full object-cover"
                />
                <div className="flex items-center justify-between border-t border-[#28313b] bg-[#12161b] px-4 py-3 text-xs">
                  <div>
                    <p className="font-semibold text-[#f4f1ea]">Claire-Hélène Tremblay</p>
                    <p className="text-[#9a958b]">Matin d&apos;octobre sur Charlevoix • Baie-Saint-Paul</p>
                  </div>
                  <span className="font-semibold text-[#c9a86a]">{formatCAD(3450, lang)}</span>
                </div>
              </div>
            </section>

            {/* Catalogue Filters & Grid */}
            <section aria-labelledby={`${uid}-cat-heading`} className="space-y-6">
              <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                <h2 id={`${uid}-cat-heading`} className="text-3xl font-semibold text-[#f4f1ea]">
                  {t.catalogue.heading}
                </h2>

                <search className="w-full md:w-80">
                  <label htmlFor={`${uid}-search`} className="sr-only">
                    {t.catalogue.searchPlaceholder}
                  </label>
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#9a958b]"
                      aria-hidden="true"
                    />
                    <input
                      id={`${uid}-search`}
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={t.catalogue.searchPlaceholder}
                      className="min-h-[44px] w-full rounded-lg border border-[#28313b] bg-[#151a20] pl-9 pr-3 text-sm text-[#f4f1ea] placeholder:text-[#7c838d]"
                    />
                  </div>
                </search>
              </div>

              <div className="flex flex-wrap gap-2" role="group" aria-label="Catégories">
                {CATEGORY_KEYS.map((key) => {
                  const active = category === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setCategory(key)}
                      aria-pressed={active}
                      className={`min-h-[38px] rounded-full border px-4 py-1.5 text-xs font-medium transition ${
                        active
                          ? "border-[#c9a86a] bg-[#c9a86a]/20 text-[#e0c794]"
                          : "border-[#28313b] bg-[#151a20] text-[#9a958b] hover:border-[#3d4b5b] hover:text-[#f4f1ea]"
                      }`}
                    >
                      {t.catalogue.categories[key]}
                    </button>
                  );
                })}
              </div>

              {filteredArtworks.length === 0 ? (
                <p className="rounded-xl border border-[#28313b] bg-[#151a20] p-8 text-center text-sm text-[#9a958b]">
                  {t.catalogue.empty}
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredArtworks.map((art) => (
                    <article
                      key={art.id}
                      className="group flex flex-col overflow-hidden rounded-2xl border border-[#28313b] bg-[#151a20] transition hover:border-[#c9a86a]/60"
                    >
                      <div className="relative aspect-[4/3] overflow-hidden bg-[#0e1114]">
                        <img
                          src={getArtworkImageSrc(art)}
                          alt={`${art.titre} — ${art.artiste}`}
                          className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.03]"
                        />
                        <div className="absolute left-3 top-3 flex flex-wrap gap-1.5">
                          <span className="inline-flex items-center gap-1 rounded-md bg-[#0e1114]/85 px-2.5 py-1 text-[11px] font-semibold text-[#e0c794] backdrop-blur-sm">
                            <ShieldCheck className="h-3 w-3 text-[#c9a86a]" aria-hidden="true" />
                            {t.catalogue.confidence} {art.indice_confiance}%
                          </span>
                          {art.source_b2b && (
                            <span className="rounded-md bg-[#1c232b]/90 px-2.5 py-1 text-[11px] font-medium text-[#d6d0c4] backdrop-blur-sm">
                              {t.catalogue.b2bBadge}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-1 flex-col justify-between p-5 space-y-4">
                        <div className="space-y-1.5">
                          <div className="flex items-baseline justify-between gap-2">
                            <p className="text-xs font-semibold uppercase tracking-wider text-[#c9a86a]">
                              {art.artiste}
                            </p>
                            <span className="text-xs text-[#9a958b]">{art.annee}</span>
                          </div>
                          <h3 className="text-xl font-semibold text-[#f4f1ea]">{art.titre}</h3>
                          <p className="text-xs text-[#b7b1a6]">
                            {lang === "fr" ? art.medium_fr : art.medium_en}
                          </p>
                          <p className="text-xs text-[#9a958b]">
                            {art.dimensions_cm} • {art.region_qc}
                          </p>
                          <p className="pt-1 text-[11px] text-[#7f8690]">
                            {lang === "fr" ? art.provenance_fr : art.provenance_en}
                          </p>
                        </div>

                        <div className="space-y-3 border-t border-[#28313b] pt-4">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-lg font-semibold text-[#f4f1ea]">
                              {formatCAD(art.prix_cad, lang)}
                            </span>
                            {art.validation_humaine_requise && (
                              <span className="inline-flex items-center gap-1 text-[11px] text-amber-300">
                                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                                {t.catalogue.humanReview}
                              </span>
                            )}
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => handleTryOnWall(art)}
                              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg border border-[#c9a86a]/60 bg-[#1c232b] px-3 py-2 text-xs font-medium text-[#e0c794] transition hover:bg-[#c9a86a]/15"
                            >
                              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                              {t.catalogue.tryOnWall}
                            </button>
                            <button
                              type="button"
                              onClick={() => setEscrowArtwork(art)}
                              className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-[#c9a86a] px-3 py-2 text-xs font-semibold text-[#0e1114] transition hover:bg-[#d8b87a]"
                            >
                              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                              {t.catalogue.buyEscrow}
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {activeTab === "simulator" && (
          <WallSimulator
            lang={lang}
            artworks={artworks}
            selectedArtwork={selectedArtwork}
            onSelectArtwork={setSelectedArtwork}
          />
        )}

        {activeTab === "analyzer" && (
          <ArtworkAnalyzer lang={lang} onAddToB2B={handleAddB2BItem} />
        )}

        {activeTab === "b2b" && (
          <B2BModule
            lang={lang}
            items={b2bItems}
            onAddItem={handleAddB2BItem}
            onMarkPublished={handleMarkB2BPublished}
          />
        )}
      </main>

      {/* Footer with Quebec Law 25 Compliance Modal */}
      <footer className="mt-12 border-t border-[#28313b] bg-[#0b0d10]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-6 text-xs text-[#9a958b] sm:px-6">
          <p>{t.footer.rights}</p>
          <button
            type="button"
            onClick={() => loi25DialogRef.current?.showModal()}
            className="inline-flex items-center gap-1.5 text-[#c9a86a] underline underline-offset-4 hover:text-[#e0c794]"
          >
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            {t.footer.loi25Btn}
          </button>
        </div>
      </footer>

      {/* Escrow Native <dialog> */}
      <EscrowDialog
        lang={lang}
        artwork={escrowArtwork}
        onClose={() => setEscrowArtwork(null)}
      />

      {/* Loi 25 Native <dialog> */}
      <dialog ref={loi25DialogRef} aria-labelledby={`${uid}-loi25-title`}>
        <div className="p-6 space-y-4">
          <div className="flex items-start justify-between gap-4 border-b border-[#28313b] pb-3">
            <h1 id={`${uid}-loi25-title`} className="text-2xl font-semibold text-[#f4f1ea]">
              {t.footer.modalTitle}
            </h1>
            <button
              type="button"
              onClick={() => loi25DialogRef.current?.close()}
              aria-label={t.escrow.closeBtn}
              className="rounded-lg border border-[#28313b] p-2 text-[#9a958b] hover:border-[#c9a86a] hover:text-[#f4f1ea]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <ul className="list-disc space-y-2.5 pl-5 text-sm leading-relaxed text-[#d6d0c4]">
            {t.footer.modalPoints.map((pt, i) => (
              <li key={i}>{pt}</li>
            ))}
          </ul>
          <div className="flex justify-end pt-2">
            <button
              type="button"
              autoFocus
              onClick={() => loi25DialogRef.current?.close()}
              className="min-h-[42px] rounded-lg bg-[#c9a86a] px-4 py-2 text-xs font-semibold text-[#0e1114]"
            >
              {t.escrow.closeBtn}
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
