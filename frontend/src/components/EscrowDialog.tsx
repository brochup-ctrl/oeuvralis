"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { addDoc, collection } from "firebase/firestore";
import { CheckCircle2, ExternalLink, Lock, ShieldCheck, X } from "lucide-react";
import { dictionary, formatCAD } from "@/lib/i18n";
import {
  OperationType,
  auth,
  db,
  handleFirestoreError,
  signInWithGoogle,
} from "@/lib/firebase";
import { Artwork, Lang } from "@/lib/types";

interface EscrowDialogProps {
  lang: Lang;
  artwork: Artwork | null;
  onClose: () => void;
}

interface RecordedOrder {
  orderId: string;
  stripeIntentId?: string;
  stripeNotice?: string;
  amountCad: number;
}

export default function EscrowDialog({ lang, artwork, onClose }: EscrowDialogProps) {
  const t = dictionary[lang].escrow;
  const uid = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const [buyerName, setBuyerName] = useState("");
  const [buyerEmail, setBuyerEmail] = useState("");
  const [city, setCity] = useState("");
  const [loi25Consent, setLoi25Consent] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [externalAuthUrl, setExternalAuthUrl] = useState<string | null>(null);
  const [recorded, setRecorded] = useState<RecordedOrder | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (artwork) {
      setRecorded(null);
      setError("");
      setExternalAuthUrl(null);
      const u = auth.currentUser;
      if (u?.displayName && !buyerName) setBuyerName(u.displayName);
      if (u?.email && !buyerEmail) setBuyerEmail(u.email);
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
    setExternalAuthUrl(null);

    try {
      // Deferred Google Sign-In on first save/order
      let currentUser = auth.currentUser;
      if (!currentUser) {
        const signInRes = await signInWithGoogle();
        if (signInRes.needsExternalBrowser && signInRes.standaloneUrl) {
          setExternalAuthUrl(signInRes.standaloneUrl);
          setError(
            lang === "fr"
              ? "La fenêtre de connexion Google a été bloquée. Ouvrez le portail dans un onglet dédié pour vous connecter."
              : "Google Sign-In popup was blocked. Open the portal in a browser tab to sign in."
          );
          return;
        }
        if (!signInRes.user) {
          setError(
            signInRes.error ||
              (lang === "fr"
                ? "Connexion Google requise pour enregistrer une acquisition en entiercement."
                : "Google Sign-In is required to record an escrow acquisition.")
          );
          return;
        }
        currentUser = signInRes.user;
      }

      // 1. Persist EscrowOrder in Cloud Firestore (owned by buyerUid)
      let orderId = "";
      try {
        const docRef = await addDoc(collection(db, "escrowOrders"), {
          buyerUid: currentUser.uid,
          artworkId: artwork.id,
          artworkTitle: artwork.titre,
          artist: artwork.artiste,
          buyerName: buyerName.trim(),
          buyerEmail: buyerEmail.trim(),
          shippingCity: city.trim() || "Québec, QC",
          amountCad: artwork.prix_cad,
          loi25Consent: true,
          status: "awaiting_payment",
          createdAt: new Date().toISOString(),
        });
        orderId = docRef.id;
      } catch (fsErr) {
        handleFirestoreError(fsErr, OperationType.CREATE, "escrowOrders");
      }

      // 2. Attempt live Stripe Connect PaymentIntent creation
      const res = await fetch("/api/escrow/create-intent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          artwork_id: artwork.id,
          artwork_title: artwork.titre,
          artist: artwork.artiste,
          amount_cad: artwork.prix_cad,
          buyer_name: buyerName.trim(),
          buyer_email: buyerEmail.trim(),
          shipping_city: city.trim() || "Québec, QC",
          loi25_consent: loi25Consent,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (res.ok && data.intent_id) {
        setRecorded({
          orderId,
          stripeIntentId: data.intent_id,
          amountCad: artwork.prix_cad,
        });
      } else if (res.status === 503 && data.code === "STRIPE_NOT_CONFIGURED") {
        setRecorded({
          orderId,
          stripeNotice: data.detail,
          amountCad: artwork.prix_cad,
        });
      } else {
        throw new Error(data.detail || "Erreur lors de l'initialisation Stripe Connect");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Erreur inconnue");
    } finally {
      setLoading(false);
    }
  };

  return (
    <dialog ref={dialogRef} aria-labelledby={`${uid}-title`} onClose={onClose}>
      {artwork && (
        <div className="p-6 sm:p-8 space-y-5">
          <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] pb-4">
            <div>
              <span className="gallery-eyebrow inline-flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                Stripe Connect · Canada
              </span>
              <h1 id={`${uid}-title`} className="mt-1 text-2xl font-semibold text-[var(--ink)]">
                {t.title}
              </h1>
              <p className="mt-1 text-xs text-[var(--ink-secondary)]">{t.subtitle}</p>
            </div>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label={t.closeBtn}
              className="border border-[var(--border)] p-2 text-[var(--ink-muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="border border-[var(--border)] bg-[var(--surface-elevated)] p-4 text-sm">
            <div className="flex items-baseline justify-between gap-4">
              <div>
                <p className="font-serif-display text-lg italic text-[var(--ink)]">{artwork.titre}</p>
                <p className="text-xs text-[var(--ink-muted)]">
                  {artwork.artiste} · {artwork.dimensions_cm}
                </p>
              </div>
              <p className="tabular-nums text-lg font-semibold text-[var(--ink)]">
                {formatCAD(artwork.prix_cad, lang)}
              </p>
            </div>
            <div className="mt-3 flex justify-between border-t border-[var(--border)] pt-2.5 text-xs text-[var(--ink-muted)]">
              <span>{t.summaryFee}</span>
              <span className="tabular-nums">{formatCAD(Math.round(artwork.prix_cad * 0.1), lang)}</span>
            </div>
          </div>

          {!recorded ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor={`${uid}-name`}
                  className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-secondary)]"
                >
                  {t.buyerName} *
                </label>
                <input
                  id={`${uid}-name`}
                  name="buyer_name"
                  type="text"
                  required
                  maxLength={120}
                  autoComplete="name"
                  autoFocus
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
                />
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor={`${uid}-email`}
                    className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-secondary)]"
                  >
                    {t.buyerEmail} *
                  </label>
                  <input
                    id={`${uid}-email`}
                    name="buyer_email"
                    type="email"
                    required
                    maxLength={160}
                    autoComplete="email"
                    value={buyerEmail}
                    onChange={(e) => setBuyerEmail(e.target.value)}
                    className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
                  />
                </div>
                <div className="space-y-1.5">
                  <label
                    htmlFor={`${uid}-city`}
                    className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-secondary)]"
                  >
                    {t.city}
                  </label>
                  <input
                    id={`${uid}-city`}
                    name="shipping_city"
                    type="text"
                    maxLength={120}
                    placeholder="Montréal, QC"
                    autoComplete="address-level2"
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 border border-[var(--border)] bg-[var(--surface-elevated)] p-3 text-xs text-[var(--ink-secondary)]">
                <input
                  type="checkbox"
                  required
                  checked={loi25Consent}
                  onChange={(e) => setLoi25Consent(e.target.checked)}
                  className="mt-0.5 h-4 w-4"
                />
                <span>{t.loi25Check}</span>
              </label>

              {error && (
                <div role="alert" className="space-y-2 border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-600">
                  <p>{error}</p>
                  {externalAuthUrl && (
                    <a
                      href={externalAuthUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 font-semibold underline"
                    >
                      <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                      {lang === "fr" ? "Ouvrir dans le navigateur pour se connecter" : "Open in Browser to Sign In"}
                    </a>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 bg-[var(--ink)] px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--bg)] transition hover:bg-[var(--accent)] hover:text-white disabled:opacity-60"
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                {loading ? t.processing : `${t.submitBtn} — ${formatCAD(artwork.prix_cad, lang)}`}
              </button>
            </form>
          ) : (
            <div className="space-y-4" aria-live="polite">
              <div className="border border-emerald-600/40 bg-emerald-600/10 p-4 text-xs space-y-1">
                <p className="font-mono text-[11px] uppercase tracking-wider text-emerald-700">
                  Firestore Order #{recorded.orderId}
                  {recorded.stripeIntentId ? ` · Stripe ${recorded.stripeIntentId}` : ""}
                </p>
                <p className="tabular-nums text-sm font-semibold text-[var(--ink)]">
                  {t.summaryTotal} : {formatCAD(recorded.amountCad, lang)}
                </p>
                <p className="text-[var(--ink-secondary)]">{t.completedMsg}</p>
              </div>

              {recorded.stripeNotice && (
                <p className="border-l-2 border-[var(--accent)] bg-[var(--surface-elevated)] p-3 text-xs text-[var(--ink-secondary)]">
                  {recorded.stripeNotice}
                </p>
              )}

              <ol className="space-y-2">
                {t.stages.map((label, idx) => (
                  <li
                    key={idx}
                    aria-current={idx === 0 ? "step" : undefined}
                    className={`flex items-center gap-3 border px-3.5 py-2.5 text-xs ${
                      idx === 0
                        ? "border-[var(--accent)] bg-[var(--surface-elevated)] font-medium text-[var(--ink)]"
                        : "border-[var(--border)] bg-transparent text-[var(--ink-muted)]"
                    }`}
                  >
                    <CheckCircle2
                      className={`h-4 w-4 shrink-0 ${idx === 0 ? "text-[var(--accent)]" : "text-[var(--border-strong)]"}`}
                      aria-hidden="true"
                    />
                    <span>{label}</span>
                  </li>
                ))}
              </ol>

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => dialogRef.current?.close()}
                  className="min-h-[44px] bg-[var(--ink)] px-5 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--bg)]"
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
