"use client";

import React, { useEffect, useId, useMemo, useRef, useState } from "react";
import { User, onAuthStateChanged } from "firebase/auth";
import { collection, onSnapshot, query as fsQuery, where } from "firebase/firestore";
import {
  AlertTriangle,
  ArrowUpRight,
  Building2,
  Check,
  Eye,
  Frame,
  Globe,
  Lock,
  LogIn,
  LogOut,
  Moon,
  PlusCircle,
  Search,
  Share2,
  ShieldCheck,
  Store,
  Sun,
  UserRound,
  X,
} from "lucide-react";
import { dictionary, formatCAD } from "@/lib/i18n";
import {
  OperationType,
  auth,
  db,
  handleFirestoreError,
  signInWithGoogle,
  signOutUser,
} from "@/lib/firebase";
import {
  ArtistProfile,
  Artwork,
  ArtworkSaleDraft,
  B2BInventoryItem,
  Lang,
  PortalTab,
  getArtworkGallery,
  getArtworkImageSrc,
  hasArtistProfile,
  normalizeArtistSlug,
} from "@/lib/types";
import WallSimulator from "./WallSimulator";
import B2BModule from "./B2BModule";
import AdminModule from "./AdminModule";
import EscrowDialog from "./EscrowDialog";
import SubmitArtworkDialog from "./SubmitArtworkDialog";
import ArtistProfileDialog from "./ArtistProfileDialog";

