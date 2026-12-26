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
    <section aria-labelledby={`${uid}-heading`} className="space-y-6">
      <div>
        <h2 id={`${uid}-heading`} className="text-3xl font-semibold tracking-tight text-[#f4f1ea]">
          {t.heading}
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-[#9a958b]">{t.subtitle}</p>
      </div>

      {/* Mandatory Legal Disclaimer Banner */}
      <div
        role="note"
        className="flex items-start gap-3 rounded-xl border border-[#c9a86a]/40 bg-[#1a1f26] p-4 text-xs leading-relaxed text-[#e0c794]"
      >
        <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-[#c9a86a]" aria-hidden="true" />
        <div>
          <p className="font-semibold uppercase tracking-wider text-[#f4f1ea]">{t.legalTitle}</p>
          <p className="mt-1 text-[#d6d0c4]">{t.legalDefault}</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[400px_1fr]">
        {/* Upload Form */}
        <form
          onSubmit={handleSubmit}
          aria-labelledby={`${uid}-heading`}
          className="space-y-4 rounded-2xl border border-[#28313b] bg-[#151a20] p-5"
        >
          <div className="space-y-1.5">
            <label htmlFor={`${uid}-front`} className="block text-sm font-medium text-[#f4f1ea]">
              {t.frontLabel} <span aria-hidden="true" className="text-[#c9a86a]">*</span>
            </label>
            <input
              id={`${uid}-front`}
              name="front_image"
              type="file"
              accept="image/*"
              required
              onChange={handleFrontChange}
              className="w-full rounded-lg border border-[#28313b] bg-[#1c232b] p-2.5 text-xs text-[#9a958b] file:mr-3 file:rounded-md file:border-0 file:bg-[#c9a86a] file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-[#0e1114]"
            />
            {frontPreview && (
              <div className="mt-2 overflow-hidden rounded-lg border border-[#28313b] bg-[#0e1114]">
                <img
                  src={frontPreview}
                  alt={lang === "fr" ? "Aperçu recto" : "Front preview"}
                  className="max-h-48 w-full object-contain"
                />
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label htmlFor={`${uid}-back`} className="block text-sm font-medium text-[#f4f1ea]">
              {t.backLabel}
            </label>
            <input
              id={`${uid}-back`}
              name="back_image"
              type="file"
              accept="image/*"
              onChange={(e) => setBackFile(e.target.files?.[0] || null)}
              className="w-full rounded-lg border border-[#28313b] bg-[#1c232b] p-2.5 text-xs text-[#9a958b] file:mr-3 file:rounded-md file:border-0 file:bg-[#28313b] file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-[#f4f1ea]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor={`${uid}-hint`} className="block text-sm font-medium text-[#f4f1ea]">
              {t.artistHintLabel}
            </label>
            <input
              id={`${uid}-hint`}
              name="artist_hint"
              type="text"
              value={artistHint}
              onChange={(e) => setArtistHint(e.target.value)}
              placeholder={t.artistHintPlaceholder}
              className="min-h-[44px] w-full rounded-lg border border-[#28313b] bg-[#1c232b] px-3 py-2 text-sm text-[#f4f1ea] placeholder:text-[#6e747d]"
            />
          </div>

          {error && (
            <p role="alert" className="rounded-lg border border-red-500/40 bg-red-950/30 p-3 text-xs text-red-200">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading}
            className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-lg bg-[#c9a86a] px-4 py-2.5 text-sm font-semibold text-[#0e1114] transition hover:bg-[#d8b87a] disabled:opacity-60"
          >
            <ScanSearch className="h-4 w-4" aria-hidden="true" />
            {loading ? t.analyzing : t.analyzeBtn}
          </button>
        </form>

        {/* Structured Result Panel */}
        <div className="rounded-2xl border border-[#28313b] bg-[#151a20] p-6">
          {!result ? (
            <div className="flex h-full min-h-[320px] flex-col items-center justify-center text-center text-[#9a958b]">
              <Sparkles className="mb-3 h-10 w-10 text-[#c9a86a]/60" aria-hidden="true" />
              <p className="max-w-md text-sm">
                {lang === "fr"
                  ? "Importez une photo de tableau pour obtenir un rapport JSON structuré (OCR des signatures, médium, état physique, indice de confiance et estimation en $ CA)."
                  : "Upload an artwork photo to receive a structured JSON report (signature OCR, medium, physical condition, confidence index, and CAD estimate)."}
              </p>
            </div>
          ) : (
            <div className="space-y-5" aria-live="polite">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#28313b] pb-4">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-widest text-[#c9a86a]">
                    {result.mode === "live"
                      ? `Gemini Vision (${result.model || "gemini-helium"})`
                      : "Mode Démo"}
                  </span>
                  <h3 className="mt-0.5 text-2xl font-semibold text-[#f4f1ea]">
                    {result.artiste_detecte} — {result.titre}
                  </h3>
                </div>

                <div className="text-right">
                  <span className="block text-xs text-[#9a958b]">{t.fields.confidence}</span>
                  <span className="text-2xl font-bold text-[#c9a86a]">
                    {result.indice_confiance}%
                  </span>
                </div>
              </div>

              {/* Human appraisal flag */}
              <div
                className={`flex items-center gap-2.5 rounded-xl border px-4 py-3 text-xs font-medium ${
                  result.validation_humaine_requise
                    ? "border-amber-500/50 bg-amber-950/30 text-amber-200"
                    : "border-emerald-500/40 bg-emerald-950/25 text-emerald-200"
                }`}
              >
                {result.validation_humaine_requise ? (
                  <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span>
                  {result.validation_humaine_requise ? t.humanRequired : t.humanOptional}
                </span>
              </div>

              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-[#28313b] bg-[#1c232b] p-3.5">
                  <dt className="text-xs text-[#9a958b]">{t.fields.medium}</dt>
                  <dd className="mt-1 text-sm font-medium text-[#f4f1ea]">{result.medium}</dd>
                </div>
                <div className="rounded-xl border border-[#28313b] bg-[#1c232b] p-3.5">
                  <dt className="text-xs text-[#9a958b]">{t.fields.dimensions}</dt>
                  <dd className="mt-1 text-sm font-medium text-[#f4f1ea]">
                    {result.dimensions_estimees}
                  </dd>
                </div>
                <div className="rounded-xl border border-[#28313b] bg-[#1c232b] p-3.5">
                  <dt className="text-xs text-[#9a958b]">{t.fields.priceRange}</dt>
                  <dd className="mt-1 text-base font-semibold text-[#e0c794]">
                    {formatCAD(result.fourchette_prix_cad.min, lang)} –{" "}
                    {formatCAD(result.fourchette_prix_cad.max, lang)}
                  </dd>
                </div>
                <div className="rounded-xl border border-[#28313b] bg-[#1c232b] p-3.5">
                  <dt className="text-xs text-[#9a958b]">{t.fields.condition}</dt>
                  <dd className="mt-1 text-sm text-[#f4f1ea]">{result.etat_physique}</dd>
                </div>
              </dl>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-xl border border-[#28313b] bg-[#1c232b] p-3.5">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#c9a86a]">
                    {t.fields.ocr}
                  </h4>
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-[#d6d0c4]">
                    {result.ocr_annotations.length > 0 ? (
                      result.ocr_annotations.map((note, idx) => <li key={idx}>{note}</li>)
                    ) : (
                      <li>{lang === "fr" ? "Aucune inscription lisible." : "No readable text detected."}</li>
                    )}
                  </ul>
                </div>
                <div className="rounded-xl border border-[#28313b] bg-[#1c232b] p-3.5">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-[#c9a86a]">
                    {t.fields.anomalies}
                  </h4>
                  <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-[#d6d0c4]">
                    {result.anomalies_visibles.length > 0 ? (
                      result.anomalies_visibles.map((anom, idx) => <li key={idx}>{anom}</li>)
                    ) : (
                      <li>
                        {lang === "fr"
                          ? "Aucune anomalie majeure détectée."
                          : "No major anomalies detected."}
                      </li>
                    )}
                  </ul>
                </div>
              </div>

              {result.notes_evaluation && (
                <p className="text-xs leading-relaxed text-[#9a958b]">
                  <strong className="text-[#d6d0c4]">{t.fields.notes} :</strong>{" "}
                  {result.notes_evaluation}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#28313b] pt-4">
                <p className="max-w-md text-[11px] text-[#9a958b]">{result.avertissement_legal}</p>
                <button
                  type="button"
                  onClick={handleSendToB2B}
                  disabled={sentToB2B}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-[#c9a86a] bg-[#c9a86a]/15 px-4 py-2 text-xs font-semibold text-[#e0c794] transition hover:bg-[#c9a86a]/25 disabled:opacity-60"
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
