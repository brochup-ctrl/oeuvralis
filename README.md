# Oeuvralis — Place de marché québécoise d'œuvres d'art propulsée par l'IA

Portail Web bilingue (**FR/EN**, français par défaut — conforme **Loi 25 Québec**) combinant un frontend **Next.js (TypeScript + Tailwind CSS)** et une API **FastAPI (Python)** connectée à **Gemini Vision (`gemini-helium`)**.

## Fonctionnalités incluses

1. **Catalogue d'œuvres québécoises** (`frontend/src/components/OeuvralisPortal.tsx`) :
   - Recherche plein texte, filtres par catégorie, indice de confiance IA, provenance et statut de contre-expertise (`pending_review` automatique si > 2 500 $ CA ou indice < 70 %).
2. **Simulateur mural 3D protégé** (`frontend/src/components/WallSimulator.tsx`) :
   - Glisser-déposer fluide (souris & mobile), perspective 3D (X/Y/Z), échelle et cadres galerie.
   - Filigrane diagonal transparent **`SIMULATION`** (opacité 16–24 %), clic droit désactivé.
   - Rendu **côté serveur** (`POST /api/simulate-room`) avec incrustation irréversible dans les pixels et métadonnées **EXIF/XMP** (`Generated simulation - Oeuvralis`).
   - Fenêtre de **consentement explicite Loi 25** avant téléversement d'une photo de pièce et purge mémoire immédiate.
3. **Analyse préliminaire IA — Gemini Vision** (`POST /api/analyze-artwork`) :
   - Sortie JSON structurée via l'API Interactions (`google-genai >= 3.8.0`, modèle `gemini-helium`) : artiste, titre, médium, dimensions estimées, OCR des signatures/étiquettes, état physique, anomalies, indice de confiance et fourchette en $ CA.
   - Suppression systématique des métadonnées **EXIF/GPS** sur les photos téléversées par les vendeurs (Loi 25).
   - Avertissement légal obligatoire de non-certification.
4. **Module B2B — Notaires, liquidateurs et assureurs** (`POST /api/b2b/inventory-pdf`) :
   - Création de dossiers d'inventaire successoral/assurance, **export PDF horodaté** (`OEU-B2B-YYYYMMDD-XXXX.pdf`) et publication en un clic **« Mettre en vente sur Oeuvralis »**.
5. **Entiercement (Escrow — Stripe Connect mode test)** (`POST /api/escrow/create-intent`) :
   - Blocage des fonds en entiercement avec consentement Loi 25, suivi des 4 étapes (fonds retenus → expédition assurée → inspection 48 h → libération au vendeur) et verrouillage automatique des œuvres en statut `pending_review`.

## Démarrage rapide

### 1. Backend FastAPI (port 8000)
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env  # Renseignez votre GEMINI_API_KEY
uvicorn main:app --reload --port 8000
```

### 2. Frontend Next.js (port 3000)
```bash
cd frontend
npm install
npm run dev
```

Le frontend proxifie automatiquement `/api/*` vers `http://127.0.0.1:8000/api/*` (configurable via `BACKEND_URL`).
