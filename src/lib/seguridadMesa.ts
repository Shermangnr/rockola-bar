
import "server-only";
import { randomBytes, randomInt, createHash, createHmac, timingSafeEqual } from "node:crypto";

export function generarTokenMesa(): string {
    return randomBytes(32).toString("hex");
}

export function obtenerHashToken(token: string): string {
    return createHash("sha256")
        .update(token)
        .digest("hex");
}

export function generarPinMesa(): string {
    return randomInt(0, 10000)
    .toString()
    .padStart(4, "0");
}

export function obtenerHashPin(
    numeroMesa: string,
    pin: string
): string {
    const secreto = process.env.MESA_PIN_SECRET;

    if (!secreto) {
        throw new Error("Falta configurar MESA_PIN_SECRET");
    }

    return createHmac("sha256", secreto)
    .update(`${numeroMesa}:${pin}`)
    .digest("hex");
}

export function verificarPinMesa(
    numeroMesa: string,
    pin: string,
    hashGuardado: string
): boolean {
    if (!/^\d{4}$/.test(pin)) return false;
    if (!/^[a-f0-9]{64}$/i.test(hashGuardado)) return false;

    const hashCalculado = Buffer.from(
        obtenerHashPin(numeroMesa, pin),
        "hex"
    );

    const hashEsperado = Buffer.from(hashGuardado, "hex");

    return timingSafeEqual(hashCalculado, hashEsperado);
}

