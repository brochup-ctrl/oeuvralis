"use client";

import React, { useEffect, useId, useState } from "react";
import { User } from "firebase/auth";
import {
  addDoc,
  collection,
  deleteField,
  doc,
  onSnapshot,
  query,
  updateDoc,
  where,
} from "firebase/firestore";
import {
  Building2,
  Check,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileDown,
  Lock,
  LogIn,
  Mail,
  Plus,
  Save,
  ShieldAlert,
  Store,
  XCircle,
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
import { Artwork, B2BInventoryItem, Lang, getArtworkImageSrc } from "@/lib/types";

const AUTHORIZED_B2B_EMAIL = "brochu.p@gmail.com";

interface B2BModuleProps {
  lang: Lang;
  user: User | null;
  items: B2BInventoryItem[];
  onAddItem: (item: B2BInventoryItem) => void;
  onMarkPublished: (itemId: string, newArtwork: Artwork) => void;
}

export default function B2BModule({
  lang,
  user,
  items,
  onAddItem,
  onMarkPublished,
}: B2BModuleProps) {
  const t = dictionary[lang].b2b;
  const uid = useId();
  const isFr = lang === "fr";

  const [authError, setAuthError] = useState("");
  const [externalAuthUrl, setExternalAuthUrl] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  // Clean empty state for production (no pre-filled fake notary data)
  const [dossierType, setDossierType] = useState<"succession" | "assurance" | "partage">("succession");
  const [firm, setFirm] = useState<string>("");
  const [officer, setOfficer] = useState<string>("");
  const [refDossier, setRefDossier] = useState<string>("");
  const [notes, setNotes] = useState<string>("");

  const [newArtist, setNewArtist] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newMedium, setNewMedium] = useState("");
  const [newDims, setNewDims] = useState("");
  const [newOuterDims, setNewOuterDims] = useState("");
  const [newMin, setNewMin] = useState("");
  const [newMax, setNewMax] = useState("");

  const [exportingPdf, setExportingPdf] = useState(false);
  const [savingDossier, setSavingDossier] = useState(false);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState("");

  const isAuthorized = Boolean(
    user && user.email && user.email.toLowerCase() === AUTHORIZED_B2B_EMAIL
  );

  // Admin Approval Queue for "Vendre" submissions (status == "pending_review")
  const [pendingArtworks, setPendingArtworks] = useState<Artwork[]>([]);
  const [editPrices, setEditPrices] = useState<Record<string, string>>({});
  const [editConfidences, setEditConfidences] = useState<Record<string, string>>({});
  const [moderatingId, setModeratingId] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthorized) {
      setPendingArtworks([]);
      return;
    }
    const q = query(collection(db, "artworks"), where("status", "==", "pending_review"));
    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const list: Artwork[] = snapshot.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<Artwork, "id">),
        }));
        list.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
        setPendingArtworks(list);
        setEditPrices((prev) => {
          const next = { ...prev };
          for (const item of list) {
            if (next[item.id] === undefined) next[item.id] = String(item.prix_cad);
          }
          return next;
        });
        setEditConfidences((prev) => {
          const next = { ...prev };
          for (const item of list) {
            if (next[item.id] === undefined) next[item.id] = String(item.indice_confiance);
          }
          return next;
        });
      },
      (err) => {
        handleFirestoreError(err, OperationType.LIST, "artworks");
      }
    );
    return () => unsubscribe();
  }, [isAuthorized]);

  const handleApproveSubmission = async (item: Artwork) => {
    setModeratingId(item.id);
    setStatusMsg("");
    try {
      const parsedPrice = Math.max(1, Math.min(10000000, Number(editPrices[item.id]) || item.prix_cad));
      const parsedConf = Math.max(
        0,
        Math.min(100, Math.round(Number(editConfidences[item.id]) || item.indice_confiance))
      );
      await updateDoc(doc(db, "artworks", item.id), {
        status: "available",
        validation_humaine_requise: false,
        prix_cad: parsedPrice,
        indice_confiance: parsedConf,
        sellerEmail: deleteField(),
        sellerName: deleteField(),
        sellerPhone: deleteField(),
        sellerNotes: deleteField(),
      });
      setStatusMsg(
        isFr
          ? `« ${item.titre} » (${item.artiste}) approuvée et publiée au catalogue public à ${formatCAD(parsedPrice, lang)}.`
          : `"${item.titre}" (${item.artiste}) approved and published to the public catalogue at ${formatCAD(parsedPrice, lang)}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `artworks/${item.id}`);
    } finally {
      setModeratingId(null);
    }
  };

  const handleRejectSubmission = async (item: Artwork) => {
    setModeratingId(item.id);
    setStatusMsg("");
    try {
      await updateDoc(doc(db, "artworks", item.id), {
        status: "archived",
      });
      setStatusMsg(
        isFr
          ? `« ${item.titre} » refusée et archivée (retirée de la file de validation).`
          : `"${item.titre}" rejected and archived (removed from approval queue).`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `artworks/${item.id}`);
    } finally {
      setModeratingId(null);
    }
  };

  const handleGateSignIn = async () => {
    setSigningIn(true);
    setAuthError("");
    setExternalAuthUrl(null);
    try {
      const res = await signInWithGoogle();
      if (res.needsExternalBrowser && res.standaloneUrl) {
        setExternalAuthUrl(res.standaloneUrl);
        setAuthError(
          isFr
            ? "La fenêtre de connexion Google a été bloquée. Ouvrez le portail dans un onglet dédié."
            : "Google Sign-In popup was blocked. Open the portal in a dedicated browser tab."
        );
      } else if (!res.user && res.error) {
        setAuthError(res.error);
      }
    } finally {
      setSigningIn(false);
    }
  };

  // Hard access gate: block B2B module completely without authorized authentication
  if (!isAuthorized) {
    return (
      <section aria-labelledby={`${uid}-gate-heading`} className="mx-auto max-w-xl py-10">
        <div className="border border-[var(--border-strong)] bg-[var(--surface)] p-8 text-center space-y-5">
          <div className="mx-auto flex h-12 w-12 items-center justify-center border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--accent)]">
            {user ? <ShieldAlert className="h-6 w-6" aria-hidden="true" /> : <Lock className="h-6 w-6" aria-hidden="true" />}
          </div>
          <div className="space-y-2">
            <p className="gallery-eyebrow">
              {isFr ? "Accès restreint · Authentification obligatoire" : "Restricted Area · Authentication Required"}
            </p>
            <h2 id={`${uid}-gate-heading`} className="text-3xl font-medium text-[var(--ink)]">
              {isFr ? "Espace B2B Notaires verrouillé" : "B2B Notaries Space Locked"}
            </h2>
            {!user ? (
              <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
                {isFr
                  ? "L'accès aux dossiers d'inventaire successoral, d'assurance et d'export PDF horodaté est protégé. Connectez-vous avec votre compte Google autorisé pour continuer."
                  : "Access to estate/insurance inventory dossiers and timestamped PDF exports is restricted. Sign in with your authorized Google account to continue."}
              </p>
            ) : (
              <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
                {isFr
                  ? `Le compte connecté (${user.email}) n'est pas autorisé à accéder à cet espace B2B privé. Veuillez vous connecter avec le compte administrateur autorisé.`
                  : `The signed-in account (${user.email}) is not authorized to access this private B2B space. Please switch to the authorized administrator account.`}
              </p>
            )}
          </div>

          {authError && (
            <div role="alert" className="space-y-2 border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-600">
              <p>{authError}</p>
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

          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {!user ? (
              <button
                type="button"
                onClick={handleGateSignIn}
                disabled={signingIn}
                className="inline-flex min-h-[46px] items-center gap-2 bg-[var(--ink)] px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--bg)] transition hover:bg-[var(--accent)] hover:text-white disabled:opacity-60"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                {signingIn
                  ? isFr ? "Connexion…" : "Signing in…"
                  : isFr ? "Se connecter avec Google" : "Sign In with Google"}
              </button>
            ) : (
              <button
                type="button"
                onClick={async () => {
                  await signOutUser();
                  await handleGateSignIn();
                }}
                className="inline-flex min-h-[46px] items-center gap-2 border border-[var(--ink)] bg-transparent px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--ink)] transition hover:bg-[var(--ink)] hover:text-[var(--bg)]"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                {isFr ? "Changer de compte Google" : "Switch Google Account"}
              </button>
            )}
          </div>
        </div>
      </section>
    );
  }

  const totalMin = items.reduce((sum, i) => sum + i.estimation_min_cad, 0);
  const totalMax = items.reduce((sum, i) => sum + i.estimation_max_cad, 0);

  const ensureSignedIn = async () => {
    if (auth.currentUser) return auth.currentUser;
    const res = await signInWithGoogle();
    if (!res.user) {
      setStatusMsg(
        res.error ||
          (lang === "fr"
            ? "Connexion Google requise pour sauvegarder ou publier dans Firestore."
            : "Google Sign-In required to save or publish to Firestore.")
      );
      return null;
    }
    return res.user;
  };

  const handleAddLot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newArtist.trim() || !newTitle.trim()) return;
    const minVal = Math.max(0, Number(newMin) || 0);
    const maxVal = Math.max(minVal, Number(newMax) || minVal);
    const baseD = newDims.trim() || (lang === "fr" ? "À mesurer" : "To be measured");
    const fullDims = newOuterDims.trim()
      ? `${baseD} | ${lang === "fr" ? "Hors tout" : "Overall"}: ${newOuterDims.trim()}`
      : baseD;
    onAddItem({
      id: `lot-${Date.now()}`,
      reference: `LOT-${String(items.length + 1).padStart(3, "0")}`,
      artiste: newArtist.trim(),
      titre: newTitle.trim(),
      medium: newMedium.trim() || (lang === "fr" ? "Huile sur toile" : "Oil on canvas"),
      dimensions: fullDims,
      etat_physique: lang === "fr" ? "À inspecter" : "Pending inspection",
      indice_confiance: 85,
      estimation_min_cad: minVal,
      estimation_max_cad: maxVal,
      validation_humaine_requise: maxVal >= 2500,
    });
    setNewArtist("");
    setNewTitle("");
    setNewMedium("");
    setNewDims("");
    setNewOuterDims("");
    setNewMin("");
    setNewMax("");
  };

  const handleSaveDossier = async () => {
    if (!firm.trim() || !officer.trim() || !refDossier.trim()) {
      setStatusMsg(
        lang === "fr"
          ? "Veuillez renseigner l'étude/cabinet, le responsable et la référence du dossier avant de sauvegarder."
          : "Please enter the firm, officer, and dossier reference before saving."
      );
      return;
    }
    setSavingDossier(true);
    setStatusMsg("");
    try {
      const currentUser = await ensureSignedIn();
      if (!currentUser) return;
      const docRef = await addDoc(collection(db, "b2bDossiers"), {
        ownerUid: currentUser.uid,
        dossier_type: dossierType,
        etude_ou_cabinet: firm.trim().slice(0, 160),
        responsable: officer.trim().slice(0, 120),
        reference_dossier: refDossier.trim().slice(0, 80),
        notes: notes.trim().slice(0, 1000),
        itemsCount: items.length,
        updatedAt: new Date().toISOString(),
      });
      setStatusMsg(
        lang === "fr"
          ? `Dossier B2B sauvegardé dans Cloud Firestore (ID : ${docRef.id}).`
          : `B2B dossier saved to Cloud Firestore (ID: ${docRef.id}).`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, "b2bDossiers");
    } finally {
      setSavingDossier(false);
    }
  };

  const handleExportPdf = async () => {
    if (items.length === 0) return;
    setExportingPdf(true);
    setStatusMsg("");
    try {
      const currentUser = await ensureSignedIn();
      if (!currentUser) return;
      const idToken = await currentUser.getIdToken();
      const res = await fetch("/api/b2b/inventory-pdf", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          dossier_type: dossierType,
          etude_ou_cabinet: firm.trim() || "Non spécifié",
          responsable: officer.trim() || "Non spécifié",
          reference_dossier: refDossier.trim() || "SANS-REF",
          lang,
          notes,
          items: items.map((i) => ({
            reference: i.reference,
            artiste: i.artiste,
            titre: i.titre,
            medium: i.medium,
            dimensions: i.dimensions,
            etat_physique: i.etat_physique,
            indice_confiance: i.indice_confiance,
            estimation_min_cad: i.estimation_min_cad,
            estimation_max_cad: i.estimation_max_cad,
            validation_humaine_requise: i.validation_humaine_requise,
          })),
        }),
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.detail || "Accès refusé ou erreur PDF");
      }
      const docId = res.headers.get("X-Oeuvralis-Dossier-Id") || "oeuvralis-dossier";
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${docId}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStatusMsg(
        lang === "fr"
          ? `Dossier PDF horodaté généré et téléchargé (${docId}.pdf).`
          : `Timestamped PDF dossier generated and downloaded (${docId}.pdf).`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Erreur export PDF");
    } finally {
      setExportingPdf(false);
    }
  };

  const handlePublishToMarket = async (item: B2BInventoryItem) => {
    setPublishingId(item.id);
    setStatusMsg("");
    try {
      const user = await ensureSignedIn();
      if (!user) return;
      const avgPrice = Math.round((item.estimation_min_cad + item.estimation_max_cad) / 2) || 1500;
      const needsHuman = item.validation_humaine_requise || avgPrice >= 2500 || item.indice_confiance < 70;
      const payload = {
        ownerUid: user.uid,
        titre: item.titre.slice(0, 160),
        artiste: item.artiste.slice(0, 120),
        annee: String(new Date().getFullYear()),
        medium_fr: item.medium.slice(0, 160),
        medium_en: item.medium.slice(0, 160),
        dimensions_cm: item.dimensions.slice(0, 80),
        prix_cad: avgPrice,
        region_qc: "Québec, QC",
        provenance_fr: `Dossier B2B ${refDossier || "Succession"} — ${firm || "Mandat notarial"}`.slice(0, 240),
        provenance_en: `B2B Dossier ${refDossier || "Estate"} — ${firm || "Notarial mandate"}`.slice(0, 240),
        indice_confiance: item.indice_confiance,
        validation_humaine_requise: needsHuman,
        status: needsHuman ? "pending_review" : "available",
        categorie: "patrimoine",
        image_key: "montroyal",
        source_b2b: true,
        createdAt: new Date().toISOString(),
      };

      const docRef = await addDoc(collection(db, "artworks"), payload);
      onMarkPublished(item.id, { id: docRef.id, ...payload });
      setStatusMsg(
        needsHuman
          ? lang === "fr"
            ? `« ${item.titre} » enregistré dans Firestore en attente de contre-expertise (pending_review > 2 500 $ CA).`
            : `"${item.titre}" saved to Firestore as pending_review (> CAD $2,500).`
          : lang === "fr"
            ? `« ${item.titre} » publié dans Cloud Firestore et visible au catalogue.`
            : `"${item.titre}" published to Cloud Firestore and live in the catalogue.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, "artworks");
    } finally {
      setPublishingId(null);
    }
  };

  return (
    <section aria-labelledby={`${uid}-heading`} className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-[var(--border)] pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="gallery-eyebrow">
            {lang === "fr" ? "Registre institutionnel & Successions" : "Institutional & Estate Ledger"}
          </p>
          <h2 id={`${uid}-heading`} className="mt-1 text-3xl font-medium tracking-tight text-[var(--ink)] sm:text-4xl">
            {t.heading}
          </h2>
          <p className="mt-2 max-w-3xl text-sm text-[var(--ink-secondary)]">{t.subtitle}</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleSaveDossier}
            disabled={savingDossier}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 border border-[var(--border-strong)] bg-transparent px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {lang === "fr" ? "Sauvegarder (Firestore)" : "Save Dossier (Firestore)"}
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={exportingPdf || items.length === 0}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 bg-[var(--ink)] px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--bg)] transition hover:bg-[var(--accent)] hover:text-white disabled:opacity-50"
          >
            <FileDown className="h-4 w-4" aria-hidden="true" />
            {exportingPdf ? t.exportingPdf : t.exportPdfBtn}
          </button>
        </div>
      </div>

      {statusMsg && (
        <p
          role="status"
          aria-live="polite"
          className="border-l-2 border-[var(--accent)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--ink)]"
        >
          {statusMsg}
        </p>
      )}

      {/* Admin Approval Queue — Pending "Vendre" Submissions */}
      <div className="border border-[var(--border-strong)] bg-[var(--surface)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface-subtle)] px-5 py-4">
          <div className="flex items-center gap-2.5">
            <Clock className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--ink)]">
                {isFr
                  ? `File de validation des soumissions « Vendre » (${pendingArtworks.length})`
                  : `Seller Submission Approval Queue (${pendingArtworks.length})`}
              </h3>
              <p className="text-[11px] text-[var(--ink-muted)]">
                {isFr
                  ? "Toute œuvre soumise via « Vendre » reste masquée jusqu'à votre validation, perception des frais et approbation."
                  : "Every artwork submitted via 'Sell' stays hidden until you review, collect fees, and approve publication."}
              </p>
            </div>
          </div>
          <span className="tabular-nums border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">
            {pendingArtworks.length}{" "}
            {isFr
              ? pendingArtworks.length > 1 ? "en attente" : "en attente"
              : "pending"}
          </span>
        </div>

        {pendingArtworks.length === 0 ? (
          <p className="px-5 py-6 text-xs text-[var(--ink-muted)]">
            {isFr
              ? "Aucune œuvre en attente de validation pour le moment."
              : "No artworks currently awaiting approval."}
          </p>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {pendingArtworks.map((item) => (
              <div
                key={item.id}
                className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="flex items-start gap-4">
                  <div className="h-20 w-20 shrink-0 overflow-hidden border border-[var(--border)] bg-[var(--surface-subtle)]">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={getArtworkImageSrc(item)}
                      alt={`${item.titre} — ${item.artiste}`}
                      className="h-full w-full object-cover"
                    />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--ink)]">
                        {item.artiste}
                      </span>
                      <span className="border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-0.5 text-[10px] uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                        {item.categorie}
                      </span>
                    </div>
                    <p className="font-serif-display text-lg italic text-[var(--ink)]">
                      {item.titre}
                    </p>
                    <p className="text-xs text-[var(--ink-secondary)]">
                      {isFr ? item.medium_fr : item.medium_en} · {item.dimensions_cm} · {item.region_qc}
                    </p>
                    <p className="text-[11px] text-[var(--ink-muted)]">
                      {isFr ? item.provenance_fr : item.provenance_en}
                    </p>
                    <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-[var(--ink-secondary)]">
                      <span>
                        {isFr ? "Vendeur :" : "Seller:"}{" "}
                        <strong>{item.sellerName || (isFr ? "Non précisé" : "Unspecified")}</strong>
                      </span>
                      {item.sellerEmail && (
                        <a
                          href={`mailto:${item.sellerEmail}?subject=${encodeURIComponent(
                            `Oeuvralis — Validation & virement Interac pour « ${item.titre} »`
                          )}&body=${encodeURIComponent(
                            `Bonjour ${item.sellerName || ""},\n\nMerci pour votre soumission sur Oeuvralis :\n- Œuvre : ${item.titre} (${item.artiste})\n- Dimensions : ${item.dimensions_cm}\n- Prix demandé : ${item.prix_cad} $ CA\n\nAvant d'autoriser la publication au catalogue public, veuillez :\n1. Effectuer le virement Interac des frais de validation / mise en ligne à l'adresse : brochu.p@gmail.com\n2. Nous transmettre toute précision complémentaire (facture d'origine, certificat, état du cadre ou dimensions exactes).\n\nDès réception, votre œuvre sera publiée et visible sur https://oeuvralis-quebec.cloud.run.\n\nCordialement,\nOeuvralis`
                          )}`}
                          className="inline-flex items-center gap-1.5 border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--accent)] transition hover:bg-[var(--accent)] hover:text-white"
                        >
                          <Mail className="h-3 w-3" aria-hidden="true" />
                          {isFr ? `Demande Interac (${item.sellerEmail})` : `Send Interac Email (${item.sellerEmail})`}
                        </a>
                      )}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-end gap-3 lg:shrink-0">
                  <div className="space-y-1">
                    <label
                      htmlFor={`${uid}-price-${item.id}`}
                      className="block text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--ink-muted)]"
                    >
                      {isFr ? "Prix validé ($ CA)" : "Approved Price (CAD)"}
                    </label>
                    <input
                      id={`${uid}-price-${item.id}`}
                      type="number"
                      min={1}
                      max={10000000}
                      value={editPrices[item.id] ?? String(item.prix_cad)}
                      onChange={(e) =>
                        setEditPrices((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      className="tabular-nums min-h-[40px] w-32 border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-sm text-[var(--ink)]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label
                      htmlFor={`${uid}-conf-${item.id}`}
                      className="block text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--ink-muted)]"
                    >
                      {isFr ? "Confiance (%)" : "Confidence (%)"}
                    </label>
                    <input
                      id={`${uid}-conf-${item.id}`}
                      type="number"
                      min={0}
                      max={100}
                      value={editConfidences[item.id] ?? String(item.indice_confiance)}
                      onChange={(e) =>
                        setEditConfidences((prev) => ({ ...prev, [item.id]: e.target.value }))
                      }
                      className="tabular-nums min-h-[40px] w-20 border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-sm text-[var(--ink)]"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => handleApproveSubmission(item)}
                    disabled={moderatingId === item.id}
                    className="inline-flex min-h-[40px] items-center gap-1.5 bg-[var(--ink)] px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--bg)] transition hover:bg-emerald-700 hover:text-white disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    {isFr ? "Approuver & Publier" : "Approve & Publish"}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRejectSubmission(item)}
                    disabled={moderatingId === item.id}
                    className="inline-flex min-h-[40px] items-center gap-1.5 border border-red-500/40 bg-transparent px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-red-600 transition hover:bg-red-600 hover:text-white disabled:opacity-50"
                  >
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    {isFr ? "Refuser" : "Reject"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Mandate Metadata — Clean Empty Production Inputs */}
      <div className="grid grid-cols-1 gap-4 border border-[var(--border)] bg-[var(--surface)] p-6 md:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-type`} className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            {t.mandateType}
          </label>
          <select
            id={`${uid}-type`}
            value={dossierType}
            onChange={(e) => setDossierType(e.target.value as "succession" | "assurance" | "partage")}
            className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
          >
            <option value="succession">{t.types.succession}</option>
            <option value="assurance">{t.types.assurance}</option>
            <option value="partage">{t.types.partage}</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor={`${uid}-firm`} className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            {t.firmLabel}
          </label>
          <input
            id={`${uid}-firm`}
            type="text"
            maxLength={160}
            value={firm}
            onChange={(e) => setFirm(e.target.value)}
            placeholder={lang === "fr" ? "Nom de l'étude ou de l'assureur" : "Firm or insurer name"}
            className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor={`${uid}-officer`} className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            {t.officerLabel}
          </label>
          <input
            id={`${uid}-officer`}
            type="text"
            maxLength={120}
            value={officer}
            onChange={(e) => setOfficer(e.target.value)}
            placeholder={lang === "fr" ? "Me / Liquidateur responsable" : "Responsible officer"}
            className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor={`${uid}-ref`} className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            {t.refLabel}
          </label>
          <input
            id={`${uid}-ref`}
            type="text"
            maxLength={80}
            value={refDossier}
            onChange={(e) => setRefDossier(e.target.value)}
            placeholder="EX. SUCC-2027-001"
            className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
          />
        </div>

        <div className="space-y-1.5 md:col-span-2 lg:col-span-4">
          <label htmlFor={`${uid}-notes`} className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            {t.notesLabel}
          </label>
          <input
            id={`${uid}-notes`}
            type="text"
            maxLength={1000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={lang === "fr" ? "Lieu de conservation, contexte du mandat, remarques…" : "Storage location, mandate context, remarks…"}
            className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
          />
        </div>
      </div>

      {/* Auction-House Ledger Table */}
      <div className="overflow-hidden border border-[var(--border)] bg-[var(--surface)]">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[11px] uppercase tracking-[0.14em] text-[var(--ink-secondary)]">
                <th className="px-5 py-3.5 font-semibold">{t.table.ref}</th>
                <th className="px-5 py-3.5 font-semibold">{t.table.work}</th>
                <th className="px-5 py-3.5 font-semibold">{t.table.specs}</th>
                <th className="px-5 py-3.5 font-semibold">{t.table.condition}</th>
                <th className="px-5 py-3.5 font-semibold">{t.table.range}</th>
                <th className="px-5 py-3.5 text-right font-semibold">{t.table.action}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-xs text-[var(--ink-muted)]">
                    {lang === "fr"
                      ? "Aucun lot dans ce dossier. Ajoutez un lot ci-dessous ou transférez une œuvre depuis l'onglet Analyse IA."
                      : "No lots in this dossier yet. Add a lot below or send an analyzed work from the AI Analyzer tab."}
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={item.id} className="transition hover:bg-[var(--surface-elevated)]">
                    <td className="tabular-nums px-5 py-4 font-mono text-xs text-[var(--ink-muted)]">
                      {item.reference}
                    </td>
                    <td className="px-5 py-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--ink)]">
                        {item.artiste}
                      </p>
                      <p className="font-serif-display text-base italic text-[var(--ink-secondary)]">
                        {item.titre}
                      </p>
                    </td>
                    <td className="px-5 py-4 text-xs text-[var(--ink-secondary)]">
                      <p>{item.medium}</p>
                      <p className="text-[var(--ink-muted)]">{item.dimensions}</p>
                    </td>
                    <td className="px-5 py-4 text-xs">
                      <p className="text-[var(--ink-secondary)]">{item.etat_physique}</p>
                      <span className="tabular-nums mt-1 inline-block bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                        IA {item.indice_confiance}%
                      </span>
                    </td>
                    <td className="tabular-nums px-5 py-4 font-semibold text-[var(--ink)]">
                      {formatCAD(item.estimation_min_cad, lang)} –{" "}
                      {formatCAD(item.estimation_max_cad, lang)}
                    </td>
                    <td className="px-5 py-4 text-right">
                      {item.published_id ? (
                        <span className="inline-flex items-center gap-1.5 border border-emerald-600/40 bg-emerald-600/10 px-3 py-1 text-xs font-medium text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          {t.listedBadge}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handlePublishToMarket(item)}
                          disabled={publishingId === item.id}
                          className="inline-flex min-h-[38px] items-center gap-1.5 border border-[var(--ink)] bg-transparent px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--ink)] transition hover:bg-[var(--ink)] hover:text-[var(--bg)] disabled:opacity-50"
                        >
                          <Store className="h-3.5 w-3.5" aria-hidden="true" />
                          {t.listOnMarket}
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-strong)] bg-[var(--surface-subtle)] px-5 py-4">
          <span className="flex items-center gap-2 text-xs font-medium text-[var(--ink-secondary)]">
            <Building2 className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            {t.totalLabel} ({items.length} {items.length > 1 ? "lots" : "lot"})
          </span>
          <span className="tabular-nums text-lg font-semibold text-[var(--ink)]">
            {formatCAD(totalMin, lang)} – {formatCAD(totalMax, lang)}
          </span>
        </div>
      </div>

      {/* Quick Add Lot Form */}
      <form
        onSubmit={handleAddLot}
        className="grid grid-cols-1 gap-3 border border-[var(--border)] bg-[var(--surface)] p-6 sm:grid-cols-2 lg:grid-cols-8"
      >
        <div className="sm:col-span-2 lg:col-span-8">
          <h3 className="gallery-eyebrow">{t.addItemHeading}</h3>
        </div>
        <input
          type="text"
          required
          value={newArtist}
          onChange={(e) => setNewArtist(e.target.value)}
          placeholder={lang === "fr" ? "Artiste" : "Artist"}
          aria-label={lang === "fr" ? "Artiste" : "Artist"}
          className="min-h-[44px] border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
        />
        <input
          type="text"
          required
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder={lang === "fr" ? "Titre de l'œuvre" : "Artwork title"}
          aria-label={lang === "fr" ? "Titre de l'œuvre" : "Artwork title"}
          className="min-h-[44px] border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
        />
        <input
          type="text"
          value={newMedium}
          onChange={(e) => setNewMedium(e.target.value)}
          placeholder={lang === "fr" ? "Médium" : "Medium"}
          aria-label={lang === "fr" ? "Médium" : "Medium"}
          className="min-h-[44px] border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
        />
        <input
          type="text"
          value={newDims}
          onChange={(e) => setNewDims(e.target.value)}
          placeholder={lang === "fr" ? "Œuvre (24 × 18 po)" : "Work (24 × 18 in)"}
          aria-label={lang === "fr" ? "Dimensions œuvre (po)" : "Artwork dimensions (in)"}
          className="min-h-[44px] border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
        />
        <input
          type="text"
          value={newOuterDims}
          onChange={(e) => setNewOuterDims(e.target.value)}
          placeholder={lang === "fr" ? "Hors tout (30 × 24 po)" : "Framed (30 × 24 in)"}
          aria-label={lang === "fr" ? "Dimensions hors tout du cadre (po)" : "Overall framed dimensions (in)"}
          className="min-h-[44px] border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
        />
        <input
          type="text"
          inputMode="numeric"
          value={newMin}
          onChange={(e) => setNewMin(e.target.value)}
          placeholder="Min ($ CA)"
          aria-label="Min CAD"
          className="tabular-nums min-h-[44px] border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
        />
        <input
          type="text"
          inputMode="numeric"
          value={newMax}
          onChange={(e) => setNewMax(e.target.value)}
          placeholder="Max ($ CA)"
          aria-label="Max CAD"
          className="tabular-nums min-h-[44px] border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
        />
        <button
          type="submit"
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 border border-[var(--ink)] bg-[var(--ink)] px-3 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--bg)] transition hover:bg-[var(--accent)] hover:border-[var(--accent)] hover:text-white"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t.addItemBtn}
        </button>
      </form>
    </section>
  );
}
