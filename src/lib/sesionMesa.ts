
import "server-only";
import { createHmac } from "node:crypto";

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
