"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowUpRight,
  Check,
  Frame,
  Lock,
  Share2,
  UserRound,
} from "lucide-react";
import { formatCAD } from "@/lib/i18n";
import { ArtistProfile, Artwork, getArtworkGallery, hasArtistProfile } from "@/lib/types";
import EscrowDialog from "./EscrowDialog";
import ArtistProfileDialog from "./ArtistProfileDialog";

interface ArtworkDetailClientProps {
  artwork: Artwork;
  artistProfile?: ArtistProfile | null;
}

export default function ArtworkDetailClient({ artwork, artistProfile }: ArtworkDetailClientProps) {
  const gallery = getArtworkGallery(artwork);
  const [activePhotoIdx, setActivePhotoIdx] = useState(0);
  const [copied, setCopied] = useState(false);
  const [escrowOpen, setEscrowOpen] = useState(false);
  const [artistProfileOpen, setArtistProfileOpen] = useState(false);

  const isSold = artwork.status === "sold";
  const currentPhoto = gallery[activePhotoIdx] || gallery[0];
  const displaySrc = currentPhoto?.url || "/images/charlevoix.jpg";

  const handleCopyLink = async () => {
    try {
      const url = typeof window !== "undefined" ? window.location.href : "";
      if (url && navigator.clipboard) {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      }
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--ink)]">
      {/* Minimal Museum Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-4 px-5 py-4 sm:px-8">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--ink-secondary)] transition hover:text-[var(--accent)]"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Retour au catalogue Oeuvralis
          </Link>
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex min-h-[38px] items-center gap-1.5 border border-[var(--border-strong)] bg-[var(--surface)] px-3.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" /> : <Share2 className="h-3.5 w-3.5" aria-hidden="true" />}
            {copied ? "Lien copié !" : "Copier le lien de partage"}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-[1280px] px-5 py-10 sm:px-8">
        <div className="grid grid-cols-1 gap-10 lg:grid-cols-[1.15fr_0.85fr]">
          {/* Museum Wall Image + Multi-Photo Gallery Switcher */}
          <div className="flex flex-col items-center justify-center gap-5 border border-[var(--border)] bg-[var(--surface-subtle)] p-6 sm:p-10">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={displaySrc}
              alt={`${artwork.titre} — ${artwork.artiste} (${currentPhoto?.label_fr || ""})`}
              className="max-h-[560px] w-full object-contain shadow-xl"
            />
            {gallery.length > 1 && (
              <div className="flex w-full flex-wrap items-center justify-center gap-2">
                {gallery.map((item, idx) => (
                  <button
                    key={item.url}
                    type="button"
                    onClick={() => setActivePhotoIdx(idx)}
                    className={`flex items-center gap-2 border p-1.5 pr-3 text-[11px] font-semibold uppercase tracking-[0.08em] transition ${
                      idx === activePhotoIdx
                        ? "border-[var(--ink)] bg-[var(--ink)] text-[var(--bg)]"
                        : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:border-[var(--accent)] hover:text-[var(--ink)]"
                    }`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={item.url} alt="" className="h-9 w-9 object-cover" />
                    <span>{item.label_fr}</span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Placard & Acquisition Panel */}
          <div className="flex flex-col justify-between space-y-6">
            <div className="space-y-5">
              <div>
                <p className="gallery-eyebrow">{artwork.artiste}</p>
                <h1 className="mt-1 font-serif-display text-4xl italic leading-tight text-[var(--ink)]">
                  {artwork.titre}
                </h1>
                {hasArtistProfile(artwork, artistProfile) && (
                  <button
                    type="button"
                    onClick={() => setArtistProfileOpen(true)}
                    className="mt-3 inline-flex items-center gap-1.5 border border-[var(--accent)] bg-[var(--accent-soft)] px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-[var(--accent)] transition hover:bg-[var(--accent)] hover:text-white"
                  >
                    <UserRound className="h-3.5 w-3.5" aria-hidden="true" />
                    En savoir plus sur l&apos;artiste
                  </button>
                )}
                {isSold && (
                  <span className="mt-3 ml-2 inline-flex items-center gap-1.5 border border-red-600/40 bg-red-600/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.14em] text-red-700">
                    <span className="h-2 w-2 rounded-full bg-red-600" aria-hidden="true" />
                    Œuvre vendue
                  </span>
                )}
              </div>

              <dl className="space-y-3 border-y border-[var(--border)] py-5 text-sm">
                <div className="flex justify-between gap-4">
                  <dt className="text-[var(--ink-muted)]">Année</dt>
                  <dd className="tabular-nums font-medium text-[var(--ink)]">{artwork.annee}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[var(--ink-muted)]">Médium</dt>
                  <dd className="text-right font-medium text-[var(--ink)]">{artwork.medium_fr}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[var(--ink-muted)]">Grandeur de l&apos;œuvre</dt>
                  <dd className="text-right font-medium text-[var(--ink)]">{artwork.dimensions_cm}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[var(--ink-muted)]">Encadrement</dt>
                  <dd className="text-right font-semibold text-[var(--accent)]">
                    {artwork.has_original_frame || artwork.framed_image_url
                      ? "Cadre d'origine inclus"
                      : "Vendue sans cadre"}
                  </dd>
                </div>
                {artwork.framed_dimensions && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-[var(--ink-muted)]">Grandeur avec cadre</dt>
                    <dd className="text-right font-medium text-[var(--ink)]">{artwork.framed_dimensions}</dd>
                  </div>
                )}
                {artwork.frame_composition && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-[var(--ink-muted)]">Composition du cadre</dt>
                    <dd className="text-right font-medium text-[var(--ink)]">{artwork.frame_composition}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-4">
                  <dt className="text-[var(--ink-muted)]">Localisation (ville)</dt>
                  <dd className="text-right font-medium text-[var(--ink)]">{artwork.region_qc}</dd>
                </div>
                <div className="flex justify-between gap-4">
                  <dt className="text-[var(--ink-muted)]">Provenance</dt>
                  <dd className="text-right font-medium text-[var(--ink)]">{artwork.provenance_fr}</dd>
                </div>
                {artwork.artist_status && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-[var(--ink-muted)]">Statut de l&apos;artiste</dt>
                    <dd className="text-right font-medium text-[var(--ink)]">{artwork.artist_status}</dd>
                  </div>
                )}
                {artwork.artist_catalog_ref && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-[var(--ink-muted)]">Répertoire canadien</dt>
                    <dd className="text-right font-medium text-[var(--ink)]">{artwork.artist_catalog_ref}</dd>
                  </div>
                )}
                {artwork.artist_website && (
                  <div className="flex justify-between gap-4">
                    <dt className="text-[var(--ink-muted)]">Site / Référence</dt>
                    <dd className="text-right">
                      <a
                        href={artwork.artist_website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-[var(--accent)] hover:underline"
                      >
                        Site Web officiel
                        <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                      </a>
                    </dd>
                  </div>
                )}
              </dl>

              <div className="flex items-baseline justify-between">
                <span className="text-xs uppercase tracking-[0.14em] text-[var(--ink-muted)]">
                  Prix demandé
                </span>
                <span className="tabular-nums text-3xl font-semibold text-[var(--ink)]">
                  {formatCAD(artwork.prix_cad, "fr")}
                </span>
              </div>
            </div>

            <div className="space-y-3">
              {isSold ? (
                <div className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 border border-red-600/40 bg-red-600/10 px-4 text-xs font-semibold uppercase tracking-[0.14em] text-red-700">
                  <span className="h-2 w-2 rounded-full bg-red-600" aria-hidden="true" />
                  Cette œuvre a été vendue
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setEscrowOpen(true)}
                  className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 bg-[var(--ink)] px-5 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--bg)] transition hover:bg-[var(--accent)] hover:text-white"
                >
                  <Lock className="h-4 w-4" aria-hidden="true" />
                  Faire une offre d&apos;achat
                </button>
              )}

              <Link
                href="/"
                className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 border border-[var(--border-strong)] bg-transparent px-4 text-xs font-semibold uppercase tracking-[0.14em] text-[var(--ink)] transition hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                <Frame className="h-4 w-4" aria-hidden="true" />
                Voir toute la galerie &amp; le simulateur mural 3D
              </Link>
            </div>
          </div>
        </div>
      </main>

      <EscrowDialog
        lang="fr"
        artwork={escrowOpen ? artwork : null}
        onClose={() => setEscrowOpen(false)}
      />

      <ArtistProfileDialog
        lang="fr"
        artwork={artistProfileOpen ? artwork : null}
        artistProfile={artistProfile}
        onClose={() => setArtistProfileOpen(false)}
      />
    </div>
  );
}
