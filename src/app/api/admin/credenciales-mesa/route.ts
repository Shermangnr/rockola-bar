
import { NextRequest, NextResponse } from "next/server";
import { verificarAdministrador } from "@/lib/autorizacionAdmin";

export async function POST(request: NextRequest) {
    const autorizacion = request.headers.get("authorization");

    if (!autorizacion?.startsWith("Bearer ")) {
        return NextResponse.json(
            { error: "No autorizado" },
            { status: 401 }
        );
    }

    const idToken = autorizacion.slice(7).trim();

    if (!idToken) {
        return NextResponse.json(
            { error: "No autorizado" },
            { status: 401 }
        );
    }

    const administrador = await verificarAdministrador(idToken);

    if (!administrador) {
        return NextResponse.json(
            { error: "No autorizado" },
            { status: 401 }
        );
    }

    let datos: unknown;

    try {

        const reader = request.body?.getReader();
        if (!reader) throw new Error("CUERPO_VACIO");

        const partes: Uint8Array[] = [];
        let totalBytes = 0;

        while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            totalBytes += value.byteLength;

            if (totalBytes > 1024) {
                await reader.cancel();
                return NextResponse.json(
                    { error: "Solicitud demasiado grande" },
                    { status: 413 }
                );
            }

            partes.push(value);
        }

        const contenido = Buffer.concat(partes).toString("utf8");


        datos = JSON.parse(contenido);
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

    const { numeroMesa } = datos as Record<string, unknown>;

    if (
        typeof numeroMesa !== "string" ||
        !/^[1-9]\d{0,3}$/.test(numeroMesa)
    ) {
        return NextResponse.json(
            { error: "Número de mesa inválido" },
            { status: 400 }
        );
    }


    return NextResponse.json(
        { error: "Generación de credenciales aún no habilitada" },
        { status: 503 }
    );
}
