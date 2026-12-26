# Architecture technique — Oeuvralis

## 1. Vue d'ensemble
- **Frontend :** Next.js / React (prototype initial fourni en HTML5/Canvas/CSS 3D).
- **Backend :** FastAPI (Python 3.11+).
- **IA multimodale :** `google-genai` (OCR des signatures/étiquettes au verso, détection d'anomalies physiques, synthèse bilingue FR/EN).
- **Stockage médias :** Google Cloud Storage / S3 avec URL signées à durée limitée.
- **Paiements :** Intégration *escrow* / entiercement (Stripe Connect ou équivalent canadien).

## 2. Protection contre la copie et la fausse représentation (`SIMULATION`)
L'objectif est d'empêcher un client (ou un tiers) de faire passer une prévisualisation murale pour une photo réelle d'une toile déjà en sa possession.

| Couche | Mesure de protection | Raison |
| --- | --- | --- |
| **Rendu visuel (Canvas / CSS 3D)** | Filigrane diagonal répété **`SIMULATION`** semi-transparent (opacité ~0.20, texte blanc avec contour/ombre sombre subtile) couvrant l'ensemble de la scène et de la toile. | Demeure lisible sur fonds clairs comme foncés sans cacher la composition ni les couleurs. |
| **Incrustation serveur (Pillow)** | `/api/simulate-room` fusionne la toile et le mot **`SIMULATION`** directement dans les pixels de l'image finale avant l'envoi. | Impossible à supprimer via les outils de développement du navigateur (Inspect Element). |
| **Métadonnées** | Insertion de tags textuels dans l'image (`Oeuvralis - SIMULATION`). | Traçabilité basique en cas de rediffusion. |
| **Résolution limitée** | Limiter l'aperçu simulé (ex. max 1 400 px de large) et désactiver le clic droit trivial. | Réduit la valeur d'une capture d'écran pour de la contrefaçon ou de l'impression. |

## 3. Flux IA d'analyse d'œuvre (`/api/analyze-artwork`)
- **Règle d'affaires critique :** l'IA ne « certifie » jamais légalement l'authenticité d'une œuvre. Elle génère un **indice de confiance** et un **rapport préliminaire d'état**; la validation finale au-delà d'un seuil de prix (ex. 2 500 $) ou en cas d'alerte est confiée à un évaluateur humain partenaire.
- **Sortie JSON structurée :** artiste, médium, annotations OCR (signature, étiquettes de galerie au verso), état physique, fourchette de prix estimée ($ CA), avertissements éventuels.

## 4. Conformité Québec (Loi 25)
- Consentement explicite avant le téléversement d'une photo de pièce (pouvant contenir des éléments privés du domicile).
- Purge automatique optionnelle des photos de pièces après la session de simulation (aucune conservation permanente sans accord).
- Documentation bilingue (français par défaut).
