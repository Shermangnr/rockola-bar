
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

    return NextResponse.json(
        { error: "Generación de credenciales aún no habilitada" },
        { status: 503 }
    );
}
