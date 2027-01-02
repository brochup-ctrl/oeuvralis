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

interface RecordedOffer {
  reference: string;
  offerCad: number;
  emailSent: boolean;
}

export default function EscrowDialog({ lang, artwork, onClose }: EscrowDialogProps) {
  const t = dictionary[lang].escrow;
  const isFr = lang === "fr";
  const uid = useId();
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const [offerCad, setOfferCad] = useState("");
  const [buyerName, setBuyerName] = useState("");
  const [buyerEmail, setBuyerEmail] = useState("");
  const [buyerPhone, setBuyerPhone] = useState("");
  const [city, setCity] = useState("");
  const [message, setMessage] = useState("");
  const [transferConsent, setTransferConsent] = useState(false);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [recorded, setRecorded] = useState<RecordedOffer | null>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (artwork) {
      setRecorded(null);
      setError("");
      setOfferCad(String(artwork.prix_cad));
      setTransferConsent(false);
      const u = auth.currentUser;
      if (u?.displayName && !buyerName) setBuyerName(u.displayName);
      if (u?.email && !buyerEmail) setBuyerEmail(u.email);
      if (!dialog.open) dialog.showModal();
    } else if (dialog.open) {
      dialog.close();
    }
  }, [artwork]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!artwork) return;
    if (!transferConsent) {
      setError(
        isFr
          ? "Veuillez autoriser le transfert de vos coordonnées au vendeur pour continuer."
          : "Please authorize forwarding your contact details to the seller to continue."
      );
      return;
    }

    const parsedOffer = Math.max(1, Math.min(10000000, Number(offerCad) || artwork.prix_cad));
    setLoading(true);
    setError("");

    try {
      // Optional Firestore persistence in private /buyerOffers when signed in
      let offerDocId = "";
      const currentUser = auth.currentUser;
      if (currentUser) {
        try {
          const docRef = await addDoc(collection(db, "buyerOffers"), {
            buyerUid: currentUser.uid,
            artworkId: artwork.id,
            artworkTitle: artwork.titre.slice(0, 160),
            artist: artwork.artiste.slice(0, 120),
            askingPriceCad: artwork.prix_cad,
            offerCad: parsedOffer,
            buyerName: buyerName.trim().slice(0, 120),
            buyerEmail: buyerEmail.trim().slice(0, 160),
            buyerPhone: buyerPhone.trim().slice(0, 40),
            shippingCity: (city.trim() || "Québec, QC").slice(0, 120),
            message: message.trim().slice(0, 500),
            transferConsent: true,
            status: "new",
            createdAt: new Date().toISOString(),
          });
          offerDocId = docRef.id;
        } catch {
          // Do not block guest/signed-in buyer offer if Firestore logging is skipped
        }
      }

      // Send immediate offer notification to Oeuvralis administrator for seller introduction
      const res = await fetch("/api/notify-acquisition", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId: offerDocId,
          artworkId: artwork.id,
          artworkTitle: artwork.titre,
          artist: artwork.artiste,
          dimensions: artwork.dimensions_cm,
          amountCad: artwork.prix_cad,
          offerCad: parsedOffer,
          buyerName: buyerName.trim(),
          buyerEmail: buyerEmail.trim(),
          buyerPhone: buyerPhone.trim(),
          shippingCity: city.trim() || "Québec, QC",
          message: message.trim(),
          transferConsent: true,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(
          data.detail ||
            (isFr
              ? "Impossible de transmettre votre offre d'achat."
              : "Unable to send your purchase offer.")
        );
      }

      setRecorded({
        reference: offerDocId || `OFF-${Date.now().toString(36).toUpperCase()}`,
        offerCad: parsedOffer,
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
                {isFr ? "Mise en relation directe · Oeuvralis Québec" : "Direct Buyer–Seller Bridge · Oeuvralis"}
              </span>
              <h1 id={`${uid}-title`} className="mt-1 text-2xl font-semibold text-[var(--ink)]">
                {isFr ? "Faire une offre d'achat" : "Make a Purchase Offer"}
              </h1>
              <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                {isFr
                  ? "Oeuvralis fait le pont entre vous et le vendeur. Avec votre autorisation, vos coordonnées sont transmises par courriel au vendeur afin qu'il communique directement avec vous pour finaliser la transaction."
                  : "Oeuvralis connects buyers and sellers directly. With your authorization, your contact details are emailed to the seller so they can contact you to finalize the transaction."}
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
              <div className="text-right">
                <p className="text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
                  {isFr ? "Prix affiché" : "Asking Price"}
                </p>
                <p className="tabular-nums text-lg font-semibold text-[var(--ink)]">
                  {formatCAD(artwork.prix_cad, lang)}
                </p>
              </div>
            </div>
          </div>

          {!recorded ? (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor={`${uid}-offer`}
                  className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-secondary)]"
                >
                  {isFr ? "Montant de votre offre ($ CA) *" : "Your Offer Amount (CAD) *"}
                </label>
                <input
                  id={`${uid}-offer`}
                  name="offer_cad"
                  type="number"
                  required
                  min={1}
                  max={10000000}
                  value={offerCad}
                  onChange={(e) => setOfferCad(e.target.value)}
                  className="tabular-nums min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm font-semibold text-[var(--ink)]"
                />
              </div>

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
                    {isFr ? "Téléphone (recommandé)" : "Phone (recommended)"}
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
                  {isFr ? "Message au vendeur (optionnel)" : "Message to the seller (optional)"}
                </label>
                <textarea
                  id={`${uid}-msg`}
                  rows={2}
                  maxLength={500}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder={
                    isFr
                      ? "Ex. Disponible pour voir l'œuvre cette semaine, paiement Interac ou comptant…"
                      : "E.g. Available to view this week, Interac or cash payment…"
                  }
                  className="w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] p-3 text-sm text-[var(--ink)]"
                />
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 border border-[var(--accent)]/40 bg-[var(--accent-soft)] p-3 text-xs text-[var(--ink)]">
                <input
                  type="checkbox"
                  required
                  checked={transferConsent}
                  onChange={(e) => setTransferConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
                />
                <span>
                  {isFr
                    ? "J'autorise Oeuvralis à transférer mes coordonnées (nom, courriel, téléphone, ville et offre) par courriel au vendeur de cette œuvre afin qu'il puisse communiquer directement avec moi pour finaliser la transaction (Loi 25, Québec)."
                    : "I authorize Oeuvralis to forward my contact details (name, email, phone, city, and offer) by email to the seller of this artwork so they can contact me directly to finalize the transaction (Quebec Law 25)."}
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
                  ? isFr ? "Transmission en cours…" : "Sending offer…"
                  : isFr ? "Autoriser le transfert & envoyer mon offre" : "Authorize Transfer & Send Offer"}
              </button>
            </form>
          ) : (
            <div className="space-y-4">
              <div className="border border-emerald-600/40 bg-emerald-600/10 p-4 text-xs text-emerald-800 dark:text-emerald-300 space-y-2">
                <p className="flex items-center gap-2 font-semibold">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {isFr
                    ? `Offre transmise avec autorisation de mise en relation (Réf. ${recorded.reference})`
                    : `Offer submitted with introduction consent (Ref. ${recorded.reference})`}
                </p>
                <p>
                  {isFr
                    ? `Merci ${buyerName} ! Votre offre de ${formatCAD(recorded.offerCad, lang)} pour « ${artwork.titre} » a été enregistrée. Vos coordonnées vont être transmises au vendeur par courriel afin qu'il communique directement avec vous pour prendre les dispositions et finaliser la transaction.`
                    : `Thank you ${buyerName}! Your offer of ${formatCAD(recorded.offerCad, lang)} for "${artwork.titre}" has been recorded. Your contact details will be emailed to the seller so they can contact you directly to finalize the transaction.`}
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
