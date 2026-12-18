
import "server-only";

export function crearEnlaceMesa(
    numeroMesa: string,
    token: string,
    origenPublico: string
): string {
    if (!/^[1-9]\d{0,3}$/.test(numeroMesa)) {
        throw new Error("Número de mesa inválido");
    }

    if (!/^[a-f0-9]{64}$/i.test(token)) {
        throw new Error("Token de mesa inválido");
    }

    const url = new URL(origenPublico);

    if (url.protocol !== "https:") {
        throw new Error("Se requiere una URL HTTPS");
    }

    url.pathname = `/mesa/${numeroMesa}`;
    url.search = "";
    url.hash = `token=${token}`;

    return url.toString();
}
