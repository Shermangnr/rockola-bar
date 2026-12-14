
import "server-only";
import { adminDb } from "@/lib/firebase-admin";
import { FieldValue } from "firebase-admin/firestore";
import { timingSafeEqual } from "node:crypto";
import {
    generarTokenMesa,
    obtenerHashToken,
    generarPinMesa,
    obtenerHashPin,
    verificarPinMesa
} from "@/lib/seguridadMesa";

export async function crearCredencialesMesa(numeroMesa: string) {
    const token = generarTokenMesa();
    const pin = generarPinMesa();

    const mesaRef = adminDb.collection("mesas").doc(numeroMesa);
    const accesoRef = adminDb.collection("accesosMesas").doc(numeroMesa);

    await adminDb.runTransaction(async (transaction) => {
        const mesaSnap = await transaction.get(mesaRef);
        const accesoSnap = await transaction.get(accesoRef);

        if (!mesaSnap.exists) throw new Error("MESA_NO_EXISTE");
        if (accesoSnap.exists) throw new Error("ACCESO_YA_EXISTE");

        transaction.create(accesoRef, {
            tokenHash: obtenerHashToken(token),
            pinHash: obtenerHashPin(numeroMesa, pin),
            activo: true,
            creadoEn: FieldValue.serverTimestamp()
        });
    });

    return { token, pin };
}


export async function verificarCredencialesMesa(
    numeroMesa: string,
    token: string,
    pin: string
): Promise<boolean> {
    if (!/^\d+$/.test(numeroMesa)) return false;
    if (!/^[a-f0-9]{64}$/i.test(token)) return false;
    if (!/^\d{4}$/.test(pin)) return false;

    const accesoRef = adminDb.collection("accesosMesas").doc(numeroMesa);
    const accesoSnap = await accesoRef.get();

    if (!accesoSnap.exists) return false;

    const acceso = accesoSnap.data()!;

    if (acceso.activo !== true) return false;
    if (!/^[a-f0-9]{64}$/i.test(acceso.tokenHash)) return false;

    const hashRecibido = Buffer.from(obtenerHashToken(token), "hex");
    const hashGuardado = Buffer.from(acceso.tokenHash, "hex");

    if (!timingSafeEqual(hashRecibido, hashGuardado)) return false;

    return verificarPinMesa(numeroMesa, pin, acceso.pinHash);
}

export async function verificarTokenMesa(
    numeroMesa: string,
    token: string
): Promise<boolean> {
    if (!/^\d+$/.test(numeroMesa)) return false;
    if (!/^[a-f0-9]{64}$/i.test(token)) return false;

    const ref = adminDb.collection("accesosMesas").doc(numeroMesa);
    const snap = await ref.get();

    if (!snap.exists) return false;

    const acceso = snap.data()!;

    if (acceso.activo !== true) return false;
    if (!/^[a-f0-9]{64}$/i.test(acceso.tokenHash)) return false;

    const hashRecibido = Buffer.from(obtenerHashToken(token), "hex");
    const hashGuardado = Buffer.from(acceso.tokenHash, "hex");

    return timingSafeEqual(hashRecibido, hashGuardado);
}


