"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { addDoc, collection, doc, setDoc } from "firebase/firestore";
import { CheckCircle2, ExternalLink, ImagePlus, Lock, PlusCircle, X } from "lucide-react";
import {
  OperationType,
  auth,
  db,
  handleFirestoreError,
  signInWithGoogle,
} from "@/lib/firebase";
import { Artwork, ArtworkSaleDraft, Lang } from "@/lib/types";

interface SubmitArtworkDialogProps {
  lang: Lang;
  open: boolean;
  initialDraft?: ArtworkSaleDraft | null;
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
  initialDraft,
  onClose,
  onSubmitted,
}: SubmitArtworkDialogProps) {
  const uid = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const isFr = lang === "fr";

  const [categorie, setCategorie] = useState<string>("contemporain");
  const [artiste, setArtiste] = useState("");
  const [titre, setTitre] = useState("");
  const [annee, setAnnee] = useState(String(new Date().getFullYear()));
  const [medium, setMedium] = useState("");
  const [dimensions, setDimensions] = useState("");
  const [dimensionsHorsTout, setDimensionsHorsTout] = useState("");
  const [poidsEdition, setPoidsEdition] = useState("");
  const [frameOrBase, setFrameOrBase] = useState<"none" | "included">("none");
  const [frameComposition, setFrameComposition] = useState("");
  const [prixCad, setPrixCad] = useState("");
  const [indiceConfiance, setIndiceConfiance] = useState<number>(85);
  const [regionQc, setRegionQc] = useState("Montréal, QC");
  const [provenance, setProvenance] = useState("");

  const [photoFile, setPhotoFile] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);
  const [versoFile, setVersoFile] = useState<File | null>(null);
  const [versoPreview, setVersoPreview] = useState<string | null>(null);
  const [signatureFile, setSignatureFile] = useState<File | null>(null);
  const [signaturePreview, setSignaturePreview] = useState<string | null>(null);

  const [sellerNameInput, setSellerNameInput] = useState("");
  const [sellerEmailInput, setSellerEmailInput] = useState("");
  const [sellerPhone, setSellerPhone] = useState("");
  const [sellerNotes, setSellerNotes] = useState("");

  const [loading, setLoading] = useState(false);
  const [loadingStep, setLoadingStep] = useState("");
  const [error, setError] = useState("");
  const [externalAuthUrl, setExternalAuthUrl] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState("");
  const [adminDirectPublish, setAdminDirectPublish] = useState(false);
  const isAdminUser = Boolean(
    auth.currentUser?.email &&
      auth.currentUser.email.toLowerCase() === "brochu.p@gmail.com"
  );

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (open) {
      setError("");
      setSuccessMsg("");
      setExternalAuthUrl(null);
      const u = auth.currentUser;
      if (u?.displayName && !sellerNameInput) setSellerNameInput(u.displayName);
      if (u?.email && !sellerEmailInput) setSellerEmailInput(u.email);
      if (initialDraft) {
        setArtiste(initialDraft.artiste || "");
        setTitre(initialDraft.titre || "");
        setMedium(initialDraft.medium || "");
        setDimensions(initialDraft.dimensions || "");
        setDimensionsHorsTout(initialDraft.dimensionsHorsTout || "");
        setPrixCad(initialDraft.prixCad > 0 ? String(Math.round(initialDraft.prixCad)) : "");
        setIndiceConfiance(initialDraft.indiceConfiance || 85);
        setFrameOrBase(initialDraft.frameIncluded ? "included" : "none");
        setFrameComposition(initialDraft.frameComposition || "");
        setProvenance(initialDraft.provenanceNotes || "");
        setPhotoFile(initialDraft.photoFile);
        setPhotoPreview(initialDraft.photoPreviewUrl);
      }
      if (!dlg.open) dlg.showModal();
    } else if (dlg.open) {
      dlg.close();
    }
  }, [open, initialDraft]); // eslint-disable-line react-hooks/exhaustive-deps

  const is3D = categorie === "sculpture" || categorie === "autre";

  const handlePhotoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] || null;
    setPhotoFile(f);
    setPhotoPreview(f ? URL.createObjectURL(f) : null);
    setError("");
  };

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
      setLoadingStep(isFr ? "Vérification du compte…" : "Checking account…");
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

      const uploadSinglePhoto = async (file: File): Promise<string> => {
        const uploadForm = new FormData();
        uploadForm.append("file", file);
        const uploadRes = await fetch("/api/upload-artwork-photo", {
          method: "POST",
          body: uploadForm,
        });
        const uploadData = await uploadRes.json().catch(() => ({}));
        const url = uploadData.imageUrl || uploadData.image_url;
        if (!uploadRes.ok || !url) {
          throw new Error(uploadData.detail || "Erreur lors du téléversement de la photo.");
        }
        return String(url);
      };

      // 1. Upload real artwork photos to Cloud Storage (EXIF/GPS stripped server-side)
      let uploadedImageUrl: string | undefined;
      let uploadedVersoUrl: string | undefined;
      let uploadedSignatureUrl: string | undefined;

      if (photoFile || versoFile || signatureFile) {
        setLoadingStep(
          isFr
            ? "Nettoyage EXIF/GPS et envoi des photos vers Cloud Storage…"
            : "Stripping EXIF/GPS and uploading photos to Cloud Storage…"
        );
        if (photoFile) uploadedImageUrl = await uploadSinglePhoto(photoFile);
        if (versoFile) uploadedVersoUrl = await uploadSinglePhoto(versoFile);
        if (signatureFile) uploadedSignatureUrl = await uploadSinglePhoto(signatureFile);
      }

      setLoadingStep(isFr ? "Enregistrement et envoi de la demande pour validation…" : "Saving and notifying admin for review…");
      const safeConfidence = Math.max(0, Math.min(100, Math.round(indiceConfiance || 85)));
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

      const baseDim = dimensions.trim() || (is3D ? "16 × 10 × 8 po" : "24 × 18 po");
      const combinedDimensions = dimensionsHorsTout.trim()
        ? `${baseDim} | ${isFr ? "Hors tout" : "Overall"}: ${dimensionsHorsTout.trim()}`
        : baseDim;

      const isAdminCaller = Boolean(
        currentUser.email && currentUser.email.toLowerCase() === "brochu.p@gmail.com"
      );
      const publishDirectly = isAdminCaller && adminDirectPublish;

      const payload: Record<string, unknown> = {
        ownerUid: currentUser.uid,
        titre: titre.trim().slice(0, 160),
        artiste: artiste.trim().slice(0, 120),
        annee: (annee.trim() || String(new Date().getFullYear())).slice(0, 16),
        medium_fr: fullMedium,
        medium_en: fullMedium,
        dimensions_cm: combinedDimensions.slice(0, 80),
        prix_cad: priceNum,
        region_qc: (regionQc.trim() || "Québec, QC").slice(0, 120),
        provenance_fr: (provenance.trim() || "Collection particulière — Vendeur vérifié").slice(0, 240),
        provenance_en: (provenance.trim() || "Private collection — Verified seller").slice(0, 240),
        indice_confiance: safeConfidence,
        validation_humaine_requise: !publishDirectly,
        status: publishDirectly ? "available" : "pending_review",
        categorie,
        image_key: categorie === "sculpture" ? "boreal" : categorie === "autre" ? "vieuxport" : "charlevoix",
        has_original_frame: frameOrBase === "included",
        source_b2b: false,
        createdAt: new Date().toISOString(),
      };
      if (!publishDirectly) {
        // Use authenticated account email so Firestore email_verified ownership rule always succeeds
        payload.sellerEmail = (currentUser.email || "").slice(0, 160);
        payload.sellerName = (sellerNameInput.trim() || currentUser.displayName || "Vendeur").slice(0, 120);
        if (sellerPhone.trim()) payload.sellerPhone = sellerPhone.trim().slice(0, 40);
        if (sellerNotes.trim()) payload.sellerNotes = sellerNotes.trim().slice(0, 500);
      }
      if (uploadedImageUrl) payload.image_url = uploadedImageUrl;
      if (uploadedVersoUrl) payload.verso_image_url = uploadedVersoUrl;
      if (uploadedSignatureUrl) payload.signature_image_url = uploadedSignatureUrl;

      const docRef = await addDoc(collection(db, "artworks"), payload);
      const created: Artwork = {
        id: docRef.id,
        ...(payload as Omit<Artwork, "id">),
      };

      if (!publishDirectly) {
        // Persist private seller contact sheet & 10% publication fee dossier in /sellerProfiles/{artworkId}
        try {
          const feePercent = 10;
          await setDoc(doc(db, "sellerProfiles", docRef.id), {
            ownerUid: currentUser.uid,
            artworkId: docRef.id,
            artworkTitle: created.titre.slice(0, 160),
            artist: created.artiste.slice(0, 120),
            prix_cad: priceNum,
            sellerName: (sellerNameInput.trim() || currentUser.displayName || "Vendeur").slice(0, 120),
            sellerEmail: (currentUser.email || "").slice(0, 160),
            sellerPhone: sellerPhone.trim().slice(0, 40),
            sellerCity: (regionQc.trim() || "Québec, QC").slice(0, 120),
            sellerNotes: sellerNotes.trim().slice(0, 500),
            feePercent,
            feeAmountCad: Math.round((priceNum * feePercent) / 100),
            feeStatus: "unpaid",
            updatedAt: new Date().toISOString(),
          });
        } catch {
          // Non-blocking fallback: seller info is also on the pending_review doc & admin email
        }

        await fetch("/api/notify-submission", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            artworkId: docRef.id,
            artiste: created.artiste,
            titre: created.titre,
            categorie: created.categorie,
            medium: created.medium_fr,
            dimensions: created.dimensions_cm,
            prixCad: created.prix_cad,
            regionQc: created.region_qc,
            provenance: created.provenance_fr,
            sellerEmail: sellerEmailInput.trim() || currentUser.email || "",
            sellerName: sellerNameInput.trim() || currentUser.displayName || "",
            sellerPhone: sellerPhone.trim(),
            sellerNotes: sellerNotes.trim(),
            imageUrl: uploadedImageUrl || "",
            versoImageUrl: uploadedVersoUrl || "",
            signatureImageUrl: uploadedSignatureUrl || "",
          }),
        }).catch(() => null);
      }

      onSubmitted(created, !publishDirectly);

      setSuccessMsg(
        publishDirectly
          ? isFr
            ? `« ${created.titre} » est maintenant publiée au catalogue public à la suite des autres œuvres.`
            : `"${created.titre}" is now live in the public catalogue alongside the other works.`
          : isFr
            ? `Votre demande pour « ${created.titre} » a été transmise à la section de pré-validation (Admin) d'Oeuvralis. Nous communiquerons avec vous pour confirmer l'authentification, les détails et le règlement avant la publication.`
            : `Your submission for "${created.titre}" has been sent to Oeuvralis pre-validation (Admin). We will contact you to confirm authentication, details, and payment before publication.`
      );

      setArtiste("");
      setTitre("");
      setMedium("");
      setDimensions("");
      setDimensionsHorsTout("");
      setPoidsEdition("");
      setFrameComposition("");
      setPrixCad("");
      setProvenance("");
      setSellerPhone("");
      setSellerNotes("");
      setPhotoFile(null);
      setPhotoPreview(null);
      setVersoFile(null);
      setVersoPreview(null);
      setSignatureFile(null);
      setSignaturePreview(null);
    } catch (err) {
      try {
        handleFirestoreError(err, OperationType.CREATE, "artworks");
      } catch (e) {
        setError(e instanceof Error ? e.message : "Erreur lors de la publication");
      }
    } finally {
      setLoading(false);
      setLoadingStep("");
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={`${uid}-title`}
      onClose={onClose}
      style={{ maxWidth: "min(94vw, 780px)" }}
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
            {/* Guide d'instructions pour bien soumettre son œuvre */}
            <div className="border-l-2 border-[var(--accent)] bg-[var(--accent-soft)] p-4 text-xs space-y-2">
              <p className="font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">
                {isFr
                  ? "Guide — Comment bien préparer votre soumission pour l'évaluation"
                  : "Guide — How to Prepare Your Artwork Submission for Appraisal"}
              </p>
              <ul className="list-disc pl-4 space-y-1 text-[var(--ink-secondary)] leading-relaxed">
                <li>
                  <strong>{isFr ? "Photos recommandées :" : "Recommended photos:"}</strong>{" "}
                  {isFr
                    ? "joignez une photo de face bien éclairée (en évitant les reflets dans la vitre si possible), un gros plan net sur la signature et une photo du verso (étiquette de galerie, cachet ou mention manuscrite)."
                    : "attach a well-lit front photo (minimizing glass glare), a sharp close-up of the signature, and a photo of the back (gallery label, stamp, or inscription)."}
                </li>
                <li>
                  <strong>{isFr ? "Dimensions en pouces :" : "Dimensions in inches:"}</strong>{" "}
                  {isFr
                    ? "précisez la taille de la toile/œuvre seule et, si elle est encadrée, la taille hors tout avec le cadre."
                    : "specify the artwork size alone and, if framed, the overall framed dimensions."}
                </li>
                <li>
                  <strong>{isFr ? "Échange & authentification :" : "Review & authentication:"}</strong>{" "}
                  {isFr
                    ? "laissez vos coordonnées complètes ci-dessous ; notre administrateur communiquera directement avec vous pour confirmer l'authentification, affiner la valeur et finaliser la mise en ligne."
                    : "provide your full contact details below; our administrator will reach out directly to confirm authentication, finalize valuation, and approve listing."}
                </li>
              </ul>
            </div>

            {/* Coordonnées du demandeur / vendeur (confidentielles — Loi 25) */}
            <div className="border border-[var(--border)] bg-[var(--surface-elevated)] p-4 space-y-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink)]">
                {isFr
                  ? "Vos coordonnées pour l'évaluation et l'authentification (confidentielles)"
                  : "Your Contact Information for Appraisal & Authentication (Private)"}
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <label htmlFor={`${uid}-sname`} className="block text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                    {isFr ? "Votre nom complet *" : "Your Full Name *"}
                  </label>
                  <input
                    id={`${uid}-sname`}
                    type="text"
                    required={!isAdminUser}
                    maxLength={120}
                    autoComplete="name"
                    value={sellerNameInput}
                    onChange={(e) => setSellerNameInput(e.target.value)}
                    placeholder={isFr ? "Prénom Nom" : "Full Name"}
                    className="min-h-[40px] w-full border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-sm text-[var(--ink)]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor={`${uid}-semail`} className="block text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                    {isFr ? "Courriel de contact *" : "Contact Email *"}
                  </label>
                  <input
                    id={`${uid}-semail`}
                    type="email"
                    required={!isAdminUser}
                    maxLength={160}
                    autoComplete="email"
                    value={sellerEmailInput}
                    onChange={(e) => setSellerEmailInput(e.target.value)}
                    placeholder="nom@exemple.ca"
                    className="min-h-[40px] w-full border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-sm text-[var(--ink)]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor={`${uid}-sphone`} className="block text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                    {isFr ? "Téléphone *" : "Phone Number *"}
                  </label>
                  <input
                    id={`${uid}-sphone`}
                    type="tel"
                    required={!isAdminUser}
                    maxLength={40}
                    autoComplete="tel"
                    value={sellerPhone}
                    onChange={(e) => setSellerPhone(e.target.value)}
                    placeholder="514-555-0199"
                    className="min-h-[40px] w-full border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-sm text-[var(--ink)]"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <label htmlFor={`${uid}-snotes`} className="block text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                  {isFr
                    ? "Notes / disponibilités pour échanger (facture, histoire de l'œuvre, meilleur moment pour vous joindre)"
                    : "Notes / availability to discuss (invoice, history, best time to reach you)"}
                </label>
                <input
                  id={`${uid}-snotes`}
                  type="text"
                  maxLength={500}
                  value={sellerNotes}
                  onChange={(e) => setSellerNotes(e.target.value)}
                  placeholder={
                    isFr
                      ? "Ex. Disponible en soirée par téléphone, possède l'étiquette originale au dos…"
                      : "E.g. Available evenings by phone, original gallery label on back…"
                  }
                  className="min-h-[40px] w-full border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-sm text-[var(--ink)]"
                />
              </div>
            </div>

            {/* Real Multi-Photo Upload -> Cloud Storage (EXIF/GPS stripped) */}
            <div className="border border-[var(--border)] bg-[var(--surface-elevated)] p-4 space-y-3">
              <label
                htmlFor={`${uid}-photo`}
                className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink)]"
              >
                <ImagePlus className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
                {isFr ? "1. Photo principale de l'œuvre — Recto (Cloud Storage)" : "1. Primary Artwork Photo — Front (Cloud Storage)"}
              </label>
              <input
                id={`${uid}-photo`}
                type="file"
                accept="image/*"
                onChange={handlePhotoChange}
                className="w-full text-xs text-[var(--ink-muted)] file:mr-3 file:border-0 file:bg-[var(--ink)] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[var(--bg)]"
              />
              {photoPreview && (
                <div className="mt-2 flex items-center gap-4">
                  <img
                    src={photoPreview}
                    alt={isFr ? "Aperçu de l'œuvre" : "Artwork preview"}
                    className="h-24 w-28 border border-[var(--border)] object-cover"
                  />
                  <p className="flex items-center gap-1.5 text-[11px] text-[var(--ink-secondary)]">
                    <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                    {isFr
                      ? "Les métadonnées EXIF et coordonnées GPS seront supprimées automatiquement avant stockage (Loi 25)."
                      : "EXIF metadata and GPS coordinates will be stripped automatically before storage (Law 25)."}
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 border-t border-[var(--border)] pt-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor={`${uid}-sig-photo`} className="block text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                    {isFr ? "2. Gros plan signature / détail (recommandé)" : "2. Signature / Detail Close-up (recommended)"}
                  </label>
                  <input
                    id={`${uid}-sig-photo`}
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      setSignatureFile(f);
                      setSignaturePreview(f ? URL.createObjectURL(f) : null);
                    }}
                    className="w-full text-xs text-[var(--ink-muted)] file:mr-2 file:border-0 file:bg-[var(--surface-subtle)] file:px-2.5 file:py-1 file:text-[11px] file:font-semibold file:text-[var(--ink)]"
                  />
                  {signaturePreview && (
                    <img src={signaturePreview} alt="Signature" className="h-14 w-14 border border-[var(--border)] object-cover" />
                  )}
                </div>
                <div className="space-y-1.5">
                  <label htmlFor={`${uid}-verso-photo`} className="block text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                    {isFr ? "3. Photo du verso / étiquette / certificat (recommandé)" : "3. Back / Gallery Label / Certificate (recommended)"}
                  </label>
                  <input
                    id={`${uid}-verso-photo`}
                    type="file"
                    accept="image/*"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      setVersoFile(f);
                      setVersoPreview(f ? URL.createObjectURL(f) : null);
                    }}
                    className="w-full text-xs text-[var(--ink-muted)] file:mr-2 file:border-0 file:bg-[var(--surface-subtle)] file:px-2.5 file:py-1 file:text-[11px] file:font-semibold file:text-[var(--ink)]"
                  />
                  {versoPreview && (
                    <img src={versoPreview} alt="Verso" className="h-14 w-14 border border-[var(--border)] object-cover" />
                  )}
                </div>
              </div>
            </div>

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

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label htmlFor={`${uid}-dims`} className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
                  {is3D
                    ? isFr ? "Dimensions de l'œuvre (H × L × P en po)" : "Artwork dimensions (H × W × D in)"
                    : isFr ? "Dimensions de l'œuvre (en po)" : "Artwork dimensions (in)"}
                </label>
                <input
                  id={`${uid}-dims`}
                  type="text"
                  maxLength={40}
                  value={dimensions}
                  onChange={(e) => setDimensions(e.target.value)}
                  placeholder={is3D ? "16 × 10 × 8 po" : "24 × 18 po"}
                  className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor={`${uid}-dims-outer`} className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
                  {is3D
                    ? isFr ? "Dimensions hors tout avec socle (po)" : "Overall dimensions with plinth (in)"
                    : isFr ? "Dimensions hors tout du cadre (po)" : "Overall framed dimensions (in)"}
                </label>
                <input
                  id={`${uid}-dims-outer`}
                  type="text"
                  maxLength={40}
                  value={dimensionsHorsTout}
                  onChange={(e) => setDimensionsHorsTout(e.target.value)}
                  placeholder={is3D ? "20 × 12 × 10 po" : "30 × 24 po"}
                  className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
              ) : null}
            </div>

            <div className="space-y-1.5">
              <label htmlFor={`${uid}-reg`} className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-secondary)]">
                {isFr ? "Localisation — Ville d'où l'œuvre est vendue" : "Location — City where the artwork is sold"}
              </label>
              <input
                id={`${uid}-reg`}
                type="text"
                maxLength={120}
                value={regionQc}
                onChange={(e) => setRegionQc(e.target.value)}
                placeholder={isFr ? "Ex. Québec, QC · Montréal, QC · Lévis, QC" : "e.g. Quebec City, QC · Montreal, QC"}
                className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
              />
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

            {isAdminUser && (
              <label className="flex cursor-pointer items-center gap-2.5 border border-[var(--accent)]/40 bg-[var(--accent-soft)] p-3 text-xs text-[var(--ink)]">
                <input
                  type="checkbox"
                  checked={adminDirectPublish}
                  onChange={(e) => setAdminDirectPublish(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                <span>
                  {isFr
                    ? "Mode Admin (brochu.p@gmail.com) : publier directement au catalogue public sans passer par la file de validation."
                    : "Admin Mode (brochu.p@gmail.com): publish directly to the public catalogue without review queue."}
                </span>
              </label>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
              <p className="text-[11px] text-[var(--ink-muted)]">
                {isAdminUser && adminDirectPublish
                  ? isFr
                    ? "Publication immédiate au catalogue (les œuvres vitrines fictives seront masquées automatiquement)."
                    : "Immediate catalogue publication (fictitious showcase works will hide automatically)."
                  : isFr
                    ? "Soumission transmise à Oeuvralis pour validation, analyse finale et instructions de virement Interac avant publication."
                    : "Submission sent to Oeuvralis for validation, final appraisal, and Interac e-Transfer instructions before listing."}
              </p>
              <button
                type="submit"
                disabled={loading}
                className="inline-flex min-h-[46px] items-center gap-2 bg-[var(--ink)] px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--bg)] transition hover:bg-[var(--accent)] hover:text-white disabled:opacity-60"
              >
                <PlusCircle className="h-4 w-4" aria-hidden="true" />
                {loading
                  ? loadingStep || (isFr ? "Transmission…" : "Submitting…")
                  : isAdminUser && adminDirectPublish
                    ? isFr ? "Publier directement au catalogue" : "Publish Directly to Catalogue"
                    : isFr ? "Soumettre pour validation" : "Submit for Approval"}
              </button>
            </div>
          </form>
        )}
      </div>
    </dialog>
  );
}
