"use client";

import React, { useEffect, useState } from "react";
import {
  collection,
  doc,
  onSnapshot,
  setDoc,
  updateDoc,
} from "firebase/firestore";
import {
  Check,
  CheckCircle2,
  Mail,
  Phone,
  Send,
  UserCheck,
  Wallet,
} from "lucide-react";
import { formatCAD } from "@/lib/i18n";
import { OperationType, auth, db, handleFirestoreError } from "@/lib/firebase";
import { Artwork, BuyerOffer, Lang, SellerProfile } from "@/lib/types";

interface AdminSellerPanelProps {
  lang: Lang;
  selectedArtwork: Artwork | null;
  currentPriceCad: number;
}

export default function AdminSellerPanel({
  lang,
  selectedArtwork,
  currentPriceCad,
}: AdminSellerPanelProps) {
  const [sellerProfiles, setSellerProfiles] = useState<Record<string, SellerProfile>>({});
  const [buyerOffers, setBuyerOffers] = useState<BuyerOffer[]>([]);
  const [showAllOffers, setShowAllOffers] = useState<boolean>(true);

  // Editable Seller Sheet for selectedArtwork
  const [sName, setSName] = useState("");
  const [sEmail, setSEmail] = useState("");
  const [sPhone, setSPhone] = useState("");
  const [sCity, setSCity] = useState("Québec, QC");
  const [sNotes, setSNotes] = useState("");
  const [feePercent, setFeePercent] = useState<string>("10");
  const [feeStatus, setFeeStatus] = useState<"unpaid" | "invoiced" | "paid" | "waived">("unpaid");

  const [savingSeller, setSavingSeller] = useState(false);
  const [forwardingId, setForwardingId] = useState<string | null>(null);
  const [panelStatus, setPanelStatus] = useState("");
  const [panelError, setPanelError] = useState("");

  // Subscribe to all private sellerProfiles and buyerOffers (admin only)
  useEffect(() => {
    const unsubSellers = onSnapshot(
      collection(db, "sellerProfiles"),
      (snap) => {
        const map: Record<string, SellerProfile> = {};
        snap.docs.forEach((d) => {
          map[d.id] = { id: d.id, ...(d.data() as Omit<SellerProfile, "id">) };
        });
        setSellerProfiles(map);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, "sellerProfiles")
    );

    const unsubOffers = onSnapshot(
      collection(db, "buyerOffers"),
      (snap) => {
        const list = snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BuyerOffer, "id">) }));
        list.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
        setBuyerOffers(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, "buyerOffers")
    );

    return () => {
      unsubSellers();
      unsubOffers();
    };
  }, []);

  // Load selectedArtwork's seller sheet whenever selection or profiles change
  useEffect(() => {
    if (!selectedArtwork) return;
    const existing = sellerProfiles[selectedArtwork.id];
    if (existing) {
      setSName(existing.sellerName || "");
      setSEmail(existing.sellerEmail || "");
      setSPhone(existing.sellerPhone || "");
      setSCity(existing.sellerCity || selectedArtwork.region_qc || "Québec, QC");
      setSNotes(existing.sellerNotes || "");
      setFeePercent(String(existing.feePercent ?? 10));
      setFeeStatus(existing.feeStatus || "unpaid");
    } else {
      setSName(selectedArtwork.sellerName || "");
      setSEmail(selectedArtwork.sellerEmail || "");
      setSPhone(selectedArtwork.sellerPhone || "");
      setSCity(selectedArtwork.region_qc || "Québec, QC");
      setSNotes(selectedArtwork.sellerNotes || "");
      setFeePercent("10");
      setFeeStatus("unpaid");
    }
    setPanelStatus("");
    setPanelError("");
  }, [selectedArtwork?.id, sellerProfiles]); // eslint-disable-line react-hooks/exhaustive-deps

  const basePrice = Math.max(0, Number(currentPriceCad) || selectedArtwork?.prix_cad || 0);
  const parsedPct = Math.max(0, Math.min(50, Number(feePercent) || 0));
  const calculatedFeeCad = Math.round((basePrice * parsedPct) / 100);

  const handleSaveSellerProfile = async () => {
    if (!selectedArtwork) return;
    if (!sName.trim() || !sEmail.trim()) {
      setPanelError("Veuillez renseigner au minimum le nom et le courriel du vendeur.");
      return;
    }
    const u = auth.currentUser;
    if (!u) {
      setPanelError("Session expirée. Veuillez vous reconnecter.");
      return;
    }

    setSavingSeller(true);
    setPanelError("");
    setPanelStatus("");
    try {
      const existing = sellerProfiles[selectedArtwork.id];
      await setDoc(doc(db, "sellerProfiles", selectedArtwork.id), {
        ownerUid: existing?.ownerUid || u.uid,
        artworkId: selectedArtwork.id,
        artworkTitle: selectedArtwork.titre.slice(0, 160),
        artist: selectedArtwork.artiste.slice(0, 120),
        prix_cad: Math.max(1, basePrice || 1),
        sellerName: sName.trim().slice(0, 120),
        sellerEmail: sEmail.trim().slice(0, 160),
        sellerPhone: sPhone.trim().slice(0, 40),
        sellerCity: sCity.trim().slice(0, 120),
        sellerNotes: sNotes.trim().slice(0, 500),
        feePercent: parsedPct,
        feeAmountCad: calculatedFeeCad,
        feeStatus,
        updatedAt: new Date().toISOString(),
      });
      setPanelStatus(
        `Fiche vendeur enregistrée pour « ${selectedArtwork.titre} » (frais ${parsedPct}% = ${formatCAD(calculatedFeeCad, lang)}).`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `sellerProfiles/${selectedArtwork.id}`);
    } finally {
      setSavingSeller(false);
    }
  };

  const handleForwardOfferToSeller = async (offer: BuyerOffer) => {
    const profile = sellerProfiles[offer.artworkId];
    const targetSellerEmail =
      profile?.sellerEmail || (selectedArtwork?.id === offer.artworkId ? sEmail.trim() : "");
    const targetSellerName =
      profile?.sellerName || (selectedArtwork?.id === offer.artworkId ? sName.trim() : "");

    if (!targetSellerEmail) {
      setPanelError(
        `Aucun courriel vendeur enregistré pour « ${offer.artworkTitle} ». Complétez et enregistrez d'abord la Fiche Vendeur ci-dessus.`
      );
      return;
    }

    const u = auth.currentUser;
    if (!u) return;

    setForwardingId(offer.id);
    setPanelError("");
    setPanelStatus("");
    try {
      const idToken = await u.getIdToken();
      const res = await fetch("/api/admin/forward-buyer-to-seller", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          sellerEmail: targetSellerEmail,
          sellerName: targetSellerName,
          artworkTitle: offer.artworkTitle,
          artist: offer.artist,
          askingPriceCad: offer.askingPriceCad,
          offerCad: offer.offerCad,
          buyerName: offer.buyerName,
          buyerEmail: offer.buyerEmail,
          buyerPhone: offer.buyerPhone || "",
          shippingCity: offer.shippingCity || "",
          message: offer.message || "",
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.detail || "Erreur lors du transfert au vendeur.");

      await updateDoc(doc(db, "buyerOffers", offer.id), { status: "forwarded" });

      setPanelStatus(
        data.sent
          ? `Courriel envoyé automatiquement au vendeur (${targetSellerEmail}) avec les coordonnées de ${offer.buyerName} !`
          : `Offre marquée « Transférée » (SMTP Gmail pas encore configuré : utilisez aussi le bouton « Ouvrir dans mon courriel » ci-dessous pour envoyer immédiatement à ${targetSellerEmail}).`
      );
    } catch (err) {
      setPanelError(err instanceof Error ? err.message : "Erreur transfert");
    } finally {
      setForwardingId(null);
    }
  };

  const visibleOffers = showAllOffers
    ? buyerOffers
    : selectedArtwork
      ? buyerOffers.filter((o) => o.artworkId === selectedArtwork.id)
      : buyerOffers;

  const newOffersCount = buyerOffers.filter((o) => o.status === "new").length;

  return (
    <div className="space-y-6">
      {/* 1. FICHE VENDEUR & CALCULATEUR 10 % */}
      <div className="border border-[var(--border-strong)] bg-[var(--surface)] p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-4">
          <div>
            <p className="gallery-eyebrow inline-flex items-center gap-1.5">
              <UserCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Fiche Vendeur Privée &amp; Frais de publication (10 %)
            </p>
            <h3 className="mt-1 text-xl font-medium text-[var(--ink)]">
              {selectedArtwork
                ? `Vendeur de « ${selectedArtwork.titre} »`
                : "Sélectionnez une œuvre à gauche pour gérer sa Fiche Vendeur"}
            </h3>
          </div>
          {selectedArtwork && (
            <div className="border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-3 py-1.5 text-right">
              <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">
                Revenu publication ({parsedPct}%)
              </p>
              <p className="tabular-nums text-base font-semibold text-[var(--ink)]">
                {formatCAD(calculatedFeeCad, lang)}
              </p>
            </div>
          )}
        </div>

        {panelStatus && (
          <p role="status" className="border-l-2 border-emerald-600 bg-emerald-600/10 px-4 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
            {panelStatus}
          </p>
        )}
        {panelError && (
          <p role="alert" className="border-l-2 border-red-600 bg-red-600/10 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
            {panelError}
          </p>
        )}

        {selectedArtwork ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 text-xs">
              <div className="space-y-1">
                <label className="block text-[10px] font-semibold uppercase text-[var(--ink-muted)]">
                  Nom du vendeur *
                </label>
                <input
                  type="text"
                  value={sName}
                  onChange={(e) => setSName(e.target.value)}
                  placeholder="Prénom Nom"
                  className="min-h-[38px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-[var(--ink)]"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[10px] font-semibold uppercase text-[var(--ink-muted)]">
                  Courriel vendeur *
                </label>
                <input
                  type="email"
                  value={sEmail}
                  onChange={(e) => setSEmail(e.target.value)}
                  placeholder="vendeur@exemple.ca"
                  className="min-h-[38px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-[var(--ink)]"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[10px] font-semibold uppercase text-[var(--ink-muted)]">
                  Téléphone vendeur
                </label>
                <input
                  type="tel"
                  value={sPhone}
                  onChange={(e) => setSPhone(e.target.value)}
                  placeholder="514-555-0199"
                  className="min-h-[38px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-[var(--ink)]"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[10px] font-semibold uppercase text-[var(--ink-muted)]">
                  Ville / Région
                </label>
                <input
                  type="text"
                  value={sCity}
                  onChange={(e) => setSCity(e.target.value)}
                  placeholder="Montréal, QC"
                  className="min-h-[38px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-[var(--ink)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
              <div className="space-y-1">
                <label className="block text-[10px] font-semibold uppercase text-[var(--ink-muted)]">
                  Frais de publication (%)
                </label>
                <input
                  type="number"
                  min={0}
                  max={50}
                  step={0.5}
                  value={feePercent}
                  onChange={(e) => setFeePercent(e.target.value)}
                  className="tabular-nums min-h-[38px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-[var(--ink)]"
                />
              </div>
              <div className="space-y-1">
                <label className="block text-[10px] font-semibold uppercase text-[var(--ink-muted)]">
                  Statut du paiement des frais
                </label>
                <select
                  value={feeStatus}
                  onChange={(e) => setFeeStatus(e.target.value as "unpaid" | "invoiced" | "paid" | "waived")}
                  className="min-h-[38px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-[var(--ink)]"
                >
                  <option value="unpaid">À percevoir</option>
                  <option value="invoiced">Facturé (demande Interac envoyée)</option>
                  <option value="paid">Payé — Reçu</option>
                  <option value="waived">Collection personnelle (0 $)</option>
                </select>
              </div>
              <div className="space-y-1">
                <label className="block text-[10px] font-semibold uppercase text-[var(--ink-muted)]">
                  Notes confidentielles (Admin)
                </label>
                <input
                  type="text"
                  value={sNotes}
                  onChange={(e) => setSNotes(e.target.value)}
                  placeholder="Disponibilités, entente, référence Interac…"
                  className="min-h-[38px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2.5 text-[var(--ink)]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <button
                type="button"
                disabled={savingSeller}
                onClick={handleSaveSellerProfile}
                className="inline-flex min-h-[40px] items-center gap-1.5 bg-[var(--ink)] px-4 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--bg)] transition hover:bg-emerald-700 hover:text-white disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                {savingSeller ? "Enregistrement…" : "Enregistrer la fiche vendeur"}
              </button>

              {sEmail.trim() && (
                <a
                  href={`mailto:${sEmail.trim()}?subject=${encodeURIComponent(
                    `Oeuvralis — Frais de publication (${parsedPct}% = ${calculatedFeeCad} $ CA) pour « ${selectedArtwork.titre} »`
                  )}&body=${encodeURIComponent(
                    `Bonjour ${sName || ""},\n\nVotre œuvre « ${selectedArtwork.titre} » (${selectedArtwork.artiste}) a été analysée pour publication sur Oeuvralis au prix affiché de ${basePrice} $ CA.\n\nNos frais de service de publication et de mise en relation sont de ${parsedPct} % du prix affiché, soit ${calculatedFeeCad} $ CA.\n\nPour autoriser la mise en ligne immédiate, veuillez effectuer un virement Interac de ${calculatedFeeCad} $ CA à l'adresse : brochu.p@gmail.com.\n\nDès qu'un acquéreur déposera une offre d'achat, nous vous transmettrons directement ses coordonnées par courriel afin que vous puissiez finaliser la vente ensemble.\n\nCordialement,\nOeuvralis`
                  )}`}
                  className="inline-flex min-h-[40px] items-center gap-1.5 border border-[var(--accent)] bg-[var(--accent-soft)] px-3.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--accent)] transition hover:bg-[var(--accent)] hover:text-white"
                >
                  <Wallet className="h-3.5 w-3.5" aria-hidden="true" />
                  Demande Interac ({parsedPct}% = {formatCAD(calculatedFeeCad, lang)})
                </a>
              )}

              {sPhone.trim() && (
                <a
                  href={`tel:${sPhone.trim()}`}
                  className="inline-flex min-h-[40px] items-center gap-1.5 border border-[var(--border-strong)] px-3 text-[11px] font-semibold text-[var(--ink)] hover:border-[var(--accent)]"
                >
                  <Phone className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                  {sPhone.trim()}
                </a>
              )}
            </div>
          </div>
        ) : (
          <p className="text-xs text-[var(--ink-muted)]">
            Sélectionnez une œuvre dans la colonne de gauche (Demandes, Publiées ou Vendues) pour consulter ou modifier les coordonnées privées de son vendeur et calculer vos frais de 10 %.
          </p>
        )}
      </div>

      {/* 2. OFFRES D'ACHETEURS REÇUES & TRANSFERT AU VENDEUR */}
      <div className="border border-[var(--border-strong)] bg-[var(--surface)] p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] pb-4">
          <div>
            <p className="gallery-eyebrow inline-flex items-center gap-1.5">
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              Pont Acheteur → Vendeur · Offres d&apos;achat ({buyerOffers.length})
            </p>
            <h3 className="mt-1 text-xl font-medium text-[var(--ink)]">
              Offres d&apos;achat autorisées à transférer au vendeur
              {newOffersCount > 0 && (
                <span className="ml-2 inline-block bg-[var(--accent)] px-2 py-0.5 text-xs font-semibold text-white">
                  {newOffersCount} nouvelle(s)
                </span>
              )}
            </h3>
          </div>
          {selectedArtwork && (
            <button
              type="button"
              onClick={() => setShowAllOffers((v) => !v)}
              className="border border-[var(--border-strong)] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--ink)] hover:border-[var(--accent)]"
            >
              {showAllOffers ? "Filtrer sur cette œuvre" : `Voir toutes les offres (${buyerOffers.length})`}
            </button>
          )}
        </div>

        {visibleOffers.length === 0 ? (
          <p className="text-xs text-[var(--ink-muted)]">
            Aucune offre d&apos;achat enregistrée pour le moment. Dès qu&apos;un acheteur soumettra une offre avec autorisation de transfert, elle apparaîtra ici prête à être transmise au vendeur en 1 clic.
          </p>
        ) : (
          <div className="divide-y divide-[var(--border)]">
            {visibleOffers.map((offer) => {
              const sellerProf = sellerProfiles[offer.artworkId];
              const targetEmail = sellerProf?.sellerEmail || "";
              const targetName = sellerProf?.sellerName || "";
              return (
                <div key={offer.id} className="flex flex-col gap-3 py-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold text-[var(--ink)]">
                        {offer.artworkTitle} ({offer.artist})
                      </span>
                      <span className="tabular-nums bg-[var(--accent-soft)] px-2 py-0.5 font-semibold text-[var(--accent)]">
                        Offre : {formatCAD(offer.offerCad, lang)} (affiché : {formatCAD(offer.askingPriceCad, lang)})
                      </span>
                      {offer.status === "forwarded" ? (
                        <span className="inline-flex items-center gap-1 bg-emerald-600/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
                          Transférée au vendeur
                        </span>
                      ) : (
                        <span className="bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold uppercase text-amber-700">
                          Nouvelle offre
                        </span>
                      )}
                    </div>
                    <p className="text-[var(--ink-secondary)]">
                      Acheteur : <strong>{offer.buyerName}</strong> · {offer.buyerEmail}
                      {offer.buyerPhone ? ` · ${offer.buyerPhone}` : ""}
                      {offer.shippingCity ? ` · ${offer.shippingCity}` : ""}
                    </p>
                    {offer.message && (
                      <p className="italic text-[var(--ink-muted)]">« {offer.message} »</p>
                    )}
                    <p className="text-[11px] text-[var(--ink-muted)]">
                      Vendeur associé :{" "}
                      {targetEmail ? (
                        <strong>{targetName} ({targetEmail})</strong>
                      ) : (
                        <span className="text-red-600">Aucun courriel vendeur enregistré — complétez la Fiche Vendeur</span>
                      )}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 lg:shrink-0">
                    <button
                      type="button"
                      disabled={forwardingId === offer.id || !targetEmail}
                      onClick={() => handleForwardOfferToSeller(offer)}
                      className="inline-flex min-h-[38px] items-center gap-1.5 bg-[var(--ink)] px-3.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--bg)] transition hover:bg-emerald-700 hover:text-white disabled:opacity-40"
                    >
                      <Send className="h-3.5 w-3.5" aria-hidden="true" />
                      {forwardingId === offer.id ? "Transfert…" : "Transférer au vendeur"}
                    </button>
                    {targetEmail && (
                      <a
                        href={`mailto:${targetEmail}?subject=${encodeURIComponent(
                          `[Oeuvralis] Offre d'achat pour « ${offer.artworkTitle} » (${offer.offerCad} $ CA)`
                        )}&body=${encodeURIComponent(
                          `Bonjour ${targetName},\n\nUn acheteur intéressé par votre œuvre « ${offer.artworkTitle} » sur Oeuvralis vous soumet une offre de ${offer.offerCad} $ CA et a autorisé la transmission de ses coordonnées :\n\n- Nom : ${offer.buyerName}\n- Courriel : ${offer.buyerEmail}\n- Téléphone : ${offer.buyerPhone || "Non précisé"}\n- Ville : ${offer.shippingCity || "Non précisée"}\n- Message : ${offer.message || "—"}\n\nVous pouvez communiquer directement avec lui pour finaliser la transaction.\n\nCordialement,\nOeuvralis`
                        )}`}
                        className="inline-flex min-h-[38px] items-center gap-1.5 border border-[var(--border-strong)] px-3 text-[11px] font-semibold text-[var(--ink)] hover:border-[var(--accent)]"
                      >
                        <Mail className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                        Ouvrir courriel
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
