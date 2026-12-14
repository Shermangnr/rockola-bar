
import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { adminDb } from "@/lib/firebase-admin";

export const DURACION_SESION_MESA = 8 * 60 * 60;

export interface DatosSesionMesa {
    numeroMesa: string;
    tokenHash: string;
    expiraEn: number;
}

export function crearSesionMesa(
    numeroMesa: string,
    tokenHash: string
): string {
    const secreto = process.env.MESA_SESSION_SECRET;

    if (!secreto) {
        throw new Error("Falta configurar MESA_SESSION_SECRET");
    }

    if (!/^\d+$/.test(numeroMesa) ||
        !/^[a-f0-9]{64}$/.test(tokenHash)) {
        throw new Error("Datos de sesión inválidos");
    }

    const datos: DatosSesionMesa = {
        numeroMesa,
        tokenHash,
        expiraEn: Math.floor(Date.now() / 1000) + DURACION_SESION_MESA,
    };

    const contenido = Buffer.from(JSON.stringify(datos))
        .toString("base64url");

    const firma = createHmac("sha256", secreto)
        .update(contenido)
        .digest("base64url");

    return `${contenido}.${firma}`;
}

export function verificarSesionMesa(
    sesion: string
): DatosSesionMesa | null {
    const secreto = process.env.MESA_SESSION_SECRET;

    if (!secreto) {
        throw new Error("Falta configurar MESA_SESSION_SECRET");
    }

    const partes = sesion.split(".");
    if (partes.length !== 2) return null;

    const [contenido, firma] = partes;

    if (!/^[A-Za-z0-9_-]+$/.test(contenido) ||
        !/^[A-Za-z0-9_-]{43}$/.test(firma)) {
        return null;
    }

    const firmaEsperada = createHmac("sha256", secreto)
        .update(contenido)
        .digest();

    const firmaRecibida = Buffer.from(firma, "base64url");

    if (firmaRecibida.length !== firmaEsperada.length ||
        !timingSafeEqual(firmaRecibida, firmaEsperada)) {
        return null;
    }

    try {
        const datos: unknown = JSON.parse(
            Buffer.from(contenido, "base64url").toString("utf8")
        );

        if (typeof datos !== "object" || datos === null) {
            return null;
        }

        const sesionDatos = datos as Partial<DatosSesionMesa>;

        if (typeof sesionDatos.numeroMesa !== "string" ||
            !/^\d+$/.test(sesionDatos.numeroMesa) ||
            typeof sesionDatos.tokenHash !== "string" ||
            !/^[a-f0-9]{64}$/.test(sesionDatos.tokenHash) ||
            typeof sesionDatos.expiraEn !== "number" ||
            !Number.isSafeInteger(sesionDatos.expiraEn)) {
            return null;
        }

        if (sesionDatos.expiraEn <= Math.floor(Date.now() / 1000)) {
            return null;
        }

        return sesionDatos as DatosSesionMesa;
    } catch {
        return null;
    }
}

export async function verificarSesionMesaActiva(
    sesion: string
): Promise<DatosSesionMesa | null> {
    const datos = verificarSesionMesa(sesion);

    if (!datos) return null;

    const accesoRef = adminDb
        .collection("accesosMesas")
        .doc(datos.numeroMesa);

    const accesoSnap = await accesoRef.get();

    if (!accesoSnap.exists) return null;

    const acceso = accesoSnap.data()!;

    if (acceso.activo !== true) return null;

    if (acceso.tokenHash !== datos.tokenHash) {
        return null;
    }

    return datos;
}


