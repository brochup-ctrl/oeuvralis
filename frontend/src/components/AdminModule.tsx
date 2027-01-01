"use client";

import React, { useEffect, useId, useState } from "react";
import { User } from "firebase/auth";
import {
  collection,
  deleteField,
  doc,
  onSnapshot,
  query,
  updateDoc,
  where,
} from "firebase/firestore";
import {
  Check,
  Clock,
  Crop,
  Download,
  ExternalLink,
  Frame,
  Globe,
  Image as ImageIcon,
  Layers,
  Lock,
  LogIn,
  Mail,
  RotateCw,
  ScanSearch,
  ShieldAlert,
  Sliders,
  Sparkles,
  Upload,
  Wand2,
  XCircle,
} from "lucide-react";
import { formatCAD } from "@/lib/i18n";
import {
  OperationType,
  auth,
  db,
  handleFirestoreError,
  signInWithGoogle,
  signOutUser,
} from "@/lib/firebase";
import { AnalysisResult, Artwork, Lang, getArtworkImageSrc } from "@/lib/types";

const AUTHORIZED_ADMIN_EMAIL = "brochu.p@gmail.com";

interface AdminModuleProps {
  lang: Lang;
  user: User | null;
}

interface ArtistResearchResult {
  artist: string;
  model: string;
  report: string;
  sources: Array<{ title: string; uri: string }>;
}

async function dataUrlToFile(dataUrl: string, filename: string): Promise<File> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return new File([blob], filename, { type: "image/jpeg" });
}

