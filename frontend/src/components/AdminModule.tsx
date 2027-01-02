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
  BadgeCheck,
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
  PlusCircle,
  RotateCw,
  ScanSearch,
  ShieldAlert,
  Sliders,
  Sparkles,
  Tag,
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
import {
  AnalysisResult,
  Artwork,
  ArtworkSaleDraft,
  B2BInventoryItem,
  Lang,
  getArtworkImageSrc,
} from "@/lib/types";
import AdminSellerPanel from "./AdminSellerPanel";
import ArtworkAnalyzer from "./ArtworkAnalyzer";

const AUTHORIZED_ADMIN_EMAIL = "brochu.p@gmail.com";

interface AdminModuleProps {
  lang: Lang;
  user: User | null;
  onAddToB2B?: (item: B2BInventoryItem) => void;
  onPrefillSale?: (draft: ArtworkSaleDraft) => void;
}

interface ArtistCandidate {
  full_name: string;
  match_likelihood: string;
  life_status: string;
  region: string;
  style_summary: string;
  website: string;
  canadian_directories: string;
  estimated_cad_range: string;
  recognition?: string;
  roots?: string;
  exhibitions?: string;
  approach?: string;
}

interface ArtistResearchResult {
  artist: string;
  signature_read?: string;
  model: string;
  candidates?: ArtistCandidate[];
  report: string;
  sources: Array<{ title: string; uri: string }>;
}

async function dataUrlToFile(dataUrl: string, filename: string): Promise<File> {
  const res = await fetch(dataUrl);
  const blob = await res.blob();
  return new File([blob], filename, { type: "image/jpeg" });
}

async function uploadImageToGcs(dataUrlOrUrl: string, filename: string): Promise<string> {
  const file = await dataUrlToFile(dataUrlOrUrl, filename);
  const form = new FormData();
  form.append("file", file);
  const res = await fetch("/api/upload-artwork-photo", { method: "POST", body: form });
  const data = await res.json().catch(() => ({}));
  const url = data.imageUrl || data.image_url;
  if (!res.ok || !url) {
    throw new Error(data.detail || "Échec du téléversement Cloud Storage.");
  }
  return String(url);
}

