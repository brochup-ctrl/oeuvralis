# Liste de contrôle de mise en production — Oeuvralis

## 1. État actuel (Pré-production active sur Google Cloud Starter Tier)
- **URL en ligne** : https://oeuvralis-quebec.cloud.run (et https://oeuvralis-939863183871.us-west2.run.app)
- **Projet Google Cloud** : `nomadic-concept-q3zd3` (région `us-west2`)
- **Base de données** : Cloud Firestore Enterprise (`oeuvralis-db`) avec règles de sécurité auditées (`firestore.rules`)
- **Authentification** : Firebase Auth (Google Sign-In) autorisé sur les domaines Cloud Run
- **Mode démo / sandbox** : **désactivé** (aucun résultat factice IA, aucune simulation d'entiercement, formulaire B2B vierge)

## 2. Activation des clés secrètes (Gemini Vision & Stripe Connect)
Sur le Starter Tier gratuit, Secret Manager est désactivé. Pour passer en production commerciale :
1. Mettez à niveau le projet Google Cloud vers un compte de facturation standard.
2. Créez les secrets dans **Secret Manager** :
   - `GEMINI_API_KEY` (clé API Google AI Studio)
   - `STRIPE_SECRET_KEY` (clé secrète Stripe Connect Canada `sk_live_...`)
3. Montez les secrets sur Cloud Run via `--set-secrets="GEMINI_API_KEY=GEMINI_API_KEY:latest,STRIPE_SECRET_KEY=STRIPE_SECRET_KEY:latest"`.

## 3. Nom de domaine personnalisé (`oeuvralis.ca` / `oeuvralis.com`)
1. Confirmez l'absence de doublon au **REQ** et à l'**OPIC**, puis enregistrez `oeuvralis.ca` et `oeuvralis.com`.
2. Associez `oeuvralis.ca` à votre service Cloud Run (après mise à niveau facturation) et ajoutez `oeuvralis.ca` aux domaines autorisés de Firebase Auth.

## 4. Conformité Québec (Loi 25 & Loi 96)
- Remplacez l'adresse courriel générique du **Responsable de la protection des renseignements personnels (RPRP)** dans la politique de confidentialité par votre nom et courriel officiel.
- Faites réviser les Conditions générales d'utilisation (CGU) et la clause de non-certification IA par un avocat québécois avant d'accepter les premiers paiements réels.
