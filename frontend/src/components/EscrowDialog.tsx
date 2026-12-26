"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, Lock, ShieldCheck, X } from "lucide-react";
import { dictionary, formatCAD } from "@/lib/i18n";
import { Artwork, EscrowIntent, Lang } from "@/lib/types";

interface EscrowDialogProps {
  lang: Lang;
  artwork: Artwork | null;
  onClose: () => void;
}

export default function EscrowDialog({ lang, artwork, onClose }: EscrowDialogProps) {
  const t = dictionary[lang].escrow;
  const uid = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const [buyerName, setBuyerName] = useState("");
  const [buyerEmail, setBuyerEmail] = useState("");
  const [city, setCity] = useState("Montréal, QC");
  const [loi25Consent, setLoi25Consent] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [intent, setIntent] = useState<EscrowIntent | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (artwork) {
      setIntent(null);
      setError("");
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [artwork]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!artwork) return;
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/escrow/create-intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          artwork_id: artwork.id,
          buyer_name: buyerName.trim(),
          buyer_email: buyerEmail.trim(),
          shipping_city: city.trim(),
          loi25_consent: loi25Consent,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({ detail: "Erreur Stripe Connect" }));
        throw new Error(err.detail || "Erreur Stripe Connect");
      }
      const data: EscrowIntent = await res.json();
      setIntent(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inconnue");
    } finally {
      setLoading(false);
    }
  };

  const handleAdvanceStage = async () => {
    if (!intent) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/escrow/${intent.intent_id}/advance`, {
        method: "POST",
      });
      if (res.ok) {
        setIntent(await res.json());
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={`${uid}-title`}
      onClose={onClose}
    >
      {artwork && (
        <div className="p-6 space-y-5">
          <div className="flex items-start justify-between gap-4 border-b border-[#28313b] pb-4">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-[#c9a86a]">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Stripe Connect • Sandbox
              </span>
              <h1 id={`${uid}-title`} className="mt-1 text-2xl font-semibold text-[#f4f1ea]">
                {t.title}
              </h1>
              <p className="mt-1 text-xs text-[#9a958b]">{t.subtitle}</p>
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label={t.closeBtn}
              className="rounded-lg border border-[#28313b] p-2 text-[#9a958b] hover:border-[#c9a86a] hover:text-[#f4f1ea]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Selected Artwork Summary */}
          <div className="rounded-xl border border-[#28313b] bg-[#1c232b] p-4 text-sm">
            <div className="flex items-baseline justify-between gap-4">
              <div>
                <p className="font-semibold text-[#f4f1ea]">{artwork.titre}</p>
                <p className="text-xs text-[#9a958b]">
                  {artwork.artiste} • {artwork.dimensions_cm}
                </p>
              </div>
              <p className="text-lg font-semibold text-[#e0c794]">
                {formatCAD(artwork.prix_cad, lang)}
              </p>
            </div>
            <div className="mt-3 flex justify-between border-t border-[#28313b] pt-2.5 text-xs text-[#9a958b]">
              <span>{t.summaryFee}</span>
              <span>{formatCAD(Math.round(artwork.prix_cad * 0.1), lang)}</span>
            </div>
          </div>

          {!intent ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor={`${uid}-name`} className="block text-xs font-medium text-[#d6d0c4]">
                  {t.buyerName} *
                </label>
                <input
                  id={`${uid}-name`}
                  name="buyer_name"
                  type="text"
                  required
                  autoComplete="name"
                  autoFocus
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  className="min-h-[44px] w-full rounded-lg border border-[#28313b] bg-[#1c232b] px-3 text-sm text-[#f4f1ea]"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label htmlFor={`${uid}-email`} className="block text-xs font-medium text-[#d6d0c4]">
                    {t.buyerEmail} *
                  </label>
                  <input
                    id={`${uid}-email`}
                    name="buyer_email"
                    type="email"
                    required
                    autoComplete="email"
                    value={buyerEmail}
                    onChange={(e) => setBuyerEmail(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-[#28313b] bg-[#1c232b] px-3 text-sm text-[#f4f1ea]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label htmlFor={`${uid}-city`} className="block text-xs font-medium text-[#d6d0c4]">
                    {t.city}
                  </label>
                  <input
                    id={`${uid}-city`}
                    name="shipping_city"
                    type="text"
                    autoComplete="address-level2"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="min-h-[44px] w-full rounded-lg border border-[#28313b] bg-[#1c232b] px-3 text-sm text-[#f4f1ea]"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 rounded-xl border border-[#28313b] bg-[#1a2028] p-3 text-xs text-[#d6d0c4]">
                <input
                  type="checkbox"
                  required
                  checked={loi25Consent}
                  onChange={(e) => setLoi25Consent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[#c9a86a]"
                />
                <span>{t.loi25Check}</span>
              </label>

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
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                {loading
                  ? t.processing
                  : `${t.submitBtn} — ${formatCAD(artwork.prix_cad, lang)}`}
              </button>
            </form>
          ) : (
            <div className="space-y-4" aria-live="polite">
              <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/20 p-4 text-xs text-emerald-200">
                <p className="font-mono text-[11px] uppercase tracking-wider text-emerald-300">
                  {intent.intent_id} • {intent.provider}
                </p>
                <p className="mt-1 text-sm font-medium text-[#f4f1ea]">
                  {t.summaryTotal} : {formatCAD(intent.amount_cad, lang)}
                </p>
              </div>

              <ol className="space-y-2.5">
                {t.stages.map((label, idx) => {
                  const done = idx <= intent.stage_index;
                  const current = idx === intent.stage_index;
                  return (
                    <li
                      key={idx}
                      aria-current={current ? "step" : undefined}
                      className={`flex items-center gap-3 rounded-lg border px-3.5 py-2.5 text-xs ${
                        done
                          ? "border-[#c9a86a]/60 bg-[#1c232b] text-[#f4f1ea]"
                          : "border-[#28313b] bg-[#141920] text-[#7c838d]"
                      }`}
                    >
                      <CheckCircle2
                        className={`h-4 w-4 shrink-0 ${done ? "text-[#c9a86a]" : "text-[#3a4450]"}`}
                        aria-hidden="true"
                      />
                      <span>{label}</span>
                    </li>
                  );
                })}
              </ol>

              <div className="flex flex-wrap justify-end gap-3 pt-2">
                {intent.stage_index < intent.stages.length - 1 ? (
                  <button
                    type="button"
                    onClick={handleAdvanceStage}
                    disabled={loading}
                    className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-[#c9a86a] px-4 py-2 text-xs font-semibold text-[#0e1114] hover:bg-[#d8b87a]"
                  >
                    {t.advanceBtn}
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                  </button>
                ) : (
                  <p className="w-full rounded-lg border border-emerald-500/40 bg-emerald-950/30 p-3 text-center text-xs font-medium text-emerald-200">
                    {t.completedMsg}
                  </p>
                )}
                <button
                  type="button"
                  onClick={() => dialogRef.current?.close()}
                  className="min-h-[44px] rounded-lg border border-[#28313b] bg-[#1c232b] px-4 py-2 text-xs font-medium text-[#d6d0c4]"
                >
                  {t.closeBtn}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}
