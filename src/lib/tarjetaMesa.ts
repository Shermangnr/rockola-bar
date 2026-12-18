export function crearTarjetaMesa(
    numeroMesa: number,
    imagenQr: string,
    pin: string
): string {
    if (!Number.isInteger(numeroMesa) || numeroMesa < 1 ||
        !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(imagenQr) ||
        !/^\d{4}$/.test(pin)) {
        throw new Error("Datos de tarjeta inválidos");
    }

    return `
        <article class="tarjeta">
            <img class="logo" src="/logo-la-oficina.jpg" alt="La Oficina" />
            <h1>LA OFICINA</h1>
            <p>ROCKOLA DIGITAL</p>
            <h2>MESA ${numeroMesa}</h2>
            <img class="qr" src="${imagenQr}" alt="Código QR" />
            <p>ESCANEA PARA PEDIR TU MÚSICA</p>
            <small>CÓDIGO DE ACCESO</small>
            <strong>${pin}</strong>
            <footer>HORAS EXTRAS ASEGURADAS</footer>
        </article>
    `;
}
