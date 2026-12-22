import { crearTarjetaMesa } from "./tarjetaMesa";

export function abrirTarjetaMesa(
    numeroMesa: number,
    imagenQr: string,
    pin: string
): boolean {
    const tarjeta = crearTarjetaMesa(numeroMesa, imagenQr, pin);
    const ventana = window.open("", "_blank");

    if (!ventana) return false;

    ventana.document.open();
    ventana.document.write(`
        <!DOCTYPE html>
        <html lang="es">
        <head>
            <meta charset="UTF-8">
            <title>Tarjeta Mesa ${numeroMesa}</title>
            <base href="${window.location.origin}/">
            <link rel="stylesheet" href="/tarjeta-mesa.css">
        </head>
        <body>
            ${tarjeta}
            <p style="position:absolute;bottom:4mm;left:0;
                width:100%;text-align:center;color:#ff5555;
                font-size:10px;font-weight:bold">
                DEMOSTRACIÓN - NO VÁLIDO
            </p>
        </body>
        </html>
    `);
    ventana.document.close();

    return true;
}
