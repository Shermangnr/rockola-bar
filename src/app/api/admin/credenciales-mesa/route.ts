
import { NextRequest, NextResponse } from "next/server";
import { verificarAdministrador } from "@/lib/autorizacionAdmin";
import { crearCredencialesMesa } from "@/lib/credencialesMesa";
import { crearEnlaceMesa } from "@/lib/enlaceMesa";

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

    // No habilitar hasta disponer del flujo administrativo de entrega.
    const generacionHabilitada = false;

    if (!generacionHabilitada) {
        return NextResponse.json(
            { error: "Generación de credenciales aún no habilitada" },
            { status: 503 }
        );
    }

    try {
        const origenPublico = process.env.ROCKOLA_PUBLIC_URL;

        if (!origenPublico) {
            return NextResponse.json(
                { error: "URL pública no configurada" },
                { status: 503 }
            );
        }

        try {
            const url = new URL(origenPublico);

            if (
                url.protocol !== "https:" ||
                !url.hostname ||
                url.username ||
                url.password
            ) {
                throw new Error("URL_INVALIDA");
            }
        } catch {
            return NextResponse.json(
                { error: "URL pública inválida o sin HTTPS" },
                { status: 503 }
            );
        }

        const credenciales = await crearCredencialesMesa(numeroMesa);

        const enlace = crearEnlaceMesa(
            numeroMesa,
            credenciales.token,
            origenPublico
        );

        return NextResponse.json(
            { numeroMesa, enlace, ...credenciales },
            {
                status: 201,
                headers: { "Cache-Control": "no-store" }
            }
        );
    } catch (error) {
        const mensaje = error instanceof Error ? error.message : "";

        if (mensaje === "MESA_NO_EXISTE" ||
            mensaje === "ACCESO_YA_EXISTE") {
            return NextResponse.json(
                { error: mensaje },
                { status: 409 }
            );
        }

        console.error("Error al generar credenciales de mesa");

        return NextResponse.json(
            { error: "No se pudieron generar las credenciales" },
            { status: 500 }
        );
    }

}
