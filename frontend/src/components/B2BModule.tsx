"use client";

import React, { useId, useState } from "react";
import { addDoc, collection } from "firebase/firestore";
import { Building2, CheckCircle2, FileDown, Plus, Save, Store } from "lucide-react";
import { dictionary, formatCAD } from "@/lib/i18n";
import {
  OperationType,
  auth,
  db,
  handleFirestoreError,
  signInWithGoogle,
} from "@/lib/firebase";
import { Artwork, B2BInventoryItem, Lang } from "@/lib/types";

interface B2BModuleProps {
  lang: Lang;
  items: B2BInventoryItem[];
  onAddItem: (item: B2BInventoryItem) => void;
  onMarkPublished: (itemId: string, newArtwork: Artwork) => void;
}

export default function B2BModule({
  lang,
  items,
  onAddItem,
  onMarkPublished,
}: B2BModuleProps) {
  const t = dictionary[lang].b2b;
  const uid = useId();

  // Clean empty state for production (no pre-filled fake notary data)
  const [dossierType, setDossierType] = useState<"succession" | "assurance" | "partage">("succession");
  const [firm, setFirm] = useState<string>("");
  const [officer, setOfficer] = useState<string>("");
  const [refDossier, setRefDossier] = useState<string>("");
  const [notes, setNotes] = useState<string>("");

  const [newArtist, setNewArtist] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newMedium, setNewMedium] = useState("");
  const [newDims, setNewDims] = useState("");
  const [newOuterDims, setNewOuterDims] = useState("");
  const [newMin, setNewMin] = useState("");
  const [newMax, setNewMax] = useState("");

  const [exportingPdf, setExportingPdf] = useState(false);
  const [savingDossier, setSavingDossier] = useState(false);
  const [publishingId, setPublishingId] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState("");

  const totalMin = items.reduce((sum, i) => sum + i.estimation_min_cad, 0);
  const totalMax = items.reduce((sum, i) => sum + i.estimation_max_cad, 0);

  const ensureSignedIn = async () => {
    if (auth.currentUser) return auth.currentUser;
    const res = await signInWithGoogle();
    if (!res.user) {
      setStatusMsg(
        res.error ||
          (lang === "fr"
            ? "Connexion Google requise pour sauvegarder ou publier dans Firestore."
            : "Google Sign-In required to save or publish to Firestore.")
      );
      return null;
    }
    return res.user;
  };

  const handleAddLot = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newArtist.trim() || !newTitle.trim()) return;
    const minVal = Math.max(0, Number(newMin) || 0);
    const maxVal = Math.max(minVal, Number(newMax) || minVal);
    const baseD = newDims.trim() || (lang === "fr" ? "À mesurer" : "To be measured");
    const fullDims = newOuterDims.trim()
      ? `${baseD} | ${lang === "fr" ? "Hors tout" : "Overall"}: ${newOuterDims.trim()}`
      : baseD;
    onAddItem({
      id: `lot-${Date.now()}`,
      reference: `LOT-${String(items.length + 1).padStart(3, "0")}`,
      artiste: newArtist.trim(),
      titre: newTitle.trim(),
      medium: newMedium.trim() || (lang === "fr" ? "Huile sur toile" : "Oil on canvas"),
      dimensions: fullDims,
      etat_physique: lang === "fr" ? "À inspecter" : "Pending inspection",
      indice_confiance: 85,
      estimation_min_cad: minVal,
      estimation_max_cad: maxVal,
      validation_humaine_requise: maxVal >= 2500,
    });
    setNewArtist("");
    setNewTitle("");
    setNewMedium("");
    setNewDims("");
    setNewOuterDims("");
    setNewMin("");
    setNewMax("");
  };

  const handleSaveDossier = async () => {
    if (!firm.trim() || !officer.trim() || !refDossier.trim()) {
      setStatusMsg(
        lang === "fr"
          ? "Veuillez renseigner l'étude/cabinet, le responsable et la référence du dossier avant de sauvegarder."
          : "Please enter the firm, officer, and dossier reference before saving."
      );
      return;
    }
    setSavingDossier(true);
    setStatusMsg("");
    try {
      const user = await ensureSignedIn();
      if (!user) return;
      const docRef = await addDoc(collection(db, "b2bDossiers"), {
        ownerUid: user.uid,
        dossier_type: dossierType,
        etude_ou_cabinet: firm.trim().slice(0, 160),
        responsable: officer.trim().slice(0, 120),
        reference_dossier: refDossier.trim().slice(0, 80),
        notes: notes.trim().slice(0, 1000),
        itemsCount: items.length,
        updatedAt: new Date().toISOString(),
      });
      setStatusMsg(
        lang === "fr"
          ? `Dossier B2B sauvegardé dans Cloud Firestore (ID : ${docRef.id}).`
          : `B2B dossier saved to Cloud Firestore (ID: ${docRef.id}).`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, "b2bDossiers");
    } finally {
      setSavingDossier(false);
    }
  };

  const handleExportPdf = async () => {
    if (items.length === 0) return;
    setExportingPdf(true);
    setStatusMsg("");
    try {
      const res = await fetch("/api/b2b/inventory-pdf", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          dossier_type: dossierType,
          etude_ou_cabinet: firm.trim() || "Non spécifié",
          responsable: officer.trim() || "Non spécifié",
          reference_dossier: refDossier.trim() || "SANS-REF",
          lang,
          notes,
          items: items.map((i) => ({
            reference: i.reference,
            artiste: i.artiste,
            titre: i.titre,
            medium: i.medium,
            dimensions: i.dimensions,
            etat_physique: i.etat_physique,
            indice_confiance: i.indice_confiance,
            estimation_min_cad: i.estimation_min_cad,
            estimation_max_cad: i.estimation_max_cad,
            validation_humaine_requise: i.validation_humaine_requise,
          })),
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      const docId = res.headers.get("X-Oeuvralis-Dossier-Id") || "oeuvralis-dossier";
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${docId}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStatusMsg(
        lang === "fr"
          ? `Dossier PDF horodaté généré et téléchargé (${docId}.pdf).`
          : `Timestamped PDF dossier generated and downloaded (${docId}.pdf).`
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Erreur export PDF");
    } finally {
      setExportingPdf(false);
    }
  };

  const handlePublishToMarket = async (item: B2BInventoryItem) => {
    setPublishingId(item.id);
    setStatusMsg("");
    try {
      const user = await ensureSignedIn();
      if (!user) return;
      const avgPrice = Math.round((item.estimation_min_cad + item.estimation_max_cad) / 2) || 1500;
      const needsHuman = item.validation_humaine_requise || avgPrice >= 2500 || item.indice_confiance < 70;
      const payload = {
        ownerUid: user.uid,
        titre: item.titre.slice(0, 160),
        artiste: item.artiste.slice(0, 120),
        annee: String(new Date().getFullYear()),
        medium_fr: item.medium.slice(0, 160),
        medium_en: item.medium.slice(0, 160),
        dimensions_cm: item.dimensions.slice(0, 80),
        prix_cad: avgPrice,
        region_qc: "Québec, QC",
        provenance_fr: `Dossier B2B ${refDossier || "Succession"} — ${firm || "Mandat notarial"}`.slice(0, 240),
        provenance_en: `B2B Dossier ${refDossier || "Estate"} — ${firm || "Notarial mandate"}`.slice(0, 240),
        indice_confiance: item.indice_confiance,
        validation_humaine_requise: needsHuman,
        status: needsHuman ? "pending_review" : "available",
        categorie: "patrimoine",
        image_key: "montroyal",
        source_b2b: true,
        createdAt: new Date().toISOString(),
      };

      const docRef = await addDoc(collection(db, "artworks"), payload);
      onMarkPublished(item.id, { id: docRef.id, ...payload });
      setStatusMsg(
        needsHuman
          ? lang === "fr"
            ? `« ${item.titre} » enregistré dans Firestore en attente de contre-expertise (pending_review > 2 500 $ CA).`
            : `"${item.titre}" saved to Firestore as pending_review (> CAD $2,500).`
          : lang === "fr"
            ? `« ${item.titre} » publié dans Cloud Firestore et visible au catalogue.`
            : `"${item.titre}" published to Cloud Firestore and live in the catalogue.`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, "artworks");
    } finally {
      setPublishingId(null);
    }
  };

  return (
    <section aria-labelledby={`${uid}-heading`} className="space-y-8">
      <div className="flex flex-col gap-4 border-b border-[var(--border)] pb-6 md:flex-row md:items-end md:justify-between">
        <div>
          <p className="gallery-eyebrow">
            {lang === "fr" ? "Registre institutionnel & Successions" : "Institutional & Estate Ledger"}
          </p>
          <h2 id={`${uid}-heading`} className="mt-1 text-3xl font-medium tracking-tight text-[var(--ink)] sm:text-4xl">
            {t.heading}
          </h2>
          <p className="mt-2 max-w-3xl text-sm text-[var(--ink-secondary)]">{t.subtitle}</p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            onClick={handleSaveDossier}
            disabled={savingDossier}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 border border-[var(--border-strong)] bg-transparent px-4 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)] disabled:opacity-50"
          >
            <Save className="h-4 w-4" aria-hidden="true" />
            {lang === "fr" ? "Sauvegarder (Firestore)" : "Save Dossier (Firestore)"}
          </button>
          <button
            type="button"
            onClick={handleExportPdf}
            disabled={exportingPdf || items.length === 0}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 bg-[var(--ink)] px-5 py-2.5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--bg)] transition hover:bg-[var(--accent)] hover:text-white disabled:opacity-50"
          >
            <FileDown className="h-4 w-4" aria-hidden="true" />
            {exportingPdf ? t.exportingPdf : t.exportPdfBtn}
          </button>
        </div>
      </div>

      {statusMsg && (
        <p
          role="status"
          aria-live="polite"
          className="border-l-2 border-[var(--accent)] bg-[var(--surface)] px-4 py-3 text-xs text-[var(--ink)]"
        >
          {statusMsg}
        </p>
      )}

      {/* Mandate Metadata — Clean Empty Production Inputs */}
      <div className="grid grid-cols-1 gap-4 border border-[var(--border)] bg-[var(--surface)] p-6 md:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <label htmlFor={`${uid}-type`} className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            {t.mandateType}
          </label>
          <select
            id={`${uid}-type`}
            value={dossierType}
            onChange={(e) => setDossierType(e.target.value as "succession" | "assurance" | "partage")}
            className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
          >
            <option value="succession">{t.types.succession}</option>
            <option value="assurance">{t.types.assurance}</option>
            <option value="partage">{t.types.partage}</option>
          </select>
        </div>

        <div className="space-y-1.5">
          <label htmlFor={`${uid}-firm`} className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            {t.firmLabel}
          </label>
          <input
            id={`${uid}-firm`}
            type="text"
            maxLength={160}
            value={firm}
            onChange={(e) => setFirm(e.target.value)}
            placeholder={lang === "fr" ? "Nom de l'étude ou de l'assureur" : "Firm or insurer name"}
            className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor={`${uid}-officer`} className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            {t.officerLabel}
          </label>
          <input
            id={`${uid}-officer`}
            type="text"
            maxLength={120}
            value={officer}
            onChange={(e) => setOfficer(e.target.value)}
            placeholder={lang === "fr" ? "Me / Liquidateur responsable" : "Responsible officer"}
            className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
          />
        </div>

        <div className="space-y-1.5">
          <label htmlFor={`${uid}-ref`} className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            {t.refLabel}
          </label>
          <input
            id={`${uid}-ref`}
            type="text"
            maxLength={80}
            value={refDossier}
            onChange={(e) => setRefDossier(e.target.value)}
            placeholder="EX. SUCC-2027-001"
            className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
          />
        </div>

        <div className="space-y-1.5 md:col-span-2 lg:col-span-4">
          <label htmlFor={`${uid}-notes`} className="block text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink-muted)]">
            {t.notesLabel}
          </label>
          <input
            id={`${uid}-notes`}
            type="text"
            maxLength={1000}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={lang === "fr" ? "Lieu de conservation, contexte du mandat, remarques…" : "Storage location, mandate context, remarks…"}
            className="min-h-[44px] w-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
          />
        </div>
      </div>

      {/* Auction-House Ledger Table */}
      <div className="overflow-hidden border border-[var(--border)] bg-[var(--surface)]">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-strong)] bg-[var(--surface-subtle)] text-[11px] uppercase tracking-[0.14em] text-[var(--ink-secondary)]">
                <th className="px-5 py-3.5 font-semibold">{t.table.ref}</th>
                <th className="px-5 py-3.5 font-semibold">{t.table.work}</th>
                <th className="px-5 py-3.5 font-semibold">{t.table.specs}</th>
                <th className="px-5 py-3.5 font-semibold">{t.table.condition}</th>
                <th className="px-5 py-3.5 font-semibold">{t.table.range}</th>
                <th className="px-5 py-3.5 text-right font-semibold">{t.table.action}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {items.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-10 text-center text-xs text-[var(--ink-muted)]">
                    {lang === "fr"
                      ? "Aucun lot dans ce dossier. Ajoutez un lot ci-dessous ou transférez une œuvre depuis l'onglet Analyse IA."
                      : "No lots in this dossier yet. Add a lot below or send an analyzed work from the AI Analyzer tab."}
                  </td>
                </tr>
              ) : (
                items.map((item) => (
                  <tr key={item.id} className="transition hover:bg-[var(--surface-elevated)]">
                    <td className="tabular-nums px-5 py-4 font-mono text-xs text-[var(--ink-muted)]">
                      {item.reference}
                    </td>
                    <td className="px-5 py-4">
                      <p className="text-xs font-semibold uppercase tracking-[0.1em] text-[var(--ink)]">
                        {item.artiste}
                      </p>
                      <p className="font-serif-display text-base italic text-[var(--ink-secondary)]">
                        {item.titre}
                      </p>
                    </td>
                    <td className="px-5 py-4 text-xs text-[var(--ink-secondary)]">
                      <p>{item.medium}</p>
                      <p className="text-[var(--ink-muted)]">{item.dimensions}</p>
                    </td>
                    <td className="px-5 py-4 text-xs">
                      <p className="text-[var(--ink-secondary)]">{item.etat_physique}</p>
                      <span className="tabular-nums mt-1 inline-block bg-[var(--accent-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--accent)]">
                        IA {item.indice_confiance}%
                      </span>
                    </td>
                    <td className="tabular-nums px-5 py-4 font-semibold text-[var(--ink)]">
                      {formatCAD(item.estimation_min_cad, lang)} –{" "}
                      {formatCAD(item.estimation_max_cad, lang)}
                    </td>
                    <td className="px-5 py-4 text-right">
                      {item.published_id ? (
                        <span className="inline-flex items-center gap-1.5 border border-emerald-600/40 bg-emerald-600/10 px-3 py-1 text-xs font-medium text-emerald-700">
                          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                          {t.listedBadge}
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handlePublishToMarket(item)}
                          disabled={publishingId === item.id}
                          className="inline-flex min-h-[38px] items-center gap-1.5 border border-[var(--ink)] bg-transparent px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--ink)] transition hover:bg-[var(--ink)] hover:text-[var(--bg)] disabled:opacity-50"
                        >
                          <Store className="h-3.5 w-3.5" aria-hidden="true" />
                          {t.listOnMarket}
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-strong)] bg-[var(--surface-subtle)] px-5 py-4">
          <span className="flex items-center gap-2 text-xs font-medium text-[var(--ink-secondary)]">
            <Building2 className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            {t.totalLabel} ({items.length} {items.length > 1 ? "lots" : "lot"})
          </span>
          <span className="tabular-nums text-lg font-semibold text-[var(--ink)]">
            {formatCAD(totalMin, lang)} – {formatCAD(totalMax, lang)}
          </span>
        </div>
      </div>

      {/* Quick Add Lot Form */}
      <form
        onSubmit={handleAddLot}
        className="grid grid-cols-1 gap-3 border border-[var(--border)] bg-[var(--surface)] p-6 sm:grid-cols-2 lg:grid-cols-8"
      >
        <div className="sm:col-span-2 lg:col-span-8">
          <h3 className="gallery-eyebrow">{t.addItemHeading}</h3>
        </div>
        <input
          type="text"
          required
          value={newArtist}
          onChange={(e) => setNewArtist(e.target.value)}
          placeholder={lang === "fr" ? "Artiste" : "Artist"}
          aria-label={lang === "fr" ? "Artiste" : "Artist"}
          className="min-h-[44px] border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
        />
        <input
          type="text"
          required
          value={newTitle}
          onChange={(e) => setNewTitle(e.target.value)}
          placeholder={lang === "fr" ? "Titre de l'œuvre" : "Artwork title"}
          aria-label={lang === "fr" ? "Titre de l'œuvre" : "Artwork title"}
          className="min-h-[44px] border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
        />
        <input
          type="text"
          value={newMedium}
          onChange={(e) => setNewMedium(e.target.value)}
          placeholder={lang === "fr" ? "Médium" : "Medium"}
          aria-label={lang === "fr" ? "Médium" : "Medium"}
          className="min-h-[44px] border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
        />
        <input
          type="text"
          value={newDims}
          onChange={(e) => setNewDims(e.target.value)}
          placeholder={lang === "fr" ? "Œuvre (24 × 18 po)" : "Work (24 × 18 in)"}
          aria-label={lang === "fr" ? "Dimensions œuvre (po)" : "Artwork dimensions (in)"}
          className="min-h-[44px] border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
        />
        <input
          type="text"
          value={newOuterDims}
          onChange={(e) => setNewOuterDims(e.target.value)}
          placeholder={lang === "fr" ? "Hors tout (30 × 24 po)" : "Framed (30 × 24 in)"}
          aria-label={lang === "fr" ? "Dimensions hors tout du cadre (po)" : "Overall framed dimensions (in)"}
          className="min-h-[44px] border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
        />
        <input
          type="text"
          inputMode="numeric"
          value={newMin}
          onChange={(e) => setNewMin(e.target.value)}
          placeholder="Min ($ CA)"
          aria-label="Min CAD"
          className="tabular-nums min-h-[44px] border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
        />
        <input
          type="text"
          inputMode="numeric"
          value={newMax}
          onChange={(e) => setNewMax(e.target.value)}
          placeholder="Max ($ CA)"
          aria-label="Max CAD"
          className="tabular-nums min-h-[44px] border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-3 text-sm text-[var(--ink)]"
        />
        <button
          type="submit"
          className="inline-flex min-h-[44px] items-center justify-center gap-1.5 border border-[var(--ink)] bg-[var(--ink)] px-3 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--bg)] transition hover:bg-[var(--accent)] hover:border-[var(--accent)] hover:text-white"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t.addItemBtn}
        </button>
      </form>
    </section>
  );
}
