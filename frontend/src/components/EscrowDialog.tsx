"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { addDoc, collection } from "firebase/firestore";
import { CheckCircle2, Mail, ShieldCheck, X } from "lucide-react";
import { dictionary, formatCAD } from "@/lib/i18n";
import { auth, db } from "@/lib/firebase";
import { Artwork, Lang } from "@/lib/types";

interface EscrowDialogProps {
  lang: Lang;
  artwork: Artwork | null;
  onClose: () => void;
}

interface RecordedInquiry {
  reference: string;
  amountCad: number;
  emailSent: boolean;
}

export default function EscrowDialog({ lang, artwork, onClose }: EscrowDialogProps) {
  const t = dictionary[lang].escrow;
  const isFr = lang === "fr";
  const uid = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const [buyerName, setBuyerName] = useState("");
  const [buyerEmail, setBuyerEmail] = useState("");
  const [buyerPhone, setBuyerPhone] = useState("");
  const [city, setCity] = useState("");
  const [message, setMessage] = useState("");
  const [loi25Consent, setLoi25Consent] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [recorded, setRecorded] = useState<RecordedInquiry | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (artwork) {
      setRecorded(null);
      setError("");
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

    try {
      // Optional Firestore persistence when buyer is signed in (zero friction for guest buyers)
      let orderId = "";
      const currentUser = auth.currentUser;
      if (currentUser) {
        try {
          const docRef = await addDoc(collection(db, "escrowOrders"), {
            buyerUid: currentUser.uid,
            artworkId: artwork.id,
            artworkTitle: artwork.titre.slice(0, 160),
            artist: artwork.artiste.slice(0, 120),
            buyerName: buyerName.trim().slice(0, 120),
            buyerEmail: buyerEmail.trim().slice(0, 160),
            shippingCity: (city.trim() || "Québec, QC").slice(0, 120),
            amountCad: artwork.prix_cad,
            loi25Consent: true,
            status: "awaiting_payment",
            createdAt: new Date().toISOString(),
          });
          orderId = docRef.id;
        } catch {
          // Do not block guest/signed-in inquiry if Firestore logging is skipped
        }
      }

      // Send immediate Acquisition Inquiry notification to Oeuvralis administrator
      const res = await fetch("/api/notify-acquisition", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId,
          artworkId: artwork.id,
          artworkTitle: artwork.titre,
          artist: artwork.artiste,
          dimensions: artwork.dimensions_cm,
          amountCad: artwork.prix_cad,
          buyerName: buyerName.trim(),
          buyerEmail: buyerEmail.trim(),
          buyerPhone: buyerPhone.trim(),
          shippingCity: city.trim() || "Québec, QC",
          message: message.trim(),
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.detail ||
            (isFr
              ? "Impossible de transmettre votre demande d'acquisition."
              : "Unable to send your acquisition inquiry.")
        );
      }

      setRecorded({
        reference: orderId || `ACQ-${Date.now().toString(36).toUpperCase()}`,
        amountCad: artwork.prix_cad,
        emailSent: Boolean(data.sent),
      });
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
                <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                {isFr ? "Réservation & Accompagnement · Québec" : "Private Acquisition · Quebec"}
              </span>
              <h1 id={`${uid}-title`} className="mt-1 text-2xl font-semibold text-[var(--ink)]">
                {isFr ? "Demande d'acquisition" : "Acquisition Inquiry"}
              </h1>
              <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                {isFr
                  ? "Réservez cette œuvre directement auprès d'Oeuvralis. Nous confirmons la disponibilité, le paiement (virement Interac ou bancaire) et la livraison assurée sous 24 h."
                  : "Reserve this work directly through Oeuvralis. We confirm availability, payment (Interac e-Transfer or wire), and insured delivery within 24h."}
              </p>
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
          </div>

          {!recorded ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor={`${uid}-phone`}
                    className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-secondary)]"
                  >
                    {isFr ? "Téléphone (optionnel)" : "Phone (optional)"}
                  </label>
                  <input
                    id={`${uid}-phone`}
                    name="buyer_phone"
                    type="tel"
                    maxLength={40}
                    placeholder="514-555-0199"
                    autoComplete="tel"
                    value={buyerPhone}
                    onChange={(e) => setBuyerPhone(e.target.value)}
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

              <div className="space-y-1.5">
                <label
                  htmlFor={`${uid}-msg`}
                  className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-secondary)]"
                >
                  {isFr ? "Questions ou précisions (optionnel)" : "Questions or notes (optional)"}
                </label>
                <textarea
                  id={`${uid}-msg`}
                  rows={2}
                  maxLength={500}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={
                    isFr
                      ? "Ex. Souhaite voir l'œuvre en personne, livraison à Québec, questions sur le cadre…"
                      : "E.g. In-person viewing request, delivery to Quebec City, framing questions…"
                  }
                  className="w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-3 text-sm text-[var(--ink)]"
                />
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 border border-[var(--border)] bg-[var(--surface-elevated)] p-3 text-xs text-[var(--ink-secondary)]">
                <input
                  type="checkbox"
                  required
                  checked={loi25Consent}
                  onChange={(e) => setLoi25Consent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
                />
                <span>
                  {isFr
                    ? "Je consens à ce que mes coordonnées soient utilisées uniquement pour traiter cette demande d'acquisition (Loi 25, Québec)."
                    : "I consent to my contact details being used solely to process this acquisition inquiry (Quebec Law 25)."}
                </span>
              </label>

              {error && (
                <div role="alert" className="border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-600">
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="flex min-h-[48px] w-full items-center justify-center gap-2 bg-[var(--ink)] px-5 py-3 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--bg)] transition hover:bg-[var(--accent)] hover:text-white disabled:opacity-60"
              >
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                {loading
                  ? isFr ? "Transmission en cours…" : "Sending inquiry…"
                  : isFr ? "Envoyer ma demande d'acquisition" : "Send Acquisition Inquiry"}
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="border border-emerald-600/40 bg-emerald-600/10 p-4 text-xs text-emerald-700 space-y-2">
                <p className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {isFr
                    ? `Demande d'acquisition enregistrée (Réf. ${recorded.reference})`
                    : `Acquisition inquiry received (Ref. ${recorded.reference})`}
                </p>
                <p>
                  {isFr
                    ? `Merci ${buyerName} ! Votre demande pour « ${artwork.titre} » (${formatCAD(recorded.amountCad, lang)}) a été transmise à l'équipe Oeuvralis. Nous vous contacterons par courriel sous 24 heures pour confirmer la réservation, le règlement (virement Interac ou bancaire) et la livraison.`
                    : `Thank you ${buyerName}! Your inquiry for "${artwork.titre}" (${formatCAD(recorded.amountCad, lang)}) has been sent to Oeuvralis. We will contact you within 24 hours to finalize reservation, payment, and insured delivery.`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => dialogRef.current?.close()}
                className="min-h-[44px] w-full border border-[var(--border-strong)] bg-transparent text-xs font-semibold uppercase tracking-[0.14em] text-[var(--ink)] transition hover:bg-[var(--ink)] hover:text-[var(--bg)]"
              >
                {t.closeBtn}
              </button>
            </div>
          )}
        </div>
      )}
    </dialog>
  );
}