export default function AdminModule({ lang, user }: AdminModuleProps) {
  const uid = useId();
  const isFr = lang === "fr";

  const isAuthorized = Boolean(
    user && user.email && user.email.toLowerCase() === AUTHORIZED_ADMIN_EMAIL
  );

  // Auth gate state
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState("");
  const [externalAuthUrl, setExternalAuthUrl] = useState<string | null>(null);

  // Firestore queues
  const [queueFilter, setQueueFilter] = useState<"pending_review" | "available">("pending_review");
  const [pendingArtworks, setPendingArtworks] = useState<Artwork[]>([]);
  const [liveArtworks, setLiveArtworks] = useState<Artwork[]>([]);
  const [selectedArtworkId, setSelectedArtworkId] = useState<string | null>(null);

  // Editable moderation fields
  const [editPrice, setEditPrice] = useState<string>("");
  const [editConfidence, setEditConfidence] = useState<string>("85");
  const [editHasFrame, setEditHasFrame] = useState<boolean>(true);
  const [moderating, setModerating] = useState(false);

  // Photo Studio (Nano Banana 3 + Sharp)
  const [localUploadFile, setLocalUploadFile] = useState<File | null>(null);
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string | null>(null);
  const [resultDataUrl, setResultDataUrl] = useState<string | null>(null);
  const [resultEngine, setResultEngine] = useState<string>("");
  const [customPrompt, setCustomPrompt] = useState<string>("");
  const [optimizingMode, setOptimizingMode] = useState<string | null>(null);
  const [savingTarget, setSavingTarget] = useState<"canvas" | "framed" | null>(null);

  // Sharp fine controls
  const [brightness, setBrightness] = useState<number>(1.0);
  const [contrast, setContrast] = useState<number>(1.0);
  const [saturation, setSaturation] = useState<number>(1.0);
  const [sharpen, setSharpen] = useState<number>(0);
  const [rotateDeg, setRotateDeg] = useState<number>(0);
  const [autoLevel, setAutoLevel] = useState<boolean>(false);

  // Valuation & Artist Research Suite
  const [researchArtist, setResearchArtist] = useState<string>("");
  const [researchTitle, setResearchTitle] = useState<string>("");
  const [researchMedium, setResearchMedium] = useState<string>("");
  const [researchDims, setResearchDims] = useState<string>("");
  const [visionLoading, setVisionLoading] = useState(false);
  const [visionResult, setVisionResult] = useState<AnalysisResult | null>(null);
  const [researchLoading, setResearchLoading] = useState(false);
  const [researchResult, setResearchResult] = useState<ArtistResearchResult | null>(null);

  const [statusMsg, setStatusMsg] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string>("");

  // Subscribe to pending_review and available artworks when authorized
  useEffect(() => {
    if (!isAuthorized) {
      setPendingArtworks([]);
      setLiveArtworks([]);
      return;
    }

    const qPending = query(collection(db, "artworks"), where("status", "==", "pending_review"));
    const unsubPending = onSnapshot(
      qPending,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Artwork, "id">) }));
        list.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
        setPendingArtworks(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, "artworks")
    );

    const qLive = query(collection(db, "artworks"), where("status", "==", "available"));
    const unsubLive = onSnapshot(
      qLive,
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Artwork, "id">) }));
        list.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
        setLiveArtworks(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, "artworks")
    );

    return () => {
      unsubPending();
      unsubLive();
    };
  }, [isAuthorized]);

  const activeList = queueFilter === "pending_review" ? pendingArtworks : liveArtworks;
  const selectedArtwork =
    [...pendingArtworks, ...liveArtworks].find((a) => a.id === selectedArtworkId) || null;

  // Sync studio inputs whenever user picks an artwork from the queue
  useEffect(() => {
    if (!selectedArtwork) return;
    setEditPrice(String(selectedArtwork.prix_cad));
    setEditConfidence(String(selectedArtwork.indice_confiance));
    setEditHasFrame(Boolean(selectedArtwork.has_original_frame ?? Boolean(selectedArtwork.framed_image_url)));
    setResearchArtist(selectedArtwork.artiste || "");
    setResearchTitle(selectedArtwork.titre || "");
    setResearchMedium(selectedArtwork.medium_fr || "");
    setResearchDims(selectedArtwork.dimensions_cm || "");
    setLocalUploadFile(null);
    setSourcePreviewUrl(selectedArtwork.framed_image_url || selectedArtwork.image_url || getArtworkImageSrc(selectedArtwork));
    setResultDataUrl(null);
    setVisionResult(null);
    setResearchResult(null);
    setErrorMsg("");
  }, [selectedArtworkId]); // eslint-disable-line react-hooks/exhaustive-deps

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

  if (!isAuthorized) {
    return (
      <section aria-labelledby={`${uid}-gate`} className="mx-auto max-w-xl py-10">
        <div className="border border-[var(--border-strong)] bg-[var(--surface)] p-8 text-center space-y-5">
          <div className="mx-auto flex h-12 w-12 items-center justify-center border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--accent)]">
            {user ? <ShieldAlert className="h-6 w-6" aria-hidden="true" /> : <Lock className="h-6 w-6" aria-hidden="true" />}
          </div>
          <div className="space-y-2">
            <p className="gallery-eyebrow">
              {isFr ? "Administration privée · Propriétaire uniquement" : "Private Administration · Owner Only"}
            </p>
            <h2 id={`${uid}-gate`} className="text-3xl font-medium text-[var(--ink)]">
              {isFr ? "Espace Administration verrouillé" : "Administration Area Locked"}
            </h2>
            <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">
              {!user
                ? isFr
                  ? "Connectez-vous avec votre compte Google administrateur pour accéder aux demandes de vendeurs, au Studio Photo IA (Nano Banana 3) et aux outils de recherche de cote."
                  : "Sign in with your authorized administrator Google account to access seller submissions, the AI Photo Studio (Nano Banana 3), and valuation tools."
                : isFr
                  ? `Le compte connecté (${user.email}) n'est pas autorisé à accéder à l'administration.`
                  : `The signed-in account (${user.email}) is not authorized to access administration.`}
            </p>
          </div>
          {authError && (
            <div role="alert" className="space-y-2 border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-600">
              <p>{authError}</p>
              {externalAuthUrl && (
                <a href={externalAuthUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-semibold underline">
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  {isFr ? "Ouvrir dans le navigateur" : "Open in Browser"}
                </a>
              )}
            </div>
          )}
          <div className="flex justify-center pt-2">
            {!user ? (
              <button
                type="button"
                onClick={handleGateSignIn}
                disabled={signingIn}
                className="inline-flex min-h-[46px] items-center gap-2 bg-[var(--ink)] px-6 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--bg)] transition hover:bg-[var(--accent)] hover:text-white disabled:opacity-60"
              >
                <LogIn className="h-4 w-4" aria-hidden="true" />
                {signingIn ? (isFr ? "Connexion…" : "Signing in…") : isFr ? "Se connecter avec Google" : "Sign In with Google"}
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

  const getToken = async (): Promise<string> => {
    const u = auth.currentUser;
    if (!u) throw new Error("Session expirée. Veuillez vous reconnecter.");
    return u.getIdToken();
  };

  const handleLocalFilePick = (file: File | null) => {
    if (!file) return;
    setLocalUploadFile(file);
    setSourcePreviewUrl(URL.createObjectURL(file));
    setResultDataUrl(null);
    setErrorMsg("");
    setStatusMsg(
      isFr
        ? `Photo chargée dans le Studio IA : ${file.name}`
        : `Photo loaded into AI Studio: ${file.name}`
    );
  };

  const runImageOptimize = async (
    mode: "remove_glare" | "extract_canvas" | "clean_framed" | "studio_enhance" | "custom" | "sharp_enhance"
  ) => {
    setOptimizingMode(mode);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const idToken = await getToken();
      const form = new FormData();
      form.append("mode", mode);
      if (customPrompt.trim()) form.append("custom_prompt", customPrompt.trim());

      if (localUploadFile) {
        form.append("image", localUploadFile);
      } else if (sourcePreviewUrl && sourcePreviewUrl.startsWith("data:image/")) {
        form.append("image", await dataUrlToFile(sourcePreviewUrl, "source.jpg"));
      } else if (sourcePreviewUrl && sourcePreviewUrl.startsWith("/api/media/")) {
        form.append("image_url", sourcePreviewUrl);
      } else if (sourcePreviewUrl) {
        const resImg = await fetch(sourcePreviewUrl);
        const blob = await resImg.blob();
        form.append("image", new File([blob], "artwork.jpg", { type: "image/jpeg" }));
      } else {
        throw new Error(
          isFr
            ? "Sélectionnez une œuvre dans la liste ou téléversez une photo dans le Studio IA."
            : "Select an artwork from the list or upload a photo into the AI Studio."
        );
      }

      if (mode === "sharp_enhance") {
        form.append("brightness", String(brightness));
        form.append("contrast", String(contrast));
        form.append("saturation", String(saturation));
        form.append("sharpen", String(sharpen));
        form.append("rotate", String(rotateDeg));
        form.append("auto_level", String(autoLevel));
      }

      const res = await fetch("/api/admin/optimize-image", {
        method: "POST",
        headers: { Authorization: `Bearer ${idToken}` },
        body: form,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || "Erreur d'optimisation photo");
      }
      setResultDataUrl(data.data_url);
      setResultEngine(data.engine || "gemini-nano-banana-3");
      setStatusMsg(
        isFr
          ? `Image optimisée avec succès (${data.engine || "Nano Banana 3"} — ${Math.round((data.bytes || 0) / 1024)} Ko).`
          : `Image optimized successfully (${data.engine || "Nano Banana 3"} — ${Math.round((data.bytes || 0) / 1024)} KB).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erreur d'optimisation");
    } finally {
      setOptimizingMode(null);
    }
  };

  const handleUseResultAsSource = async () => {
    if (!resultDataUrl) return;
    const f = await dataUrlToFile(resultDataUrl, "optimized-step.jpg");
    setLocalUploadFile(f);
    setSourcePreviewUrl(resultDataUrl);
    setResultDataUrl(null);
    setStatusMsg(
      isFr
        ? "Le résultat est maintenant votre image source — vous pouvez enchaîner un autre outil (ex. Extraire la toile seule ou Retouche fine)."
        : "Result promoted to source image — you can now chain another tool."
    );
  };

  const handleSaveOptimizedToArtwork = async (target: "canvas" | "framed") => {
    if (!selectedArtwork) {
      setErrorMsg(
        isFr
          ? "Sélectionnez d'abord une œuvre dans la liste à gauche pour y enregistrer l'image."
          : "Select an artwork from the left queue first to attach this image."
      );
      return;
    }
    const imgToSave = resultDataUrl || sourcePreviewUrl;
    if (!imgToSave) return;

    setSavingTarget(target);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const file = imgToSave.startsWith("data:image/")
        ? await dataUrlToFile(imgToSave, `${target}-${selectedArtwork.id}.jpg`)
        : localUploadFile || (await dataUrlToFile(imgToSave, `${target}.jpg`));

      const uploadForm = new FormData();
      uploadForm.append("file", file);
      const upRes = await fetch("/api/upload-artwork-photo", {
        method: "POST",
        body: uploadForm,
      });
      const upData = await upRes.json().catch(() => ({}));
      if (!upRes.ok || !upData.image_url) {
        throw new Error(upData.detail || "Échec du téléversement Cloud Storage.");
      }

      const updatePayload: Record<string, unknown> =
        target === "canvas"
          ? { image_url: upData.image_url }
          : { framed_image_url: upData.image_url, has_original_frame: true };

      await updateDoc(doc(db, "artworks", selectedArtwork.id), updatePayload);
      if (target === "framed") setEditHasFrame(true);
      setStatusMsg(
        target === "canvas"
          ? isFr
            ? `Photo « Toile seule (catalogue) » enregistrée sur « ${selectedArtwork.titre} » !`
            : `Canvas-only catalogue photo saved to "${selectedArtwork.titre}"!`
          : isFr
            ? `Photo « Avec cadre d'origine » enregistrée sur « ${selectedArtwork.titre} » (disponible pour les acheteurs et le simulateur 3D) !`
            : `Original framed photo saved to "${selectedArtwork.titre}" (available to buyers & 3D simulator)!`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erreur sauvegarde image");
    } finally {
      setSavingTarget(null);
    }
  };

  const handleRunVisionAnalysis = async () => {
    setVisionLoading(true);
    setErrorMsg("");
    try {
      const form = new FormData();
      if (localUploadFile) {
        form.append("front_image", localUploadFile);
      } else if (resultDataUrl) {
        form.append("front_image", await dataUrlToFile(resultDataUrl, "artwork.jpg"));
      } else if (sourcePreviewUrl) {
        const r = await fetch(sourcePreviewUrl);
        const blob = await r.blob();
        form.append("front_image", new File([blob], "artwork.jpg", { type: "image/jpeg" }));
      } else {
        throw new Error("Chargez ou sélectionnez une photo d'œuvre pour lancer l'analyse Vision.");
      }
      form.append("artist_hint", researchArtist || selectedArtwork?.artiste || "");
      form.append("lang", lang);
      form.append("is_framed", editHasFrame ? "yes" : "auto");

      const res = await fetch("/api/analyze-artwork", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Erreur analyse Vision IA");
      setVisionResult(data);
      if (!researchArtist && data.artiste_detecte) setResearchArtist(data.artiste_detecte);
      if (!researchTitle && data.titre) setResearchTitle(data.titre);
      if (!researchMedium && data.medium) setResearchMedium(data.medium);
      if (!researchDims && data.dimensions_estimees) setResearchDims(data.dimensions_estimees);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erreur analyse Vision");
    } finally {
      setVisionLoading(false);
    }
  };

  const handleRunArtistResearch = async () => {
    if (!researchArtist.trim()) {
      setErrorMsg("Indiquez le nom de l'artiste (ex. Nissan Engel) avant de lancer la recherche de cote.");
      return;
    }
    setResearchLoading(true);
    setErrorMsg("");
    try {
      const idToken = await getToken();
      const res = await fetch("/api/admin/research-artist", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          artist: researchArtist.trim(),
          title: researchTitle.trim(),
          medium: researchMedium.trim(),
          dimensions: researchDims.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Erreur recherche de cote");
      setResearchResult(data);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erreur recherche artiste");
    } finally {
      setResearchLoading(false);
    }
  };

  const handleApproveAndPublish = async () => {
    if (!selectedArtwork) return;
    setModerating(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const parsedPrice = Math.max(1, Math.min(10000000, Number(editPrice) || selectedArtwork.prix_cad));
      const parsedConf = Math.max(0, Math.min(100, Math.round(Number(editConfidence) || selectedArtwork.indice_confiance)));
      await updateDoc(doc(db, "artworks", selectedArtwork.id), {
        status: "available",
        validation_humaine_requise: false,
        prix_cad: parsedPrice,
        indice_confiance: parsedConf,
        has_original_frame: editHasFrame,
        sellerEmail: deleteField(),
        sellerName: deleteField(),
      });
      setStatusMsg(
        isFr
          ? `« ${selectedArtwork.titre} » approuvée et publiée au catalogue public à ${formatCAD(parsedPrice, lang)} (coordonnées vendeur retirées conformément à la Loi 25).`
          : `"${selectedArtwork.titre}" approved and published at ${formatCAD(parsedPrice, lang)}.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `artworks/${selectedArtwork.id}`);
    } finally {
      setModerating(false);
    }
  };

  const handleSaveMetadataOnly = async () => {
    if (!selectedArtwork) return;
    setModerating(true);
    setErrorMsg("");
    try {
      const parsedPrice = Math.max(1, Math.min(10000000, Number(editPrice) || selectedArtwork.prix_cad));
      const parsedConf = Math.max(0, Math.min(100, Math.round(Number(editConfidence) || selectedArtwork.indice_confiance)));
      await updateDoc(doc(db, "artworks", selectedArtwork.id), {
        prix_cad: parsedPrice,
        indice_confiance: parsedConf,
        has_original_frame: editHasFrame,
      });
      setStatusMsg(
        isFr
          ? `Fiche « ${selectedArtwork.titre} » mise à jour (${formatCAD(parsedPrice, lang)}, cadre d'origine : ${editHasFrame ? "oui" : "non"}).`
          : `Updated "${selectedArtwork.titre}".`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `artworks/${selectedArtwork.id}`);
    } finally {
      setModerating(false);
    }
  };

  const handleRejectArtwork = async () => {
    if (!selectedArtwork) return;
    setModerating(true);
    setErrorMsg("");
    try {
      await updateDoc(doc(db, "artworks", selectedArtwork.id), { status: "archived" });
      setStatusMsg(
        isFr ? `« ${selectedArtwork.titre} » refusée et archivée.` : `"${selectedArtwork.titre}" archived.`
      );
      setSelectedArtworkId(null);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `artworks/${selectedArtwork.id}`);
    } finally {
      setModerating(false);
    }
  };

  return (
    <section aria-labelledby={`${uid}-heading`} className="space-y-8">
      {/* Header */}
      <div className="flex flex-col gap-3 border-b border-[var(--border)] pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="gallery-eyebrow">
            {isFr ? "Administration Privée · brochu.p@gmail.com" : "Private Administration · brochu.p@gmail.com"}
          </p>
          <h2 id={`${uid}-heading`} className="mt-1 text-3xl font-medium tracking-tight text-[var(--ink)] sm:text-4xl">
            {isFr ? "Studio Admin, Validation & Retouche IA" : "Admin Studio, Moderation & AI Retouch"}
          </h2>
          <p className="mt-2 max-w-3xl text-sm text-[var(--ink-secondary)]">
            {isFr
              ? "Validez les demandes de vendeurs, retirez les reflets de vitre avec Nano Banana 3, extrayez la toile seule sans cadre pour le catalogue, conservez la photo avec cadre d'origine et recherchez la cote réelle de l'artiste."
              : "Review seller submissions, remove glass reflections with Nano Banana 3, extract clean frameless canvas photos, keep original framed views, and research real artist auction values."}
          </p>
        </div>
        <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 border border-[var(--ink)] bg-[var(--ink)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--bg)] transition hover:bg-[var(--accent)] hover:border-[var(--accent)] hover:text-white">
          <Upload className="h-4 w-4" aria-hidden="true" />
          {isFr ? "Charger une photo locale" : "Load Local Photo"}
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={(e) => handleLocalFilePick(e.target.files?.[0] || null)}
          />
        </label>
      </div>

      {statusMsg && (
        <p role="status" aria-live="polite" className="border-l-2 border-emerald-600 bg-emerald-600/10 px-4 py-3 text-xs text-emerald-800 dark:text-emerald-300">
          {statusMsg}
        </p>
      )}
      {errorMsg && (
        <p role="alert" className="border-l-2 border-red-600 bg-red-600/10 px-4 py-3 text-xs text-red-700 dark:text-red-300">
          {errorMsg}
        </p>
      )}

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-12">
        {/* LEFT COLUMN: Seller Submissions & Live Catalogue Queue */}
        <aside className="space-y-4 xl:col-span-4">
          <div className="border border-[var(--border-strong)] bg-[var(--surface)]">
            <div className="grid grid-cols-2 border-b border-[var(--border)]">
              <button
                type="button"
                onClick={() => setQueueFilter("pending_review")}
                className={`flex items-center justify-center gap-2 px-3 py-3 text-[11px] font-semibold uppercase tracking-[0.12em] transition ${
                  queueFilter === "pending_review"
                    ? "bg-[var(--ink)] text-[var(--bg)]"
                    : "bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink)]"
                }`}
              >
                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                {isFr ? `Demandes (${pendingArtworks.length})` : `Pending (${pendingArtworks.length})`}
              </button>
              <button
                type="button"
                onClick={() => setQueueFilter("available")}
                className={`flex items-center justify-center gap-2 px-3 py-3 text-[11px] font-semibold uppercase tracking-[0.12em] transition ${
                  queueFilter === "available"
                    ? "bg-[var(--ink)] text-[var(--bg)]"
                    : "bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink)]"
                }`}
              >
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                {isFr ? `Publiées (${liveArtworks.length})` : `Live (${liveArtworks.length})`}
              </button>
            </div>

            {activeList.length === 0 ? (
              <p className="p-5 text-xs text-[var(--ink-muted)]">
                {queueFilter === "pending_review"
                  ? isFr
                    ? "Aucune demande de vendeur en attente. Vous pouvez aussi charger une photo locale ci-dessus pour tester Nano Banana 3 et la recherche de cote."
                    : "No pending seller submissions. You can also load a local photo above to test Nano Banana 3."
                  : isFr
                    ? "Aucune œuvre publiée dans Firestore pour le moment."
                    : "No live artworks in Firestore yet."}
              </p>
            ) : (
              <div className="max-h-[580px] divide-y divide-[var(--border)] overflow-y-auto">
                {activeList.map((item) => {
                  const isSel = item.id === selectedArtworkId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedArtworkId(item.id)}
                      className={`flex w-full items-start gap-3 p-4 text-left transition ${
                        isSel
                          ? "bg-[var(--accent-soft)] border-l-2 border-l-[var(--accent)]"
                          : "hover:bg-[var(--surface-elevated)]"
                      }`}
                    >
                      <div className="h-16 w-16 shrink-0 overflow-hidden border border-[var(--border)] bg-[var(--surface-subtle)]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={getArtworkImageSrc(item)}
                          alt={item.titre}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <p className="truncate text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--ink)]">
                          {item.artiste}
                        </p>
                        <p className="truncate font-serif-display text-sm italic text-[var(--ink-secondary)]">
                          {item.titre}
                        </p>
                        <p className="tabular-nums text-xs font-semibold text-[var(--accent)]">
                          {formatCAD(item.prix_cad, lang)}
                        </p>
                        <div className="flex flex-wrap gap-1 pt-1">
                          {item.image_url && (
                            <span className="bg-[var(--surface-subtle)] px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-[var(--ink-muted)]">
                              Toile
                            </span>
                          )}
                          {item.framed_image_url && (
                            <span className="bg-emerald-600/15 px-1.5 py-0.5 text-[9px] uppercase tracking-wider text-emerald-700">
                              + Cadre d&apos;origine
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Selected Artwork Decision Card */}
          {selectedArtwork && (
            <div className="border border-[var(--border-strong)] bg-[var(--surface)] p-5 space-y-4">
              <div className="flex items-start justify-between gap-2 border-b border-[var(--border)] pb-3">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">
                    {selectedArtwork.status === "pending_review" ? "En attente de validation" : "Publiée au catalogue"}
                  </p>
                  <h3 className="font-serif-display text-lg italic text-[var(--ink)]">{selectedArtwork.titre}</h3>
                  <p className="text-xs text-[var(--ink-secondary)]">{selectedArtwork.artiste} · {selectedArtwork.dimensions_cm}</p>
                </div>
              </div>

              {selectedArtwork.sellerEmail && (
                <div className="space-y-2 border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs">
                  <p className="text-[var(--ink-secondary)]">
                    Vendeur : <strong>{selectedArtwork.sellerName || "Non précisé"}</strong>
                  </p>
                  <a
                    href={`mailto:${selectedArtwork.sellerEmail}?subject=${encodeURIComponent(
                      `Oeuvralis — Validation & virement Interac pour « ${selectedArtwork.titre} »`
                    )}&body=${encodeURIComponent(
                      `Bonjour ${selectedArtwork.sellerName || ""},\n\nMerci pour votre soumission sur Oeuvralis (${selectedArtwork.titre} — ${selectedArtwork.artiste}).\n\nAvant publication, veuillez effectuer le virement Interac des frais de validation à brochu.p@gmail.com et confirmer toute information complémentaire.\n\nCordialement,\nOeuvralis`
                    )}`}
                    className="inline-flex items-center gap-1.5 font-semibold text-[var(--accent)] hover:underline"
                  >
                    <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                    Demande Interac ({selectedArtwork.sellerEmail})
                  </a>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label htmlFor={`${uid}-adm-price`} className="block text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                    Prix validé ($ CA)
                  </label>
                  <input
                    id={`${uid}-adm-price`}
                    type="number"
                    min={1}
                    max={10000000}
                    value={editPrice}
                    onChange={(e) => setEditPrice(e.target.value)}
                    className="tabular-nums min-h-[40px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-sm text-[var(--ink)]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor={`${uid}-adm-conf`} className="block text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                    Confiance (%)
                  </label>
                  <input
                    id={`${uid}-adm-conf`}
                    type="number"
                    min={0}
                    max={100}
                    value={editConfidence}
                    onChange={(e) => setEditConfidence(e.target.value)}
                    className="tabular-nums min-h-[40px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-sm text-[var(--ink)]"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--ink)]">
                <input
                  type="checkbox"
                  checked={editHasFrame}
                  onChange={(e) => setEditHasFrame(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                <span>L&apos;œuvre est vendue avec son cadre d&apos;origine inclus</span>
              </label>

              <div className="flex flex-wrap gap-2 pt-1">
                {selectedArtwork.status === "pending_review" ? (
                  <button
                    type="button"
                    onClick={handleApproveAndPublish}
                    disabled={moderating}
                    className="flex flex-1 min-h-[42px] items-center justify-center gap-1.5 bg-[var(--ink)] px-4 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--bg)] transition hover:bg-emerald-700 hover:text-white disabled:opacity-50"
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                    Approuver & Publier
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={handleSaveMetadataOnly}
                    disabled={moderating}
                    className="flex flex-1 min-h-[42px] items-center justify-center gap-1.5 bg-[var(--ink)] px-4 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--bg)] transition hover:bg-[var(--accent)] hover:text-white disabled:opacity-50"
                  >
                    <Check className="h-4 w-4" aria-hidden="true" />
                    Enregistrer la fiche
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleRejectArtwork}
                  disabled={moderating}
                  className="inline-flex min-h-[42px] items-center gap-1.5 border border-red-500/40 px-3 text-[11px] font-semibold uppercase tracking-[0.12em] text-red-600 transition hover:bg-red-600 hover:text-white disabled:opacity-50"
                >
                  <XCircle className="h-4 w-4" aria-hidden="true" />
                  Archiver
                </button>
              </div>
            </div>
          )}
        </aside>

        {/* RIGHT COLUMN: Nano Banana 3 Photo Studio + Valuation & Artist Research Suite */}
        <div className="space-y-8 xl:col-span-8">
          {/* 1. AI PHOTO STUDIO (Nano Banana 3 + Sharp) */}
          <div className="border border-[var(--border-strong)] bg-[var(--surface)] p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-4">
              <div>
                <p className="gallery-eyebrow inline-flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  Studio Photo IA · Nano Banana 3 &amp; Sharp
                </p>
                <h3 className="mt-1 text-xl font-medium text-[var(--ink)]">
                  Optimisation d&apos;image, suppression des reflets &amp; séparation toile / cadre
                </h3>
              </div>
              {resultEngine && (
                <span className="border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">
                  Moteur : {resultEngine}
                </span>
              )}
            </div>

            {/* Before / After Viewport */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                  1. Image source (originale)
                </p>
                <div className="flex aspect-[4/3] items-center justify-center overflow-hidden border border-[var(--border)] bg-[var(--surface-subtle)] p-2">
                  {sourcePreviewUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={sourcePreviewUrl}
                      alt="Image source"
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <div className="text-center text-xs text-[var(--ink-muted)] space-y-2">
                      <ImageIcon className="mx-auto h-8 w-8 opacity-40" aria-hidden="true" />
                      <p>Sélectionnez une demande à gauche ou cliquez sur « Charger une photo locale »</p>
                    </div>
                  )}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">
                  2. Résultat optimisé (Avant / Après)
                </p>
                <div className="flex aspect-[4/3] items-center justify-center overflow-hidden border border-[var(--border-strong)] bg-[var(--surface-subtle)] p-2">
                  {optimizingMode ? (
                    <div className="text-center space-y-2 text-xs text-[var(--accent)]">
                      <Wand2 className="mx-auto h-7 w-7 animate-pulse" aria-hidden="true" />
                      <p className="font-semibold">Traitement IA Nano Banana 3 en cours…</p>
                    </div>
                  ) : resultDataUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={resultDataUrl}
                      alt="Image optimisée"
                      className="max-h-full max-w-full object-contain"
                    />
                  ) : (
                    <p className="px-4 text-center text-xs text-[var(--ink-muted)]">
                      Cliquez sur un outil IA ci-dessous (ex. Enlever les reflets ou Extraire la toile seule) pour voir le résultat ici.
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* 1-Click Nano Banana 3 Presets */}
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              <button
                type="button"
                disabled={Boolean(optimizingMode) || !sourcePreviewUrl}
                onClick={() => runImageOptimize("remove_glare")}
                className="flex min-h-[46px] items-center justify-center gap-2 bg-[var(--ink)] px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--bg)] transition hover:bg-[var(--accent)] hover:text-white disabled:opacity-40"
              >
                <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
                Enlever reflets vitre
              </button>
              <button
                type="button"
                disabled={Boolean(optimizingMode) || !sourcePreviewUrl}
                onClick={() => runImageOptimize("extract_canvas")}
                className="flex min-h-[46px] items-center justify-center gap-2 border border-[var(--ink)] bg-transparent px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--ink)] transition hover:bg-[var(--ink)] hover:text-[var(--bg)] disabled:opacity-40"
              >
                <Crop className="h-4 w-4 shrink-0" aria-hidden="true" />
                Extraire toile seule
              </button>
              <button
                type="button"
                disabled={Boolean(optimizingMode) || !sourcePreviewUrl}
                onClick={() => runImageOptimize("clean_framed")}
                className="flex min-h-[46px] items-center justify-center gap-2 border border-[var(--border-strong)] bg-transparent px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-40"
              >
                <Frame className="h-4 w-4 shrink-0" aria-hidden="true" />
                Nettoyer avec cadre
              </button>
              <button
                type="button"
                disabled={Boolean(optimizingMode) || !sourcePreviewUrl}
                onClick={() => runImageOptimize("studio_enhance")}
                className="flex min-h-[46px] items-center justify-center gap-2 border border-[var(--border-strong)] bg-transparent px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-40"
              >
                <Wand2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                Éclairage Musée
              </button>
            </div>

            {/* Custom Nano Banana 3 Prompt */}
            <div className="flex flex-col gap-2 sm:flex-row">
              <input
                type="text"
                value={customPrompt}
                onChange={(e) => setCustomPrompt(e.target.value)}
                placeholder="Consigne IA personnalisée (ex. Retire le reflet du néon au centre haut et garde la signature 60/150 bien nette)…"
                className="min-h-[42px] flex-1 border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-xs text-[var(--ink)]"
              />
              <button
                type="button"
                disabled={Boolean(optimizingMode) || !sourcePreviewUrl || !customPrompt.trim()}
                onClick={() => runImageOptimize("custom")}
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 border border-[var(--accent)] bg-[var(--accent-soft)] px-4 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--accent)] transition hover:bg-[var(--accent)] hover:text-white disabled:opacity-40"
              >
                <Wand2 className="h-3.5 w-3.5" aria-hidden="true" />
                Retouche IA libre
              </button>
            </div>

            {/* Deterministic Sharp Fine Controls */}
            <details className="border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
              <summary className="flex cursor-pointer items-center gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink)]">
                <Sliders className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                Réglages photo manuels précis (Luminosité, Contraste, Saturation, Netteté, Rotation)
              </summary>
              <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 text-xs">
                <label className="space-y-1">
                  <span className="flex justify-between text-[var(--ink-secondary)]">
                    <span>Luminosité</span><strong className="tabular-nums">{brightness.toFixed(2)}</strong>
                  </span>
                  <input type="range" min={0.6} max={1.4} step={0.05} value={brightness} onChange={(e) => setBrightness(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
                </label>
                <label className="space-y-1">
                  <span className="flex justify-between text-[var(--ink-secondary)]">
                    <span>Contraste</span><strong className="tabular-nums">{contrast.toFixed(2)}</strong>
                  </span>
                  <input type="range" min={0.7} max={1.4} step={0.05} value={contrast} onChange={(e) => setContrast(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
                </label>
                <label className="space-y-1">
                  <span className="flex justify-between text-[var(--ink-secondary)]">
                    <span>Saturation</span><strong className="tabular-nums">{saturation.toFixed(2)}</strong>
                  </span>
                  <input type="range" min={0.5} max={1.5} step={0.05} value={saturation} onChange={(e) => setSaturation(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
                </label>
                <label className="space-y-1">
                  <span className="flex justify-between text-[var(--ink-secondary)]">
                    <span>Netteté</span><strong className="tabular-nums">{sharpen.toFixed(1)}</strong>
                  </span>
                  <input type="range" min={0} max={3} step={0.5} value={sharpen} onChange={(e) => setSharpen(Number(e.target.value))} className="w-full accent-[var(--accent)]" />
                </label>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() => setRotateDeg((r) => (r + 90) % 360)}
                  className="inline-flex min-h-[36px] items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-[11px] font-semibold text-[var(--ink)]"
                >
                  <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Rotation ({rotateDeg}°)
                </button>
                <label className="flex cursor-pointer items-center gap-1.5 text-xs text-[var(--ink-secondary)]">
                  <input type="checkbox" checked={autoLevel} onChange={(e) => setAutoLevel(e.target.checked)} className="h-4 w-4 accent-[var(--accent)]" />
                  Auto-niveaux
                </label>
                <button
                  type="button"
                  disabled={Boolean(optimizingMode) || !sourcePreviewUrl}
                  onClick={() => runImageOptimize("sharp_enhance")}
                  className="ml-auto inline-flex min-h-[36px] items-center gap-1.5 bg-[var(--ink)] px-4 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--bg)] disabled:opacity-40"
                >
                  Appliquer retouche fine
                </button>
              </div>
            </details>

            {/* Save / Chain / Download Actions */}
            {resultDataUrl && (
              <div className="flex flex-wrap items-center gap-2.5 border-t border-[var(--border)] pt-4">
                <button
                  type="button"
                  onClick={handleUseResultAsSource}
                  className="inline-flex min-h-[40px] items-center gap-1.5 border border-[var(--border-strong)] px-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--ink)] hover:border-[var(--accent)]"
                >
                  <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                  Enchaîner (utiliser comme source)
                </button>
                {selectedArtwork && (
                  <>
                    <button
                      type="button"
                      disabled={Boolean(savingTarget)}
                      onClick={() => handleSaveOptimizedToArtwork("canvas")}
                      className="inline-flex min-h-[40px] items-center gap-1.5 bg-emerald-700 px-3.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-white transition hover:bg-emerald-800 disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      {savingTarget === "canvas" ? "Enregistrement…" : "Enregistrer → Toile seule (catalogue)"}
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(savingTarget)}
                      onClick={() => handleSaveOptimizedToArtwork("framed")}
                      className="inline-flex min-h-[40px] items-center gap-1.5 border border-emerald-700 bg-emerald-700/10 px-3.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-emerald-800 transition hover:bg-emerald-700 hover:text-white disabled:opacity-50"
                    >
                      <Frame className="h-3.5 w-3.5" aria-hidden="true" />
                      {savingTarget === "framed" ? "Enregistrement…" : "Enregistrer → Photo avec cadre d'origine"}
                    </button>
                  </>
                )}
                <a
                  href={resultDataUrl}
                  download={`oeuvralis-optimise-${Date.now()}.jpg`}
                  className="ml-auto inline-flex min-h-[40px] items-center gap-1.5 border border-[var(--border-strong)] px-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--ink)] hover:bg-[var(--ink)] hover:text-[var(--bg)]"
                >
                  <Download className="h-3.5 w-3.5" aria-hidden="true" />
                  Télécharger JPEG
                </a>
              </div>
            )}
          </div>

          {/* 2. VALUATION & ARTIST MARKET RESEARCH SUITE */}
          <div className="border border-[var(--border-strong)] bg-[var(--surface)] p-6 space-y-5">
            <div className="border-b border-[var(--border)] pb-4">
              <p className="gallery-eyebrow inline-flex items-center gap-1.5">
                <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                Suite d&apos;Expertise &amp; Cote du Marché · Gemini Vision + Google Search
              </p>
              <h3 className="mt-1 text-xl font-medium text-[var(--ink)]">
                Analyse complète de l&apos;œuvre &amp; recherche de cote de l&apos;artiste
              </h3>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <input
                type="text"
                value={researchArtist}
                onChange={(e) => setResearchArtist(e.target.value)}
                placeholder="Artiste (ex. Nissan Engel)"
                className="min-h-[42px] border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
              />
              <input
                type="text"
                value={researchTitle}
                onChange={(e) => setResearchTitle(e.target.value)}
                placeholder="Titre (ex. Baroque)"
                className="min-h-[42px] border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
              />
              <input
                type="text"
                value={researchMedium}
                onChange={(e) => setResearchMedium(e.target.value)}
                placeholder="Médium / Édition (ex. Gravure 60/150)"
                className="min-h-[42px] border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
              />
              <input
                type="text"
                value={researchDims}
                onChange={(e) => setResearchDims(e.target.value)}
                placeholder="Dimensions (ex. 21 × 27 po)"
                className="min-h-[42px] border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
              />
            </div>

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={visionLoading || !sourcePreviewUrl}
                onClick={handleRunVisionAnalysis}
                className="inline-flex min-h-[44px] items-center gap-2 border border-[var(--ink)] bg-transparent px-4 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink)] transition hover:bg-[var(--ink)] hover:text-[var(--bg)] disabled:opacity-40"
              >
                <ScanSearch className="h-4 w-4" aria-hidden="true" />
                {visionLoading ? "Analyse Vision en cours…" : "1. Analyse Vision IA (photo + cadre)"}
              </button>
              <button
                type="button"
                disabled={researchLoading || !researchArtist.trim()}
                onClick={handleRunArtistResearch}
                className="inline-flex min-h-[44px] items-center gap-2 bg-[var(--ink)] px-5 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--bg)] transition hover:bg-[var(--accent)] hover:text-white disabled:opacity-40"
              >
                <Globe className="h-4 w-4" aria-hidden="true" />
                {researchLoading ? "Recherche cote web…" : "2. Rechercher cote & ventes comparables (Web)"}
              </button>
            </div>

            {/* Vision Result */}
            {visionResult && (
              <div className="border border-[var(--border)] bg-[var(--surface-subtle)] p-4 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">
                    Résultat Analyse Vision ({visionResult.model})
                  </p>
                  <span className="tabular-nums font-semibold text-[var(--ink)]">
                    Œuvre : {formatCAD(visionResult.fourchette_prix_cad.min, lang)} – {formatCAD(visionResult.fourchette_prix_cad.max, lang)} · Confiance {visionResult.indice_confiance}%
                  </span>
                </div>
                <p className="text-[var(--ink)]">
                  <strong>{visionResult.artiste_detecte}</strong> — <em>{visionResult.titre}</em> ({visionResult.medium}, {visionResult.dimensions_estimees})
                </p>
                {visionResult.cadre && (
                  <p className="text-[var(--ink-secondary)]">
                    Cadre : {visionResult.cadre.present ? `${visionResult.cadre.composition} (${formatCAD(visionResult.cadre.valeur_estimee_cad.min, lang)} – ${formatCAD(visionResult.cadre.valeur_estimee_cad.max, lang)})` : "Aucun cadre détecté"}
                  </p>
                )}
                <p className="text-[var(--ink-secondary)]">{visionResult.notes_evaluation}</p>
                {selectedArtwork && (
                  <button
                    type="button"
                    onClick={() => {
                      const mid = Math.round(
                        (visionResult.fourchette_prix_cad.min + visionResult.fourchette_prix_cad.max) / 2
                      );
                      setEditPrice(String(mid));
                      setEditConfidence(String(visionResult.indice_confiance));
                    }}
                    className="mt-1 inline-flex items-center gap-1 font-semibold text-[var(--accent)] underline"
                  >
                    Appliquer l&apos;estimation médiane ({formatCAD(Math.round((visionResult.fourchette_prix_cad.min + visionResult.fourchette_prix_cad.max) / 2), lang)}) à la fiche
                  </button>
                )}
              </div>
            )}

            {/* Web Artist Market Research Result */}
            {researchResult && (
              <div className="border border-[var(--border)] bg-[var(--surface-elevated)] p-5 space-y-3 text-xs leading-relaxed">
                <p className="font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">
                  Rapport de Cote &amp; Marché — {researchResult.artist} ({researchResult.model})
                </p>
                <div className="whitespace-pre-wrap text-[var(--ink)]">{researchResult.report}</div>
                {researchResult.sources.length > 0 && (
                  <div className="border-t border-[var(--border)] pt-3 space-y-1">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                      Sources vérifiées en ligne :
                    </p>
                    <ul className="flex flex-wrap gap-2">
                      {researchResult.sources.map((s, idx) => (
                        <li key={idx}>
                          <a
                            href={s.uri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-[11px] text-[var(--accent)] hover:underline"
                          >
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            {s.title.slice(0, 50)}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
