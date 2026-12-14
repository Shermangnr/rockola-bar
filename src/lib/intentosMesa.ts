import "server-only";
import { createHash } from "node:crypto";
import { adminDb } from "./firebase-admin";

export const MAX_INTENTOS_MESA = 5;
export const VENTANA_INTENTOS_MS = 15 * 60 * 1000;

export function construirClaveControlMesa(
    numeroMesa: string,
    token: string
): string {
    const tokenHash = createHash("sha256")
    .update(token)
    .digest("hex");

    return `mesa:${numeroMesa}:token:${tokenHash}`;
}

export interface EstadoIntentosMesa {
    intentosFallidos: number;
    ventanaInicio: number;
}

export function evaluarIntentosMesa(
    estado: EstadoIntentosMesa,
    ahora: number = Date.now()
): { bloqueado: boolean; intentosRestantes: number } {
    const ventanaVencida =
    ahora - estado.ventanaInicio >= VENTANA_INTENTOS_MS;

    const intentos = ventanaVencida
        ? 0
        : estado.intentosFallidos;

    return {
        bloqueado: intentos >= MAX_INTENTOS_MESA,
        intentosRestantes: Math.max(0, MAX_INTENTOS_MESA - intentos),
    };
}


export async function registrarIntentoFallidoMesa(
    claveControl: string
) {
    const id = createHash("sha256")
        .update(claveControl)
        .digest("hex");

    const ref = adminDb.collection("intentosAccesoMesa").doc(id);

    return adminDb.runTransaction(async (transaction) => {
        const snap = await transaction.get(ref);
        const ahora = Date.now();
        const datos = snap.data() as EstadoIntentosMesa | undefined;

        const ventanaVencida = !datos ||
            ahora - datos.ventanaInicio >= VENTANA_INTENTOS_MS;

        const estado: EstadoIntentosMesa = {
            intentosFallidos: ventanaVencida
                ? 0
                : datos.intentosFallidos,
            ventanaInicio: ventanaVencida
                ? ahora
                : datos.ventanaInicio,
        };

        const evaluacion = evaluarIntentosMesa(estado, ahora);
        if (evaluacion.bloqueado) return evaluacion;

        estado.intentosFallidos += 1;
        transaction.set(ref, estado);

        return evaluarIntentosMesa(estado, ahora);
    });
}

export async function consultarBloqueoMesa(
    claveControl: string
): Promise<{ bloqueado: boolean; intentosRestantes: number}> {
    const id = createHash("sha256")
    .update(claveControl)
    .digest("hex");

    const ref = adminDb.collection("intentosAccesoMesa").doc(id);
    const snap = await ref.get();

    if (!snap.exists) {
        return {
            bloqueado: false,
            intentosRestantes: MAX_INTENTOS_MESA,
        };
    }

    const estado =snap.data() as EstadoIntentosMesa;
    return evaluarIntentosMesa(estado);
}


export async function reservarIntentoMesa(
    claveControl: string
): Promise<boolean> {
    const id = createHash("sha256")
        .update(claveControl)
        .digest("hex");

    const ref = adminDb.collection("intentosAccesoMesa").doc(id);

    return adminDb.runTransaction(async (transaction) => {
        const snap = await transaction.get(ref);
        const ahora = Date.now();
        const datos = snap.data() as EstadoIntentosMesa | undefined;

        const vencida = !datos ||
            ahora - datos.ventanaInicio >= VENTANA_INTENTOS_MS;

        const intentos = vencida ? 0 : datos.intentosFallidos;

        if (intentos >= MAX_INTENTOS_MESA) {
            return false;
        }

        transaction.set(ref, {
            intentosFallidos: intentos + 1,
            ventanaInicio: vencida ? ahora : datos!.ventanaInicio,
        });

        return true;
    });
}
