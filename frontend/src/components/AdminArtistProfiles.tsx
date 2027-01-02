"use client";

import React, { useEffect, useId, useMemo, useState } from "react";
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  setDoc,
} from "firebase/firestore";
import {
  BadgeCheck,
  Check,
  Globe,
  Image as ImageIcon,
  PlusCircle,
  Search,
  Sparkles,
  Trash2,
  Upload,
  UserRound,
} from "lucide-react";
import { auth, db } from "@/lib/firebase";
import {
  ArtistProfile,
  Artwork,
  Lang,
  normalizeArtistSlug,
} from "@/lib/types";

interface AdminArtistProfilesProps {
  lang: Lang;
  artworks: Artwork[];
  initialArtistName?: string | null;
}

export default function AdminArtistProfiles({
  lang,
  artworks,
  initialArtistName,
}: AdminArtistProfilesProps) {
  const uid = useId();
  const isFr = lang === "fr";

  const [profiles, setProfiles] = useState<ArtistProfile[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [creatingNew, setCreatingNew] = useState<boolean>(false);

  // Editable profile fields (works for any artist, recognized or not)
  const [name, setName] = useState("");
  const [recognized, setRecognized] = useState(false);
  const [status, setStatus] = useState("");
  const [photoUrl, setPhotoUrl] = useState("");
  const [website, setWebsite] = useState("");
  const [catalogRef, setCatalogRef] = useState("");
  const [recognition, setRecognition] = useState("");
  const [roots, setRoots] = useState("");
  const [exhibitions, setExhibitions] = useState("");
  const [approach, setApproach] = useState("");

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [researching, setResearching] = useState(false);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");

  useEffect(() => {
    const unsub = onSnapshot(
      collection(db, "artistProfiles"),
      (snap) => {
        const list = snap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ArtistProfile, "id">),
        }));
        list.sort((a, b) => (a.name || "").localeCompare(b.name || "", "fr"));
        setProfiles(list);
      },
      (err) => {
        console.error("Error loading artistProfiles:", err);
      }
    );
    return () => unsub();
  }, []);

  const profileMap = useMemo(() => {
    const map = new Map<string, ArtistProfile>();
    profiles.forEach((p) => map.set(p.id, p));
    return map;
  }, [profiles]);

  // Unique artists present in artworks that do not yet have a dedicated profile
  const unprofiledArtists = useMemo(() => {
    const seen = new Map<string, Artwork>();
    artworks.forEach((art) => {
      const slug = normalizeArtistSlug(art.artiste);
      if (slug && !profileMap.has(slug) && !seen.has(slug)) {
        seen.set(slug, art);
      }
    });
    return Array.from(seen.entries()).map(([slug, art]) => ({ slug, art }));
  }, [artworks, profileMap]);

  const loadProfileIntoForm = (p: ArtistProfile) => {
    setCreatingNew(false);
    setSelectedSlug(p.id);
    setName(p.name || "");
    setRecognized(Boolean(p.recognized));
    setStatus(p.status || "");
    setPhotoUrl(p.photo_url || "");
    setWebsite(p.website || "");
    setCatalogRef(p.catalog_ref || "");
    setRecognition(p.recognition || "");
    setRoots(p.roots || "");
    setExhibitions(p.exhibitions || "");
    setApproach(p.approach || "");
    setStatusMsg("");
    setErrorMsg("");
  };

  const startFromArtworkArtist = (art: Artwork) => {
    const slug = normalizeArtistSlug(art.artiste);
    const existing = profileMap.get(slug);
    if (existing) {
      loadProfileIntoForm(existing);
      return;
    }
    setCreatingNew(true);
    setSelectedSlug(null);
    setName(art.artiste || "");
    setRecognized(Boolean(art.artist_recognized));
    setStatus(art.artist_status || "");
    setPhotoUrl(art.artist_photo_url || "");
    setWebsite(art.artist_website || "");
    setCatalogRef(art.artist_catalog_ref || "");
    setRecognition(art.artist_recognition || "");
    setRoots(art.artist_roots || "");
    setExhibitions(art.artist_exhibitions || "");
    setApproach(art.artist_approach || "");
    setStatusMsg("");
    setErrorMsg("");
  };

  const startBlankProfile = () => {
    setCreatingNew(true);
    setSelectedSlug(null);
    setName("");
    setRecognized(false);
    setStatus("");
    setPhotoUrl("");
    setWebsite("");
    setCatalogRef("");
    setRecognition("");
    setRoots("");
    setExhibitions("");
    setApproach("");
    setStatusMsg("");
    setErrorMsg("");
  };

  // Auto-select artist if Admin navigated here from a specific artwork
  useEffect(() => {
    if (!initialArtistName) return;
    const slug = normalizeArtistSlug(initialArtistName);
    if (!slug) return;
    const existing = profileMap.get(slug);
    if (existing) {
      loadProfileIntoForm(existing);
    } else {
      const matchingArt = artworks.find((a) => normalizeArtistSlug(a.artiste) === slug);
      if (matchingArt) {
        startFromArtworkArtist(matchingArt);
      } else {
        startBlankProfile();
        setName(initialArtistName);
      }
    }
  }, [initialArtistName]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleUploadPhoto = async (file: File | null) => {
    if (!file) return;
    setUploadingPhoto(true);
    setErrorMsg("");
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch("/api/upload-artwork-photo", { method: "POST", body: form });
      const data = await res.json().catch(() => ({}));
      const url = data.imageUrl || data.image_url;
      if (!res.ok || !url) throw new Error(data.detail || "Erreur téléversement portrait artiste.");
      setPhotoUrl(String(url));
      setStatusMsg("Portrait téléversé (EXIF/GPS retirés). Cliquez sur « Enregistrer le profil ».");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erreur téléversement photo");
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleAiPrefill = async () => {
    if (!name.trim()) {
      setErrorMsg("Inscrivez d'abord le nom complet de l'artiste pour lancer la recherche Web.");
      return;
    }
    setResearching(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const u = auth.currentUser;
      if (!u) throw new Error("Session expirée. Veuillez vous reconnecter.");
      const idToken = await u.getIdToken();
      const res = await fetch("/api/admin/research-artist", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ artist: name.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Erreur lors de la recherche Web.");
      const top = Array.isArray(data.candidates) && data.candidates.length > 0 ? data.candidates[0] : null;
      if (!top) {
        setStatusMsg("Aucun profil détaillé trouvé automatiquement — vous pouvez compléter les sections manuellement.");
        return;
      }
      if (top.full_name) setName(top.full_name);
      if (top.life_status) setStatus(top.life_status);
      if (top.website) setWebsite(top.website);
      if (top.canadian_directories) setCatalogRef(top.canadian_directories);
      if (top.recognition) setRecognition(top.recognition);
      if (top.roots) setRoots(top.roots);
      if (top.exhibitions) setExhibitions(top.exhibitions);
      if (top.approach) setApproach(top.approach);
      setStatusMsg(
        `Ébauche biographique pré-remplie pour « ${top.full_name || name.trim()} ». Révisez puis cliquez sur « Enregistrer le profil ».`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erreur recherche IA");
    } finally {
      setResearching(false);
    }
  };

  const handleSave = async () => {
    const cleanName = name.trim().slice(0, 120);
    const slug = selectedSlug || normalizeArtistSlug(cleanName);
    if (!cleanName || !slug) {
      setErrorMsg("Le nom de l'artiste est requis.");
      return;
    }
    setSaving(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      const cleanPhoto = photoUrl.trim();
      const validPhoto =
        /^\/api\/media\//.test(cleanPhoto) || /^https?:\/\//i.test(cleanPhoto)
          ? cleanPhoto.slice(0, 300)
          : "";
      const cleanWeb = website.trim();
      const validWeb = /^https?:\/\//i.test(cleanWeb) ? cleanWeb.slice(0, 240) : "";

      const payload = {
        name: cleanName,
        recognized,
        status: status.trim().slice(0, 80),
        photo_url: validPhoto,
        website: validWeb,
        catalog_ref: catalogRef.trim().slice(0, 320),
        recognition: recognition.trim().slice(0, 2500),
        roots: roots.trim().slice(0, 2500),
        exhibitions: exhibitions.trim().slice(0, 2500),
        approach: approach.trim().slice(0, 2500),
        updatedAt: new Date().toISOString(),
      };

      await setDoc(doc(db, "artistProfiles", slug), payload);
      setSelectedSlug(slug);
      setCreatingNew(false);
      setStatusMsg(
        `Profil d'artiste « ${cleanName} » enregistré ! Le lien « En savoir plus sur l'artiste » est automatiquement actif sur toutes ses œuvres au catalogue.`
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      console.error("Error saving artist profile:", err);
      setErrorMsg(`Erreur Firestore lors de l'enregistrement du profil : ${msg}`);
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!selectedSlug) return;
    setSaving(true);
    setErrorMsg("");
    setStatusMsg("");
    try {
      await deleteDoc(doc(db, "artistProfiles", selectedSlug));
      startBlankProfile();
      setStatusMsg("Profil d'artiste supprimé.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Erreur suppression profil");
    } finally {
      setSaving(false);
    }
  };

  const activeSlugPreview = selectedSlug || normalizeArtistSlug(name);

  return (
    <div className="grid grid-cols-1 gap-8 xl:grid-cols-12">
      {/* LEFT COLUMN: Saved Artist Profiles + Quick Pick from Artworks */}
      <aside className="space-y-4 xl:col-span-4">
        <div className="border border-[var(--border-strong)] bg-[var(--surface)] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">
                {isFr ? `Profils enregistrés (${profiles.length})` : `Saved Profiles (${profiles.length})`}
              </p>
              <p className="text-[11px] text-[var(--ink-muted)]">
                {isFr ? "Artistes reconnus ou émergents" : "Recognized or emerging artists"}
              </p>
            </div>
            <button
              type="button"
              onClick={startBlankProfile}
              className="inline-flex min-h-[36px] items-center gap-1.5 bg-[var(--accent)] px-3 text-[10px] font-semibold uppercase tracking-[0.12em] text-white hover:opacity-90"
            >
              <PlusCircle className="h-3.5 w-3.5" aria-hidden="true" />
              {isFr ? "Nouveau" : "New"}
            </button>
          </div>

          {profiles.length === 0 ? (
            <p className="border border-dashed border-[var(--border)] p-3 text-xs text-[var(--ink-muted)]">
              {isFr
                ? "Aucun profil d'artiste enregistré. Sélectionnez un artiste ci-dessous ou cliquez sur « Nouveau »."
                : "No artist profiles saved yet. Pick an artist below or click New."}
            </p>
          ) : (
            <div className="max-h-[320px] divide-y divide-[var(--border)] overflow-y-auto border border-[var(--border)]">
              {profiles.map((p) => {
                const isSel = !creatingNew && p.id === selectedSlug;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => loadProfileIntoForm(p)}
                    className={`flex w-full items-center gap-3 p-3 text-left transition ${
                      isSel
                        ? "bg-[var(--accent-soft)] border-l-2 border-l-[var(--accent)]"
                        : "hover:bg-[var(--surface-elevated)]"
                    }`}
                  >
                    <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden border border-[var(--border)] bg-[var(--surface-subtle)]">
                      {p.photo_url ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img src={p.photo_url} alt={p.name} className="h-full w-full object-cover" />
                      ) : (
                        <UserRound className="h-5 w-5 text-[var(--ink-muted)]" aria-hidden="true" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-[var(--ink)]">{p.name}</p>
                      <p className="truncate text-[10px] text-[var(--ink-muted)]">
                        {p.recognized ? "Artiste reconnu(e)" : "Profil d'artiste"}
                        {p.status ? ` · ${p.status}` : ""}
                      </p>
                    </div>
                    {p.recognized && (
                      <BadgeCheck className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Artists present in catalogue artworks without a dedicated profile yet */}
        {unprofiledArtists.length > 0 && (
          <div className="border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--ink-muted)]">
              {isFr
                ? `Artistes de vos œuvres à compléter (${unprofiledArtists.length})`
                : `Artists from your artworks (${unprofiledArtists.length})`}
            </p>
            <div className="flex flex-wrap gap-1.5">
              {unprofiledArtists.map(({ slug, art }) => (
                <button
                  key={slug}
                  type="button"
                  onClick={() => startFromArtworkArtist(art)}
                  className="inline-flex items-center gap-1 border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 py-1.5 text-[11px] font-medium text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
                >
                  <PlusCircle className="h-3 w-3 text-[var(--accent)]" aria-hidden="true" />
                  {art.artiste}
                </button>
              ))}
            </div>
          </div>
        )}
      </aside>

      {/* RIGHT COLUMN: Complete Artist Profile Editor (Recognized or Not) */}
      <div className="xl:col-span-8">
        <div className="border border-[var(--border-strong)] bg-[var(--surface)] p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[var(--border)] pb-4">
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">
                {selectedSlug
                  ? "Édition du profil d'artiste"
                  : "Nouveau profil d'artiste (reconnu ou non)"}
              </p>
              <h3 className="mt-1 font-serif-display text-2xl italic text-[var(--ink)]">
                {name.trim() || (isFr ? "Fiche biographique complète" : "Complete Artist Monograph")}
              </h3>
              {activeSlugPreview && (
                <p className="mt-0.5 text-[10px] text-[var(--ink-muted)]">
                  Liaison automatique au catalogue : <code className="font-mono">{activeSlugPreview}</code>
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={researching || !name.trim()}
              onClick={handleAiPrefill}
              className="inline-flex min-h-[38px] items-center gap-1.5 border border-[var(--accent)] bg-[var(--accent-soft)] px-3.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--accent)] transition hover:bg-[var(--accent)] hover:text-white disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              {researching ? "Recherche Web…" : "Pré-remplir par recherche IA"}
            </button>
          </div>

          {/* Identity + Photo + Website */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            <div className="md:col-span-4 flex flex-col items-center justify-center gap-2.5 border border-[var(--border)] bg-[var(--surface-subtle)] p-4">
              <div className="flex h-28 w-28 items-center justify-center overflow-hidden border border-[var(--border-strong)] bg-[var(--surface)]">
                {photoUrl ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img src={photoUrl} alt={name || "Portrait"} className="h-full w-full object-cover" />
                ) : (
                  <ImageIcon className="h-8 w-8 text-[var(--ink-muted)]" aria-hidden="true" />
                )}
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <label className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-[11px] font-semibold text-[var(--ink)] hover:border-[var(--accent)]">
                  <Upload className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                  {uploadingPhoto ? "Envoi…" : "Photo de l'artiste"}
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingPhoto}
                    className="sr-only"
                    onChange={(e) => handleUploadPhoto(e.target.files?.[0] || null)}
                  />
                </label>
                {photoUrl && (
                  <button
                    type="button"
                    onClick={() => setPhotoUrl("")}
                    className="text-[11px] font-semibold text-red-600 hover:underline"
                  >
                    Retirer
                  </button>
                )}
              </div>
              <input
                type="url"
                value={photoUrl}
                onChange={(e) => setPhotoUrl(e.target.value)}
                placeholder="Ou URL du portrait (https://...)"
                className="min-h-[34px] w-full border border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 text-[11px] text-[var(--ink)]"
              />
            </div>

            <div className="md:col-span-8 space-y-3 text-xs">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label htmlFor={`${uid}-name`} className="block text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                    Nom complet de l&apos;artiste *
                  </label>
                  <input
                    id={`${uid}-name`}
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex. Yvette Chabot, Jacques Cloutier…"
                    className="min-h-[38px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-[var(--ink)]"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor={`${uid}-status`} className="block text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                    Statut (vivant / décédé)
                  </label>
                  <input
                    id={`${uid}-status`}
                    type="text"
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                    placeholder="Ex. Vivant(e), Décédée (1931–2024)"
                    className="min-h-[38px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-[var(--ink)]"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor={`${uid}-web`} className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                  <Globe className="h-3 w-3 text-[var(--accent)]" aria-hidden="true" />
                  Site Web officiel / galerie / musée
                </label>
                <input
                  id={`${uid}-web`}
                  type="url"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  placeholder="https://..."
                  className="min-h-[38px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-[var(--ink)]"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor={`${uid}-ref`} className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.1em] text-[var(--ink-muted)]">
                  <Search className="h-3 w-3 text-[var(--accent)]" aria-hidden="true" />
                  Répertoires &amp; albums canadiens
                </label>
                <input
                  id={`${uid}-ref`}
                  type="text"
                  value={catalogRef}
                  onChange={(e) => setCatalogRef(e.target.value)}
                  placeholder="Guide Vallée, RCIP/CHIN, Colin S. MacDonald, Magazin'Art, MNBAQ, RAAV…"
                  className="min-h-[38px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-[var(--ink)]"
                />
              </div>

              <label className="flex cursor-pointer items-center gap-2 pt-1 text-xs text-[var(--ink)]">
                <input
                  type="checkbox"
                  checked={recognized}
                  onChange={(e) => setRecognized(e.target.checked)}
                  className="h-4 w-4 accent-[var(--accent)]"
                />
                <span>
                  Afficher la mention <strong>« Artiste reconnu(e) »</strong> sur la fiche publique{" "}
                  <span className="text-[var(--ink-muted)]">(optionnel — le profil reste complet même décoché)</span>
                </span>
              </label>
            </div>
          </div>

          {/* 4 Structured Monograph Sections */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <label htmlFor={`${uid}-rec`} className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--accent)]">
                Reconnaissance officielle &amp; institutionnelle
              </label>
              <textarea
                id={`${uid}-rec`}
                rows={4}
                value={recognition}
                onChange={(e) => setRecognition(e.target.value)}
                placeholder="Prix, bourses, collections muséales (MNBAQ, MBAC), académies, répertoires officiels…"
                className="w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-3 text-xs leading-relaxed text-[var(--ink)]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor={`${uid}-roots`} className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--accent)]">
                Lieux d&apos;ancrage &amp; rayonnement
              </label>
              <textarea
                id={`${uid}-roots`}
                rows={4}
                value={roots}
                onChange={(e) => setRoots(e.target.value)}
                placeholder="Régions d'attache (Québec, Charlevoix, Montréal…), ateliers, rayonnement au Canada et à l'international…"
                className="w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-3 text-xs leading-relaxed text-[var(--ink)]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor={`${uid}-exhib`} className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--accent)]">
                Expositions &amp; carrière
              </label>
              <textarea
                id={`${uid}-exhib`}
                rows={4}
                value={exhibitions}
                onChange={(e) => setExhibitions(e.target.value)}
                placeholder="Expositions solos et collectives marquantes, galeries représentantes, jalons de carrière…"
                className="w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-3 text-xs leading-relaxed text-[var(--ink)]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor={`${uid}-approach`} className="block text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--accent)]">
                Démarche
              </label>
              <textarea
                id={`${uid}-approach`}
                rows={4}
                value={approach}
                onChange={(e) => setApproach(e.target.value)}
                placeholder="Démarche artistique, sujets de prédilection, technique, palette et signature stylistique…"
                className="w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-3 text-xs leading-relaxed text-[var(--ink)]"
              />
            </div>
          </div>

          {statusMsg && (
            <p role="status" className="border-l-2 border-emerald-600 bg-emerald-600/10 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
              {statusMsg}
            </p>
          )}
          {errorMsg && (
            <p role="alert" className="border-l-2 border-red-600 bg-red-600/10 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
              {errorMsg}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
            <button
              type="button"
              disabled={saving || !name.trim()}
              onClick={handleSave}
              className="inline-flex min-h-[44px] items-center gap-2 bg-[var(--ink)] px-6 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--bg)] transition hover:bg-[var(--accent)] hover:text-white disabled:opacity-50"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
              {saving ? "Enregistrement…" : "Enregistrer le profil d'artiste"}
            </button>

            {selectedSlug && (
              <button
                type="button"
                disabled={saving}
                onClick={handleDelete}
                className="inline-flex min-h-[40px] items-center gap-1.5 border border-red-500/40 px-3.5 text-xs font-semibold uppercase tracking-[0.1em] text-red-600 transition hover:bg-red-600 hover:text-white disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Supprimer ce profil
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
