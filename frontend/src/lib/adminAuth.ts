import { NextRequest } from "next/server";
import firebaseConfig from "@/lib/firebase-applet-config.json";

export const ALLOWED_ADMIN_EMAIL = (
  process.env.B2B_ADMIN_EMAIL || "brochu.p@gmail.com"
).toLowerCase();

export async function verifyAdminRequest(
  req: NextRequest
): Promise<{ ok: true; email: string } | { ok: false; status: number; detail: string }> {
  const authHeader = req.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    return { ok: false, status: 401, detail: "Authentification administrateur requise." };
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    return { ok: false, status: 401, detail: "Jeton d'authentification manquant." };
  }

  try {
    const verifyRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!verifyRes.ok) {
      return { ok: false, status: 401, detail: "Session expirée ou jeton invalide. Veuillez vous reconnecter." };
    }
    const data = await verifyRes.json();
    const user = data?.users?.[0];
    const email = String(user?.email || "").toLowerCase();
    const verified = Boolean(user?.emailVerified);
    if (!email || !verified || email !== ALLOWED_ADMIN_EMAIL) {
      return {
        ok: false,
        status: 403,
        detail: "Accès refusé : cet espace est réservé au compte administrateur autorisé.",
      };
    }
    return { ok: true, email };
  } catch {
    return { ok: false, status: 401, detail: "Impossible de vérifier la session Firebase Auth." };
  }
}
