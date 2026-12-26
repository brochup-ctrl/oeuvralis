# Prompt d'amorçage pour Google Antigravity — Projet Oeuvralis

Tu es l'architecte principal du projet **Oeuvralis**, une place de marché québécoise bilingue (FR/EN) de revente d'œuvres d'art propulsée par l'IA.

## Contexte fourni dans ce dépôt
- `frontend/index.html` : prototype fonctionnel du simulateur mural 3D avec filigrane transparent **`SIMULATION`** incrusté sur l'aperçu et à l'export.
- `backend/main.py` : API FastAPI avec `/api/analyze-artwork` (structure OCR + rapport d'état + estimation via `google-genai`) et `/api/simulate-room` (composition d'image et filigrane serveur `SIMULATION` avec Pillow).
- `docs/architecture.md` : architecture cible et contraintes légales (Loi 25 Québec, indice de confiance IA sans certification légale).

## Prochaines tâches à exécuter par étapes
1. Migrer le prototype `frontend/index.html` vers une application moderne **Next.js (TypeScript + Tailwind CSS)** bilingue FR/EN, en conservant un simulateur mural 3D fluide sur mobile et ordinateur.
2. Renforcer la protection **anti-copie / anti-fraude** :
   - Garder le rendu du mot **`SIMULATION`** en filigrane transparent répété en diagonale (opacité ajustable entre 0.16 et 0.24 pour préserver la visualisation sans nuire à la toile).
   - Toujours générer les images téléchargeables ou partagées **côté serveur** via `/api/simulate-room` (ou incrustées sur `<canvas>`), jamais par une simple superposition CSS amovible.
   - Ajouter une option de métadonnées EXIF/XMP indiquant `Generated simulation - Oeuvralis`.
3. Brancher `/api/analyze-artwork` sur le modèle Gemini Vision avec sortie JSON structurée (`artiste_detecte`, `titre`, `medium`, `dimensions_estimees`, `anomalies_visibles`, `indice_confiance`, `fourchette_prix_cad`).
4. Préparer le module B2B pour les **notaires, liquidateurs et assureurs** : export PDF horodaté du dossier d'inventaire (avec bouton « Mettre en vente sur Oeuvralis »).
5. Intégrer un flux de paiement en entiercement (*escrow*) en mode test (ex. Stripe Connect) et prévoir les textes de conformité (Loi 25).
