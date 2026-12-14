import "server-only";

export const MAX_INTENTOS_MESA = 5;
export const VENTANA_INTENTOS_MS = 15 * 60 * 1000;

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
