"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { addDoc, collection } from "firebase/firestore";
import { CheckCircle2, ExternalLink, PlusCircle, X } from "lucide-react";
import {
  OperationType,
  auth,
  db,
  handleFirestoreError,
  signInWithGoogle,
} from "@/lib/firebase";
import { Artwork, Lang } from "@/lib/types";

interface SubmitArtworkDialogProps {
  lang: Lang;
  open: boolean;
  onClose: () => void;
  onSubmitted: (artwork: Artwork, isPendingReview: boolean) => void;
}

const ARTWORK_TYPES = [
  { id: "contemporain", fr: "Peinture / Tableau contemporain", en: "Contemporary Painting" },
  { id: "paysage", fr: "Peinture — Paysage québécois", en: "Painting — Quebec Landscape" },
  { id: "abstrait", fr: "Peinture — Abstrait", en: "Painting — Abstract" },
  { id: "sculpture", fr: "Sculpture (bronze, pierre, bois, céramique…)", en: "Sculpture (bronze, stone, wood, ceramic…)" },
  { id: "patrimoine", fr: "Œuvre patrimoniale / Succession", en: "Heritage / Estate Work" },
  { id: "autre", fr: "Photographie, estampe, verre, tapisserie ou autre", en: "Photography, print, glass, textile or other" },
] as const;