const CURATED_ARTWORKS: Artwork[] = [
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

const CATEGORY_KEYS = ["all", "paysage", "abstrait", "contemporain", "sculpture", "patrimoine", "autre"] as const;

export default function OeuvralisPortal() {
  const [lang, setLang] = useState<Lang>("fr");
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [activeTab, setActiveTab] = useState<PortalTab>("catalogue");
  const [user, setUser] = useState<User | null>(null);
  const [artworks, setArtworks] = useState<Artwork[]>(CURATED_ARTWORKS);
  const [selectedArtwork, setSelectedArtwork] = useState<Artwork>(CURATED_ARTWORKS[0]);
  const [quickViewArtwork, setQuickViewArtwork] = useState<Artwork | null>(null);
  const [activeGalleryIdx, setActiveGalleryIdx] = useState<number>(0);
  const [escrowArtwork, setEscrowArtwork] = useState<Artwork | null>(null);
  const [submitOpen, setSubmitOpen] = useState<boolean>(false);
  const [saleDraft, setSaleDraft] = useState<ArtworkSaleDraft | null>(null);
  const [b2bItems, setB2BItems] = useState<B2BInventoryItem[]>([]);

  const [category, setCategory] = useState<(typeof CATEGORY_KEYS)[number]>("all");
  const [query, setQuery] = useState<string>("");

  const [copiedShareId, setCopiedShareId] = useState<string | null>(null);
  const [artistProfileArtwork, setArtistProfileArtwork] = useState<Artwork | null>(null);
  const [artistProfilesMap, setArtistProfilesMap] = useState<Record<string, ArtistProfile>>({});

  const loi25DialogRef = useRef<HTMLDialogElement | null>(null);
  const howItWorksDialogRef = useRef<HTMLDialogElement | null>(null);
  const quickViewDialogRef = useRef<HTMLDialogElement | null>(null);
  const uid = useId();

  const t = dictionary[lang];

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  useEffect(() => {
    if (theme === "dark") {
      document.documentElement.setAttribute("data-theme", "dark");
    } else {
      document.documentElement.removeAttribute("data-theme");
    }
  }, [theme]);

  useEffect(() => {
    const dlg = quickViewDialogRef.current;
    if (!dlg) return;
    if (quickViewArtwork && !dlg.open) {
      dlg.showModal();
    } else if (!quickViewArtwork && dlg.open) {
      dlg.close();
    }
  }, [quickViewArtwork]);

  useEffect(() => {
    const unsubAuth = onAuthStateChanged(auth, (u) => setUser(u));
    const q = fsQuery(collection(db, "artworks"), where("status", "in", ["available", "sold"]));
    const unsubArt = onSnapshot(
      q,
      (snap) => {
        const remote = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Artwork, "id">) }));
        remote.sort((a, b) => {
          const aSold = a.status === "sold" ? 1 : 0;
          const bSold = b.status === "sold" ? 1 : 0;
          if (aSold !== bSold) return aSold - bSold;
          return (a.createdAt || "").localeCompare(b.createdAt || "");
        });
        const merged = [...CURATED_ARTWORKS, ...remote];
        setArtworks(merged);
        setSelectedArtwork((prev) => (merged.some((r) => r.id === prev.id) ? prev : merged[0]));
      },
      (err) => {
        try {
          handleFirestoreError(err, OperationType.LIST, "artworks");
        } catch {
          // Keep curated works visible if rules are still propagating
        }
      }
    );
    const unsubProfiles = onSnapshot(
      collection(db, "artistProfiles"),
      (snap) => {
        const nextMap: Record<string, ArtistProfile> = {};
        snap.docs.forEach((d) => {
          nextMap[d.id] = { id: d.id, ...(d.data() as Omit<ArtistProfile, "id">) };
        });
        setArtistProfilesMap(nextMap);
      },
      () => {
        // Ignore until artistProfiles rules are active
      }
    );
    return () => {
      unsubAuth();
      unsubArt();
      unsubProfiles();
    };
  }, []);

  const switchTab = (nextTab: PortalTab) => {
    if (nextTab === activeTab) return;
    const doc = document as Document & {
      startViewTransition?: (cb: () => void) => void;
    };
    if (
      typeof doc.startViewTransition === "function" &&
      !window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      doc.startViewTransition(() => setActiveTab(nextTab));
    } else {
      setActiveTab(nextTab);
    }
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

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
    setQuickViewArtwork(null);
    setSelectedArtwork(art);
    switchTab("simulator");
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
    { id: "catalogue", label: t.nav.catalogue, icon: <Store className="h-3.5 w-3.5" aria-hidden="true" /> },
    { id: "simulator", label: t.nav.simulator, icon: <Frame className="h-3.5 w-3.5" aria-hidden="true" /> },
    {
      id: "b2b",
      label: t.nav.b2b,
      icon:
        user?.email?.toLowerCase() === "brochu.p@gmail.com" ? (
          <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
        ) : (
          <Lock className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
        ),
    },
    ...(user?.email?.toLowerCase() === "brochu.p@gmail.com"
      ? [
          {
            id: "admin" as PortalTab,
            label: lang === "fr" ? "Admin" : "Admin",
            icon: <Lock className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />,
          },
        ]
      : []),
  ];

  const spotlight = artworks[0] || CURATED_ARTWORKS[0];

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)] text-[var(--ink)]">
      {/* Architectural Top Bar */}
      <header className="sticky top-0 z-40 border-b border-[var(--border)] bg-[var(--bg)]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <button
            type="button"
            onClick={() => switchTab("catalogue")}
            className="text-left group"
          >
            <span className="font-serif-display block text-[1.6rem] font-semibold leading-none tracking-[0.22em] text-[var(--ink)] uppercase transition group-hover:text-[var(--accent)]">
              Oeuvralis
            </span>
            <span className="mt-1 block text-[10px] font-medium uppercase tracking-[0.18em] text-[var(--ink-muted)]">
              {t.brandTagline}
            </span>
          </button>

          <nav aria-label="Navigation principale" className="flex flex-wrap items-center gap-1 sm:gap-2">
            {navItems.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchTab(item.id)}
                  aria-current={active ? "page" : undefined}
                  className={`relative inline-flex min-h-[40px] items-center gap-2 px-3.5 py-2 text-xs font-medium tracking-wide transition ${
                    active
                      ? "text-[var(--ink)] font-semibold"
                      : "text-[var(--ink-muted)] hover:text-[var(--ink)]"
                  }`}
                >
                  {item.icon}
                  <span>{item.label}</span>
                  {active && (
                    <span
                      aria-hidden="true"
                      className="absolute inset-x-3 -bottom-[17px] h-[2px] bg-[var(--accent)]"
                    />
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSubmitOpen(true)}
              className="inline-flex h-9 items-center gap-1.5 bg-[var(--ink)] px-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--bg)] transition hover:bg-[var(--accent)] hover:text-white"
            >
              <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{lang === "fr" ? "Vendre" : "Sell"}</span>
            </button>

            {user ? (
              <button
                type="button"
                onClick={() => signOutUser()}
                title={user.email || ""}
                className="inline-flex h-9 items-center gap-1.5 border border-[var(--border)] bg-[var(--surface)] px-3 text-[11px] font-medium text-[var(--ink)] transition hover:border-[var(--accent)]"
              >
                <span className="max-w-[110px] truncate">{user.displayName || user.email}</span>
                <LogOut className="h-3.5 w-3.5 text-[var(--ink-muted)]" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => signInWithGoogle()}
                className="inline-flex h-9 items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                <LogIn className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                <span>{lang === "fr" ? "Connexion" : "Sign In"}</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setTheme((prev) => (prev === "light" ? "dark" : "light"))}
              aria-label={
                theme === "light"
                  ? lang === "fr"
                    ? "Passer en mode Nocturne Studio"
                    : "Switch to Nocturne Studio"
                  : lang === "fr"
                    ? "Passer en mode Galerie Jour"
                    : "Switch to Gallery Daylight"
              }
              title={theme === "light" ? "Nocturne Studio" : "Galerie Jour"}
              className="inline-flex h-9 w-9 items-center justify-center border border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
            >
              {theme === "light" ? (
                <Moon className="h-3.5 w-3.5" aria-hidden="true" />
              ) : (
                <Sun className="h-3.5 w-3.5" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setLang((prev) => (prev === "fr" ? "en" : "fr"))}
              aria-label={lang === "fr" ? "Switch to English" : "Passer en français"}
              className="inline-flex h-9 items-center gap-1.5 border border-[var(--border)] bg-[var(--surface)] px-3 text-[11px] font-semibold tracking-[0.12em] text-[var(--ink)] transition hover:border-[var(--accent)]"
            >
              <Globe className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
              <span>{lang === "fr" ? "EN" : "FR"}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="mx-auto w-full max-w-[1400px] flex-1 px-5 py-10 sm:px-8 sm:py-14">
        {activeTab === "catalogue" && (
          <div className="space-y-16 sm:space-y-20">
            {/* Editorial Curator's Spotlight Hero */}
            <section className="grid grid-cols-1 items-center gap-10 border-b border-[var(--border)] pb-14 lg:grid-cols-[1.15fr_0.85fr] lg:gap-16">
              <div className="space-y-7">
                <p className="gallery-eyebrow">
                  {lang === "fr"
                    ? "Exposition & Marché Secondaire • Montréal — Québec"
                    : "Curated Secondary Market • Montreal — Quebec"}
                </p>
                <h1 className="text-4xl font-medium leading-[1.06] tracking-[-0.02em] text-[var(--ink)] sm:text-5xl lg:text-[3.5rem]">
                  {t.hero.title}
                </h1>
                <p className="max-w-xl text-base leading-relaxed text-[var(--ink-secondary)]">
                  {t.hero.subtitle}
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => switchTab("simulator")}
                    className="inline-flex min-h-[48px] items-center gap-2.5 bg-[var(--ink)] px-6 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--bg)] transition hover:bg-[var(--accent)] hover:text-white"
                  >
                    <Frame className="h-4 w-4" aria-hidden="true" />
                    {t.hero.ctaSimulator}
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubmitOpen(true)}
                    className="inline-flex min-h-[48px] items-center gap-2 border border-[var(--border-strong)] bg-transparent px-6 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                  >
                    <PlusCircle className="h-4 w-4" aria-hidden="true" />
                    {t.hero.ctaAnalyzer}
                  </button>
                </div>

                {/* Architectural Proof Strip */}
                <dl className="grid grid-cols-3 gap-4 border-t border-[var(--border)] pt-6 text-xs">
                  <div>
                    <dt className="text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                      {lang === "fr" ? "Protection anti-copie" : "Anti-copy Shield"}
                    </dt>
                    <dd className="mt-1 font-medium text-[var(--ink)]">
                      SIMULATION + EXIF/XMP
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                      {lang === "fr" ? "Conformité" : "Compliance"}
                    </dt>
                    <dd className="mt-1 font-medium text-[var(--ink)]">
                      {lang === "fr" ? "Loi 25 Québec" : "Quebec Law 25"}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                      {lang === "fr" ? "Paiement" : "Checkout"}
                    </dt>
                    <dd className="mt-1 font-medium text-[var(--ink)]">
                      {lang === "fr" ? "Entiercement 48 h" : "48h Escrow Hold"}
                    </dd>
                  </div>
                </dl>
              </div>

              {/* Framed Gallery Centerpiece */}
              <figure className="space-y-4">
                <div
                  onClick={() => setQuickViewArtwork(spotlight)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => e.key === "Enter" && setQuickViewArtwork(spotlight)}
                  className="art-frame-card group relative cursor-pointer border border-[var(--border)] p-4 sm:p-6 transition duration-500 hover:-translate-y-0.5"
                >
                  <div className="overflow-hidden bg-[var(--surface-subtle)]">
                    <img
                      src={getArtworkImageSrc(spotlight)}
                      alt={`${spotlight.titre} — ${spotlight.artiste}`}
                      className="aspect-[4/3] w-full object-cover transition duration-700 group-hover:scale-[1.025]"
                    />
                  </div>
                </div>
                <figcaption className="flex flex-wrap items-baseline justify-between gap-2 px-1 text-xs">
                  <div>
                    <span className="font-semibold uppercase tracking-[0.12em] text-[var(--ink)]">
                      {spotlight.artiste}
                    </span>
                    <span className="mx-2 text-[var(--ink-muted)]">—</span>
                    <span className="font-serif-display text-sm italic text-[var(--ink-secondary)]">
                      {spotlight.titre}
                    </span>
                    <span className="ml-1.5 text-[var(--ink-muted)]">({spotlight.annee})</span>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="tabular-nums font-semibold text-[var(--ink)]">
                      {formatCAD(spotlight.prix_cad, lang)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleTryOnWall(spotlight)}
                      className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--accent)] hover:underline underline-offset-4"
                    >
                      {t.catalogue.tryOnWall}
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </figcaption>
              </figure>
            </section>

            {/* Museum Wall Catalogue */}
            <section aria-labelledby={`${uid}-cat-heading`} className="space-y-8">
              <div className="flex flex-col gap-5 border-b border-[var(--border)] pb-6 md:flex-row md:items-end md:justify-between">
                <div>
                  <p className="gallery-eyebrow">
                    {lang === "fr" ? "Sélection vérifiée" : "Curated Selection"}
                  </p>
                  <h2
                    id={`${uid}-cat-heading`}
                    className="mt-1 text-3xl font-medium tracking-tight text-[var(--ink)] sm:text-4xl"
                  >
                    {t.catalogue.heading}
                  </h2>
                </div>

                <search className="w-full md:w-80">
                  <label htmlFor={`${uid}-search`} className="sr-only">
                    {t.catalogue.searchPlaceholder}
                  </label>
                  <div className="relative">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]"
                      aria-hidden="true"
                    />
                    <input
                      id={`${uid}-search`}
                      type="search"
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                      placeholder={t.catalogue.searchPlaceholder}
                      className="min-h-[44px] w-full border-b border-[var(--border-strong)] bg-transparent pl-9 pr-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:border-[var(--accent)] focus:outline-none"
                    />
                  </div>
                </search>
              </div>

              {/* Minimalist Category Bar */}
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex flex-wrap gap-2" role="group" aria-label="Catégories">
                  {CATEGORY_KEYS.map((key) => {
                    const active = category === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setCategory(key)}
                        aria-pressed={active}
                        className={`min-h-[36px] border px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] transition ${
                          active
                            ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]"
                            : "border-[var(--border)] bg-transparent text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
                        }`}
                      >
                        {t.catalogue.categories[key]}
                      </button>
                    );
                  })}
                </div>
                <p className="tabular-nums text-xs text-[var(--ink-muted)]">
                  {filteredArtworks.length}{" "}
                  {lang === "fr"
                    ? filteredArtworks.length > 1
                      ? "œuvres disponibles"
                      : "œuvre disponible"
                    : filteredArtworks.length > 1
                      ? "works available"
                      : "work available"}
                </p>
              </div>

              {filteredArtworks.length === 0 ? (
                <p className="border border-[var(--border)] bg-[var(--surface)] p-12 text-center text-sm text-[var(--ink-muted)]">
                  {t.catalogue.empty}
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-x-9 gap-y-14 sm:grid-cols-2 lg:grid-cols-3">
                  {filteredArtworks.map((art) => (
                    <article key={art.id} className="group flex flex-col">
                      {/* Frameless Artwork on Museum Mat — Zero Badges Over the Painting */}
                      <div className="art-frame-card relative border border-[var(--border)] p-3.5 transition duration-500 group-hover:-translate-y-1">
                        <button
                          type="button"
                          onClick={() => setQuickViewArtwork(art)}
                          aria-label={`${art.titre} — ${art.artiste}`}
                          className="block w-full overflow-hidden bg-[var(--surface-subtle)] text-left"
                        >
                          <img
                            src={getArtworkImageSrc(art)}
                            alt={`${art.titre} — ${art.artiste}`}
                            className="aspect-[4/3] w-full object-cover transition duration-700 group-hover:scale-[1.03]"
                          />
                        </button>

                        {/* Whisper-quiet hover caption bar */}
                        <div className="mt-3 flex items-center justify-between border-t border-[var(--border)] pt-2.5 text-[11px]">
                          <button
                            type="button"
                            onClick={() => handleTryOnWall(art)}
                            className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-secondary)] transition hover:text-[var(--accent)]"
                          >
                            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                            {t.catalogue.tryOnWall}
                          </button>
                          <button
                            type="button"
                            onClick={() => setQuickViewArtwork(art)}
                            className="font-medium text-[var(--ink-muted)] transition hover:text-[var(--ink)]"
                          >
                            {lang === "fr" ? "Fiche complète →" : "Viewing Room →"}
                          </button>
                        </div>
                      </div>

                      {/* Exhibition Wall Placard */}
                      <div className="mt-4 flex flex-1 flex-col justify-between space-y-3 px-0.5">
                        <div className="space-y-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[var(--ink)]">
                              {art.artiste}
                            </p>
                            <span className="tabular-nums text-[11px] text-[var(--ink-muted)]">
                              {art.annee}
                            </span>
                          </div>
                          <h3 className="font-serif-display text-xl italic leading-snug text-[var(--ink)]">
                            {art.titre}
                          </h3>
                          <p className="text-xs text-[var(--ink-secondary)]">
                            {lang === "fr" ? art.medium_fr : art.medium_en}
                          </p>
                          <p className="text-[11px] text-[var(--ink-muted)]">
                            {art.dimensions_cm} · {art.region_qc}
                          </p>
                          {(art.has_original_frame || art.framed_image_url) ? (
                            <p className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">
                              <Frame className="h-3 w-3" aria-hidden="true" />
                              {lang === "fr"
                                ? art.framed_image_url
                                  ? "Avec cadre d'origine · Photo encadrée disponible"
                                  : "Vendue avec cadre d'origine"
                                : art.framed_image_url
                                  ? "Original frame included · Framed view available"
                                  : "Sold with original frame"}
                            </p>
                          ) : art.has_original_frame === false ? (
                            <p className="text-[10px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                              {lang === "fr" ? "Œuvre vendue sans cadre" : "Sold unframed"}
                            </p>
                          ) : null}
                          {hasArtistProfile(art, artistProfilesMap[normalizeArtistSlug(art.artiste)]) && (
                            <button
                              type="button"
                              onClick={() => setArtistProfileArtwork(art)}
                              className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--accent)] underline underline-offset-4 transition hover:text-[var(--ink)]"
                            >
                              <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
                              {lang === "fr"
                                ? "En savoir plus sur l'artiste"
                                : "Learn more about the artist"}
                            </button>
                          )}
                        </div>

                        {/* Price & Action */}
                        <div className="space-y-2.5 border-t border-[var(--border)] pt-3">
                          <div className="flex items-center justify-between gap-3 pt-1">
                            <div>
                              <span className="tabular-nums text-base font-semibold text-[var(--ink)]">
                                {formatCAD(art.prix_cad, lang)}
                              </span>
                              {art.validation_humaine_requise && (
                                <span className="mt-0.5 flex items-center gap-1 text-[10px] font-medium text-[var(--accent)]">
                                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                                  {t.catalogue.humanReview}
                                </span>
                              )}
                            </div>

                            {art.status === "sold" ? (
                              <span className="inline-flex min-h-[38px] items-center gap-1.5 border border-red-600/40 bg-red-600/10 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-red-700">
                                <span className="h-2 w-2 rounded-full bg-red-600" aria-hidden="true" />
                                {lang === "fr" ? "Vendue" : "Sold"}
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setEscrowArtwork(art)}
                                className="inline-flex min-h-[38px] items-center gap-1.5 border border-[var(--ink)] bg-transparent px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink)] transition hover:bg-[var(--ink)] hover:text-[var(--bg)]"
                              >
                                <Lock className="h-3 w-3" aria-hidden="true" />
                                {lang === "fr" ? "Acquérir" : "Acquire"}
                              </button>
                            )}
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

        {activeTab === "b2b" && (
          <B2BModule
            lang={lang}
            user={user}
            items={b2bItems}
            onAddItem={handleAddB2BItem}
            onMarkPublished={handleMarkB2BPublished}
          />
        )}

        {activeTab === "admin" && (
          <AdminModule
            lang={lang}
            user={user}
            onAddToB2B={handleAddB2BItem}
            onPrefillSale={(draft) => {
              setSaleDraft(draft);
              setSubmitOpen(true);
            }}
          />
        )}
      </main>

      {/* Editorial Footer */}
      <footer className="mt-16 border-t border-[var(--border)] bg-[var(--surface)]">
        <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-between gap-4 px-5 py-7 text-xs text-[var(--ink-muted)] sm:px-8">
          <div className="flex items-center gap-3">
            <span className="font-serif-display text-sm font-semibold tracking-[0.18em] text-[var(--ink)] uppercase">
              Oeuvralis
            </span>
            <span aria-hidden="true">·</span>
            <p>{t.footer.rights}</p>
          </div>
          <div className="flex flex-wrap items-center gap-5">
            <button
              type="button"
              onClick={() => howItWorksDialogRef.current?.showModal()}
              className="inline-flex items-center gap-1.5 font-medium text-[var(--ink-secondary)] underline underline-offset-4 hover:text-[var(--accent)]"
            >
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
              {lang === "fr" ? "Comment ça marche · Authenticité & Retours" : "How It Works · Authenticity & Returns"}
            </button>
            <button
              type="button"
              onClick={() => loi25DialogRef.current?.showModal()}
              className="inline-flex items-center gap-1.5 font-medium text-[var(--accent)] underline underline-offset-4 hover:text-[var(--accent-hover)]"
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              {t.footer.loi25Btn}
            </button>
          </div>
        </div>
      </footer>

      {/* Private Viewing Room (Artwork Quick-View) Native <dialog> */}
      <dialog
        ref={quickViewDialogRef}
        aria-labelledby={`${uid}-qv-title`}
        onClose={() => {
          setQuickViewArtwork(null);
          setActiveGalleryIdx(0);
        }}
        style={{ maxWidth: "min(94vw, 920px)" }}
      >
        {quickViewArtwork && (() => {
          const gallery = getArtworkGallery(quickViewArtwork);
          const currentImg = gallery[activeGalleryIdx] || gallery[0];
          return (
          <div className="grid grid-cols-1 md:grid-cols-[1.1fr_0.9fr]">
            <div className="flex flex-col items-center justify-center gap-4 bg-[var(--surface-subtle)] p-6 sm:p-8">
              <img
                src={currentImg?.url || getArtworkImageSrc(quickViewArtwork)}
                alt={`${quickViewArtwork.titre} — ${quickViewArtwork.artiste}`}
                className="max-h-[430px] w-full object-contain shadow-lg"
              />
              {gallery.length > 1 && (
                <div className="flex w-full flex-wrap items-center justify-center gap-1.5">
                  {gallery.map((gItem, idx) => (
                    <button
                      key={gItem.url}
                      type="button"
                      onClick={() => setActiveGalleryIdx(idx)}
                      className={`flex items-center gap-1.5 border p-1 pr-2.5 text-[10px] font-semibold uppercase tracking-[0.08em] transition ${
                        idx === activeGalleryIdx
                          ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]"
                          : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--ink)]"
                      }`}
                    >
                      <img src={gItem.url} alt="" className="h-7 w-7 object-cover" />
                      <span>{lang === "fr" ? gItem.label_fr : gItem.label_en}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <div className="flex flex-col justify-between p-6 sm:p-8 space-y-6">
              <div className="space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="gallery-eyebrow">{quickViewArtwork.artiste}</p>
                    <h1
                      id={`${uid}-qv-title`}
                      className="mt-1 font-serif-display text-3xl italic leading-tight text-[var(--ink)]"
                    >
                      {quickViewArtwork.titre}
                    </h1>
                    {hasArtistProfile(
                      quickViewArtwork,
                      artistProfilesMap[normalizeArtistSlug(quickViewArtwork.artiste)]
                    ) && (
                      <button
                        type="button"
                        onClick={() => {
                          const target = quickViewArtwork;
                          setQuickViewArtwork(null);
                          setArtistProfileArtwork(target);
                        }}
                        className="mt-2 inline-flex items-center gap-1.5 border border-[var(--accent)] bg-[var(--accent-soft)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--accent)] transition hover:bg-[var(--accent)] hover:text-white"
                      >
                        <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
                        {lang === "fr"
                          ? "En savoir plus sur l'artiste"
                          : "Learn more about the artist"}
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => quickViewDialogRef.current?.close()}
                    aria-label={t.escrow.closeBtn}
                    className="border border-[var(--border)] p-2 text-[var(--ink-muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                </div>

                <dl className="space-y-2.5 border-y border-[var(--border)] py-4 text-xs">
                  <div className="flex justify-between gap-4">
                    <dt className="text-[var(--ink-muted)]">{lang === "fr" ? "Année" : "Year"}</dt>
                    <dd className="tabular-nums font-medium text-[var(--ink)]">{quickViewArtwork.annee}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-[var(--ink-muted)]">{lang === "fr" ? "Médium" : "Medium"}</dt>
                    <dd className="text-right font-medium text-[var(--ink)]">
                      {lang === "fr" ? quickViewArtwork.medium_fr : quickViewArtwork.medium_en}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-[var(--ink-muted)]">
                      {lang === "fr" ? "Grandeur de l'œuvre" : "Artwork Size"}
                    </dt>
                    <dd className="text-right font-medium text-[var(--ink)]">{quickViewArtwork.dimensions_cm}</dd>
                  </div>
                  <div className="flex justify-between gap-4">
                    <dt className="text-[var(--ink-muted)]">{lang === "fr" ? "Encadrement" : "Framing"}</dt>
                    <dd className="text-right font-semibold text-[var(--accent)]">
                      {quickViewArtwork.has_original_frame || quickViewArtwork.framed_image_url
                        ? lang === "fr"
                          ? "Cadre d'origine inclus"
                          : "Original frame included"
                        : lang === "fr"
                          ? "Vendue sans cadre"
                          : "Sold unframed"}
                    </dd>
                  </div>
                  {quickViewArtwork.framed_dimensions && (
                    <div className="flex justify-between gap-4">
                      <dt className="text-[var(--ink-muted)]">
                        {lang === "fr" ? "Grandeur avec cadre" : "Framed Size"}
                      </dt>
                      <dd className="text-right font-medium text-[var(--ink)]">
                        {quickViewArtwork.framed_dimensions}
                      </dd>
                    </div>
                  )}
                  {quickViewArtwork.frame_composition && (
                    <div className="flex justify-between gap-4">
                      <dt className="text-[var(--ink-muted)]">
                        {lang === "fr" ? "Composition du cadre" : "Frame Composition"}
                      </dt>
                      <dd className="text-right font-medium text-[var(--ink)]">
                        {quickViewArtwork.frame_composition}
                      </dd>
                    </div>
                  )}
                  {quickViewArtwork.region_qc && (
                    <div className="flex justify-between gap-4">
                      <dt className="text-[var(--ink-muted)]">
                        {lang === "fr" ? "Localisation (ville)" : "Location (City)"}
                      </dt>
                      <dd className="text-right font-medium text-[var(--ink)]">
                        {quickViewArtwork.region_qc}
                      </dd>
                    </div>
                  )}
                  <div className="flex justify-between gap-4">
                    <dt className="text-[var(--ink-muted)]">{lang === "fr" ? "Provenance" : "Provenance"}</dt>
                    <dd className="text-right font-medium text-[var(--ink)]">
                      {lang === "fr" ? quickViewArtwork.provenance_fr : quickViewArtwork.provenance_en}
                    </dd>
                  </div>
                  {quickViewArtwork.artist_status && (
                    <div className="flex justify-between gap-4">
                      <dt className="text-[var(--ink-muted)]">{lang === "fr" ? "Artiste" : "Artist Status"}</dt>
                      <dd className="text-right font-medium text-[var(--ink)]">
                        {quickViewArtwork.artist_status}
                      </dd>
                    </div>
                  )}
                  {quickViewArtwork.artist_catalog_ref && (
                    <div className="flex justify-between gap-4">
                      <dt className="text-[var(--ink-muted)]">
                        {lang === "fr" ? "Répertoire canadien" : "Canadian Directory"}
                      </dt>
                      <dd className="text-right font-medium text-[var(--ink)]">
                        {quickViewArtwork.artist_catalog_ref}
                      </dd>
                    </div>
                  )}
                  {quickViewArtwork.artist_website && (
                    <div className="flex justify-between gap-4">
                      <dt className="text-[var(--ink-muted)]">{lang === "fr" ? "Site / Référence" : "Website"}</dt>
                      <dd className="text-right">
                        <a
                          href={quickViewArtwork.artist_website}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] hover:underline"
                        >
                          {lang === "fr" ? "Consulter la fiche artiste" : "View Artist Profile"}
                          <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                        </a>
                      </dd>
                    </div>
                  )}
                </dl>

                <div className="flex items-baseline justify-between">
                  <span className="text-xs uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                    {lang === "fr" ? "Prix demandé" : "Asking Price"}
                  </span>
                  <span className="tabular-nums text-2xl font-semibold text-[var(--ink)]">
                    {formatCAD(quickViewArtwork.prix_cad, lang)}
                  </span>
                </div>
              </div>

              <div className="flex flex-col gap-2.5">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => handleTryOnWall(quickViewArtwork)}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 border border-[var(--border-strong)] bg-transparent px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                  >
                    <Frame className="h-4 w-4 shrink-0" aria-hidden="true" />
                    {t.catalogue.tryOnWall}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        const url = `${window.location.origin}/oeuvre/${quickViewArtwork.id}`;
                        if (navigator.clipboard) {
                          await navigator.clipboard.writeText(url);
                          setCopiedShareId(quickViewArtwork.id);
                          setTimeout(() => setCopiedShareId(null), 2500);
                        }
                      } catch {
                        // ignore clipboard errors
                      }
                    }}
                    className="inline-flex min-h-[44px] items-center justify-center gap-1.5 border border-[var(--border-strong)] bg-transparent px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                  >
                    {copiedShareId === quickViewArtwork.id ? (
                      <Check className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                    ) : (
                      <Share2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                    )}
                    {copiedShareId === quickViewArtwork.id
                      ? lang === "fr" ? "Lien copié !" : "Copied!"
                      : lang === "fr" ? "Copier le lien" : "Copy Link"}
                  </button>
                </div>
                {quickViewArtwork.status === "sold" ? (
                  <div className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 border border-red-600/40 bg-red-600/10 px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-red-700">
                    <span className="h-2 w-2 rounded-full bg-red-600" aria-hidden="true" />
                    {lang === "fr" ? "Œuvre vendue" : "Artwork Sold"}
                  </div>
                ) : (
                  <button
                    type="button"
                    autoFocus
                    onClick={() => {
                      const art = quickViewArtwork;
                      setQuickViewArtwork(null);
                      setEscrowArtwork(art);
                    }}
                    className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 bg-[var(--ink)] px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--bg)] transition hover:bg-[var(--accent)] hover:text-white"
                  >
                    <Lock className="h-4 w-4" aria-hidden="true" />
                    {t.catalogue.buyEscrow}
                  </button>
                )}
              </div>
            </div>
          </div>
          );
        })()}
      </dialog>

      {/* Comment ça marche · Authenticité & Retours (Québec) Native <dialog> */}
      <dialog
        ref={howItWorksDialogRef}
        aria-labelledby={`${uid}-hiw-title`}
        style={{ maxWidth: "min(94vw, 720px)" }}
      >
        <div className="p-6 sm:p-8 space-y-5">
          <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
            <div>
              <p className="gallery-eyebrow">
                {lang === "fr" ? "Confiance & Transparence · Québec" : "Trust & Transparency · Quebec"}
              </p>
              <h1 id={`${uid}-hiw-title`} className="mt-1 text-2xl font-semibold text-[var(--ink)]">
                {lang === "fr"
                  ? "Comment ça marche · Authenticité & Retours"
                  : "How It Works · Authenticity & Returns"}
              </h1>
            </div>
            <button
              type="button"
              onClick={() => howItWorksDialogRef.current?.close()}
              aria-label={t.escrow.closeBtn}
              className="border border-[var(--border)] p-2 text-[var(--ink-muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-xs leading-relaxed">
            <div className="border border-[var(--border)] bg-[var(--surface-elevated)] p-4 space-y-2">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">
                {lang === "fr" ? "1. Pour les acheteurs" : "1. For Buyers"}
              </h2>
              <ul className="list-disc pl-4 space-y-1.5 text-[var(--ink-secondary)]">
                <li>
                  {lang === "fr"
                    ? "Chaque œuvre affiche la toile seule au catalogue, avec mention claire de l'encadrement et photo du cadre d'origine lorsque disponible."
                    : "Every listing shows the clean canvas on the gallery wall, with clear framing status and original framed view when included."}
                </li>
                <li>
                  {lang === "fr"
                    ? "Testez le rendu sur votre propre mur grâce au Simulateur 3D (avec cadre d'origine ou cadres simulés)."
                    : "Preview the work on your own wall using the 3D Wall Simulator (original frame or simulated frames)."}
                </li>
                <li>
                  {lang === "fr"
                    ? "Soumettez une demande d'acquisition : nous confirmons la disponibilité, le règlement (virement Interac / bancaire) et la livraison assurée au Québec sous 24 h."
                    : "Submit an acquisition inquiry: we confirm availability, payment (Interac / wire), and insured Quebec delivery within 24h."}
                </li>
              </ul>
            </div>

            <div className="border border-[var(--border)] bg-[var(--surface-elevated)] p-4 space-y-2">
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">
                {lang === "fr" ? "2. Pour les vendeurs" : "2. For Sellers"}
              </h2>
              <ul className="list-disc pl-4 space-y-1.5 text-[var(--ink-secondary)]">
                <li>
                  {lang === "fr"
                    ? "Soumettez votre œuvre via « Vendre » avec photos (recto, signature, verso/étiquette) et dimensions en pouces."
                    : "Submit your artwork via 'Sell' with photos (front, signature, back/label) and dimensions in inches."}
                </li>
                <li>
                  {lang === "fr"
                    ? "Notre équipe optimise la qualité des photos (suppression des reflets de vitre), vérifie la cote de l'artiste dans les répertoires canadiens (Guide Vallée, RCIP/CHIN, MacDonald, MNBAQ) et échange avec vous avant mise en ligne."
                    : "Our team optimizes photos (glare removal), researches Canadian art directories (Guide Vallée, CHIN, MacDonald, MNBAQ), and contacts you before listing."}
                </li>
                <li>
                  {lang === "fr"
                    ? "Vos coordonnées restent strictement confidentielles (Loi 25) et ne sont jamais publiées au catalogue."
                    : "Your contact details remain strictly private (Quebec Law 25) and are never exposed publicly."}
                </li>
              </ul>
            </div>
          </div>

          <div className="border-l-2 border-[var(--accent)] bg-[var(--accent-soft)] p-4 text-xs leading-relaxed text-[var(--ink-secondary)] space-y-1.5">
            <p className="font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">
              {lang === "fr" ? "Politique d'authenticité & d'inspection (48 h)" : "Authenticity & 48h Inspection Policy"}
            </p>
            <p>
              {lang === "fr"
                ? "Les descriptions, provenances et références présentées sur la plateforme sont préparées avec soin à titre informatif et ne remplacent pas un certificat officiel d'authenticité. Chaque œuvre bénéficie d'une fiche transparente (provenance, état, références canadiennes) et d'une mise en relation directe entre vendeur et acquéreur."
                : "Descriptions, provenance notes, and directory references on the platform are prepared carefully for informational purposes and do not replace an official certificate of authenticity. Every work includes transparent details and direct buyer-seller introductions."}
            </p>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => howItWorksDialogRef.current?.close()}
              className="min-h-[42px] bg-[var(--ink)] px-5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--bg)]"
            >
              {t.escrow.closeBtn}
            </button>
          </div>
        </div>
      </dialog>

      {/* Submit Artwork (Sculptures, Paintings & Other) Native <dialog> */}
      <SubmitArtworkDialog
        lang={lang}
        open={submitOpen}
        initialDraft={saleDraft}
        onClose={() => {
          setSubmitOpen(false);
          setSaleDraft(null);
        }}
        onSubmitted={(created, isPendingReview) => {
          if (!isPendingReview) {
            setArtworks((prev) => [...prev.filter((a) => a.id !== created.id), created]);
          }
        }}
      />

      {/* Escrow Native <dialog> */}
      <EscrowDialog
        lang={lang}
        artwork={escrowArtwork}
        onClose={() => setEscrowArtwork(null)}
      />

      {/* Loi 25 Native <dialog> */}
      <dialog ref={loi25DialogRef} aria-labelledby={`${uid}-loi25-title`}>
        <div className="p-6 sm:p-8 space-y-5">
          <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
            <div>
              <p className="gallery-eyebrow">Québec · Loi 25</p>
              <h1 id={`${uid}-loi25-title`} className="mt-1 text-2xl font-semibold text-[var(--ink)]">
                {t.footer.modalTitle}
              </h1>
            </div>
            <button
              type="button"
              onClick={() => loi25DialogRef.current?.close()}
              aria-label={t.escrow.closeBtn}
              className="border border-[var(--border)] p-2 text-[var(--ink-muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <ul className="list-disc space-y-3 pl-5 text-sm leading-relaxed text-[var(--ink-secondary)]">
            {t.footer.modalPoints.map((pt, i) => (
              <li key={i}>{pt}</li>
            ))}
          </ul>
          <div className="flex justify-end pt-2">
            <button
              type="button"
              autoFocus
              onClick={() => loi25DialogRef.current?.close()}
              className="min-h-[42px] bg-[var(--ink)] px-5 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--bg)] hover:bg-[var(--accent)] hover:text-white"
            >
              {t.escrow.closeBtn}
            </button>
          </div>
        </div>
      </dialog>
      <ArtistProfileDialog
        lang={lang}
        artwork={artistProfileArtwork}
        artistProfile={
          artistProfileArtwork
            ? artistProfilesMap[normalizeArtistSlug(artistProfileArtwork.artiste)] || null
            : null
        }
        onClose={() => setArtistProfileArtwork(null)}
      />
    </div>
  );
}
