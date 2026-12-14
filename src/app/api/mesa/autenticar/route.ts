
import { NextRequest, NextResponse } from "next/server";
import { verificarTokenMesa } from "@/lib/credencialesMesa";

export async function POST(request: NextRequest) {
    let datos: unknown;

    try {
        const limiteBytes = 2048;
        const reader = request.body?.getReader();

        if (!reader) {
            throw new Error("CUERPO_VACIO");
        }

        const partes: Uint8Array[] = [];
        let totalBytes = 0;

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            totalBytes += value.byteLength;

            if (totalBytes > limiteBytes) {
                await reader.cancel();
                return NextResponse.json(
                    { error: "Solicitud demasiado grande" },
                    { status: 413 }
                );
            }

            partes.push(value);
        }

        const contenido = Buffer.concat(partes);
        datos = JSON.parse(contenido.toString("utf8"));
    } catch {
        return NextResponse.json(
            { error: "Solicitud inválida" },
            { status: 400 }
        );
    }

    if (typeof datos !== "object" || datos === null) {
        return NextResponse.json(
            { error: "Datos inválidos" },
            { status: 400 }
        );
    }

    const { numeroMesa, token, pin } = datos as Record<string, unknown>;

    if (
        typeof numeroMesa !== "string" ||
        !/^\d+$/.test(numeroMesa) ||
        typeof token !== "string" ||
        !/^[a-f0-9]{64}$/i.test(token) ||
        typeof pin !== "string" ||
        !/^\d{4}$/.test(pin)
    ) {
        return NextResponse.json(
            { error: "Datos de acceso inválidos" },
            { status: 400 }
        );
    }

    if (process.env.MESA_AUTH_TEST_MODE === "true") {
        try {
            await verificarTokenMesa(numeroMesa, token);
        } catch (error) {
            console.error("Error verificando acceso de mesa:", error);
        }
    }

    return NextResponse.json(
        { error: "Autenticación todavía no habilitada" },
        { status: 503 }
    );
}
