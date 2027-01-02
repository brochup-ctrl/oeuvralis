"use client";

import React, { useEffect, useId, useRef } from "react";
import { ArrowUpRight, Award, BookOpen, Compass, Globe, Sparkles, UserRound, X } from "lucide-react";
import { Artwork, Lang } from "@/lib/types";

interface ArtistProfileDialogProps {
  lang: Lang;
  artwork: Artwork | null;
  onClose: () => void;
}

export default function ArtistProfileDialog({
  lang,
  artwork,
  onClose,
}: ArtistProfileDialogProps) {
  const uid = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const isFr = lang === "fr";

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if (artwork && !dlg.open) {
      dlg.showModal();
    } else if (!artwork && dlg.open) {
      dlg.close();
    }
  }, [artwork]);

  const sections = artwork
    ? [
        {
          key: "recognition",
          icon: Award,
          titleFr: "Reconnaissance officielle & institutionnelle",
          titleEn: "Official & Institutional Recognition",
          body: artwork.artist_recognition,
        },
        {
          key: "roots",
          icon: Compass,
          titleFr: "Lieux d'ancrage & rayonnement",
          titleEn: "Geographic Roots & Reach",
          body: artwork.artist_roots,
        },
        {
          key: "exhibitions",
          icon: BookOpen,
          titleFr: "Expositions & carrière",
          titleEn: "Exhibitions & Career",
          body: artwork.artist_exhibitions,
        },
        {
          key: "approach",
          icon: Sparkles,
          titleFr: "Démarche",
          titleEn: "Artistic Approach",
          body: artwork.artist_approach,
        },
      ].filter((s) => Boolean(s.body && s.body.trim()))
    : [];

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={`${uid}-artist-title`}
      onClose={onClose}
      style={{ maxWidth: "min(94vw, 820px)" }}
    >
      {artwork && (
        <div className="p-6 sm:p-8 space-y-6">
          {/* Header */}
          <div className="flex items-start justify-between gap-4 border-b border-[var(--border)] pb-5">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              {artwork.artist_photo_url ? (
                <div className="h-24 w-24 shrink-0 overflow-hidden border border-[var(--border-strong)] bg-[var(--surface-subtle)] shadow-sm">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={artwork.artist_photo_url}
                    alt={artwork.artiste}
                    className="h-full w-full object-cover"
                  />
                </div>
              ) : (
                <div className="flex h-20 w-20 shrink-0 items-center justify-center border border-[var(--border)] bg-[var(--surface-subtle)] text-[var(--ink-muted)]">
                  <UserRound className="h-8 w-8" aria-hidden="true" />
                </div>
              )}

              <div className="space-y-1.5">
                <p className="gallery-eyebrow">
                  {isFr ? "Artiste reconnu(e) · Fiche biographique" : "Recognized Artist · Profile"}
                </p>
                <h1
                  id={`${uid}-artist-title`}
                  className="font-serif-display text-3xl italic leading-tight text-[var(--ink)]"
                >
                  {artwork.artiste}
                </h1>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--ink-secondary)]">
                  {artwork.artist_status && <span>{artwork.artist_status}</span>}
                  {artwork.artist_website && (
                    <a
                      href={artwork.artist_website}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] hover:underline"
                    >
                      <Globe className="h-3.5 w-3.5" aria-hidden="true" />
                      {isFr ? "Site Web officiel / Référence" : "Official Website / Reference"}
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  )}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label={isFr ? "Fermer" : "Close"}
              className="border border-[var(--border)] p-2 text-[var(--ink-muted)] hover:border-[var(--ink)] hover:text-[var(--ink)]"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {/* Canadian Directories / Reference Strip */}
          {artwork.artist_catalog_ref && (
            <div className="border-l-2 border-[var(--accent)] bg-[var(--surface-elevated)] px-4 py-3 text-xs">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--accent)]">
                {isFr ? "Répertoires & Albums d'artistes reconnus" : "Recognized Art Directories"}
              </p>
              <p className="mt-1 leading-relaxed text-[var(--ink)]">{artwork.artist_catalog_ref}</p>
            </div>
          )}

          {/* 4 Structured Monograph Sections */}
          {sections.length > 0 ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {sections.map((sec) => {
                const Icon = sec.icon;
                return (
                  <section
                    key={sec.key}
                    className="border border-[var(--border)] bg-[var(--surface)] p-4 space-y-2"
                  >
                    <h2 className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--accent)]">
                      <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      <span>{isFr ? sec.titleFr : sec.titleEn}</span>
                    </h2>
                    <p className="whitespace-pre-line text-xs leading-relaxed text-[var(--ink-secondary)]">
                      {sec.body}
                    </p>
                  </section>
                );
              })}
            </div>
          ) : (
            <p className="border border-[var(--border)] bg-[var(--surface-subtle)] p-4 text-xs text-[var(--ink-secondary)]">
              {isFr
                ? "Les notes biographiques détaillées de cet artiste seront enrichies prochainement par notre équipe."
                : "Detailed biographical notes for this artist will be updated shortly."}
            </p>
          )}

          {/* Footer Action */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-4">
            <p className="text-[11px] text-[var(--ink-muted)]">
              {isFr
                ? `Œuvre présentée : « ${artwork.titre} » (${artwork.annee})`
                : `Featured work: "${artwork.titre}" (${artwork.annee})`}
            </p>
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="inline-flex min-h-[40px] items-center justify-center bg-[var(--ink)] px-5 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--bg)] transition hover:bg-[var(--accent)] hover:text-white"
            >
              {isFr ? "Fermer la fiche artiste" : "Close Artist Profile"}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
