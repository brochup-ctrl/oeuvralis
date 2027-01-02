"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { Download, RotateCcw, ShieldCheck, Upload, Lock, Sparkles } from "lucide-react";
import { dictionary } from "@/lib/i18n";
import { Artwork, Lang, getArtworkImageSrc } from "@/lib/types";

interface WallSimulatorProps {
  lang: Lang;
  artworks: Artwork[];
  selectedArtwork: Artwork;
  onSelectArtwork: (art: Artwork) => void;
}

const FRAME_KEYS = ["#26211d", "#111315", "#c9a86a", "#dfd8ca"] as const;
type FrameChoice = (typeof FRAME_KEYS)[number] | "original";

export default function WallSimulator({
  lang,
  artworks,
  selectedArtwork,
  onSelectArtwork,
}: WallSimulatorProps) {
  const t = dictionary[lang].simulator;
  const uid = useId();

  const [roomSrc, setRoomSrc] = useState<string>("/images/room-montreal.jpg");
  const [roomFile, setRoomFile] = useState<File | null>(null);
  const [customArtSrc, setCustomArtSrc] = useState<string | null>(null);
  const [customArtFile, setCustomArtFile] = useState<File | null>(null);

  const [posX, setPosX] = useState<number>(50);
  const [posY, setPosY] = useState<number>(38);
  const [scale, setScale] = useState<number>(100);
  const [rotY, setRotY] = useState<number>(0);
  const [rotX, setRotX] = useState<number>(0);
  const [rotZ, setRotZ] = useState<number>(0);
  const [frameColor, setFrameColor] = useState<FrameChoice>(
    selectedArtwork.framed_image_url ? "original" : "#26211d"
  );
  const [wmOpacity, setWmOpacity] = useState<number>(20);
  const [embedMetadata, setEmbedMetadata] = useState<boolean>(true);
  const [purgeAfterRender, setPurgeAfterRender] = useState<boolean>(true);

  const [exporting, setExporting] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [loi25Consented, setLoi25Consented] = useState<boolean>(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const roomInputRef = useRef<HTMLInputElement | null>(null);
  const consentDialogRef = useRef<HTMLDialogElement | null>(null);
  const draggingRef = useRef<boolean>(false);

  const usingOriginalFrame = Boolean(
    !customArtSrc && frameColor === "original" && selectedArtwork.framed_image_url
  );
  const activeArtSrc =
    customArtSrc ||
    (usingOriginalFrame && selectedArtwork.framed_image_url
      ? selectedArtwork.framed_image_url
      : getArtworkImageSrc(selectedArtwork));

  useEffect(() => {
    setCustomArtSrc(null);
    setCustomArtFile(null);
    if (!selectedArtwork.framed_image_url) {
      setFrameColor((prev) => (prev === "original" ? "#26211d" : prev));
    }
  }, [selectedArtwork.id, selectedArtwork.framed_image_url]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    draggingRef.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || !stageRef.current) return;
    const rect = stageRef.current.getBoundingClientRect();
    const nx = Math.max(10, Math.min(90, ((e.clientX - rect.left) / rect.width) * 100));
    const ny = Math.max(12, Math.min(82, ((e.clientY - rect.top) / rect.height) * 100));
    setPosX(nx);
    setPosY(ny);
  };

  const handlePointerUp = () => {
    draggingRef.current = false;
  };

  const requestRoomUpload = () => {
    if (loi25Consented) {
      roomInputRef.current?.click();
    } else {
      consentDialogRef.current?.showModal();
    }
  };

  const handleConsentConfirm = () => {
    setLoi25Consented(true);
    consentDialogRef.current?.close();
    setTimeout(() => roomInputRef.current?.click(), 50);
  };

  const handleRoomFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setRoomFile(file);
    setRoomSrc(URL.createObjectURL(file));
    setStatusMessage("");
  };

  const handleArtFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCustomArtFile(file);
    setCustomArtSrc(URL.createObjectURL(file));
    setStatusMessage("");
  };

  const handleReset = () => {
    setPosX(50);
    setPosY(38);
    setScale(100);
    setRotY(0);
    setRotX(0);
    setRotZ(0);
  };

  const fetchAsBlob = async (url: string): Promise<Blob> => {
    const res = await fetch(url);
    if (!res.ok) throw new Error("Unable to load source image");
    return res.blob();
  };

  const handleServerExport = useCallback(async () => {
    setExporting(true);
    setStatusMessage("");
    try {
      const roomBlob = roomFile || (await fetchAsBlob(roomSrc));
      const artBlob = customArtFile || (await fetchAsBlob(activeArtSrc));

      const form = new FormData();
      form.append("room_image", roomBlob, roomFile?.name || "room.jpg");
      form.append("artwork_image", artBlob, customArtFile?.name || "artwork.jpg");
      form.append("center_x", (posX / 100).toFixed(4));
      form.append("center_y", (posY / 100).toFixed(4));
      const serverScale = Math.max(0.12, Math.min(0.62, 0.28 * (scale / 100)));
      form.append("scale", serverScale.toFixed(4));
      form.append("rot_x_deg", String(rotX));
      form.append("rot_y_deg", String(rotY));
      form.append("rotation_deg", String(rotZ));
      form.append("frame_color", frameColor);
      form.append("shadow_strength", "0.48");
      form.append("opacity", (wmOpacity / 100).toFixed(2));
      form.append("embed_metadata", String(embedMetadata));
      form.append("purge_after_render", String(purgeAfterRender));

      const response = await fetch("/api/simulate-room", {
        method: "POST",
        body: form,
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(errText || "Server rendering failed");
      }

      const blob = await response.blob();
      const metaHeader = response.headers.get("X-Oeuvralis-Metadata");
      const downloadUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = downloadUrl;
      a.download = `oeuvralis-simulation-${selectedArtwork.id}.png`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(downloadUrl);

      setStatusMessage(
        lang === "fr"
          ? `Aperçu protégé téléchargé (filigrane serveur SIMULATION • EXIF/XMP : ${metaHeader || "actif"}).`
          : `Protected preview downloaded (server SIMULATION watermark • EXIF/XMP: ${metaHeader || "active"}).`
      );
    } catch (err) {
      setStatusMessage(
        lang === "fr"
          ? `Erreur lors du rendu serveur : ${err instanceof Error ? err.message : "inconnue"}`
          : `Server render error: ${err instanceof Error ? err.message : "unknown"}`
      );
    } finally {
      setExporting(false);
    }
  }, [
    roomFile,
    roomSrc,
    customArtFile,
    activeArtSrc,
    posX,
    posY,
    scale,
    rotX,
    rotY,
    rotZ,
    frameColor,
    wmOpacity,
    embedMetadata,
    purgeAfterRender,
    selectedArtwork.id,
    lang,
  ]);

  const opacityFraction = wmOpacity / 100;

  return (
    <section aria-labelledby={`${uid}-heading`} className="space-y-8">
      <div className="flex flex-col gap-3 border-b border-[var(--border)] pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="gallery-eyebrow">
            {lang === "fr" ? "Studio d'accrochage virtuel" : "Virtual Hanging Studio"}
          </p>
          <h2 id={`${uid}-heading`} className="mt-1 text-3xl font-medium tracking-tight text-[var(--ink)] sm:text-4xl">
            {t.heading}
          </h2>
          <p className="mt-2 max-w-3xl text-sm text-[var(--ink-secondary)]">{t.subtitle}</p>
        </div>
        <div className="inline-flex items-center gap-2 border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink)]">
          <ShieldCheck className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
          <span>SIMULATION · EXIF/XMP · Loi 25</span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[340px_1fr]">
        {/* Architectural Control Rail */}
        <aside className="space-y-6 border border-[var(--border)] bg-[var(--surface)] p-6">
          {/* Step 1: Room */}
          <div className="space-y-3">
            <h3 className="gallery-eyebrow">{t.step1}</h3>
            <input
              ref={roomInputRef}
              id={`${uid}-room`}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleRoomFileChange}
              className="sr-only"
            />
            <button
              type="button"
              onClick={requestRoomUpload}
              className="flex min-h-[44px] w-full items-center justify-center gap-2 border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
            >
              <Upload className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              {t.uploadRoom}
            </button>
            {roomFile && (
              <button
                type="button"
                onClick={() => {
                  setRoomFile(null);
                  setRoomSrc("/images/room-montreal.jpg");
                }}
                className="text-left text-xs font-medium text-[var(--accent)] underline underline-offset-4"
              >
                {t.useDefaultRoom}
              </button>
            )}
            <p className="flex items-center gap-1.5 text-[11px] text-[var(--ink-muted)]">
              <Lock className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
              {t.loi25Note}
            </p>
          </div>

          {/* Step 2: Artwork */}
          <div className="space-y-2.5 border-t border-[var(--border)] pt-5">
            <h3 className="gallery-eyebrow">{t.step2}</h3>
            <label htmlFor={`${uid}-art-select`} className="block text-xs text-[var(--ink-muted)]">
              {lang === "fr" ? "Catalogue Oeuvralis" : "Oeuvralis Catalogue"}
            </label>
            <select
              id={`${uid}-art-select`}
              value={selectedArtwork.id}
              onChange={(e) => {
                const found = artworks.find((a) => a.id === e.target.value);
                if (found) onSelectArtwork(found);
              }}
              className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--ink)]"
            >
              {artworks.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.artiste} — {a.titre}
                </option>
              ))}
            </select>

            <label htmlFor={`${uid}-custom-art`} className="block pt-1 text-xs text-[var(--ink-muted)]">
              {t.uploadArt}
            </label>
            <input
              id={`${uid}-custom-art`}
              type="file"
              accept="image/*"
              onChange={handleArtFileChange}
              className="w-full border border-[var(--border)] bg-[var(--surface-elevated)] p-2 text-xs text-[var(--ink-muted)] file:mr-3 file:border-0 file:bg-[var(--accent-soft)] file:px-2.5 file:py-1 file:text-xs file:font-semibold file:text-[var(--accent)]"
            />
          </div>

          {/* Step 3: 3D Adjustments */}
          <div className="space-y-3 border-t border-[var(--border)] pt-5">
            <h3 className="gallery-eyebrow">{t.step3}</h3>

            <div>
              <label htmlFor={`${uid}-scale`} className="flex justify-between text-xs text-[var(--ink-secondary)]">
                <span>{t.scale}</span>
                <span className="tabular-nums font-medium text-[var(--ink)]">{scale}%</span>
              </label>
              <input
                id={`${uid}-scale`}
                type="range"
                min={45}
                max={180}
                value={scale}
                onChange={(e) => setScale(Number(e.target.value))}
                className="mt-1 w-full"
              />
            </div>

            <div>
              <label htmlFor={`${uid}-roty`} className="flex justify-between text-xs text-[var(--ink-secondary)]">
                <span>{t.rotY}</span>
                <span className="tabular-nums font-medium text-[var(--ink)]">{rotY}°</span>
              </label>
              <input
                id={`${uid}-roty`}
                type="range"
                min={-45}
                max={45}
                value={rotY}
                onChange={(e) => setRotY(Number(e.target.value))}
                className="mt-1 w-full"
              />
            </div>

            <div>
              <label htmlFor={`${uid}-rotx`} className="flex justify-between text-xs text-[var(--ink-secondary)]">
                <span>{t.rotX}</span>
                <span className="tabular-nums font-medium text-[var(--ink)]">{rotX}°</span>
              </label>
              <input
                id={`${uid}-rotx`}
                type="range"
                min={-35}
                max={35}
                value={rotX}
                onChange={(e) => setRotX(Number(e.target.value))}
                className="mt-1 w-full"
              />
            </div>

            <div>
              <label htmlFor={`${uid}-rotz`} className="flex justify-between text-xs text-[var(--ink-secondary)]">
                <span>{t.rotZ}</span>
                <span className="tabular-nums font-medium text-[var(--ink)]">{rotZ}°</span>
              </label>
              <input
                id={`${uid}-rotz`}
                type="range"
                min={-15}
                max={15}
                value={rotZ}
                onChange={(e) => setRotZ(Number(e.target.value))}
                className="mt-1 w-full"
              />
            </div>

            <fieldset>
              <legend className="mb-2 text-xs text-[var(--ink-secondary)]">{t.frame}</legend>
              <div className="grid grid-cols-2 gap-2">
                {selectedArtwork.framed_image_url && (
                  <label
                    className={`col-span-2 flex cursor-pointer items-center gap-2 border px-2.5 py-2 text-xs transition ${
                      frameColor === "original"
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] font-semibold text-[var(--ink)]"
                        : "border-[var(--border)] bg-transparent text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <input
                      type="radio"
                      name={`${uid}-frame`}
                      value="original"
                      checked={frameColor === "original"}
                      onChange={() => setFrameColor("original")}
                      className="sr-only"
                    />
                    <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                    <span className="flex flex-col">
                      <span>
                        {lang === "fr"
                          ? "Cadre d'origine (inclus avec l'œuvre)"
                          : "Original Frame (included with artwork)"}
                      </span>
                      {(selectedArtwork.framed_dimensions || selectedArtwork.frame_composition) && (
                        <span className="text-[10px] font-normal text-[var(--ink-muted)]">
                          {[selectedArtwork.framed_dimensions, selectedArtwork.frame_composition]
                            .filter(Boolean)
                            .join(" · ")}
                        </span>
                      )}
                    </span>
                  </label>
                )}
                {FRAME_KEYS.map((hex) => (
                  <label
                    key={hex}
                    className={`flex cursor-pointer items-center gap-2 border px-2.5 py-2 text-xs transition ${
                      frameColor === hex
                        ? "border-[var(--ink)] bg-[var(--surface-subtle)] font-semibold text-[var(--ink)]"
                        : "border-[var(--border)] bg-transparent text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
                    }`}
                  >
                    <input
                      type="radio"
                      name={`${uid}-frame`}
                      value={hex}
                      checked={frameColor === hex}
                      onChange={() => setFrameColor(hex)}
                      className="sr-only"
                    />
                    <span
                      className="h-3.5 w-3.5 shrink-0 rounded-full border border-black/20"
                      style={{ backgroundColor: hex }}
                      aria-hidden="true"
                    />
                    <span>{t.frames[hex]}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          </div>

          {/* Step 4: Protection & Export */}
          <div className="space-y-3 border-t border-[var(--border)] pt-5">
            <h3 className="gallery-eyebrow">{t.step4}</h3>

            <div>
              <label htmlFor={`${uid}-wm`} className="flex justify-between text-xs text-[var(--ink-secondary)]">
                <span>{t.watermarkOpacity}</span>
                <span className="tabular-nums font-medium text-[var(--ink)]">{wmOpacity}%</span>
              </label>
              <input
                id={`${uid}-wm`}
                type="range"
                min={16}
                max={24}
                value={wmOpacity}
                onChange={(e) => setWmOpacity(Number(e.target.value))}
                className="mt-1 w-full"
              />
            </div>

            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[var(--ink-secondary)]">
              <input
                type="checkbox"
                checked={embedMetadata}
                onChange={(e) => setEmbedMetadata(e.target.checked)}
                className="mt-0.5 h-4 w-4"
              />
              <span>{t.exifToggle}</span>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[var(--ink-secondary)]">
              <input
                type="checkbox"
                checked={purgeAfterRender}
                onChange={(e) => setPurgeAfterRender(e.target.checked)}
                className="mt-0.5 h-4 w-4"
              />
              <span>{t.purgeToggle}</span>
            </label>

            <button
              type="button"
              onClick={handleServerExport}
              disabled={exporting}
              className="flex min-h-[48px] w-full items-center justify-center gap-2 bg-[var(--ink)] px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--bg)] transition hover:bg-[var(--accent)] hover:text-white disabled:opacity-60"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {exporting ? t.exporting : t.exportServerBtn}
            </button>

            <button
              type="button"
              onClick={handleReset}
              className="flex min-h-[42px] w-full items-center justify-center gap-2 border border-[var(--border)] bg-transparent px-4 py-2 text-xs font-medium text-[var(--ink-secondary)] transition hover:border-[var(--border-strong)] hover:text-[var(--ink)]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {t.resetBtn}
            </button>

            {statusMessage && (
              <p
                role="status"
                aria-live="polite"
                className="border border-[var(--accent)] bg-[var(--accent-soft)] p-3 text-xs text-[var(--ink)]"
              >
                {statusMessage}
              </p>
            )}
          </div>
        </aside>

        {/* Dedicated Dark Architectural Studio Canvas for accurate color judgment */}
        <div className="flex flex-col gap-3 border border-[var(--border)] bg-[#14171b] p-4 sm:p-5 text-[#f3efe8]">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] uppercase tracking-[0.14em] text-[#a5a096]">
            <span>
              {selectedArtwork.artiste} — <em className="normal-case font-serif-display text-sm text-[#f3efe8]">{selectedArtwork.titre}</em>
            </span>
            <span className="tabular-nums">
              {selectedArtwork.dimensions_cm}
              {selectedArtwork.framed_dimensions
                ? ` · ${lang === "fr" ? "Cadre" : "Framed"}: ${selectedArtwork.framed_dimensions}`
                : ""}
              {selectedArtwork.frame_composition ? ` (${selectedArtwork.frame_composition})` : ""}
            </span>
          </div>

          <div
            ref={stageRef}
            onContextMenu={(e) => e.preventDefault()}
            className="relative aspect-[16/10] w-full select-none overflow-hidden bg-[#0c0e11] touch-none"
            style={{ perspective: "1100px" }}
          >
            <img
              src={roomSrc}
              alt={lang === "fr" ? "Photo de la pièce" : "Room photo"}
              draggable={false}
              className="pointer-events-none absolute inset-0 h-full w-full object-cover"
            />

            <div
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              role="application"
              aria-label={
                lang === "fr" ? "Œuvre déplaçable sur le mur" : "Draggable artwork on the wall"
              }
              className="absolute z-10 cursor-grab active:cursor-grabbing"
              style={{
                left: `${posX}%`,
                top: `${posY}%`,
                transformStyle: "preserve-3d",
                transform: `translate(-50%, -50%) scale(${scale / 100})`,
              }}
            >
              <div
                className={usingOriginalFrame ? "p-0 transition-shadow" : "p-2.5 transition-shadow"}
                style={{
                  backgroundColor: usingOriginalFrame ? "transparent" : frameColor,
                  transform: `rotateY(${rotY}deg) rotateX(${rotX}deg) rotateZ(${rotZ}deg)`,
                  boxShadow: "14px 24px 38px rgba(0, 0, 0, 0.52)",
                }}
              >
                <img
                  src={activeArtSrc}
                  alt={selectedArtwork.titre}
                  draggable={false}
                  className="pointer-events-none block w-[190px] sm:w-[250px] h-auto"
                />
              </div>
            </div>

            {/* Diagonal transparent SIMULATION watermark overlay */}
            <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-20 overflow-hidden">
              <div
                className="absolute -left-1/2 -top-1/2 grid h-[200%] w-[200%] grid-cols-6 grid-rows-8 place-items-center"
                style={{ transform: "rotate(-28deg)" }}
              >
                {Array.from({ length: 48 }).map((_, i) => (
                  <span
                    key={i}
                    className="whitespace-nowrap text-[clamp(14px,2vw,28px)] font-extrabold tracking-[0.22em]"
                    style={{
                      color: `rgba(255, 255, 255, ${opacityFraction})`,
                      textShadow: `0 1px 3px rgba(15, 23, 42, ${opacityFraction * 1.4})`,
                    }}
                  >
                    SIMULATION
                  </span>
                ))}
              </div>
            </div>

            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-3.5 right-3.5 z-30 bg-[#0c0e11]/80 px-3 py-1.5 text-[10px] font-bold tracking-[0.16em] text-white/90"
            >
              OEUVRALIS • SIMULATION
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9b968c]">
            <span className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[#c9a86a]" aria-hidden="true" />
              {t.dragHint}
            </span>
            <span>{t.protectedNotice}</span>
          </div>
        </div>
      </div>

      {/* Native <dialog> for Quebec Law 25 consent */}
      <dialog ref={consentDialogRef} aria-labelledby={`${uid}-consent-title`}>
        <div className="p-6 sm:p-8 space-y-5">
          <div>
            <p className="gallery-eyebrow">Québec · Loi 25</p>
            <h1 id={`${uid}-consent-title`} className="mt-1 text-2xl font-semibold text-[var(--ink)]">
              {t.consentModalTitle}
            </h1>
          </div>
          <p className="text-sm leading-relaxed text-[var(--ink-secondary)]">{t.consentModalBody}</p>
          <div className="flex flex-wrap justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => consentDialogRef.current?.close()}
              className="min-h-[44px] border border-[var(--border-strong)] bg-transparent px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink)]"
            >
              {t.consentCancel}
            </button>
            <button
              type="button"
              autoFocus
              onClick={handleConsentConfirm}
              className="min-h-[44px] bg-[var(--ink)] px-5 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--bg)] hover:bg-[var(--accent)] hover:text-white"
            >
              {t.consentConfirm}
            </button>
          </div>
        </div>
      </dialog>
    </section>
  );
}