export default function AdminModule({ lang, user, onAddToB2B, onPrefillSale }: AdminModuleProps) {
  const uid = useId();
  const isFr = lang === "fr";
  const [adminSection, setAdminSection] = useState<"studio" | "analyzer">("studio");

  const isAuthorized = Boolean(
    user && user.email && user.email.toLowerCase() === AUTHORIZED_ADMIN_EMAIL
  );

  // Auth gate state
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState("");
  const [externalAuthUrl, setExternalAuthUrl] = useState<string | null>(null);

  // Firestore queues
  const [queueFilter, setQueueFilter] = useState<"pending_review" | "available" | "sold">("pending_review");
  const [pendingArtworks, setPendingArtworks] = useState<Artwork[]>([]);
  const [liveArtworks, setLiveArtworks] = useState<Artwork[]>([]);
  const [soldArtworks, setSoldArtworks] = useState<Artwork[]>([]);
  const [selectedArtworkId, setSelectedArtworkId] = useState<string | null>(null);
  const [creatingNew, setCreatingNew] = useState<boolean>(false);

  // Full editable artwork fields (used for both "Create New" and editing any existing artwork)
  const [editArtist, setEditArtist] = useState<string>("");
  const [editArtistRecognized, setEditArtistRecognized] = useState<boolean>(false);
  const [editArtistPhotoUrl, setEditArtistPhotoUrl] = useState<string>("");
  const [uploadingArtistPhoto, setUploadingArtistPhoto] = useState<boolean>(false);
  const [editArtistStatus, setEditArtistStatus] = useState<string>("");
  const [editArtistWebsite, setEditArtistWebsite] = useState<string>("");
  const [editArtistCatalogRef, setEditArtistCatalogRef] = useState<string>("");
  const [editArtistRecognition, setEditArtistRecognition] = useState<string>("");
  const [editArtistRoots, setEditArtistRoots] = useState<string>("");
  const [editArtistExhibitions, setEditArtistExhibitions] = useState<string>("");
  const [editArtistApproach, setEditArtistApproach] = useState<string>("");
  const [editTitle, setEditTitle] = useState<string>("");
  const [editYear, setEditYear] = useState<string>(String(new Date().getFullYear()));
  const [editCategory, setEditCategory] = useState<string>("contemporain");
  const [editMedium, setEditMedium] = useState<string>("");
  const [editDims, setEditDims] = useState<string>("");
  const [editRegion, setEditRegion] = useState<string>("Québec, QC");
  const [editProvenance, setEditProvenance] = useState<string>("Collection familiale vérifiée");
  const [editPrice, setEditPrice] = useState<string>("");
  const [editConfidence, setEditConfidence] = useState<string>("90");
  const [editHasFrame, setEditHasFrame] = useState<boolean>(true);
  const [editFramedDims, setEditFramedDims] = useState<string>("");
  const [editFrameComposition, setEditFrameComposition] = useState<string>("");
  const [editExtraImages, setEditExtraImages] = useState<string[]>([]);
  const [uploadingExtra, setUploadingExtra] = useState<boolean>(false);
  const [moderating, setModerating] = useState(false);

  // Staged dual photos for "Create New" mode (Toile seule + Cadre d'origine)
  const [stagedCanvasDataUrl, setStagedCanvasDataUrl] = useState<string | null>(null);
  const [stagedFramedDataUrl, setStagedFramedDataUrl] = useState<string | null>(null);

  // Photo Studio (Nano Banana 3 + Sharp)
  const [localUploadFile, setLocalUploadFile] = useState<File | null>(null);
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string | null>(null);
  const [resultDataUrl, setResultDataUrl] = useState<string | null>(null);
  const [resultEngine, setResultEngine] = useState<string>("");
  const [customPrompt, setCustomPrompt] = useState<string>("");
  const [optimizingMode, setOptimizingMode] = useState<string | null>(null);
  const [savingTarget, setSavingTarget] = useState<
    "canvas" | "framed" | "signature" | "verso" | "extra_replace" | "extra_add" | null
  >(null);
  const [editingSlot, setEditingSlot] = useState<{
    kind: "canvas" | "framed" | "signature" | "verso" | "extra" | "local";
    label: string;
    extraIndex?: number;
  } | null>(null);

  // Sharp fine controls
  const [brightness, setBrightness] = useState<number>(1.0);
  const [contrast, setContrast] = useState<number>(1.0);
  const [saturation, setSaturation] = useState<number>(1.0);
  const [sharpen, setSharpen] = useState<number>(0);
  const [rotateDeg, setRotateDeg] = useState<number>(0);
  const [autoLevel, setAutoLevel] = useState<boolean>(false);

  // Valuation & Artist Research Suite
  const [visionLoading, setVisionLoading] = useState(false);
  const [visionResult, setVisionResult] = useState<AnalysisResult | null>(null);
  const [researchLoading, setResearchLoading] = useState(false);
  const [researchResult, setResearchResult] = useState<ArtistResearchResult | null>(null);

  const [statusMsg, setStatusMsg] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string>("");

  // Subscribe to pending_review, available, and sold artworks when authorized
  useEffect(() => {
    if (!isAuthorized) {
      setPendingArtworks([]);
      setLiveArtworks([]);
      setSoldArtworks([]);
      return;
    }

    const sortByDate = (list: Artwork[]) =>
      list.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));

    const unsubPending = onSnapshot(
      query(collection(db, "artworks"), where("status", "==", "pending_review")),
      (snap) => setPendingArtworks(sortByDate(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Artwork, "id">) })))),
      (err) => handleFirestoreError(err, OperationType.LIST, "artworks")
    );

    const unsubLive = onSnapshot(
      query(collection(db, "artworks"), where("status", "==", "available")),
      (snap) => setLiveArtworks(sortByDate(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Artwork, "id">) })))),
      (err) => handleFirestoreError(err, OperationType.LIST, "artworks")
    );

    const unsubSold = onSnapshot(
      query(collection(db, "artworks"), where("status", "==", "sold")),
      (snap) => setSoldArtworks(sortByDate(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Artwork, "id">) })))),
      (err) => handleFirestoreError(err, OperationType.LIST, "artworks")
    );

    return () => {
      unsubPending();
      unsubLive();
      unsubSold();
    };
  }, [isAuthorized]);

  const activeList =
    queueFilter === "pending_review"
      ? pendingArtworks
      : queueFilter === "available"
        ? liveArtworks
        : soldArtworks;

  const selectedArtwork =
    !creatingNew
      ? [...pendingArtworks, ...liveArtworks, ...soldArtworks].find((a) => a.id === selectedArtworkId) || null
      : null;

  const startCreateNewMode = () => {
    setCreatingNew(true);
    setSelectedArtworkId(null);
    setEditArtist("");
    setEditArtistRecognized(false);
    setEditArtistPhotoUrl("");
    setEditArtistStatus("");
    setEditArtistWebsite("");
    setEditArtistCatalogRef("");
    setEditArtistRecognition("");
    setEditArtistRoots("");
    setEditArtistExhibitions("");
    setEditArtistApproach("");
    setEditTitle("");
    setEditYear(String(new Date().getFullYear()));
    setEditCategory("contemporain");
    setEditMedium("");
    setEditDims("");
    setEditRegion("Québec, QC");
    setEditProvenance("Collection familiale vérifiée");
    setEditPrice("");
    setEditConfidence("90");
    setEditHasFrame(true);
    setEditFramedDims("");
    setEditFrameComposition("");
    setEditExtraImages([]);
    setStagedCanvasDataUrl(null);
    setStagedFramedDataUrl(null);
    setVisionResult(null);
    setResearchResult(null);
    setErrorMsg("");
    setStatusMsg(
      isFr
        ? "Mode « Nouvelle œuvre » actif : chargez votre photo, optimisez la toile seule + le cadre d'origine avec Nano Banana 3, puis publiez en 1 clic."
        : "New Artwork mode active: upload a photo, optimize canvas & framed views with Nano Banana 3, then publish in 1 click."
    );
  };

  const [copiedShareLink, setCopiedShareLink] = useState(false);

  const startNextFamilyArtwork = () => {
    // Keeps editRegion, editProvenance, editCategory, and editHasFrame intact for fast batch entry!
    setCreatingNew(true);
    setSelectedArtworkId(null);
    setEditArtist("");
    setEditArtistRecognized(false);
    setEditArtistPhotoUrl("");
    setEditArtistStatus("");
    setEditArtistWebsite("");
    setEditArtistCatalogRef("");
    setEditArtistRecognition("");
    setEditArtistRoots("");
    setEditArtistExhibitions("");
    setEditArtistApproach("");
    setEditTitle("");
    setEditMedium("");
    setEditDims("");
    setEditFramedDims("");
    setEditFrameComposition("");
    setEditExtraImages([]);
    setEditPrice("");
    setLocalUploadFile(null);
    setSourcePreviewUrl(null);
    setResultDataUrl(null);
    setStagedCanvasDataUrl(null);
    setStagedFramedDataUrl(null);
    setVisionResult(null);
    setResearchResult(null);
    setErrorMsg("");
    setStatusMsg(
      `Prêt pour l'œuvre suivante (région « ${editRegion} » et provenance « ${editProvenance} » conservées).`
    );
  };

  const handleCopyShareLink = async (artworkId: string) => {
    try {
      const origin =
        typeof window !== "undefined" ? window.location.origin : "https://oeuvralis-quebec.cloud.run";
      const url = `${origin}/oeuvre/${artworkId}`;
      if (navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        setCopiedShareLink(true);
        setStatusMsg(`Lien de partage copié : ${url}`);
        setTimeout(() => setCopiedShareLink(false), 2500);
      }
    } catch {
      // ignore clipboard errors
    }
  };

  const handleUploadExtraPhotos = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const remainingSlots = Math.max(0, 6 - editExtraImages.length);
    if (remainingSlots === 0) {
      setErrorMsg("Maximum 6 photos additionnelles par œuvre.");
      return;
    }
    setUploadingExtra(true);
    setErrorMsg("");
    try {
      const picked = Array.from(files).slice(0, remainingSlots);
      const uploadedUrls: string[] = [];
      for (const f of picked) {
        const form = new FormData();
        form.append("file", f);
        const res = await fetch("/api/upload-artwork-photo", { method: "POST", body: form });
        const data = await res.json().catch(() => ({}));
        const url = data.imageUrl || data.image_url;
        if (!res.ok || !url) throw new Error(data.detail || "Erreur téléversement photo additionnelle.");
        uploadedUrls.push(String(url));
      }
      const nextList = [...editExtraImages, ...uploadedUrls].slice(0, 6);
      setEditExtraImages(nextList);
      if (selectedArtwork && !creatingNew) {
        await updateDoc(doc(db, "artworks", selectedArtwork.id), { extra_images: nextList });
      }
      setStatusMsg(
        `${uploadedUrls.length} photo(s) additionnelle(s) ajoutée(s) à la fiche (EXIF/GPS retirés).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erreur ajout photos");
    } finally {
      setUploadingExtra(false);
    }
  };

  const handleRemoveExtraPhoto = async (urlToRemove: string) => {
    const nextList = editExtraImages.filter((u) => u !== urlToRemove);
    setEditExtraImages(nextList);
    if (selectedArtwork && !creatingNew) {
      try {
        await updateDoc(doc(db, "artworks", selectedArtwork.id), { extra_images: nextList });
        setStatusMsg("Photo additionnelle retirée de la fiche.");
      } catch (err) {
        handleFirestoreError(err, OperationType.UPDATE, `artworks/${selectedArtwork.id}`);
      }
    }
  };

  const handleUploadDirectFramedPhoto = async (file: File | null) => {
    if (!file) return;
    setUploadingExtra(true);
    setErrorMsg("");
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/upload-artwork-photo", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      const url = data.imageUrl || data.image_url;
      if (!res.ok || !url) throw new Error(data.detail || "Erreur téléversement photo cadre d'origine.");
      setEditHasFrame(true);
      if (creatingNew || !selectedArtwork) {
        setStagedFramedDataUrl(String(url));
        setStatusMsg("Photo « Avec cadre d'origine » prête pour la publication !");
      } else {
        await updateDoc(doc(db, "artworks", selectedArtwork.id), {
          framed_image_url: String(url),
          has_original_frame: true,
        });
        setStatusMsg("Photo « Avec cadre d'origine » enregistrée sur la fiche !");
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erreur photo cadre");
    } finally {
      setUploadingExtra(false);
    }
  };

  const handleUploadArtistPhoto = async (file: File | null) => {
    if (!file) return;
    setUploadingArtistPhoto(true);
    setErrorMsg("");
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/upload-artwork-photo", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      const url = data.imageUrl || data.image_url;
      if (!res.ok || !url) throw new Error(data.detail || "Erreur téléversement photo artiste.");
      setEditArtistPhotoUrl(String(url));
      setEditArtistRecognized(true);
      if (selectedArtwork && !creatingNew) {
        await updateDoc(doc(db, "artworks", selectedArtwork.id), {
          artist_photo_url: String(url),
          artist_recognized: true,
        });
      }
      setStatusMsg("Portrait de l'artiste enregistré (EXIF/GPS retirés).");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erreur photo artiste");
    } finally {
      setUploadingArtistPhoto(false);
    }
  };

  // Sync studio inputs whenever user picks an existing artwork from the queue
  useEffect(() => {
    if (!selectedArtwork) return;
    setEditArtist(selectedArtwork.artiste || "");
    setEditArtistRecognized(
      Boolean(
        selectedArtwork.artist_recognized ||
          selectedArtwork.artist_photo_url ||
          selectedArtwork.artist_recognition ||
          selectedArtwork.artist_roots ||
          selectedArtwork.artist_exhibitions ||
          selectedArtwork.artist_approach
      )
    );
    setEditArtistPhotoUrl(selectedArtwork.artist_photo_url || "");
    setEditArtistStatus(selectedArtwork.artist_status || "");
    setEditArtistWebsite(selectedArtwork.artist_website || "");
    setEditArtistCatalogRef(selectedArtwork.artist_catalog_ref || "");
    setEditArtistRecognition(selectedArtwork.artist_recognition || "");
    setEditArtistRoots(selectedArtwork.artist_roots || "");
    setEditArtistExhibitions(selectedArtwork.artist_exhibitions || "");
    setEditArtistApproach(selectedArtwork.artist_approach || "");
    setEditTitle(selectedArtwork.titre || "");
    setEditYear(selectedArtwork.annee || String(new Date().getFullYear()));
    setEditCategory(selectedArtwork.categorie || "contemporain");
    setEditMedium(selectedArtwork.medium_fr || "");
    setEditDims(selectedArtwork.dimensions_cm || "");
    setEditFramedDims(selectedArtwork.framed_dimensions || "");
    setEditFrameComposition(selectedArtwork.frame_composition || "");
    setEditExtraImages(Array.isArray(selectedArtwork.extra_images) ? selectedArtwork.extra_images : []);
    setEditRegion(selectedArtwork.region_qc || "Québec, QC");
    setEditProvenance(selectedArtwork.provenance_fr || "");
    setEditPrice(String(selectedArtwork.prix_cad));
    setEditConfidence(String(selectedArtwork.indice_confiance));
    setEditHasFrame(Boolean(selectedArtwork.has_original_frame ?? Boolean(selectedArtwork.framed_image_url)));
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
    if (!selectedArtwork) setCreatingNew(true);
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
      if (!res.ok) throw new Error(data.detail || "Erreur d'optimisation photo");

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
        ? "Le résultat est maintenant votre image source — vous pouvez enchaîner un autre outil."
        : "Result promoted to source image — you can now chain another tool."
    );
  };

  const handleLoadSlotIntoStudio = (
    url: string,
    slot: { kind: "canvas" | "framed" | "signature" | "verso" | "extra" | "local"; label: string; extraIndex?: number }
  ) => {
    setLocalUploadFile(null);
    setSourcePreviewUrl(url);
    setResultDataUrl(null);
    setEditingSlot(slot);
    setErrorMsg("");
    setStatusMsg(`Photo « ${slot.label} » chargée dans le Studio IA — prête pour retouche Nano Banana 3 ou réglages manuels.`);
  };

  const handleDeleteGallerySlot = async (
    kind: "framed" | "signature" | "verso" | "extra",
    extraIndex?: number
  ) => {
    if (kind === "extra") {
      if (typeof extraIndex === "number") {
        const targetUrl = editExtraImages[extraIndex];
        if (targetUrl) await handleRemoveExtraPhoto(targetUrl);
      }
      return;
    }
    if (creatingNew || !selectedArtwork) {
      if (kind === "framed") setStagedFramedDataUrl(null);
      setStatusMsg("Photo retirée de la préparation.");
      return;
    }
    try {
      const fieldMap: Record<"framed" | "signature" | "verso", string> = {
        framed: "framed_image_url",
        signature: "signature_image_url",
        verso: "verso_image_url",
      };
      await updateDoc(doc(db, "artworks", selectedArtwork.id), {
        [fieldMap[kind]]: deleteField(),
      });
      setStatusMsg("Photo retirée de la fiche officielle.");
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `artworks/${selectedArtwork.id}`);
    }
  };

  const handleAssignOptimizedImage = async (
    target: "canvas" | "framed" | "signature" | "verso" | "extra_replace" | "extra_add"
  ) => {
    const imgToUse = resultDataUrl || sourcePreviewUrl;
    if (!imgToUse) return;

    if (target === "extra_add" && editExtraImages.length >= 6) {
      setErrorMsg("Maximum 6 photos additionnelles par œuvre.");
      return;
    }

    // Mode Création directe : on met en attente ou on upload les vues additionnelles
    if (creatingNew || !selectedArtwork) {
      if (target === "canvas") {
        setStagedCanvasDataUrl(imgToUse);
        setStatusMsg("Photo « Toile seule » prête pour la publication de votre nouvelle œuvre !");
        return;
      }
      if (target === "framed") {
        setStagedFramedDataUrl(imgToUse);
        setEditHasFrame(true);
        setStatusMsg("Photo « Avec cadre d'origine » prête pour la publication de votre nouvelle œuvre !");
        return;
      }
      if (target === "extra_add" || target === "extra_replace") {
        setSavingTarget(target);
        setErrorMsg("");
        try {
          const uploadedUrl = imgToUse.startsWith("/api/media/")
            ? imgToUse
            : await uploadImageToGcs(imgToUse, `extra-${Date.now()}.jpg`);
          if (target === "extra_replace" && editingSlot?.kind === "extra" && typeof editingSlot.extraIndex === "number") {
            const next = [...editExtraImages];
            next[editingSlot.extraIndex] = uploadedUrl;
            setEditExtraImages(next);
            setStatusMsg(`Vue additionnelle #${editingSlot.extraIndex + 1} remplacée par la version retouchée !`);
          } else {
            const next = [...editExtraImages, uploadedUrl].slice(0, 6);
            setEditExtraImages(next);
            setStatusMsg("Photo retouchée ajoutée aux photos additionnelles de la nouvelle œuvre !");
          }
        } catch (err) {
          setErrorMsg(err instanceof Error ? err.message : "Erreur sauvegarde photo");
        } finally {
          setSavingTarget(null);
        }
        return;
      }
      return;
    }

    // Mode Édition d'une œuvre existante : upload immédiat vers GCS + updateDoc Firestore
    setSavingTarget(target);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const uploadedUrl = imgToUse.startsWith("/api/media/")
        ? imgToUse
        : await uploadImageToGcs(imgToUse, `${target}-${selectedArtwork.id}-${Date.now()}.jpg`);

      if (target === "canvas") {
        await updateDoc(doc(db, "artworks", selectedArtwork.id), { image_url: uploadedUrl });
        setStatusMsg(`Photo « Toile seule (principale) » publiée sur la fiche officielle de « ${selectedArtwork.titre} » !`);
      } else if (target === "framed") {
        await updateDoc(doc(db, "artworks", selectedArtwork.id), {
          framed_image_url: uploadedUrl,
          has_original_frame: true,
        });
        setEditHasFrame(true);
        setStatusMsg(`Photo « Avec cadre d'origine » publiée sur la fiche officielle de « ${selectedArtwork.titre} » !`);
      } else if (target === "signature") {
        await updateDoc(doc(db, "artworks", selectedArtwork.id), { signature_image_url: uploadedUrl });
        setStatusMsg(`Photo « Signature » retouchée et publiée sur la fiche officielle !`);
      } else if (target === "verso") {
        await updateDoc(doc(db, "artworks", selectedArtwork.id), { verso_image_url: uploadedUrl });
        setStatusMsg(`Photo « Verso / Étiquette » retouchée et publiée sur la fiche officielle !`);
      } else if (target === "extra_replace" && editingSlot?.kind === "extra" && typeof editingSlot.extraIndex === "number") {
        const next = [...editExtraImages];
        next[editingSlot.extraIndex] = uploadedUrl;
        setEditExtraImages(next);
        await updateDoc(doc(db, "artworks", selectedArtwork.id), { extra_images: next });
        setStatusMsg(`Vue additionnelle #${editingSlot.extraIndex + 1} remplacée sur la fiche officielle !`);
      } else if (target === "extra_add") {
        const next = [...editExtraImages, uploadedUrl].slice(0, 6);
        setEditExtraImages(next);
        await updateDoc(doc(db, "artworks", selectedArtwork.id), { extra_images: next });
        setStatusMsg(`Nouvelle photo retouchée publiée dans la galerie de « ${selectedArtwork.titre} » !`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erreur sauvegarde image");
    } finally {
      setSavingTarget(null);
    }
  };

  const handleCreateAndPublishNew = async () => {
    if (!editArtist.trim() || !editTitle.trim()) {
      setErrorMsg("Veuillez renseigner l'artiste et le titre avant de publier l'œuvre.");
      return;
    }
    const priceNum = Number(editPrice);
    if (!priceNum || priceNum <= 0 || priceNum > 10000000) {
      setErrorMsg("Veuillez indiquer un prix valide en $ CA.");
      return;
    }
    const currentUser = auth.currentUser;
    if (!currentUser) {
      setErrorMsg("Session expirée. Veuillez vous reconnecter.");
      return;
    }

    setModerating(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      let canvasUrl: string | null = null;
      let framedUrl: string | null = null;

      const canvasSource = stagedCanvasDataUrl || resultDataUrl || sourcePreviewUrl;
      if (canvasSource) {
        canvasUrl = canvasSource.startsWith("/api/media/")
          ? canvasSource
          : await uploadImageToGcs(canvasSource, `canvas-${Date.now()}.jpg`);
      }
      if (stagedFramedDataUrl) {
        framedUrl = stagedFramedDataUrl.startsWith("/api/media/")
          ? stagedFramedDataUrl
          : await uploadImageToGcs(stagedFramedDataUrl, `framed-${Date.now()}.jpg`);
      }

      const safeConf = Math.max(0, Math.min(100, Math.round(Number(editConfidence) || 90)));
      const payload: Record<string, unknown> = {
        ownerUid: currentUser.uid,
        titre: editTitle.trim().slice(0, 160),
        artiste: editArtist.trim().slice(0, 120),
        annee: (editYear.trim() || String(new Date().getFullYear())).slice(0, 16),
        medium_fr: (editMedium.trim() || "Technique mixte").slice(0, 160),
        medium_en: (editMedium.trim() || "Mixed media").slice(0, 160),
        dimensions_cm: (editDims.trim() || "24 × 18 po").slice(0, 80),
        prix_cad: priceNum,
        region_qc: (editRegion.trim() || "Québec, QC").slice(0, 120),
        provenance_fr: (editProvenance.trim() || "Collection familiale vérifiée").slice(0, 240),
        provenance_en: (editProvenance.trim() || "Verified family collection").slice(0, 240),
        indice_confiance: safeConf,
        validation_humaine_requise: false,
        status: "available",
        categorie: editCategory,
        image_key: editCategory === "sculpture" ? "boreal" : editCategory === "autre" ? "vieuxport" : "charlevoix",
        has_original_frame: editHasFrame || Boolean(framedUrl),
        source_b2b: false,
        createdAt: new Date().toISOString(),
      };
      if (canvasUrl) payload.image_url = canvasUrl;
      if (framedUrl) payload.framed_image_url = framedUrl;
      if (editFramedDims.trim()) payload.framed_dimensions = editFramedDims.trim().slice(0, 80);
      if (editFrameComposition.trim()) payload.frame_composition = editFrameComposition.trim().slice(0, 160);
      if (editExtraImages.length > 0) payload.extra_images = editExtraImages.slice(0, 6);
      const hasAnyRecognizedInfo =
        editArtistRecognized ||
        Boolean(editArtistPhotoUrl.trim()) ||
        Boolean(editArtistRecognition.trim()) ||
        Boolean(editArtistRoots.trim()) ||
        Boolean(editArtistExhibitions.trim()) ||
        Boolean(editArtistApproach.trim());
      if (hasAnyRecognizedInfo) payload.artist_recognized = true;
      if (
        editArtistPhotoUrl.trim() &&
        (/^\/api\/media\//.test(editArtistPhotoUrl.trim()) || /^https?:\/\//i.test(editArtistPhotoUrl.trim()))
      ) {
        payload.artist_photo_url = editArtistPhotoUrl.trim().slice(0, 300);
      }
      if (editArtistStatus.trim()) payload.artist_status = editArtistStatus.trim().slice(0, 80);
      if (editArtistWebsite.trim() && /^https?:\/\//i.test(editArtistWebsite.trim())) {
        payload.artist_website = editArtistWebsite.trim().slice(0, 240);
      }
      if (editArtistCatalogRef.trim()) {
        payload.artist_catalog_ref = editArtistCatalogRef.trim().slice(0, 320);
      }
      if (editArtistRecognition.trim()) payload.artist_recognition = editArtistRecognition.trim().slice(0, 2500);
      if (editArtistRoots.trim()) payload.artist_roots = editArtistRoots.trim().slice(0, 2500);
      if (editArtistExhibitions.trim()) payload.artist_exhibitions = editArtistExhibitions.trim().slice(0, 2500);
      if (editArtistApproach.trim()) payload.artist_approach = editArtistApproach.trim().slice(0, 2500);

      const docRef = await addDoc(collection(db, "artworks"), payload);
      setCreatingNew(false);
      setQueueFilter("available");
      setSelectedArtworkId(docRef.id);
      setStagedCanvasDataUrl(null);
      setStagedFramedDataUrl(null);
      setStatusMsg(
        `« ${editTitle.trim()} » (${editArtist.trim()}) publiée en direct au catalogue public à ${formatCAD(priceNum, lang)} !`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, "artworks");
    } finally {
      setModerating(false);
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
      form.append("artist_hint", editArtist || selectedArtwork?.artiste || "");
      form.append("lang", lang);
      form.append("is_framed", editHasFrame ? "yes" : "auto");

      const res = await fetch("/api/analyze-artwork", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Erreur analyse Vision IA");
      setVisionResult(data);
      if (!editArtist && data.artiste_detecte) setEditArtist(data.artiste_detecte);
      if (!editTitle && data.titre) setEditTitle(data.titre);
      if (!editMedium && data.medium) setEditMedium(data.medium);
      if (!editDims && data.dimensions_estimees) setEditDims(data.dimensions_estimees);
      if (!editPrice && data.fourchette_prix_cad) {
        const mid = Math.round((data.fourchette_prix_cad.min + data.fourchette_prix_cad.max) / 2);
        if (mid > 0) setEditPrice(String(mid));
      }
      if (data.indice_confiance) setEditConfidence(String(data.indice_confiance));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erreur analyse Vision");
    } finally {
      setVisionLoading(false);
    }
  };

  const handleRunArtistResearch = async () => {
    if (!editArtist.trim() && !sourcePreviewUrl && !localUploadFile) {
      setErrorMsg("Indiquez un nom/signature (ex. Chabot) ou chargez une photo pour identifier l'artiste.");
      return;
    }
    setResearchLoading(true);
    setErrorMsg("");
    try {
      const idToken = await getToken();
      const form = new FormData();
      form.append("artist", editArtist.trim());
      form.append("title", editTitle.trim());
      form.append("medium", editMedium.trim());
      form.append("dimensions", editDims.trim());

      if (localUploadFile) {
        form.append("image", localUploadFile);
      } else if (resultDataUrl) {
        form.append("image", await dataUrlToFile(resultDataUrl, "artwork.jpg"));
      } else if (sourcePreviewUrl && sourcePreviewUrl.startsWith("/api/media/")) {
        form.append("image_url", sourcePreviewUrl);
      } else if (sourcePreviewUrl) {
        const imgRes = await fetch(sourcePreviewUrl);
        const blob = await imgRes.blob();
        form.append("image", new File([blob], "artwork.jpg", { type: "image/jpeg" }));
      }

      const res = await fetch("/api/admin/research-artist", {
        method: "POST",
        headers: { Authorization: `Bearer ${idToken}` },
        body: form,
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

  const handleApplyCandidate = (cand: ArtistCandidate) => {
    if (cand.full_name) setEditArtist(cand.full_name);
    setEditArtistRecognized(true);
    if (cand.life_status) setEditArtistStatus(cand.life_status);
    if (cand.website) setEditArtistWebsite(cand.website);
    if (cand.canadian_directories) setEditArtistCatalogRef(cand.canadian_directories);
    if (cand.recognition) setEditArtistRecognition(cand.recognition);
    if (cand.roots) setEditArtistRoots(cand.roots);
    if (cand.exhibitions) setEditArtistExhibitions(cand.exhibitions);
    if (cand.approach) setEditArtistApproach(cand.approach);
    setStatusMsg(
      `Artiste reconnu(e) « ${cand.full_name} », ses références canadiennes et ses 4 sections biographiques ont été appliqués à la fiche !`
    );
  };

  const buildUpdateFields = () => {
    const cleanPhoto = editArtistPhotoUrl.trim();
    const validPhoto =
      /^\/api\/media\//.test(cleanPhoto) || /^https?:\/\//i.test(cleanPhoto)
        ? cleanPhoto.slice(0, 300)
        : "";
    const safePrice = Number(editPrice);
    const finalPrice = Number.isFinite(safePrice) && safePrice > 0
      ? Math.min(10000000, Math.round(safePrice * 100) / 100)
      : Math.max(1, Number(selectedArtwork?.prix_cad) || 1000);
    const safeConfRaw = Number(editConfidence);
    const finalConf = Number.isFinite(safeConfRaw)
      ? Math.max(0, Math.min(100, Math.round(safeConfRaw)))
      : 85;

    const out: Record<string, unknown> = {
      artiste: (editArtist.trim() || selectedArtwork?.artiste || "Artiste").slice(0, 120),
      titre: (editTitle.trim() || selectedArtwork?.titre || "Sans titre").slice(0, 160),
      annee: (editYear.trim() || selectedArtwork?.annee || "").slice(0, 16),
      categorie: editCategory || selectedArtwork?.categorie || "contemporain",
      medium_fr: (editMedium.trim() || selectedArtwork?.medium_fr || "Technique mixte").slice(0, 160),
      medium_en: (editMedium.trim() || selectedArtwork?.medium_en || "Mixed media").slice(0, 160),
      dimensions_cm: (editDims.trim() || selectedArtwork?.dimensions_cm || "24 × 18 po").slice(0, 80),
      region_qc: (editRegion.trim() || selectedArtwork?.region_qc || "Québec, QC").slice(0, 120),
      provenance_fr: editProvenance.trim().slice(0, 240),
      provenance_en: editProvenance.trim().slice(0, 240),
      prix_cad: finalPrice,
      indice_confiance: finalConf,
      has_original_frame: editHasFrame,
      framed_dimensions: editFramedDims.trim().slice(0, 80),
      frame_composition: editFrameComposition.trim().slice(0, 160),
      artist_recognized:
        editArtistRecognized ||
        Boolean(validPhoto) ||
        Boolean(editArtistRecognition.trim()) ||
        Boolean(editArtistRoots.trim()) ||
        Boolean(editArtistExhibitions.trim()) ||
        Boolean(editArtistApproach.trim()),
      artist_photo_url: validPhoto,
      artist_status: editArtistStatus.trim().slice(0, 80),
      artist_catalog_ref: editArtistCatalogRef.trim().slice(0, 320),
      artist_recognition: editArtistRecognition.trim().slice(0, 2500),
      artist_roots: editArtistRoots.trim().slice(0, 2500),
      artist_exhibitions: editArtistExhibitions.trim().slice(0, 2500),
      artist_approach: editArtistApproach.trim().slice(0, 2500),
    };

    const validExtras = editExtraImages
      .filter((u) => /^\/api\/media\/artworks\/[a-f0-9]{32}\.jpg$/.test(u))
      .slice(0, 6);
    if (validExtras.length > 0) {
      out.extra_images = validExtras;
    } else if (selectedArtwork && Array.isArray(selectedArtwork.extra_images) && selectedArtwork.extra_images.length > 0) {
      out.extra_images = deleteField();
    }

    const cleanWeb = editArtistWebsite.trim();
    out.artist_website = /^https?:\/\//i.test(cleanWeb) ? cleanWeb.slice(0, 240) : "";
    return out;
  };

  const handleUpdateArtworkStatus = async (targetStatus: "available" | "sold" | "archived" | "keep") => {
    if (!selectedArtwork) {
      setErrorMsg("Sélectionnez d'abord une œuvre dans la liste de gauche.");
      return;
    }
    setModerating(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const stripSellerPiiIfPresent = (payload: Record<string, unknown>) => {
        if ("sellerEmail" in selectedArtwork) payload.sellerEmail = deleteField();
        if ("sellerName" in selectedArtwork) payload.sellerName = deleteField();
        if ("sellerPhone" in selectedArtwork) payload.sellerPhone = deleteField();
        if ("sellerNotes" in selectedArtwork) payload.sellerNotes = deleteField();
      };

      let fields: Record<string, unknown>;
      if (targetStatus === "archived") {
        // Atomic status-only archive so archiving never gets blocked by form fields
        fields = { status: "archived" };
      } else if (targetStatus === "sold") {
        fields = { status: "sold", validation_humaine_requise: false };
        stripSellerPiiIfPresent(fields);
      } else {
        fields = buildUpdateFields();
        if (targetStatus === "available") {
          fields.status = "available";
        }
        const effectiveStatus = targetStatus === "keep" ? selectedArtwork.status : targetStatus;
        if (effectiveStatus === "available" || effectiveStatus === "sold") {
          fields.validation_humaine_requise = false;
          stripSellerPiiIfPresent(fields);
        }
      }

      await updateDoc(doc(db, "artworks", selectedArtwork.id), fields);

      const titleLabel = String(fields.titre || selectedArtwork.titre);
      const priceLabel = formatCAD(Number(fields.prix_cad || selectedArtwork.prix_cad), lang);
      if (targetStatus === "available") {
        setStatusMsg(`« ${titleLabel} » publiée au catalogue public à ${priceLabel}.`);
      } else if (targetStatus === "sold") {
        setStatusMsg(`« ${titleLabel} » marquée comme VENDUE (déplacée dans l'onglet Vendues).`);
        setQueueFilter("sold");
      } else if (targetStatus === "archived") {
        setStatusMsg(`« ${titleLabel} » archivée et retirée du catalogue.`);
        setSelectedArtworkId(null);
      } else {
        setStatusMsg(`Modifications enregistrées sur « ${titleLabel} » !`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("Admin artwork update failed:", err);
      setErrorMsg(`Erreur Firestore lors de la mise à jour : ${msg}`);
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
              ? "Ajoutez vos 50+ œuvres familiales ou validez les demandes de vendeurs : retirez les reflets de vitre avec Nano Banana 3, enregistrez la toile seule + le cadre d'origine, recherchez la cote Web et publiez en 1 clic."
              : "Add your 50+ family artworks or review seller submissions: remove glass glare with Nano Banana 3, save both canvas-only and original framed photos, research web auction values, and publish in 1 click."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={startCreateNewMode}
            className="inline-flex min-h-[44px] items-center gap-2 bg-[var(--accent)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-white transition hover:opacity-90"
          >
            <PlusCircle className="h-4 w-4" aria-hidden="true" />
            {isFr ? "+ Nouvelle œuvre" : "+ New Artwork"}
          </button>
          <button
            type="button"
            onClick={startNextFamilyArtwork}
            title="Réinitialise le formulaire pour l'œuvre suivante tout en conservant votre région et provenance familiale"
            className="inline-flex min-h-[44px] items-center gap-2 border border-[var(--accent)] bg-[var(--accent-soft)] px-3.5 py-2 text-xs font-semibold uppercase tracking-[0.1em] text-[var(--accent)] transition hover:bg-[var(--accent)] hover:text-white"
          >
            <RotateCw className="h-3.5 w-3.5" aria-hidden="true" />
            {isFr ? "Œuvre suivante (même provenance)" : "Next Work (Keep Provenance)"}
          </button>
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
      </div>

      {/* Admin Sub-Navigation: Studio vs Analyse IA (Admin-only) */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--border)] pb-3">
        <button
          type="button"
          onClick={() => setAdminSection("studio")}
          className={`inline-flex min-h-[40px] items-center gap-2 border px-4 text-xs font-semibold uppercase tracking-[0.12em] transition ${
            adminSection === "studio"
              ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]"
              : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--ink)]"
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          {isFr ? "Studio Admin, Validation & Fiches" : "Admin Studio, Moderation & Listings"}
        </button>
        <button
          type="button"
          onClick={() => setAdminSection("analyzer")}
          className={`inline-flex min-h-[40px] items-center gap-2 border px-4 text-xs font-semibold uppercase tracking-[0.12em] transition ${
            adminSection === "analyzer"
              ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]"
              : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--ink)]"
          }`}
        >
          <ScanSearch className="h-3.5 w-3.5" aria-hidden="true" />
          {isFr ? "Analyse IA (Gemini Vision)" : "AI Analyzer (Gemini Vision)"}
        </button>
      </div>

      {adminSection === "analyzer" ? (
        <ArtworkAnalyzer
          lang={lang}
          onAddToB2B={onAddToB2B ?? (() => {})}
          onPrefillSale={onPrefillSale ?? (() => {})}
        />
      ) : (
      <>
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
        {/* LEFT COLUMN: Queues + Full Editor / Create New Card */}
        <aside className="space-y-4 xl:col-span-4">
          <div className="border border-[var(--border-strong)] bg-[var(--surface)]">
            <div className="grid grid-cols-3 border-b border-[var(--border)]">
              <button
                type="button"
                onClick={() => { setCreatingNew(false); setQueueFilter("pending_review"); }}
                className={`flex items-center justify-center gap-1 px-2 py-3 text-[10px] font-semibold uppercase tracking-[0.1em] transition ${
                  !creatingNew && queueFilter === "pending_review"
                    ? "bg-[var(--ink)] text-[var(--bg)]"
                    : "bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink)]"
                }`}
              >
                <Clock className="h-3 w-3" aria-hidden="true" />
                Demandes ({pendingArtworks.length})
              </button>
              <button
                type="button"
                onClick={() => { setCreatingNew(false); setQueueFilter("available"); }}
                className={`flex items-center justify-center gap-1 px-2 py-3 text-[10px] font-semibold uppercase tracking-[0.1em] transition ${
                  !creatingNew && queueFilter === "available"
                    ? "bg-[var(--ink)] text-[var(--bg)]"
                    : "bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink)]"
                }`}
              >
                <Layers className="h-3 w-3" aria-hidden="true" />
                Publiées ({liveArtworks.length})
              </button>
              <button
                type="button"
                onClick={() => { setCreatingNew(false); setQueueFilter("sold"); }}
                className={`flex items-center justify-center gap-1 px-2 py-3 text-[10px] font-semibold uppercase tracking-[0.1em] transition ${
                  !creatingNew && queueFilter === "sold"
                    ? "bg-[var(--ink)] text-[var(--bg)]"
                    : "bg-[var(--surface-subtle)] text-[var(--ink-secondary)] hover:text-[var(--ink)]"
                }`}
              >
                <BadgeCheck className="h-3 w-3" aria-hidden="true" />
                Vendues ({soldArtworks.length})
              </button>
            </div>

            {activeList.length === 0 ? (
              <p className="p-4 text-xs text-[var(--ink-muted)]">
                {queueFilter === "pending_review"
                  ? "Aucune demande de vendeur en attente. Cliquez sur « + Nouvelle œuvre » pour ajouter une œuvre de votre collection."
                  : queueFilter === "available"
                    ? "Aucune œuvre publiée dans Firestore pour le moment."
                    : "Aucune œuvre marquée vendue pour le moment."}
              </p>
            ) : (
              <div className="max-h-[340px] divide-y divide-[var(--border)] overflow-y-auto">
                {activeList.map((item) => {
                  const isSel = !creatingNew && item.id === selectedArtworkId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setCreatingNew(false);
                        setSelectedArtworkId(item.id);
                      }}
                      className={`flex w-full items-start gap-3 p-3.5 text-left transition ${
                        isSel
                          ? "bg-[var(--accent-soft)] border-l-2 border-l-[var(--accent)]"
                          : "hover:bg-[var(--surface-elevated)]"
                      }`}
                    >
                      <div className="h-14 w-14 shrink-0 overflow-hidden border border-[var(--border)] bg-[var(--surface-subtle)]">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={getArtworkImageSrc(item)} alt={item.titre} className="h-full w-full object-cover" />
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
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* FULL EDITOR / CREATE NEW ARTWORK CARD */}
          {(creatingNew || selectedArtwork) && (
            <div className="border border-[var(--border-strong)] bg-[var(--surface)] p-5 space-y-3.5">
              <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] pb-2.5">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">
                  {creatingNew
                    ? "Nouvelle œuvre (Publication directe Admin)"
                    : selectedArtwork?.status === "pending_review"
                      ? "Demande vendeur — En attente"
                      : selectedArtwork?.status === "sold"
                        ? "Œuvre marquée VENDUE"
                        : "Œuvre publiée — Édition complète"}
                </p>
                {selectedArtwork && (selectedArtwork.status === "available" || selectedArtwork.status === "sold") && (
                  <button
                    type="button"
                    onClick={() => handleCopyShareLink(selectedArtwork.id)}
                    className="inline-flex items-center gap-1 border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2 py-1 text-[10px] font-semibold text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                  >
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    {copiedShareLink ? "Copié !" : "Lien partage"}
                  </button>
                )}
              </div>

              {(selectedArtwork?.sellerEmail || selectedArtwork?.sellerPhone || selectedArtwork?.sellerNotes) && (
                <div className="space-y-1.5 border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs">
                  <p className="text-[var(--ink-secondary)]">
                    Vendeur : <strong>{selectedArtwork.sellerName || "Non précisé"}</strong>
                  </p>
                  {selectedArtwork.sellerPhone && (
                    <p className="text-[var(--ink-secondary)]">
                      Tél. :{" "}
                      <a href={`tel:${selectedArtwork.sellerPhone}`} className="font-semibold text-[var(--ink)] hover:underline">
                        {selectedArtwork.sellerPhone}
                      </a>
                    </p>
                  )}
                  {selectedArtwork.sellerNotes && (
                    <p className="italic text-[var(--ink-muted)]">« {selectedArtwork.sellerNotes} »</p>
                  )}
                  {selectedArtwork.sellerEmail && (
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
                  )}
                  {(selectedArtwork.signature_image_url || selectedArtwork.verso_image_url) && (
                    <div className="flex flex-wrap gap-2 border-t border-[var(--border)] pt-2">
                      {selectedArtwork.signature_image_url && (
                        <button
                          type="button"
                          onClick={() => {
                            setLocalUploadFile(null);
                            setSourcePreviewUrl(selectedArtwork.signature_image_url || null);
                            setResultDataUrl(null);
                          }}
                          className="border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-1 text-[10px] font-semibold text-[var(--ink)] hover:border-[var(--accent)]"
                        >
                          Ouvrir photo Signature
                        </button>
                      )}
                      {selectedArtwork.verso_image_url && (
                        <button
                          type="button"
                          onClick={() => {
                            setLocalUploadFile(null);
                            setSourcePreviewUrl(selectedArtwork.verso_image_url || null);
                            setResultDataUrl(null);
                          }}
                          className="border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-1 text-[10px] font-semibold text-[var(--ink)] hover:border-[var(--accent)]"
                        >
                          Ouvrir photo Verso
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Staged Dual Photos preview in Create New mode */}
              {creatingNew && (
                <div className="grid grid-cols-2 gap-2 border border-[var(--border)] bg-[var(--surface-subtle)] p-2.5 text-[10px]">
                  <div className="space-y-1">
                    <p className="font-semibold uppercase text-[var(--ink-muted)]">Toile seule (catalogue)</p>
                    <div className="flex h-16 items-center justify-center border border-[var(--border)] bg-[var(--surface)]">
                      {stagedCanvasDataUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img src={stagedCanvasDataUrl} alt="Toile prête" className="max-h-full max-w-full object-contain" />
                      ) : (
                        <span className="text-[var(--ink-muted)]">Auto / à assigner</span>
                      )}
                    </div>
                  </div>
                  <div className="space-y-1">
                    <p className="font-semibold uppercase text-[var(--ink-muted)]">Avec cadre d&apos;origine</p>
                    <div className="flex h-16 items-center justify-center border border-[var(--border)] bg-[var(--surface)]">
                      {stagedFramedDataUrl ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img src={stagedFramedDataUrl} alt="Cadre prêt" className="max-h-full max-w-full object-contain" />
                      ) : (
                        <span className="text-[var(--ink-muted)]">Optionnel</span>
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 gap-2.5 text-xs">
                <input
                  type="text"
                  value={editArtist}
                  onChange={(e) => setEditArtist(e.target.value)}
                  placeholder="Artiste (ex. Nissan Engel) *"
                  className="min-h-[38px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-[var(--ink)]"
                />
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  placeholder="Titre de l'œuvre (ex. Baroque 60/150) *"
                  className="min-h-[38px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-[var(--ink)]"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={editCategory}
                    onChange={(e) => setEditCategory(e.target.value)}
                    className="min-h-[38px] border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2 text-[var(--ink)]"
                  >
                    <option value="paysage">Paysage</option>
                    <option value="abstrait">Abstrait</option>
                    <option value="contemporain">Contemporain</option>
                    <option value="sculpture">Sculpture</option>
                    <option value="patrimoine">Patrimoine</option>
                    <option value="autre">Autre / Gravure</option>
                  </select>
                  <input
                    type="text"
                    value={editYear}
                    onChange={(e) => setEditYear(e.target.value)}
                    placeholder="Année"
                    className="min-h-[38px] border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-[var(--ink)]"
                  />
                </div>
                <input
                  type="text"
                  value={editMedium}
                  onChange={(e) => setEditMedium(e.target.value)}
                  placeholder="Médium (ex. Gravure / technique mixte 60/150)"
                  className="min-h-[38px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-[var(--ink)]"
                />
                <input
                  type="text"
                  value={editDims}
                  onChange={(e) => setEditDims(e.target.value)}
                  placeholder="Grandeur de l'œuvre seule (ex. 21 × 27 po)"
                  className="min-h-[38px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-[var(--ink)]"
                />
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    value={editFramedDims}
                    onChange={(e) => setEditFramedDims(e.target.value)}
                    placeholder="Grandeur avec cadre (ex. 29 × 35 po)"
                    className="min-h-[38px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-[var(--ink)]"
                  />
                  <input
                    type="text"
                    value={editFrameComposition}
                    onChange={(e) => setEditFrameComposition(e.target.value)}
                    placeholder="Composition du cadre (ex. Bois doré, métal argenté)"
                    className="min-h-[38px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-[var(--ink)]"
                  />
                </div>
                <input
                  type="text"
                  value={editProvenance}
                  onChange={(e) => setEditProvenance(e.target.value)}
                  placeholder="Provenance"
                  className="min-h-[38px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-[var(--ink)]"
                />
                {/* Recognized Artist Profile Editor */}
                <div className="space-y-2.5 border border-[var(--border-strong)] bg-[var(--surface-subtle)] p-3">
                  <label className="flex cursor-pointer items-center justify-between gap-2 text-xs font-semibold text-[var(--ink)]">
                    <span className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={editArtistRecognized}
                        onChange={(e) => setEditArtistRecognized(e.target.checked)}
                        className="h-4 w-4 accent-[var(--accent)]"
                      />
                      <span>Artiste reconnu(e) — Fiche « En savoir plus sur l&apos;artiste »</span>
                    </span>
                    <BadgeCheck className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                  </label>

                  {editArtistRecognized && (
                    <div className="space-y-2.5 border-t border-[var(--border)] pt-2.5">
                      {/* Artist Photo Upload + Preview */}
                      <div className="flex items-center gap-3">
                        <div className="flex h-14 w-14 shrink-0 items-center justify-center overflow-hidden border border-[var(--border-strong)] bg-[var(--surface)]">
                          {editArtistPhotoUrl ? (
                            /* eslint-disable-next-line @next/next/no-img-element */
                            <img src={editArtistPhotoUrl} alt={editArtist || "Artiste"} className="h-full w-full object-cover" />
                          ) : (
                            <ImageIcon className="h-5 w-5 text-[var(--ink-muted)]" aria-hidden="true" />
                          )}
                        </div>
                        <div className="flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-[11px] font-semibold text-[var(--ink)] hover:border-[var(--accent)]">
                              <Upload className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                              {uploadingArtistPhoto ? "Envoi…" : "Photo de l'artiste"}
                              <input
                                type="file"
                                accept="image/*"
                                disabled={uploadingArtistPhoto}
                                className="sr-only"
                                onChange={(e) => handleUploadArtistPhoto(e.target.files?.[0] || null)}
                              />
                            </label>
                            {editArtistPhotoUrl && (
                              <button
                                type="button"
                                onClick={() => setEditArtistPhotoUrl("")}
                                className="text-[10px] font-semibold text-red-600 hover:underline"
                              >
                                Retirer
                              </button>
                            )}
                          </div>
                          <input
                            type="url"
                            value={editArtistPhotoUrl}
                            onChange={(e) => setEditArtistPhotoUrl(e.target.value)}
                            placeholder="Ou coller l'URL de la photo (https://...)"
                            className="min-h-[32px] w-full border border-[var(--border)] bg-[var(--surface-elevated)] px-2 text-[11px] text-[var(--ink)]"
                          />
                        </div>
                      </div>

                      <input
                        type="url"
                        value={editArtistWebsite}
                        onChange={(e) => setEditArtistWebsite(e.target.value)}
                        placeholder="Site Web sur l'artiste / galerie / musée (https://...)"
                        className="min-h-[36px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-[var(--ink)]"
                      />
                      <input
                        type="text"
                        value={editArtistStatus}
                        onChange={(e) => setEditArtistStatus(e.target.value)}
                        placeholder="Statut artiste (ex. Vivante, Décédée 1925–2016)"
                        className="min-h-[36px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-[var(--ink)]"
                      />
                      <input
                        type="text"
                        value={editArtistCatalogRef}
                        onChange={(e) => setEditArtistCatalogRef(e.target.value)}
                        placeholder="Répertoire canadien (Guide Vallée, RCIP/CHIN, MacDonald, MNBAQ…)"
                        className="min-h-[36px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-[var(--ink)]"
                      />

                      <div className="space-y-1">
                        <label htmlFor={`${uid}-art-rec`} className="block text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--accent)]">
                          Reconnaissance officielle &amp; institutionnelle
                        </label>
                        <textarea
                          id={`${uid}-art-rec`}
                          rows={2}
                          value={editArtistRecognition}
                          onChange={(e) => setEditArtistRecognition(e.target.value)}
                          placeholder="Prix, bourses, collections muséales (MNBAQ, MBAC), académies, répertoires..."
                          className="w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-2 text-xs text-[var(--ink)]"
                        />
                      </div>

                      <div className="space-y-1">
                        <label htmlFor={`${uid}-art-roots`} className="block text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--accent)]">
                          Lieux d&apos;ancrage &amp; rayonnement
                        </label>
                        <textarea
                          id={`${uid}-art-roots`}
                          rows={2}
                          value={editArtistRoots}
                          onChange={(e) => setEditArtistRoots(e.target.value)}
                          placeholder="Régions d'attache (Québec, Charlevoix, Montréal…), ateliers, rayonnement international..."
                          className="w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-2 text-xs text-[var(--ink)]"
                        />
                      </div>

                      <div className="space-y-1">
                        <label htmlFor={`${uid}-art-exhib`} className="block text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--accent)]">
                          Expositions &amp; carrière
                        </label>
                        <textarea
                          id={`${uid}-art-exhib`}
                          rows={2}
                          value={editArtistExhibitions}
                          onChange={(e) => setEditArtistExhibitions(e.target.value)}
                          placeholder="Expositions solos et collectives marquantes, galeries représentantes, jalons de carrière..."
                          className="w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-2 text-xs text-[var(--ink)]"
                        />
                      </div>

                      <div className="space-y-1">
                        <label htmlFor={`${uid}-art-approach`} className="block text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--accent)]">
                          Démarche
                        </label>
                        <textarea
                          id={`${uid}-art-approach`}
                          rows={2}
                          value={editArtistApproach}
                          onChange={(e) => setEditArtistApproach(e.target.value)}
                          placeholder="Démarche artistique, thèmes privilégiés, technique, palette et signature stylistique..."
                          className="w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-2 text-xs text-[var(--ink)]"
                        />
                      </div>
                    </div>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <label htmlFor={`${uid}-adm-price`} className="block text-[10px] font-semibold uppercase text-[var(--ink-muted)]">
                      Prix ($ CA) *
                    </label>
                    <input
                      id={`${uid}-adm-price`}
                      type="number"
                      min={1}
                      max={10000000}
                      value={editPrice}
                      onChange={(e) => setEditPrice(e.target.value)}
                      className="tabular-nums min-h-[38px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-sm text-[var(--ink)]"
                    />
                  </div>
                  <div className="space-y-1">
                    <label htmlFor={`${uid}-adm-conf`} className="block text-[10px] font-semibold uppercase text-[var(--ink-muted)]">
                      Confiance (%)
                    </label>
                    <input
                      id={`${uid}-adm-conf`}
                      type="number"
                      min={0}
                      max={100}
                      value={editConfidence}
                      onChange={(e) => setEditConfidence(e.target.value)}
                      className="tabular-nums min-h-[38px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-sm text-[var(--ink)]"
                    />
                  </div>
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-2 text-xs text-[var(--ink)]">
                <input
                  type="checkbox"
                  checked={editHasFrame}
                  onChange={(e) => setEditHasFrame(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                <span>Vendue avec cadre d&apos;origine inclus</span>
              </label>

              {/* Multi-Photo Manager (Original Frame + up to 6 Extra Photos) */}
              <div className="space-y-2.5 border border-[var(--border)] bg-[var(--surface-subtle)] p-3 text-xs">
                <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">
                  Photos additionnelles &amp; Cadre d&apos;origine ({editExtraImages.length}/6)
                </p>
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-[11px] font-semibold text-[var(--ink)] hover:border-[var(--accent)]">
                    <Frame className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                    {uploadingExtra ? "Envoi…" : "+ Photo cadre d'origine"}
                    <input
                      type="file"
                      accept="image/*"
                      disabled={uploadingExtra}
                      className="sr-only"
                      onChange={(e) => handleUploadDirectFramedPhoto(e.target.files?.[0] || null)}
                    />
                  </label>
                  <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-[11px] font-semibold text-[var(--ink)] hover:border-[var(--accent)]">
                    <Upload className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                    {uploadingExtra ? "Envoi…" : "+ Photos (signature, verso, détails)"}
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      disabled={uploadingExtra || editExtraImages.length >= 6}
                      className="sr-only"
                      onChange={(e) => handleUploadExtraPhotos(e.target.files)}
                    />
                  </label>
                </div>
                {editExtraImages.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {editExtraImages.map((imgUrl, idx) => (
                      <div key={imgUrl} className="relative h-14 w-14 border border-[var(--border-strong)] bg-[var(--surface)]">
                        <button
                          type="button"
                          title={`Ouvrir Vue ${idx + 2} dans Studio IA`}
                          onClick={() => {
                            setLocalUploadFile(null);
                            setSourcePreviewUrl(imgUrl);
                            setResultDataUrl(null);
                          }}
                          className="h-full w-full"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={imgUrl} alt={`Vue ${idx + 2}`} className="h-full w-full object-cover" />
                        </button>
                        <button
                          type="button"
                          aria-label="Retirer cette photo"
                          onClick={() => handleRemoveExtraPhoto(imgUrl)}
                          className="absolute -right-1.5 -top-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-red-600 text-[10px] font-bold text-white"
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Action Buttons */}
              {creatingNew ? (
                <button
                  type="button"
                  disabled={moderating}
                  onClick={handleCreateAndPublishNew}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 bg-emerald-700 px-4 text-xs font-semibold uppercase tracking-[0.12em] text-white transition hover:bg-emerald-800 disabled:opacity-50"
                >
                  <PlusCircle className="h-4 w-4" aria-hidden="true" />
                  {moderating ? "Publication en cours…" : "Publier au catalogue (Toile + Cadre)"}
                </button>
              ) : (
                <div className="flex flex-wrap gap-2 pt-1">
                  {selectedArtwork?.status === "pending_review" ? (
                    <button
                      type="button"
                      onClick={() => handleUpdateArtworkStatus("available")}
                      disabled={moderating}
                      className="flex flex-1 min-h-[40px] items-center justify-center gap-1.5 bg-emerald-700 px-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-white transition hover:bg-emerald-800 disabled:opacity-50"
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      Approuver &amp; Publier
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleUpdateArtworkStatus("keep")}
                      disabled={moderating}
                      className="flex flex-1 min-h-[40px] items-center justify-center gap-1.5 bg-[var(--ink)] px-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--bg)] transition hover:bg-[var(--accent)] hover:text-white disabled:opacity-50"
                    >
                      <Check className="h-4 w-4" aria-hidden="true" />
                      Enregistrer
                    </button>
                  )}

                  {selectedArtwork?.status === "available" && (
                    <button
                      type="button"
                      onClick={() => handleUpdateArtworkStatus("sold")}
                      disabled={moderating}
                      className="inline-flex min-h-[40px] items-center gap-1.5 border border-[var(--accent)] bg-[var(--accent-soft)] px-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--accent)] transition hover:bg-[var(--accent)] hover:text-white disabled:opacity-50"
                    >
                      <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                      Vendue
                    </button>
                  )}

                  {selectedArtwork?.status === "sold" && (
                    <button
                      type="button"
                      onClick={() => handleUpdateArtworkStatus("available")}
                      disabled={moderating}
                      className="inline-flex min-h-[40px] items-center gap-1.5 border border-emerald-700 px-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-emerald-700 transition hover:bg-emerald-700 hover:text-white disabled:opacity-50"
                    >
                      Remettre dispo
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleUpdateArtworkStatus("archived")}
                    disabled={moderating}
                    className="inline-flex min-h-[40px] items-center gap-1.5 border border-red-500/40 px-2.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-red-600 transition hover:bg-red-600 hover:text-white disabled:opacity-50"
                  >
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    Archiver
                  </button>
                </div>
              )}

              {statusMsg && (
                <p role="status" className="border-l-2 border-emerald-600 bg-emerald-600/10 px-3 py-2 text-[11px] font-medium text-emerald-800 dark:text-emerald-300">
                  {statusMsg}
                </p>
              )}
              {errorMsg && (
                <p role="alert" className="border-l-2 border-red-600 bg-red-600/10 px-3 py-2 text-[11px] font-medium text-red-700 dark:text-red-300">
                  {errorMsg}
                </p>
              )}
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

            {/* Gestionnaire visuel de TOUTES les photos de la fiche officielle */}
            {(() => {
              const slots: Array<{
                url: string;
                kind: "canvas" | "framed" | "signature" | "verso" | "extra";
                label: string;
                extraIndex?: number;
                deletable: boolean;
              }> = [];
              const primaryUrl = creatingNew
                ? stagedCanvasDataUrl
                : selectedArtwork?.image_url || (selectedArtwork ? getArtworkImageSrc(selectedArtwork) : null);
              if (primaryUrl) {
                slots.push({ url: primaryUrl, kind: "canvas", label: "Principale (Toile)", deletable: false });
              }
              const framedUrl = creatingNew ? stagedFramedDataUrl : selectedArtwork?.framed_image_url || null;
              if (framedUrl) {
                slots.push({ url: framedUrl, kind: "framed", label: "Cadre d'origine", deletable: true });
              }
              if (!creatingNew && selectedArtwork?.signature_image_url) {
                slots.push({
                  url: selectedArtwork.signature_image_url,
                  kind: "signature",
                  label: "Signature",
                  deletable: true,
                });
              }
              if (!creatingNew && selectedArtwork?.verso_image_url) {
                slots.push({
                  url: selectedArtwork.verso_image_url,
                  kind: "verso",
                  label: "Verso / Étiquette",
                  deletable: true,
                });
              }
              editExtraImages.forEach((u, idx) => {
                slots.push({
                  url: u,
                  kind: "extra",
                  label: `Vue ${idx + 2}`,
                  extraIndex: idx,
                  deletable: true,
                });
              });

              return (
                <div className="border border-[var(--border)] bg-[var(--surface-subtle)] p-3.5 space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink)]">
                      Photos de la fiche officielle ({slots.length}) — cliquez sur une photo pour la retoucher
                    </p>
                    <label className="inline-flex min-h-[30px] cursor-pointer items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--ink)] hover:border-[var(--accent)] hover:text-[var(--accent)]">
                      <Upload className="h-3 w-3" aria-hidden="true" />
                      {uploadingExtra ? "Envoi…" : "+ Ajouter photo(s)"}
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        disabled={uploadingExtra || editExtraImages.length >= 6}
                        className="sr-only"
                        onChange={(e) => handleUploadExtraPhotos(e.target.files)}
                      />
                    </label>
                  </div>

                  {slots.length === 0 ? (
                    <p className="text-[11px] text-[var(--ink-muted)]">
                      Aucune photo encore rattachée. Cliquez sur « Charger une photo locale » ou « + Ajouter photo(s) » pour commencer.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2.5">
                      {slots.map((slot) => {
                        const isActive =
                          editingSlot?.kind === slot.kind &&
                          editingSlot?.extraIndex === slot.extraIndex &&
                          sourcePreviewUrl === slot.url;
                        return (
                          <div
                            key={`${slot.kind}-${slot.extraIndex ?? 0}-${slot.url.slice(-12)}`}
                            className={`relative flex w-28 flex-col overflow-hidden border bg-[var(--surface)] transition ${
                              isActive ? "border-[var(--accent)] ring-1 ring-[var(--accent)]" : "border-[var(--border-strong)]"
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => handleLoadSlotIntoStudio(slot.url, slot)}
                              className="flex flex-col text-left"
                            >
                              <div className="h-20 w-full bg-[var(--surface-subtle)]">
                                {/* eslint-disable-next-line @next/next/no-img-element */}
                                <img src={slot.url} alt={slot.label} className="h-full w-full object-cover" />
                              </div>
                              <span className="truncate px-1.5 py-1 text-[10px] font-semibold text-[var(--ink)]">
                                {slot.label}
                              </span>
                            </button>
                            {slot.deletable && (
                              <button
                                type="button"
                                title="Retirer de la fiche officielle"
                                aria-label={`Retirer ${slot.label}`}
                                onClick={() => handleDeleteGallerySlot(slot.kind as "framed" | "signature" | "verso" | "extra", slot.extraIndex)}
                                className="absolute right-1 top-1 flex h-5 w-5 items-center justify-center bg-black/70 text-[11px] font-bold text-white hover:bg-red-600"
                              >
                                ×
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Before / After Viewport */}
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                  1. Image source {editingSlot ? `— ${editingSlot.label}` : "(originale)"}
                </p>
                <div className="flex aspect-[4/3] items-center justify-center overflow-hidden border border-[var(--border)] bg-[var(--surface-subtle)] p-2">
                  {sourcePreviewUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img src={sourcePreviewUrl} alt="Image source" className="max-h-full max-w-full object-contain" />
                  ) : (
                    <div className="text-center text-xs text-[var(--ink-muted)] space-y-2">
                      <ImageIcon className="mx-auto h-8 w-8 opacity-40" aria-hidden="true" />
                      <p>Cliquez sur « Charger une photo locale » ou sélectionnez une œuvre à gauche</p>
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
                    <img src={resultDataUrl} alt="Image optimisée" className="max-h-full max-w-full object-contain" />
                  ) : (
                    <p className="px-4 text-center text-xs text-[var(--ink-muted)]">
                      Cliquez sur un outil IA ci-dessous pour voir le résultat optimisé ici.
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

            {/* Save / Publish / Replace / Chain / Download Actions */}
            {(resultDataUrl || sourcePreviewUrl) && (
              <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] pt-4">
                {resultDataUrl && (
                  <button
                    type="button"
                    onClick={handleUseResultAsSource}
                    className="inline-flex min-h-[40px] items-center gap-1.5 border border-[var(--border-strong)] px-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--ink)] hover:border-[var(--accent)]"
                  >
                    <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                    Enchaîner
                  </button>
                )}
                <button
                  type="button"
                  disabled={Boolean(savingTarget)}
                  onClick={() => handleAssignOptimizedImage("canvas")}
                  className="inline-flex min-h-[40px] items-center gap-1.5 bg-emerald-700 px-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-white transition hover:bg-emerald-800 disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" aria-hidden="true" />
                  {savingTarget === "canvas"
                    ? "Publication…"
                    : creatingNew || !selectedArtwork
                      ? "Assigner → Toile seule"
                      : "Publier → Toile seule"}
                </button>
                <button
                  type="button"
                  disabled={Boolean(savingTarget)}
                  onClick={() => handleAssignOptimizedImage("framed")}
                  className="inline-flex min-h-[40px] items-center gap-1.5 border border-emerald-700 bg-emerald-700/10 px-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-emerald-800 transition hover:bg-emerald-700 hover:text-white disabled:opacity-50"
                >
                  <Frame className="h-3.5 w-3.5" aria-hidden="true" />
                  {savingTarget === "framed"
                    ? "Publication…"
                    : creatingNew || !selectedArtwork
                      ? "Assigner → Cadre d'origine"
                      : "Publier → Cadre d'origine"}
                </button>
                {editingSlot && (editingSlot.kind === "extra" || editingSlot.kind === "signature" || editingSlot.kind === "verso") && (
                  <button
                    type="button"
                    disabled={Boolean(savingTarget)}
                    onClick={() =>
                      handleAssignOptimizedImage(
                        editingSlot.kind === "extra"
                          ? "extra_replace"
                          : editingSlot.kind === "signature"
                            ? "signature"
                            : "verso"
                      )
                    }
                    className="inline-flex min-h-[40px] items-center gap-1.5 border border-[var(--accent)] bg-[var(--accent-soft)] px-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--accent)] transition hover:bg-[var(--accent)] hover:text-white disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" />
                    {savingTarget === "extra_replace" || savingTarget === "signature" || savingTarget === "verso"
                      ? "Mise à jour…"
                      : `Remplacer « ${editingSlot.label} »`}
                  </button>
                )}
                {editExtraImages.length < 6 && (
                  <button
                    type="button"
                    disabled={Boolean(savingTarget)}
                    onClick={() => handleAssignOptimizedImage("extra_add")}
                    className="inline-flex min-h-[40px] items-center gap-1.5 border border-[var(--ink)] bg-transparent px-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--ink)] transition hover:bg-[var(--ink)] hover:text-[var(--bg)] disabled:opacity-50"
                  >
                    <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    {savingTarget === "extra_add"
                      ? "Ajout…"
                      : "+ Publier comme vue additionnelle"}
                  </button>
                )}
                {resultDataUrl && (
                  <a
                    href={resultDataUrl}
                    download={`oeuvralis-optimise-${Date.now()}.jpg`}
                    className="ml-auto inline-flex min-h-[40px] items-center gap-1.5 border border-[var(--border-strong)] px-3 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--ink)] hover:bg-[var(--ink)] hover:text-[var(--bg)]"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    JPEG
                  </a>
                )}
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

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                disabled={visionLoading || !sourcePreviewUrl}
                onClick={handleRunVisionAnalysis}
                className="inline-flex min-h-[44px] items-center gap-2 border border-[var(--ink)] bg-transparent px-4 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink)] transition hover:bg-[var(--ink)] hover:text-[var(--bg)] disabled:opacity-40"
              >
                <ScanSearch className="h-4 w-4" aria-hidden="true" />
                {visionLoading ? "Analyse Vision en cours…" : "1. Analyse Vision IA (auto-remplit la fiche)"}
              </button>
              <button
                type="button"
                disabled={researchLoading || (!editArtist.trim() && !sourcePreviewUrl && !localUploadFile)}
                onClick={handleRunArtistResearch}
                className="inline-flex min-h-[44px] items-center gap-2 bg-[var(--ink)] px-5 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--bg)] transition hover:bg-[var(--accent)] hover:text-white disabled:opacity-40"
              >
                <Globe className="h-4 w-4" aria-hidden="true" />
                {researchLoading
                  ? "Identification & recherche cote web…"
                  : "2. Identifier l'artiste, répertoires canadiens & cote (Web)"}
              </button>
            </div>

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
              </div>
            )}

            {researchResult && (
              <div className="space-y-4">
                {researchResult.candidates && researchResult.candidates.length > 0 && (
                  <div className="space-y-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">
                      Candidats d&apos;artistes reconnus identifiés {researchResult.signature_read ? `(signature : « ${researchResult.signature_read} »)` : ""}
                    </p>
                    <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                      {researchResult.candidates.map((cand, idx) => (
                        <div
                          key={idx}
                          className="flex flex-col justify-between gap-3 border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-4 text-xs"
                        >
                          <div className="space-y-1.5">
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-sm font-semibold text-[var(--ink)]">{cand.full_name}</p>
                                <p className="text-[11px] text-[var(--ink-muted)]">
                                  {cand.life_status}{cand.region ? ` · ${cand.region}` : ""}
                                </p>
                              </div>
                              <span className="shrink-0 border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[var(--accent)]">
                                {cand.match_likelihood}
                              </span>
                            </div>
                            {cand.style_summary && (
                              <p className="text-[var(--ink-secondary)] leading-relaxed">{cand.style_summary}</p>
                            )}
                            {cand.canadian_directories && (
                              <p className="border-l-2 border-[var(--accent)] pl-2 text-[11px] text-[var(--ink)]">
                                <strong>Répertoires / Albums :</strong> {cand.canadian_directories}
                              </p>
                            )}
                            {cand.estimated_cad_range && (
                              <p className="tabular-nums font-semibold text-emerald-700">
                                Valeur estimée : {cand.estimated_cad_range}
                              </p>
                            )}
                            {cand.website && (
                              <a
                                href={cand.website}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--accent)] hover:underline"
                              >
                                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                                {cand.website.slice(0, 48)}
                              </a>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => handleApplyCandidate(cand)}
                            className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 bg-[var(--ink)] px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--bg)] transition hover:bg-emerald-700 hover:text-white"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            Sélectionner &amp; intégrer ses références
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="border border-[var(--border)] bg-[var(--surface-elevated)] p-5 space-y-3 text-xs leading-relaxed">
                  <p className="font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">
                    Rapport de Cote &amp; Authentification — {researchResult.artist} ({researchResult.model})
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
              </div>
            )}
          </div>

          {/* 3. PRIVATE SELLER CONTACT SHEET (10% FEE) & BUYER OFFER BRIDGE */}
          <AdminSellerPanel
            lang={lang}
            selectedArtwork={selectedArtwork}
            currentPriceCad={Number(editPrice) || selectedArtwork?.prix_cad || 0}
          />
        </div>
      </div>
      </>
      )}
    </section>
  );
}