export default function SubmitArtworkDialog({
  lang,
  open,
  onClose,
  onSubmitted,
}: SubmitArtworkDialogProps) {
  const uid = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const isFr = lang === "fr";

  const [categorie, setCategorie] = useState<string>("sculpture");
  const [artiste, setArtiste] = useState("");
  const [titre, setTitre] = useState("");
  const [annee, setAnnee] = useState(String(new Date().getFullYear()));
  const [medium, setMedium] = useState("");
  const [dimensions, setDimensions] = useState("");
  const [poidsEdition, setPoidsEdition] = useState("");
  const [frameOrBase, setFrameOrBase] = useState<"none" | "included">("none");
  const [frameComposition, setFrameComposition] = useState("");
  const [prixCad, setPrixCad] = useState("");
  const [regionQc, setRegionQc] = useState("Montréal, QC");
  const [provenance, setProvenance] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [externalAuthUrl, setExternalAuthUrl] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState("");

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open && !dlg.open) {
      setError("");
      setSuccessMsg("");
      setExternalAuthUrl(null);
      dlg.showModal();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  const is3D = categorie === "sculpture" || categorie === "autre";

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const priceNum = Number(prixCad);
    if (!artiste.trim() || !titre.trim() || !medium.trim() || Number.isNaN(priceNum) || priceNum <= 0) {
      setError(
        isFr
          ? "Veuillez remplir l'artiste, le titre, le médium/matériau et un prix valide en $ CA."
          : "Please fill in the artist, title, medium/material, and a valid CAD price."
      );
      return;
    }

    setLoading(true);
    setError("");
    setExternalAuthUrl(null);

    try {
      let currentUser = auth.currentUser;
      if (!currentUser) {
        const signInRes = await signInWithGoogle();
        if (signInRes.needsExternalBrowser && signInRes.standaloneUrl) {
          setExternalAuthUrl(signInRes.standaloneUrl);
          setError(
            isFr
              ? "La fenêtre de connexion Google a été bloquée. Ouvrez le portail dans un onglet dédié pour vous connecter."
              : "Google Sign-In popup was blocked. Open the portal in a browser tab to sign in."
          );
          return;
        }
        if (!signInRes.user) {
          setError(
            signInRes.error ||
              (isFr
                ? "Connexion Google requise pour mettre une œuvre en vente."
                : "Google Sign-In is required to list an artwork for sale.")
          );
          return;
        }
        currentUser = signInRes.user;
      }

      const needsHuman = priceNum >= 2500;
      const fullMedium = [
        medium.trim(),
        poidsEdition.trim() ? `(${poidsEdition.trim()})` : "",
        frameOrBase === "included"
          ? frameComposition.trim()
            ? `${is3D ? (isFr ? "Socle" : "Plinth") : (isFr ? "Cadre" : "Frame")}: ${frameComposition.trim()}`
            : is3D
              ? isFr ? "Avec socle" : "With plinth"
              : isFr ? "Encadrée" : "Framed"
          : "",
      ]
        .filter(Boolean)
        .join(" · ")
        .slice(0, 160);

      const payload = {
        ownerUid: currentUser.uid,
        titre: titre.trim().slice(0, 160),
        artiste: artiste.trim().slice(0, 120),
        annee: (annee.trim() || String(new Date().getFullYear())).slice(0, 16),
        medium_fr: fullMedium,
        medium_en: fullMedium,
        dimensions_cm: (dimensions.trim() || (is3D ? "35 × 20 × 20 cm" : "76 × 61 cm")).slice(0, 80),
        prix_cad: priceNum,
        region_qc: (regionQc.trim() || "Québec, QC").slice(0, 120),
        provenance_fr: (provenance.trim() || "Collection particulière — Vendeur vérifié").slice(0, 240),
        provenance_en: (provenance.trim() || "Private collection — Verified seller").slice(0, 240),
        indice_confiance: 85,
        validation_humaine_requise: needsHuman,
        status: needsHuman ? "pending_review" : "available",
        categorie,
        image_key: categorie === "sculpture" ? "boreal" : categorie === "autre" ? "vieuxport" : "charlevoix",
        source_b2b: false,
        createdAt: new Date().toISOString(),
      };

      const docRef = await addDoc(collection(db, "artworks"), payload);
      const created: Artwork = { id: docRef.id, ...payload };
      onSubmitted(created, needsHuman);

      setSuccessMsg(
        needsHuman
          ? isFr
            ? `« ${created.titre} » a été enregistrée dans Firestore en statut pending_review (contre-expertise humaine requise au-delà de 2 500 $ CA).`
            : `"${created.titre}" was saved to Firestore with status pending_review (human appraisal required above CAD $2,500).`
          : isFr
            ? `« ${created.titre} » a été publiée dans Cloud Firestore et apparaît maintenant dans le catalogue.`
            : `"${created.titre}" has been published to Cloud Firestore and is now live in the catalogue.`
      );

      setArtiste("");
      setTitre("");
      setMedium("");
      setDimensions("");
      setPoidsEdition("");
      setFrameComposition("");
      setPrixCad("");
      setProvenance("");
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, "artworks");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Erreur lors de la publication");
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={`${uid}-title`}
      onClose={onClose}
      style={{ maxWidth: "min(94vw, 760px)" }}
    >
      <div className="p-6 sm:p-8 space-y-5">
        <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
          <div>
            <p className="gallery-eyebrow">
              {isFr ? "Mise en vente · Peintures, Sculptures & Objets d'art" : "Sell · Paintings, Sculptures & Fine Art"}
            </p>
            <h1 id={`${uid}-title`} className="mt-1 text-2xl font-semibold text-[var(--ink)]">
              {isFr ? "Soumettre une œuvre d'art à la revente" : "Submit an Artwork for Resale"}
            </h1>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label={isFr ? "Fermer" : "Close"}
            className="border border-[var(--border)] p-2 text-[var(--ink-muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {successMsg ? (
          <div className="space-y-4">
            <div className="flex items-start gap-3 border border-emerald-600/40 bg-emerald-600/10 p-4 text-sm text-[var(--ink)]">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" aria-hidden="true" />
              <p>{successMsg}</p>
            </div>
            <div className="flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setSuccessMsg("")}
                className="min-h-[42px] border border-[var(--border-strong)] px-4 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink)]"
              >
                {isFr ? "Soumettre une autre œuvre" : "Submit Another Work"}
              </button>
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                className="min-h-[42px] bg-[var(--ink)] px-5 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--bg)]"
              >
                {isFr ? "Fermer" : "Close"}
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <label htmlFor={`${uid}-cat`} className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
                {isFr ? "Type d'œuvre *" : "Artwork Type *"}
              </label>
              <select
                id={`${uid}-cat`}
                value={categorie}
                onChange={(e) => setCategorie(e.target.value)}
                className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
              >
                {ARTWORK_TYPES.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {isFr ? opt.fr : opt.en}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor={`${uid}-artist`} className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
                  {isFr ? "Artiste / Sculpteur *" : "Artist / Sculptor *"}
                </label>
                <input
                  id={`${uid}-artist`}
                  type="text"
                  required
                  maxLength={120}
                  value={artiste}
                  onChange={(e) => setArtiste(e.target.value)}
                  placeholder={isFr ? "Nom de l'artiste" : "Artist name"}
                  className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor={`${uid}-title-in`} className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
                  {isFr ? "Titre de l'œuvre *" : "Artwork Title *"}
                </label>
                <input
                  id={`${uid}-title-in`}
                  type="text"
                  required
                  maxLength={160}
                  value={titre}
                  onChange={(e) => setTitre(e.target.value)}
                  placeholder={isFr ? "Titre ou Sans titre" : "Title or Untitled"}
                  className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-1.5 sm:col-span-2">
                <label htmlFor={`${uid}-med`} className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
                  {is3D
                    ? isFr ? "Matériaux & technique (bronze, marbre, bois…) *" : "Materials & technique *"
                    : isFr ? "Médium & support *" : "Medium & support *"}
                </label>
                <input
                  id={`${uid}-med`}
                  type="text"
                  required
                  maxLength={120}
                  value={medium}
                  onChange={(e) => setMedium(e.target.value)}
                  placeholder={
                    is3D
                      ? isFr ? "Bronze patiné à la cire perdue, marbre de Carrare…" : "Lost-wax patinated bronze, marble…"
                      : isFr ? "Huile sur toile de lin" : "Oil on linen canvas"
                  }
                  className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor={`${uid}-year`} className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
                  {isFr ? "Année" : "Year"}
                </label>
                <input
                  id={`${uid}-year`}
                  type="text"
                  maxLength={16}
                  value={annee}
                  onChange={(e) => setAnnee(e.target.value)}
                  className="tabular-nums min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <label htmlFor={`${uid}-dims`} className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
                  {is3D ? (isFr ? "Dimensions (H × L × P)" : "Dimensions (H × W × D)") : isFr ? "Dimensions" : "Dimensions"}
                </label>
                <input
                  id={`${uid}-dims`}
                  type="text"
                  maxLength={80}
                  value={dimensions}
                  onChange={(e) => setDimensions(e.target.value)}
                  placeholder={is3D ? "42 × 24 × 18 cm" : "91 × 66 cm"}
                  className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor={`${uid}-wt`} className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
                  {is3D ? (isFr ? "Poids / Tirage (ex. 8 kg, 3/8)" : "Weight / Edition") : isFr ? "Tirage / Édition" : "Edition"}
                </label>
                <input
                  id={`${uid}-wt`}
                  type="text"
                  maxLength={60}
                  value={poidsEdition}
                  onChange={(e) => setPoidsEdition(e.target.value)}
                  placeholder={is3D ? "6,5 kg · 2/8 fonderie" : isFr ? "Pièce unique" : "Unique work"}
                  className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor={`${uid}-price`} className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
                  {isFr ? "Prix demandé ($ CA) *" : "Asking Price (CAD) *"}
                </label>
                <input
                  id={`${uid}-price`}
                  type="text"
                  inputMode="numeric"
                  required
                  value={prixCad}
                  onChange={(e) => setPrixCad(e.target.value)}
                  placeholder="2200"
                  className="tabular-nums min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor={`${uid}-fb`} className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
                  {is3D ? (isFr ? "Socle / Base" : "Plinth / Base") : isFr ? "Encadrement" : "Frame"}
                </label>
                <select
                  id={`${uid}-fb`}
                  value={frameOrBase}
                  onChange={(e) => setFrameOrBase(e.target.value as "none" | "included")}
                  className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
                >
                  <option value="none">{is3D ? (isFr ? "Sans socle" : "No plinth") : isFr ? "Non encadrée" : "Unframed"}</option>
                  <option value="included">{is3D ? (isFr ? "Socle inclus" : "Plinth included") : isFr ? "Cadre inclus" : "Framed"}</option>
                </select>
              </div>
              {frameOrBase === "included" ? (
                <div className="space-y-1.5">
                  <label htmlFor={`${uid}-fc`} className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
                    {is3D ? (isFr ? "Composition du socle" : "Plinth material") : isFr ? "Composition du cadre" : "Frame material"}
                  </label>
                  <input
                    id={`${uid}-fc`}
                    type="text"
                    maxLength={80}
                    value={frameComposition}
                    onChange={(e) => setFrameComposition(e.target.value)}
                    placeholder={is3D ? "Marbre noir / granit" : "Bois massif doré à la feuille"}
                    className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
                  />
                </div>
              ) : (
                <div className="space-y-1.5">
                  <label htmlFor={`${uid}-reg`} className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
                    {isFr ? "Localisation (Québec)" : "Location (Quebec)"}
                  </label>
                  <input
                    id={`${uid}-reg`}
                    type="text"
                    maxLength={120}
                    value={regionQc}
                    onChange={(e) => setRegionQc(e.target.value)}
                    className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
                  />
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor={`${uid}-prov`} className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
                {isFr ? "Provenance / Facture / Certificat existant" : "Provenance / Invoice / Existing Certificate"}
              </label>
              <input
                id={`${uid}-prov`}
                type="text"
                maxLength={240}
                value={provenance}
                onChange={(e) => setProvenance(e.target.value)}
                placeholder={isFr ? "Galerie d'origine, succession familiale, facture disponible…" : "Original gallery, family estate, invoice available…"}
                className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
              />
            </div>

            {error && (
              <div role="alert" className="space-y-2 border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-600">
                <p>{error}</p>
                {externalAuthUrl && (
                  <a
                    href={externalAuthUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 font-semibold underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    {isFr ? "Ouvrir dans le navigateur pour se connecter" : "Open in Browser to Sign In"}
                  </a>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
              <p className="text-[11px] text-[var(--ink-muted)]">
                {isFr
                  ? "Les œuvres ≥ 2 500 $ CA passent automatiquement en vérification humaine (pending_review)."
                  : "Works ≥ CAD $2,500 automatically enter human appraisal (pending_review)."}
              </p>
              <button
                type="submit"
                disabled={loading}
                className="inline-flex min-h-[46px] items-center gap-2 bg-[var(--ink)] px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--bg)] transition hover:bg-[var(--accent)] hover:text-white disabled:opacity-60"
              >
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                {loading
                  ? isFr ? "Publication…" : "Submitting…"
                  : isFr ? "Publier l'œuvre (Firestore)" : "Publish Artwork (Firestore)"}
              </button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
