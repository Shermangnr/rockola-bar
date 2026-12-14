import "server-only";
import { adminDb } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";

export async function cancelarCancionConReembolso(
    cancionId: string,
    numeroMesa: string
) {
    return adminDb.runTransaction(async (transaction) => {
        const cancionRef = adminDb.collection("colaCanciones").doc(cancionId);
        const mesaRef = adminDb.collection("mesas").doc(numeroMesa);

        const cancionSnap = await transaction.get(cancionRef);
        const mesaSnap = await transaction.get(mesaRef);

        if (!cancionSnap.exists) throw new Error("CANCION_NO_EXISTE");
        if (!mesaSnap.exists) throw new Error("MESA_NO_EXISTE");

        const cancion = cancionSnap.data()!;

        if (cancion.estado !== "pendiente") {
            throw new Error("CANCION_NO_PENDIENTE");
        }

        if (String(cancion.mesaId) !== numeroMesa) {
            throw new Error("MESA_NO_COINCIDE");
        }

        transaction.delete(cancionRef);
        transaction.update(mesaRef, {
            creditosDisponibles: FieldValue.increment(1)
        });

        return { ok: true };
    });
}
