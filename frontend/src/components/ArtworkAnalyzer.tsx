"use client";

import React, { useId, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  FilePlus2,
  Frame,
  ScanSearch,
  ShieldAlert,
  Sparkles,
  Store,
} from "lucide-react";
import { dictionary, formatCAD } from "@/lib/i18n";
import { AnalysisResult, ArtworkSaleDraft, B2BInventoryItem, Lang } from "@/lib/types";

interface ArtworkAnalyzerProps {
  lang: Lang;
  onAddToB2B: (item: B2BInventoryItem) => void;
  onPrefillSale: (draft: ArtworkSaleDraft) => void;
}

interface FramePreset {
  id: string;
  labelFr: string;
  labelEn: string;
  minCad: number;
  maxCad: number;
}

const FRAME_COMPOSITIONS: FramePreset[] = [
  { id: "auto", labelFr: "Laisser l'IA identifier la composition", labelEn: "Let AI identify composition", minCad: 0, maxCad: 0 },
  { id: "gold_leaf_wood", labelFr: "Bois massif sculpté & dorure à la feuille d'or", labelEn: "Carved solid wood & gold leaf gilding", minCad: 450, maxCad: 1200 },
  { id: "walnut_hardwood", labelFr: "Bois franc massif (noyer, acajou, cerisier)", labelEn: "Solid hardwood (walnut, mahogany, cherry)", minCad: 220, maxCad: 550 },
  { id: "oak_gallery", labelFr: "Caisse américaine / chêne ou érable galerie", labelEn: "Gallery floater / oak or maple wood", minCad: 140, maxCad: 360 },
  { id: "antique_plaster", labelFr: "Cadre d'époque bois & stuc / plâtre moulé", labelEn: "Period wood & molded plaster/gesso frame", minCad: 300, maxCad: 850 },
  { id: "metal_aluminum", labelFr: "Métal brossé / aluminium d'encadrement", labelEn: "Brushed metal / gallery aluminum", minCad: 90, maxCad: 220 },
  { id: "resin_composite", labelFr: "Résine / MDF / moulure composite standard", labelEn: "Resin / MDF / standard composite molding", minCad: 40, maxCad: 120 },
  { id: "custom", labelFr: "Autre composition (préciser manuellement)", labelEn: "Other composition (specify manually)", minCad: 80, maxCad: 250 },
];

