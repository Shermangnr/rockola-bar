import "server-only";
import { adminAuth } from "@/lib/firebase-admin";

export async function verificarAdministrador(
    idToken: string
): Promise<string | null> {
    const uidPermitido = process.env.ADMIN_UID;

    if (!uidPermitido || !idToken) {
        return null;
    }

    try {
        const usuario =await adminAuth.verifyIdToken(
            idToken,
            true
        );

        if (usuario.uid !== uidPermitido) {
            return null;
        }

        return usuario.uid;
    } catch {
        return null;
    }
}