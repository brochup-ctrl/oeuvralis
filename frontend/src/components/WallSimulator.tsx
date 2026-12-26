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
  const [frameColor, setFrameColor] = useState<(typeof FRAME_KEYS)[number]>("#26211d");
  const [wmOpacity, setWmOpacity] = useState<number>(20); // strictly 16..24%
  const [embedMetadata, setEmbedMetadata] = useState<boolean>(true);
  const [purgeAfterRender, setPurgeAfterRender] = useState<boolean>(true);

  const [exporting, setExporting] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [loi25Consented, setLoi25Consented] = useState<boolean>(false);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const roomInputRef = useRef<HTMLInputElement | null>(null);
  const consentDialogRef = useRef<HTMLDialogElement | null>(null);
  const draggingRef = useRef<boolean>(false);

  const activeArtSrc = customArtSrc || getArtworkImageSrc(selectedArtwork);

  useEffect(() => {
    setCustomArtSrc(null);
    setCustomArtFile(null);
  }, [selectedArtwork.id]);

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
      // Convert visual scale (40..180%) to proportional width fraction (0.14..0.56)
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
    <section aria-labelledby={`${uid}-heading`} className="space-y-6">
      <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
        <div>
          <h2 id={`${uid}-heading`} className="text-3xl font-semibold tracking-tight text-[#f4f1ea]">
            {t.heading}
          </h2>
          <p className="mt-1 max-w-3xl text-sm text-[#9a958b]">{t.subtitle}</p>
        </div>
        <div className="inline-flex items-center gap-2 rounded-full border border-[#c9a86a]/40 bg-[#151a20] px-3.5 py-1.5 text-xs font-medium text-[#e0c794]">
          <ShieldCheck className="h-4 w-4 text-[#c9a86a]" aria-hidden="true" />
          <span>SIMULATION • EXIF/XMP • Loi 25</span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[360px_1fr]">
        {/* Controls Sidebar */}
        <aside className="space-y-5 rounded-2xl border border-[#28313b] bg-[#151a20] p-5">
          {/* Step 1: Room */}
          <div className="space-y-2.5">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-[#c9a86a]">
              {t.step1}
            </h3>
            <input
              ref={roomInputRef}
              id={`${uid}-room`}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleRoomFileChange}
              className="sr-only"
            />
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={requestRoomUpload}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-lg border border-[#c9a86a]/50 bg-[#1c232b] px-3 py-2 text-sm font-medium text-[#f4f1ea] transition hover:border-[#c9a86a] hover:bg-[#232c36]"
              >
                <Upload className="h-4 w-4 text-[#c9a86a]" aria-hidden="true" />
                {t.uploadRoom}
              </button>
              {roomFile && (
                <button
                  type="button"
                  onClick={() => {
                    setRoomFile(null);
                    setRoomSrc("/images/room-montreal.jpg");
                  }}
                  className="text-left text-xs text-[#c9a86a] underline underline-offset-4 hover:text-[#e0c794]"
                >
                  {t.useDefaultRoom}
                </button>
              )}
            </div>
            <p className="flex items-center gap-1.5 text-xs text-[#9a958b]">
              <Lock className="h-3.5 w-3.5 shrink-0 text-[#c9a86a]" aria-hidden="true" />
              {t.loi25Note}
            </p>
          </div>

          {/* Step 2: Artwork */}
          <div className="space-y-2.5 border-t border-[#28313b] pt-4">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-[#c9a86a]">
              {t.step2}
            </h3>
            <label htmlFor={`${uid}-art-select`} className="block text-xs text-[#9a958b]">
              {lang === "fr" ? "Catalogue Oeuvralis" : "Oeuvralis Catalogue"}
            </label>
            <select
              id={`${uid}-art-select`}
              value={selectedArtwork.id}
              onChange={(e) => {
                const found = artworks.find((a) => a.id === e.target.value);
                if (found) onSelectArtwork(found);
              }}
              className="min-h-[44px] w-full rounded-lg border border-[#28313b] bg-[#1c232b] px-3 py-2 text-sm text-[#f4f1ea]"
            >
              {artworks.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.artiste} — {a.titre}
                </option>
              ))}
            </select>

            <label
              htmlFor={`${uid}-custom-art`}
              className="block pt-1 text-xs text-[#9a958b]"
            >
              {t.uploadArt}
            </label>
            <input
              id={`${uid}-custom-art`}
              type="file"
              accept="image/*"
              onChange={handleArtFileChange}
              className="w-full rounded-lg border border-[#28313b] bg-[#1c232b] p-2 text-xs text-[#9a958b] file:mr-3 file:rounded-md file:border-0 file:bg-[#c9a86a]/20 file:px-2.5 file:py-1 file:text-xs file:font-medium file:text-[#e0c794]"
            />
          </div>

          {/* Step 3: 3D Adjustments */}
          <div className="space-y-3 border-t border-[#28313b] pt-4">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-[#c9a86a]">
              {t.step3}
            </h3>

            <div>
              <label htmlFor={`${uid}-scale`} className="flex justify-between text-xs text-[#9a958b]">
                <span>{t.scale}</span>
                <span className="font-mono text-[#f4f1ea]">{scale}%</span>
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
              <label htmlFor={`${uid}-roty`} className="flex justify-between text-xs text-[#9a958b]">
                <span>{t.rotY}</span>
                <span className="font-mono text-[#f4f1ea]">{rotY}°</span>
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
              <label htmlFor={`${uid}-rotx`} className="flex justify-between text-xs text-[#9a958b]">
                <span>{t.rotX}</span>
                <span className="font-mono text-[#f4f1ea]">{rotX}°</span>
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
              <label htmlFor={`${uid}-rotz`} className="flex justify-between text-xs text-[#9a958b]">
                <span>{t.rotZ}</span>
                <span className="font-mono text-[#f4f1ea]">{rotZ}°</span>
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
              <legend className="mb-1.5 text-xs text-[#9a958b]">{t.frame}</legend>
              <div className="grid grid-cols-2 gap-2">
                {FRAME_KEYS.map((hex) => (
                  <label
                    key={hex}
                    className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-2 text-xs transition ${
                      frameColor === hex
                        ? "border-[#c9a86a] bg-[#232c36] text-[#f4f1ea]"
                        : "border-[#28313b] bg-[#1c232b] text-[#9a958b]"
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
                      className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/25"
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
          <div className="space-y-3 border-t border-[#28313b] pt-4">
            <h3 className="text-sm font-semibold uppercase tracking-wider text-[#c9a86a]">
              {t.step4}
            </h3>

            <div>
              <label htmlFor={`${uid}-wm`} className="flex justify-between text-xs text-[#9a958b]">
                <span>{t.watermarkOpacity}</span>
                <span className="font-mono text-[#f4f1ea]">{wmOpacity}%</span>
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

            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[#d6d0c4]">
              <input
                type="checkbox"
                checked={embedMetadata}
                onChange={(e) => setEmbedMetadata(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#c9a86a]"
              />
              <span>{t.exifToggle}</span>
            </label>

            <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[#d6d0c4]">
              <input
                type="checkbox"
                checked={purgeAfterRender}
                onChange={(e) => setPurgeAfterRender(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-[#c9a86a]"
              />
              <span>{t.purgeToggle}</span>
            </label>

            <button
              type="button"
              onClick={handleServerExport}
              disabled={exporting}
              className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-[#c9a86a] px-4 py-2.5 text-sm font-semibold text-[#0e1114] transition hover:bg-[#d8b87a] disabled:opacity-60"
            >
              <Download className="h-4 w-4" aria-hidden="true" />
              {exporting ? t.exporting : t.exportServerBtn}
            </button>

            <button
              type="button"
              onClick={handleReset}
              className="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-lg border border-[#28313b] bg-[#1c232b] px-4 py-2 text-xs font-medium text-[#d6d0c4] transition hover:border-[#3d4b5b]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              {t.resetBtn}
            </button>

            {statusMessage && (
              <p
                role="status"
                aria-live="polite"
                className="rounded-lg border border-[#c9a86a]/40 bg-[#1c232b] p-2.5 text-xs text-[#e0c794]"
              >
                {statusMessage}
              </p>
            )}
          </div>
        </aside>

        {/* 3D Interactive Stage */}
        <div className="flex flex-col gap-3 rounded-2xl border border-[#28313b] bg-[#151a20] p-4">
          <div
            ref={stageRef}
            onContextMenu={(e) => e.preventDefault()}
            className="relative aspect-[16/10] w-full select-none overflow-hidden rounded-xl bg-[#111519] touch-none"
            style={{ perspective: "1100px" }}
          >
            {/* Room background */}
            <img
              src={roomSrc}
              alt={lang === "fr" ? "Photo de la pièce" : "Room photo"}
              draggable={false}
              className="pointer-events-none absolute inset-0 h-full w-full object-cover"
            />

            {/* Draggable 3D artwork */}
            <div
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              role="application"
              aria-label={
                lang === "fr"
                  ? "Œuvre déplaçable sur le mur"
                  : "Draggable artwork on the wall"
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
                className="rounded-[2px] p-2.5 transition-shadow"
                style={{
                  backgroundColor: frameColor,
                  transform: `rotateY(${rotY}deg) rotateX(${rotX}deg) rotateZ(${rotZ}deg)`,
                  boxShadow: "12px 22px 34px rgba(0, 0, 0, 0.52)",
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
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-20 overflow-hidden"
            >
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

            {/* Corner badge */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute bottom-3.5 right-3.5 z-30 rounded-md bg-[#0f172a]/80 px-3 py-1.5 text-[11px] font-bold tracking-[0.14em] text-white/90"
            >
              OEUVRALIS • SIMULATION
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9a958b]">
            <span className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-[#c9a86a]" aria-hidden="true" />
              {t.dragHint}
            </span>
            <span>{t.protectedNotice}</span>
          </div>
        </div>
      </div>

      {/* Native <dialog> for Quebec Law 25 consent before room upload */}
      <dialog ref={consentDialogRef} aria-labelledby={`${uid}-consent-title`}>
        <div className="p-6 space-y-4">
          <div className="flex items-center gap-2.5 text-[#c9a86a]">
            <Lock className="h-5 w-5" aria-hidden="true" />
            <h1 id={`${uid}-consent-title`} className="text-2xl font-semibold text-[#f4f1ea]">
              {t.consentModalTitle}
            </h1>
          </div>
          <p className="text-sm leading-relaxed text-[#d6d0c4]">{t.consentModalBody}</p>
          <div className="flex flex-wrap justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => consentDialogRef.current?.close()}
              className="min-h-[44px] rounded-lg border border-[#28313b] bg-[#1c232b] px-4 py-2 text-sm font-medium text-[#d6d0c4] hover:border-[#3d4b5b]"
            >
              {t.consentCancel}
            </button>
            <button
              type="button"
              autoFocus
              onClick={handleConsentConfirm}
              className="min-h-[44px] rounded-lg bg-[#c9a86a] px-4 py-2 text-sm font-semibold text-[#0e1114] hover:bg-[#d8b87a]"
            >
              {t.consentConfirm}
            </button>
          </div>
        </div>
      </dialog>
    </section>
  );
}
