"use client";

import React, { useId, useState } from "react";
import { AlertTriangle, CheckCircle2, FilePlus2, ScanSearch, ShieldAlert, Sparkles } from "lucide-react";
import { dictionary, formatCAD } from "@/lib/i18n";
import { AnalysisResult, B2BInventoryItem, Lang } from "@/lib/types";

interface ArtworkAnalyzerProps {
  lang: Lang;
  onAddToB2B: (item: B2BInventoryItem) => void;
}

export default function ArtworkAnalyzer({ lang, onAddToB2B }: ArtworkAnalyzerProps) {
  const t = dictionary[lang].analyzer;
  const uid = useId();

  const [frontFile, setFrontFile] = useState<File | null>(null);
  const [frontPreview, setFrontPreview] = useState<string | null>(null);
  const [backFile, setBackFile] = useState<File | null>(null);
  const [artistHint, setArtistHint] = useState<string>("");

  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string>("");
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [sentToB2B, setSentToB2B] = useState<boolean>(false);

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

      const res = await fetch("/api/analyze-artwork", {
        method: "POST",
        body: form,
      });

      if (!res.ok) {
        const msg = await res.text();
        throw new Error(msg || "Analysis failed");
      }

      const data: AnalysisResult = await res.json();
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inconnue");
    } finally {
      setLoading(false);
    }
  };

  const handleSendToB2B = () => {
    if (!result) return;
    onAddToB2B({
      id: `lot-${Date.now()}`,
      reference: `LOT-${String(Math.floor(100 + Math.random() * 900))}`,
      artiste: result.artiste_detecte || "Artiste à confirmer",
      titre: result.titre || "Sans titre",
      medium: result.medium || "Technique mixte",
      dimensions: result.dimensions_estimees || "À mesurer",
      etat_physique: result.etat_physique || "Bon état apparent",
      indice_confiance: result.indice_confiance || 0,
      estimation_min_cad: result.fourchette_prix_cad?.min || 0,
      estimation_max_cad: result.fourchette_prix_cad?.max || 0,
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

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[400px_1fr]">
        {/* Upload Form */}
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
            <div className="flex h-full min-h-[340px] flex-col items-center justify-center text-center text-[var(--ink-muted)]">
              <Sparkles className="mb-3 h-9 w-9 text-[var(--accent)]/60" aria-hidden="true" />
              <p className="max-w-md text-sm leading-relaxed">
                {lang === "fr"
                  ? "Importez une photo de tableau (recto/verso) pour générer un rapport d'analyse préliminaire structuré — les métadonnées EXIF/GPS sont supprimées automatiquement."
                  : "Upload an artwork photo (front/verso) to generate a structured preliminary appraisal report — EXIF/GPS metadata is stripped automatically."}
              </p>
            </div>
          ) : (
            <div className="space-y-6" aria-live="polite">
              <div className="flex flex-wrap items-baseline justify-between gap-4 border-b border-[var(--border)] pb-5">
                <div>
                  <span className="gallery-eyebrow">
                    {result.mode === "live"
                      ? `Gemini Vision (${result.model || "gemini-helium"})`
                      : "Mode Démo"}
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
                  <dt className="text-[11px] uppercase tracking-[0.12em] text-[var(--ink-muted)]">{t.fields.priceRange}</dt>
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

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border)] pt-5">
                <p className="max-w-md text-[11px] text-[var(--ink-muted)]">{result.avertissement_legal}</p>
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
          )}
        </div>
      </div>
    </section>
  );
}