export default function ArtworkAnalyzer({ lang, onAddToB2B, onPrefillSale }: ArtworkAnalyzerProps) {
  const t = dictionary[lang].analyzer;
  const uid = useId();

  const [frontFile, setFrontFile] = useState<File | null>(null);
  const [frontPreview, setFrontPreview] = useState<string | null>(null);
  const [backFile, setBackFile] = useState<File | null>(null);
  const [artistHint, setArtistHint] = useState<string>("");

  // Frame evaluation & dimensions in inches (AI or Manual)
  const [artworkDimsIn, setArtworkDimsIn] = useState<string>("");
  const [frameOuterDimsIn, setFrameOuterDimsIn] = useState<string>("");
  const [isFramed, setIsFramed] = useState<"auto" | "yes" | "no">("auto");
  const [frameCompId, setFrameCompId] = useState<string>("auto");
  const [customCompText, setCustomCompText] = useState<string>("");
  const [frameCondition, setFrameCondition] = useState<"excellent" | "good" | "worn">("good");
  const [frameManualValue, setFrameManualValue] = useState<string>("");

  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>("");
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [overrideFrameVal, setOverrideFrameVal] = useState<string>("");
  const [sentToB2B, setSentToB2B] = useState<boolean>(false);

  const selectedPreset = useMemo(
    () => FRAME_COMPOSITIONS.find((f) => f.id === frameCompId) || FRAME_COMPOSITIONS[0],
    [frameCompId]
  );

  // Live indicative frame valuation when user picks a composition manually
  const liveFrameEstimate = useMemo(() => {
    if (isFramed === "no") return { min: 0, max: 0 };
    const manualNum = Number(frameManualValue);
    if (frameManualValue.trim() && !Number.isNaN(manualNum) && manualNum >= 0) {
      return { min: manualNum, max: manualNum };
    }
    if (selectedPreset.id === "auto") return null;
    const mult = frameCondition === "excellent" ? 1.15 : frameCondition === "worn" ? 0.7 : 1.0;
    return {
      min: Math.round(selectedPreset.minCad * mult),
      max: Math.round(selectedPreset.maxCad * mult),
    };
  }, [isFramed, frameManualValue, selectedPreset, frameCondition]);

  const resolvedCompositionLabel = useMemo(() => {
    if (frameCompId === "auto") return "";
    if (frameCompId === "custom") return customCompText.trim();
    return lang === "fr" ? selectedPreset.labelFr : selectedPreset.labelEn;
  }, [frameCompId, customCompText, selectedPreset, lang]);

  const handleFrontChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    setFrontFile(file);
    setFrontPreview(file ? URL.createObjectURL(file) : null);
    setError("");
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!frontFile) {
      setError(
        lang === "fr"
          ? "Veuillez sélectionner la photo du recto de l'œuvre."
          : "Please select the front photo of the artwork."
      );
      return;
    }

    setLoading(true);
    setError("");
    setSentToB2B(false);

    try {
      const form = new FormData();
      form.append("front_image", frontFile);
      if (backFile) form.append("back_image", backFile);
      form.append("artist_hint", artistHint);
      form.append("lang", lang);
      form.append("is_framed", isFramed);
      if (resolvedCompositionLabel) form.append("frame_composition", resolvedCompositionLabel);
      if (frameManualValue.trim()) form.append("frame_manual_value_cad", frameManualValue.trim());

      const res = await fetch("/api/analyze-artwork", {
        method: "POST",
        body: form,
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.detail || "Analyse indisponible");
      }

      setResult(data as AnalysisResult);
      setOverrideFrameVal(
        data.cadre?.valeur_estimee_cad?.max ? String(data.cadre.valeur_estimee_cad.max) : ""
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inconnue");
    } finally {
      setLoading(false);
    }
  };

  const effectiveFrameMin = useMemo(() => {
    if (overrideFrameVal.trim() && !Number.isNaN(Number(overrideFrameVal))) {
      return Math.max(0, Number(overrideFrameVal));
    }
    return result?.cadre?.present ? result.cadre.valeur_estimee_cad.min : 0;
  }, [overrideFrameVal, result]);

  const effectiveFrameMax = useMemo(() => {
    if (overrideFrameVal.trim() && !Number.isNaN(Number(overrideFrameVal))) {
      return Math.max(0, Number(overrideFrameVal));
    }
    return result?.cadre?.present ? result.cadre.valeur_estimee_cad.max : 0;
  }, [overrideFrameVal, result]);

  const handleSendToB2B = () => {
    if (!result) return;
    const frameNote =
      result.cadre?.present
        ? ` | ${lang === "fr" ? "Cadre" : "Frame"}: ${result.cadre.composition} (+${formatCAD(effectiveFrameMax, lang)})`
        : "";
    onAddToB2B({
      id: `lot-${Date.now()}`,
      reference: `LOT-${String(Math.floor(100 + Math.random() * 900))}`,
      artiste: result.artiste_detecte || "Artiste à confirmer",
      titre: result.titre || "Sans titre",
      medium: `${result.medium || "Technique mixte"}${frameNote}`,
      dimensions: result.dimensions_estimees || "À mesurer",
      etat_physique: result.etat_physique || "Bon état apparent",
      indice_confiance: result.indice_confiance || 0,
      estimation_min_cad: (result.fourchette_prix_cad?.min || 0) + effectiveFrameMin,
      estimation_max_cad: (result.fourchette_prix_cad?.max || 0) + effectiveFrameMax,
      validation_humaine_requise: result.validation_humaine_requise,
    });
    setSentToB2B(true);
  };

  return (
    <section aria-labelledby={`${uid}-heading`} className="space-y-8">
      <div className="border-b border-[var(--border)] pb-6">
        <p className="gallery-eyebrow">
          {lang === "fr" ? "Expertise assistée par Gemini Vision" : "Gemini Vision Assisted Appraisal"}
        </p>
        <h2 id={`${uid}-heading`} className="mt-1 text-3xl font-medium tracking-tight text-[var(--ink)] sm:text-4xl">
          {t.heading}
        </h2>
        <p className="mt-2 max-w-3xl text-sm text-[var(--ink-secondary)]">{t.subtitle}</p>
      </div>

      {/* Mandatory Legal Disclaimer Banner */}
      <div
        role="note"
        className="flex items-start gap-3 border-l-2 border-[var(--accent)] bg-[var(--surface)] px-5 py-4 text-xs leading-relaxed"
      >
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[var(--accent)]" aria-hidden="true" />
        <div>
          <p className="font-semibold uppercase tracking-[0.14em] text-[var(--ink)]">{t.legalTitle}</p>
          <p className="mt-1 text-[var(--ink-secondary)]">{t.legalDefault}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[420px_1fr]">
        {/* Upload & Frame Evaluation Form */}
        <form
          onSubmit={handleSubmit}
          aria-labelledby={`${uid}-heading`}
          className="space-y-5 border border-[var(--border)] bg-[var(--surface)] p-6"
        >
          <div className="space-y-1.5">
            <label htmlFor={`${uid}-front`} className="block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink)]">
              {t.frontLabel} <span aria-hidden="true" className="text-[var(--accent)]">*</span>
            </label>
            <input
              id={`${uid}-front`}
              name="front_image"
              type="file"
              accept="image/*"
              required
              onChange={handleFrontChange}
              className="w-full border border-[var(--border)] bg-[var(--surface-elevated)] p-2.5 text-xs text-[var(--ink-muted)] file:mr-3 file:border-0 file:bg-[var(--ink)] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[var(--bg)]"
            />
            {frontPreview && (
              <div className="mt-3 border border-[var(--border)] bg-[var(--surface-subtle)] p-2">
                <img
                  src={frontPreview}
                  alt={lang === "fr" ? "Aperçu recto" : "Front preview"}
                  className="max-h-48 w-full object-contain"
                />
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor={`${uid}-back`} className="block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink)]">
              {t.backLabel}
            </label>
            <input
              id={`${uid}-back`}
              name="back_image"
              type="file"
              accept="image/*"
              onChange={(e) => setBackFile(e.target.files?.[0] || null)}
              className="w-full border border-[var(--border)] bg-[var(--surface-elevated)] p-2.5 text-xs text-[var(--ink-muted)] file:mr-3 file:border-0 file:bg-[var(--surface-subtle)] file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-[var(--ink)]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor={`${uid}-hint`} className="block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink)]">
              {t.artistHintLabel}
            </label>
            <input
              id={`${uid}-hint`}
              name="artist_hint"
              type="text"
              value={artistHint}
              onChange={(e) => setArtistHint(e.target.value)}
              placeholder={t.artistHintPlaceholder}
              className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div className="space-y-1">
              <label htmlFor={`${uid}-art-dims`} className="block text-xs font-semibold uppercase tracking-[0.08em] text-[var(--ink)]">
                {lang === "fr" ? "Dim. œuvre (po)" : "Artwork dims (in)"}
              </label>
              <input
                id={`${uid}-art-dims`}
                type="text"
                value={artworkDimsIn}
                onChange={(e) => setArtworkDimsIn(e.target.value)}
                placeholder="24 × 18 po"
                className="min-h-[40px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-xs text-[var(--ink)]"
              />
            </div>
            <div className="space-y-1">
              <label htmlFor={`${uid}-outer-dims`} className="block text-xs font-semibold uppercase tracking-[0.08em] text-[var(--ink)]">
                {lang === "fr" ? "Hors tout cadre (po)" : "Framed overall (in)"}
              </label>
              <input
                id={`${uid}-outer-dims`}
                type="text"
                value={frameOuterDimsIn}
                onChange={(e) => setFrameOuterDimsIn(e.target.value)}
                placeholder="30 × 24 po"
                className="min-h-[40px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-xs text-[var(--ink)]"
              />
            </div>
          </div>

          {/* Frame Presence & Composition Valuation (AI or Manual) */}
          <fieldset className="space-y-3 border-t border-[var(--border)] pt-4">
            <legend className="gallery-eyebrow flex items-center gap-1.5">
              <Frame className="h-3.5 w-3.5" aria-hidden="true" />
              {lang === "fr" ? "Évaluation du cadre (IA ou manuel)" : "Frame Valuation (AI or Manual)"}
            </legend>

            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { v: "auto", fr: "Auto (IA)", en: "Auto (AI)" },
                  { v: "yes", fr: "Encadrée", en: "Framed" },
                  { v: "no", fr: "Sans cadre", en: "Unframed" },
                ] as const
              ).map((opt) => (
                <label
                  key={opt.v}
                  className={`flex min-h-[38px] cursor-pointer items-center justify-center border px-2 text-xs font-medium transition ${
                    isFramed === opt.v
                      ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]"
                      : "border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)]"
                  }`}
                >
                  <input
                    type="radio"
                    name={`${uid}-is-framed`}
                    value={opt.v}
                    checked={isFramed === opt.v}
                    onChange={() => setIsFramed(opt.v)}
                    className="sr-only"
                  />
                  <span>{lang === "fr" ? opt.fr : opt.en}</span>
                </label>
              ))}
            </div>

            {isFramed !== "no" && (
              <div className="space-y-3 pt-1">
                <div className="space-y-1">
                  <label htmlFor={`${uid}-frame-comp`} className="block text-xs text-[var(--ink-secondary)]">
                    {lang === "fr" ? "Composition du cadre" : "Frame composition"}
                  </label>
                  <select
                    id={`${uid}-frame-comp`}
                    value={frameCompId}
                    onChange={(e) => setFrameCompId(e.target.value)}
                    className="min-h-[42px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-xs text-[var(--ink)]"
                  >
                    {FRAME_COMPOSITIONS.map((preset) => (
                      <option key={preset.id} value={preset.id}>
                        {lang === "fr" ? preset.labelFr : preset.labelEn}
                      </option>
                    ))}
                  </select>
                </div>

                {frameCompId === "custom" && (
                  <input
                    type="text"
                    value={customCompText}
                    onChange={(e) => setCustomCompText(e.target.value)}
                    placeholder={
                      lang === "fr"
                        ? "Ex. : Noyer sculpté main, verre musée anti-UV"
                        : "E.g. Hand-carved walnut, UV museum glass"
                    }
                    className="min-h-[40px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-xs text-[var(--ink)]"
                  />
                )}

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <label htmlFor={`${uid}-frame-cond`} className="block text-xs text-[var(--ink-secondary)]">
                      {lang === "fr" ? "État du cadre" : "Frame condition"}
                    </label>
                    <select
                      id={`${uid}-frame-cond`}
                      value={frameCondition}
                      onChange={(e) => setFrameCondition(e.target.value as "excellent" | "good" | "worn")}
                      className="min-h-[40px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-xs text-[var(--ink)]"
                    >
                      <option value="excellent">{lang === "fr" ? "Excellent / neuf" : "Excellent / mint"}</option>
                      <option value="good">{lang === "fr" ? "Bon état d'usage" : "Good condition"}</option>
                      <option value="worn">{lang === "fr" ? "Usure / restaurer" : "Worn / needs repair"}</option>
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor={`${uid}-frame-val`} className="block text-xs text-[var(--ink-secondary)]">
                      {lang === "fr" ? "Valeur manuelle ($ CA)" : "Manual value (CAD)"}
                    </label>
                    <input
                      id={`${uid}-frame-val`}
                      type="text"
                      inputMode="numeric"
                      value={frameManualValue}
                      onChange={(e) => setFrameManualValue(e.target.value)}
                      placeholder={lang === "fr" ? "Auto / IA" : "Auto / AI"}
                      className="tabular-nums min-h-[40px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-xs text-[var(--ink)]"
                    />
                  </div>
                </div>

                {liveFrameEstimate && (
                  <div className="flex items-center justify-between border border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-xs">
                    <span className="text-[var(--ink-secondary)]">
                      {lang === "fr" ? "Estimation indicative du cadre :" : "Indicative frame estimate:"}
                    </span>
                    <span className="tabular-nums font-semibold text-[var(--accent)]">
                      {liveFrameEstimate.min === liveFrameEstimate.max
                        ? formatCAD(liveFrameEstimate.max, lang)
                        : `${formatCAD(liveFrameEstimate.min, lang)} – ${formatCAD(liveFrameEstimate.max, lang)}`}
                    </span>
                  </div>
                )}
              </div>
            )}
          </fieldset>

          {error && (
            <p role="alert" className="border border-red-500/50 bg-red-500/10 p-3 text-xs text-red-600">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 bg-[var(--ink)] px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--bg)] transition hover:bg-[var(--accent)] hover:text-white disabled:opacity-60"
          >
            <ScanSearch className="h-4 w-4" aria-hidden="true" />
            {loading ? t.analyzing : t.analyzeBtn}
          </button>
        </form>

        {/* Structured Result Panel */}
        <div className="border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-8">
          {!result ? (
            <div className="flex h-full min-h-[340px] flex-col items-center justify-center text-center text-[var(--ink-muted)] space-y-3">
              <Sparkles className="h-9 w-9 text-[var(--accent)]/60" aria-hidden="true" />
              <p className="max-w-md text-sm leading-relaxed">
                {lang === "fr"
                  ? "Importez le recto (et le verso si disponible) pour lancer l'analyse Gemini Vision : œuvre, signatures OCR, état physique et valeur distincte du cadre selon sa composition."
                  : "Upload the front (and optional verso) to run Gemini Vision analysis: artwork, signature OCR, physical condition, and separate frame valuation by composition."}
              </p>
            </div>
          ) : (
            <div className="space-y-6" aria-live="polite">
              <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-[var(--border)] pb-5">
                <div>
                  <span className="gallery-eyebrow">
                    Gemini Vision ({result.model || "gemini-helium"})
                  </span>
                  <h3 className="mt-1 font-serif-display text-3xl text-[var(--ink)]">
                    {result.artiste_detecte} — <span className="italic">{result.titre}</span>
                  </h3>
                </div>

                <div className="text-right">
                  <span className="block text-[10px] uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                    {t.fields.confidence}
                  </span>
                  <span className="tabular-nums text-3xl font-semibold text-[var(--accent)]">
                    {result.indice_confiance}%
                  </span>
                </div>
              </div>

              <div
                className={`flex items-center gap-2.5 border px-4 py-3 text-xs font-medium ${
                  result.validation_humaine_requise
                    ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--ink)]"
                    : "border-emerald-600/40 bg-emerald-600/10 text-[var(--ink)]"
                }`}
              >
                {result.validation_humaine_requise ? (
                  <AlertTriangle className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                )}
                <span>{result.validation_humaine_requise ? t.humanRequired : t.humanOptional}</span>
              </div>

              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="border border-[var(--border)] bg-[var(--surface-elevated)] p-4">
                  <dt className="text-[11px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">{t.fields.medium}</dt>
                  <dd className="mt-1 text-sm font-medium text-[var(--ink)]">{result.medium}</dd>
                </div>
                <div className="border border-[var(--border)] bg-[var(--surface-elevated)] p-4">
                  <dt className="text-[11px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">{t.fields.dimensions}</dt>
                  <dd className="mt-1 text-sm font-medium text-[var(--ink)]">{result.dimensions_estimees}</dd>
                </div>
                <div className="border border-[var(--border)] bg-[var(--surface-elevated)] p-4">
                  <dt className="text-[11px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">
                    {lang === "fr" ? "Œuvre seule ($ CA)" : "Artwork only (CAD)"}
                  </dt>
                  <dd className="tabular-nums mt-1 text-lg font-semibold text-[var(--accent)]">
                    {formatCAD(result.fourchette_prix_cad.min, lang)} –{" "}
                    {formatCAD(result.fourchette_prix_cad.max, lang)}
                  </dd>
                </div>
                <div className="border border-[var(--border)] bg-[var(--surface-elevated)] p-4">
                  <dt className="text-[11px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">{t.fields.condition}</dt>
                  <dd className="mt-1 text-sm text-[var(--ink)]">{result.etat_physique}</dd>
                </div>
              </dl>

              {/* Dedicated Frame Evaluation Breakdown */}
              {result.cadre && (
                <div className="border border-[var(--border-strong)] bg-[var(--surface-subtle)] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="gallery-eyebrow flex items-center gap-1.5">
                      <Frame className="h-3.5 w-3.5" aria-hidden="true" />
                      {lang === "fr" ? "Encadrement & valeur du cadre" : "Frame & Valuation"}
                    </h4>
                    <span className="text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--ink)]">
                      {result.cadre.present
                        ? lang === "fr" ? "Encadrée" : "Framed"
                        : lang === "fr" ? "Non encadrée" : "Unframed"}
                    </span>
                  </div>

                  {result.cadre.present && (
                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                      <div>
                        <span className="block text-[var(--ink-muted)]">
                          {lang === "fr" ? "Composition" : "Composition"}
                        </span>
                        <span className="font-medium text-[var(--ink)]">{result.cadre.composition}</span>
                      </div>
                      <div>
                        <span className="block text-[var(--ink-muted)]">
                          {lang === "fr" ? "État du cadre" : "Condition"}
                        </span>
                        <span className="font-medium text-[var(--ink)]">{result.cadre.etat_cadre}</span>
                      </div>
                      <div>
                        <label htmlFor={`${uid}-override-frame`} className="block text-[var(--ink-muted)]">
                          {lang === "fr" ? "Valeur cadre ($ CA, modifiable)" : "Frame value (CAD, editable)"}
                        </label>
                        <input
                          id={`${uid}-override-frame`}
                          type="text"
                          inputMode="numeric"
                          value={overrideFrameVal}
                          onChange={(e) => setOverrideFrameVal(e.target.value)}
                          className="tabular-nums mt-1 min-h-[34px] w-full border border-[var(--border-strong)] bg-[var(--surface)] px-2 text-xs font-semibold text-[var(--accent)]"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="border border-[var(--border)] bg-[var(--surface-elevated)] p-4">
                  <h4 className="gallery-eyebrow">{t.fields.ocr}</h4>
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-[var(--ink-secondary)]">
                    {result.ocr_annotations.length > 0 ? (
                      result.ocr_annotations.map((note, idx) => <li key={idx}>{note}</li>)
                    ) : (
                      <li>{lang === "fr" ? "Aucune inscription lisible." : "No readable text detected."}</li>
                    )}
                  </ul>
                </div>
                <div className="border border-[var(--border)] bg-[var(--surface-elevated)] p-4">
                  <h4 className="gallery-eyebrow">{t.fields.anomalies}</h4>
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-[var(--ink-secondary)]">
                    {result.anomalies_visibles.length > 0 ? (
                      result.anomalies_visibles.map((anom, idx) => <li key={idx}>{anom}</li>)
                    ) : (
                      <li>
                        {lang === "fr" ? "Aucune anomalie majeure détectée." : "No major anomalies detected."}
                      </li>
                    )}
                  </ul>
                </div>
              </div>

              {result.notes_evaluation && (
                <p className="text-xs leading-relaxed text-[var(--ink-muted)]">
                  <strong className="text-[var(--ink)]">{t.fields.notes} :</strong>{" "}
                  {result.notes_evaluation}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-5">
                <p className="max-w-sm text-[11px] text-[var(--ink-muted)]">{result.avertissement_legal}</p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const midArtwork = Math.round(
                        ((result.fourchette_prix_cad?.min || 0) + (result.fourchette_prix_cad?.max || 0)) / 2
                      );
                      const midFrame = Math.round((effectiveFrameMin + effectiveFrameMax) / 2);
                      onPrefillSale({
                        artiste: result.artiste_detecte || "",
                        titre: result.titre || "",
                        medium: result.medium || "",
                        dimensions: artworkDimsIn.trim() || result.dimensions_estimees || "",
                        dimensionsHorsTout: frameOuterDimsIn.trim(),
                        prixCad: Math.max(100, midArtwork + midFrame),
                        indiceConfiance: result.indice_confiance || 85,
                        frameIncluded: Boolean(result.cadre?.present),
                        frameComposition: result.cadre?.composition || "",
                        provenanceNotes: result.ocr_annotations?.join(" · ") || "",
                        photoFile: frontFile,
                        photoPreviewUrl: frontPreview,
                      });
                    }}
                    className="inline-flex min-h-[44px] items-center gap-2 bg-[var(--ink)] px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--bg)] transition hover:bg-[var(--accent)] hover:text-white"
                  >
                    <Store className="h-4 w-4" aria-hidden="true" />
                    {lang === "fr" ? "Pré-remplir & mettre en vente" : "Pre-fill & List for Sale"}
                  </button>
                  <button
                    type="button"
                    onClick={handleSendToB2B}
                    disabled={sentToB2B}
                    className="inline-flex min-h-[44px] items-center gap-2 border border-[var(--ink)] bg-transparent px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink)] transition hover:bg-[var(--ink)] hover:text-[var(--bg)] disabled:opacity-50"
                  >
                    <FilePlus2 className="h-4 w-4" aria-hidden="true" />
                    {sentToB2B ? t.addedToB2B : t.sendToB2B}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
