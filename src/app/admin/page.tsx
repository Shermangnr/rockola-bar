"use client";

import { useEffect, useState } from "react";
import { collection, query, onSnapshot, doc, updateDoc, deleteDoc, writeBatch, orderBy, setDoc, serverTimestamp, addDoc } from "firebase/firestore";
import { signInWithEmailAndPassword, onAuthStateChanged, signOut, User } from "firebase/auth";
import { auth, db } from "@/lib/firebase";
import Swal from "sweetalert2";
import QRCode from "qrcode";
import { abrirTarjetaMesa } from "@/lib/imprimirTarjetaMesa";

interface Mesa { id: string; numero: number; creditosDisponibles: number; }
interface Cancion { id: string; titulo: string; artista: string; genero: string; mesaId: string; estado: "pendiente" | "reproducida" | "error"; creadaEn: any; }
interface Publicidad { activa: boolean; imagen: string | null; }
interface VideoYoutube { id: string; titulo: string; canal: string; miniatura: string; }

export default function PanelAdmin() {
  const [usuario, setUsuario] = useState<User | null>(null);
  const [cargandoAuth, setCargandoAuth] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const [mesas, setMesas] = useState<Mesa[]>([]);
  const [canciones, setCanciones] = useState<Cancion[]>([]);
  const [publicidad, setPublicidad] = useState<Publicidad | null>(null);

  const [autoDjActivo, setAutoDjActivo] = useState(false);
  const [busquedaDj, setBusquedaDj] = useState("");
  const [resultadosDj, setResultadosDj] = useState<VideoYoutube[]>([]);
  const [buscandoDj, setBuscandoDj] = useState(false);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setUsuario(user);
      setCargandoAuth(false);
    });
    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (!usuario) return;

    const qMesas = query(collection(db, "mesas"));
    const unsubMesas = onSnapshot(qMesas, (snapshot) => {
      const ms = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as Mesa));
      ms.sort((a, b) => a.numero - b.numero);
      setMesas(ms);
    });

    const qCanciones = query(collection(db, "colaCanciones"), orderBy("creadaEn", "asc"));
    const unsubCanciones = onSnapshot(qCanciones, (snapshot) => {
      const cs = snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as Cancion));
      setCanciones(cs);
    });

    const unsubPub = onSnapshot(doc(db, "sistema", "publicidad"), (docSnap) => {
      if (docSnap.exists()) setPublicidad(docSnap.data() as Publicidad);
    });

    const unsubConfig = onSnapshot(doc(db, "sistema", "configuracion"), (docSnap) => {
      if (docSnap.exists()) setAutoDjActivo(docSnap.data().autoDjActivo || false);
    });

    return () => { unsubMesas(); unsubCanciones(); unsubPub(); unsubConfig(); };
  }, [usuario]);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    try { await signInWithEmailAndPassword(auth, email, password); }
    catch (error) { Swal.fire({ title: "Error", text: "Credenciales incorrectas", icon: "error", background: "#1a1a1c", color: "#fff" }); }
  }

  async function logout() { await signOut(auth); }

  // ================== GESTIÓN DE MESAS ==================

  async function crearNuevaMesa() {
    const { value: numeroStr } = await Swal.fire({
      title: "Crear Nueva Mesa", input: "number", inputLabel: "Ingresa el número de la mesa", inputPlaceholder: "Ej: 4",
      showCancelButton: true, confirmButtonText: "Crear Mesa", cancelButtonText: "Cancelar", background: "#1a1a1c", color: "#fff", confirmButtonColor: "#eab308", cancelButtonColor: "#262626",
      inputValidator: (value) => {
        if (!value) return "Debes ingresar un número";
        if (parseInt(value) <= 0) return "El número debe ser mayor a 0";
        if (mesas.some(m => m.numero === parseInt(value))) return "¡Esta mesa ya existe!";
      }
    });
    if (numeroStr) {
      try {
        await setDoc(doc(db, "mesas", String(parseInt(numeroStr))), { numero: parseInt(numeroStr), creditosDisponibles: 0, ventanaInicio: serverTimestamp() });
        Swal.fire({ title: "¡Mesa Creada!", icon: "success", timer: 1500, showConfirmButton: false, background: "#1a1a1c", color: "#fff" });
      } catch (error) { Swal.fire({ title: "Error", text: "No se pudo crear la mesa.", icon: "error", background: "#1a1a1c", color: "#fff" }); }
    }
  }

  async function eliminarMesa(mesaId: string, numero: number) {
    const confirmar = await Swal.fire({
      title: `¿Eliminar Mesa ${numero}?`, text: "Se borrará su acceso y sus créditos disponibles.", icon: "warning",
      showCancelButton: true, confirmButtonColor: "#ff4d4f", cancelButtonColor: "#262626", background: "#1a1a1c", color: "#fff", confirmButtonText: "Sí, eliminar", cancelButtonText: "Cancelar"
    });
    if (confirmar.isConfirmed) {
      try {
        await deleteDoc(doc(db, "mesas", mesaId));
        Swal.fire({ title: "¡Mesa eliminada!", icon: "success", timer: 1500, showConfirmButton: false, background: "#1a1a1c", color: "#fff" });
      } catch (error) { Swal.fire({ title: "Error", text: "Hubo un problema al eliminar.", icon: "error", background: "#1a1a1c", color: "#fff" }); }
    }
  }

  async function ajustarCreditos(mesaId: string, cantidad: number) {
    const ref = doc(db, "mesas", mesaId);
    const mesa = mesas.find((m) => m.id === mesaId);
    if (!mesa) return;
    await updateDoc(ref, { creditosDisponibles: Math.max(0, mesa.creditosDisponibles + cantidad) });
  }

  async function probarAccesoQr(numeroMesa: number) {
    try {
      const usuarioActual = auth.currentUser;
      if (!usuarioActual) throw new Error("Sin sesión");

      const token = await usuarioActual.getIdToken();

      const respuesta = await fetch("/api/admin/credenciales-mesa", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ numeroMesa: String(numeroMesa) }),
      });

      await Swal.fire({
        title: "Prueba de acceso QR",
        text: `Respuesta del servidor: HTTP ${respuesta.status}`,
        icon: respuesta.status === 503 ? "success" : "warning",
        background: "#1a1a1c",
        color: "#ffffff",
      });
    } catch {
      Swal.fire({
        title: "Error",
        text: "No se pudo verificar el acceso administrativo.",
        icon: "error",
        background: "#1a1a1c",
        color: "#ffffff",
      });
    }
  }

  async function mostrarVistaPreviaQr(numeroMesa: number) {
    const contenidoPrueba = `ROCKOLA-DEMO-MESA-${numeroMesa}`;

    const imagenQr = await QRCode.toDataURL(contenidoPrueba, {
      width: 220,
      margin: 2,
      errorCorrectionLevel: "H",
      color: {
        dark: "#000000",
        light: "#ffffff",
      },
    });
    await Swal.fire({
      title: `Acceso Mesa ${numeroMesa}`,
      html: `
            <div style="text-align:center">
                <img
                  src="/logo-la-oficina.jpg"
                  alt="Logo La Oficina"
                  style="width:76px;height:76px;object-fit:contain;
                  margin:0 auto 12px;border-radius:50%"
                />
                <p style="color:#eab308;font-weight:bold;
                  letter-spacing:2px;margin-bottom:10px">
                  LA OFICINA
                </p>
                <p style="color:#eab308;font-weight:bold">
                    VISTA PREVIA - SIN ACTIVAR
                </p>
                <div style="margin:16px auto;text-align:center">
                  <img
                    src="${imagenQr}"
                    alt="QR de demostración de Mesa ${numeroMesa}"
                    style="width:220px;max-width:100%;
                    margin:auto;border-radius:12px"
                  />
                </div>
                <p>Código de acceso de ejemplo</p>
                <h2 style="font-size:30px;font-weight:bold;
                    letter-spacing:8px">4826</h2>
                <p style="color:#aaa;font-size:12px">
                    El código real será fijo para esta mesa.
                </p>
            </div>
        `,
      confirmButtonText: "Cerrar vista previa",
      confirmButtonColor: "#eab308",
      background: "#1a1a1c",
      color: "#ffffff",
      width: "min(420px, calc(100vw - 32px))",
    });
  }

  async function imprimirTarjetaDemo(numeroMesa: number) {
    try {
      const imagenQr = await QRCode.toDataURL(
        `ROCKOLA-DEMO-MESA-${numeroMesa}`,
        { width: 300, margin: 2, errorCorrectionLevel: "H" }
      );

      const abierta = abrirTarjetaMesa(
        numeroMesa,
        imagenQr,
        "4826"
      );

      if (!abierta) {
        await Swal.fire({
          title: "Ventana bloqueada",
          text: "Permite las ventanas emergentes para localhost.",
          icon: "warning",
          background: "#1a1a1c",
          color: "#ffffff",
        });
      }
    } catch {
      await Swal.fire({
        title: "Error",
        text: "No se pudo preparar la tarjeta.",
        icon: "error",
        background: "#1a1a1c",
        color: "#ffffff",
      });
    }
  }

  // ================== GESTIÓN DE CANCIONES Y AUTO-DJ ==================

  async function buscarVideosDj() {
    if (!busquedaDj.trim()) return;
    setBuscandoDj(true);
    setResultadosDj([]);
    try {
      const res = await fetch(`/api/buscar-canciones?q=${encodeURIComponent(busquedaDj)}`);
      const data = await res.json();
      if (res.ok) setResultadosDj(data.videos);
    } catch (error) { console.error(error); }
    setBuscandoDj(false);
  }

  // NUEVA LÓGICA DJ: Escribe directo a la DB sin pasar por validación de API
  async function agregarCancionDj(video: VideoYoutube) {
    Swal.fire({ title: "Agregando...", background: "#1a1a1c", color: "#fff", didOpen: () => Swal.showLoading() });
    try {
      await addDoc(collection(db, "colaCanciones"), {
        titulo: video.titulo,
        artista: video.canal,
        genero: "Selección DJ",
        mesaId: "DJ",
        youtubeVideoId: video.id,
        estado: "pendiente",
        creadaEn: serverTimestamp()
      });
      Swal.fire({ title: "Agregada", icon: "success", timer: 1500, showConfirmButton: false, background: "#1a1a1c", color: "#fff" });
      setBusquedaDj("");
      setResultadosDj([]);
    } catch (error) {
      Swal.fire({ title: "Error", text: "No se pudo agregar la canción.", icon: "error", background: "#1a1a1c", color: "#fff" });
    }
  }

  async function eliminarCancion(cancionId: string) {
    await deleteDoc(doc(db, "colaCanciones", cancionId));
  }

  async function limpiarHistorial() {
    const confirmar = await Swal.fire({
      title: "¿Limpiar historial?", text: "Se borrarán todas las canciones reproducidas o con error.", icon: "question",
      showCancelButton: true, confirmButtonColor: "#ff4d4f", cancelButtonColor: "#262626", background: "#1a1a1c", color: "#fff", confirmButtonText: "🧹 Sí, limpiar todo", cancelButtonText: "Cancelar"
    });
    if (!confirmar.isConfirmed) return;
    try {
      const batch = writeBatch(db);
      const reproducidas = canciones.filter(c => c.estado === "reproducida" || c.estado === "error");
      reproducidas.forEach(c => batch.delete(doc(db, "colaCanciones", c.id)));
      await batch.commit();
      Swal.fire({ title: "¡Limpio!", icon: "success", timer: 1500, showConfirmButton: false, background: "#1a1a1c", color: "#fff" });
    } catch (error) { Swal.fire({ title: "Error", text: "Error al limpiar.", icon: "error", background: "#1a1a1c", color: "#fff" }); }
  }

  async function toggleAutoDj() {
    try {
      await setDoc(doc(db, "sistema", "configuracion"), { autoDjActivo: !autoDjActivo }, { merge: true });
    } catch (error) { Swal.fire({ title: "Error", text: "No se pudo cambiar el estado.", icon: "error", background: "#1a1a1c", color: "#fff" }); }
  }

  // ================== PUBLICIDAD ==================

  async function handleImagenPublicidad(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 800000) return Swal.fire({ title: "Error", text: "Máximo 800KB.", icon: "error", background: "#1a1a1c", color: "#fff" });

    const reader = new FileReader();
    reader.onloadend = async () => {
      try {
        await setDoc(doc(db, "sistema", "publicidad"), { imagen: reader.result as string }, { merge: true });
        Swal.fire({ title: "Cargada", icon: "success", timer: 1500, showConfirmButton: false, background: "#1a1a1c", color: "#fff" });
      } catch (error) { Swal.fire({ title: "Error", text: "Hubo un error de escritura.", icon: "error", background: "#1a1a1c", color: "#fff" }); }
    };
    reader.readAsDataURL(file);
  }

  async function eliminarPublicidad() {
    await setDoc(doc(db, "sistema", "publicidad"), { imagen: null, activa: false }, { merge: true });
  }

  async function togglePublicidad() {
    await setDoc(doc(db, "sistema", "publicidad"), { activa: !(publicidad?.activa) }, { merge: true });
  }

  if (cargandoAuth) return <div className="min-h-screen bg-[#0a0a0a]" />;

  if (!usuario) {
    return (
      <div className="min-h-screen bg-[#0a0a0a] flex items-center justify-center p-4">
        <div className="bg-[#121214] border border-neutral-800/80 rounded-2xl p-8 max-w-md w-full shadow-2xl">
          <h1 className="text-2xl font-serif text-white font-bold text-center mb-6">PORTAL DE ADMINISTRACIÓN</h1>
          <form onSubmit={login} className="space-y-4">
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className="w-full bg-[#0a0a0a] border border-neutral-800 text-white rounded-lg py-3 px-4" placeholder="Correo" required />
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} className="w-full bg-[#0a0a0a] border border-neutral-800 text-white rounded-lg py-3 px-4" placeholder="Contraseña" required />
            <button type="submit" className="w-full bg-[#dca54c] text-black font-bold py-3.5 rounded-lg mt-2">ENTRAR AL SISTEMA</button>
          </form>
        </div>
      </div>
    );
  }

  const pendientes = canciones.filter((c) => c.estado === "pendiente");

  return (
    <div className="min-h-screen bg-[#111113] text-white font-sans">

      {/* NAVBAR RESTAURADA */}
      <nav className="bg-[#161618] border-b border-neutral-800 px-6 py-3 flex flex-col md:flex-row justify-between items-center gap-4 sticky top-0 z-40">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-full border border-yellow-500/30 overflow-hidden flex items-center justify-center bg-[#0a0a0a]">
            <img src="/logo-la-oficina.jpg" alt="Logo" className="w-full h-full object-contain scale-110" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="font-serif font-bold text-yellow-500 text-lg tracking-wide uppercase">La Oficina</h1>
              <span className="text-neutral-600">|</span>
              <span className="text-neutral-300 font-medium">Panel de Administrador</span>
            </div>
            <div className="flex items-center gap-3 text-xs text-neutral-400 mt-0.5">
              <span className="flex items-center gap-1"><span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span> En vivo</span>
              <span>•</span>
              <span>Rockola Digital Conectada</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-6">
          <div className="hidden md:flex bg-[#0a0a0a] border border-neutral-800 rounded-full px-4 py-1.5 text-sm gap-4">
            <span className="flex items-center gap-2 text-neutral-300">💿 <strong className="text-white">{pendientes.length}</strong> temas listados</span>
            <span className="text-neutral-700">|</span>
            <span className="flex items-center gap-2 text-neutral-300">🪑 <strong className="text-white">{mesas.filter(m => m.creditosDisponibles > 0).length}</strong> mesas con saldo</span>
          </div>

          <div className="flex items-center gap-4">
            <div className="text-right hidden sm:block">
              <p className="text-sm font-bold text-white">Gerencia / Dj Master</p>
              <p className="text-xs text-yellow-600">Turno Nocturno</p>
            </div>
            <div className="w-10 h-10 rounded-full bg-[#dca54c] text-black flex items-center justify-center text-lg font-bold">
              👤
            </div>
            <button onClick={logout} className="border border-neutral-700 hover:bg-neutral-800 px-4 py-2 rounded-lg text-sm font-medium transition-colors flex items-center gap-2">
              <span className="text-red-400">↪</span> Cerrar sesión
            </button>
          </div>
        </div>
      </nav>

      <div className="p-6 max-w-[1600px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6">

        {/* COLUMNA IZQUIERDA */}
        <div className="lg:col-span-4 flex flex-col gap-4">

          {/* Módulo Mesas */}
          {/* Módulo Mesas */}
          <div className="bg-[#161618] border border-neutral-800 rounded-2xl p-6 flex flex-col max-h-[45vh]">
            <div className="flex justify-between items-start mb-6 shrink-0">
              <div>
                <h2 className="text-lg font-bold flex items-center gap-2 text-white">
                  <span className="text-yellow-500">🪑</span> Estado de Mesas
                </h2>
                <p className="text-sm text-neutral-400 mt-1">Control de saldo para peticiones</p>
              </div>
              <button onClick={crearNuevaMesa} className="border border-yellow-600/50 text-yellow-500 hover:bg-yellow-600/10 px-4 py-2 rounded-lg text-sm font-bold transition-colors">
                + Nueva Mesa
              </button>
            </div>

            <div className="flex-1 overflow-y-auto custom-scrollbar flex flex-col gap-3 pr-2">
              {mesas.map((m) => {
                const tieneSaldo = m.creditosDisponibles > 0;
                return (
                  <div key={m.id} className="bg-[#1a1a1c] border border-neutral-800/60 rounded-xl p-4 flex items-center justify-between">
                    <div className="flex items-center gap-5">
                      {/* Círculo con borde amarillo y número */}
                      <div className="w-12 h-12 rounded-full border border-yellow-500/50 text-yellow-500 flex items-center justify-center font-bold text-lg font-mono bg-transparent shrink-0">
                        {String(m.numero).padStart(2, '0')}
                      </div>
                      <div>
                        <p className="font-bold text-white text-base mb-1.5">Mesa {m.numero}</p>
                        {tieneSaldo ? (
                          <span className="border border-emerald-500/50 text-emerald-500 text-[10px] uppercase tracking-widest font-bold px-2 py-0.5 rounded">
                            Ocupada
                          </span>
                        ) : (
                          <span className="border border-neutral-600 text-neutral-400 text-[10px] uppercase tracking-widest font-bold px-2 py-0.5 rounded">
                            Sin créditos
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-4">
                      {/* Controles de saldo estilo outline */}
                      <button
                        onClick={() => probarAccesoQr(m.numero)}
                        className="text-xs text-yellow-500 hover:text-yellow-400"
                        title="Probar autorización para generar QR"
                      >
                        Probar QR
                      </button>
                      <button
                        onClick={() => mostrarVistaPreviaQr(m.numero)}
                        className="text-xs text-neutral-400 hover:text-yellow-500"
                        title="Vista previa del acceso a mesa"
                      >
                        Vista previa
                      </button>
                      <button
                        onClick={() => imprimirTarjetaDemo(m.numero)}
                        className="text-xs text-yellow-500 hover:text-yellow-400"
                        title="Abrir tarjeta de demostración"
                      >
                        Imprimir
                      </button>
                      <div className="flex items-center border border-neutral-700 rounded-lg overflow-hidden bg-transparent">
                        <button onClick={() => ajustarCreditos(m.id, -1)} className="px-3 py-2 text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors border-r border-neutral-700 font-bold">−</button>
                        <span className="px-4 py-2 font-bold text-white min-w-[3rem] text-center">{m.creditosDisponibles}</span>
                        <button onClick={() => ajustarCreditos(m.id, 1)} className="px-3 py-2 text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors border-l border-neutral-700 font-bold">+</button>
                      </div>
                      {/* Botón Eliminar (Papelera) */}
                      <button
                        onClick={() => eliminarMesa(m.id, m.numero)}
                        title="Eliminar Mesa"
                        className="text-neutral-500 hover:text-red-500 transition-colors p-1"
                      >
                        <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                        </svg>
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Módulo Buscador DJ */}
          <div className="bg-[#161618] border border-neutral-800 rounded-2xl p-5">
            <h2 className="text-base font-bold mb-3"><span className="text-yellow-500">🎧</span> Buscador DJ</h2>
            <div className="flex gap-2 mb-3">
              <input type="text" value={busquedaDj} onChange={(e) => setBusquedaDj(e.target.value)} onKeyDown={(e) => e.key === "Enter" && buscarVideosDj()} placeholder="Agregar canción..." className="flex-1 bg-[#1a1a1c] border border-neutral-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-yellow-500/50 transition-colors" />
              <button onClick={buscarVideosDj} disabled={buscandoDj} className="bg-yellow-500 hover:bg-yellow-400 transition-colors text-black px-3 py-2 rounded-lg text-sm font-bold">Buscar</button>
            </div>
            {resultadosDj.length > 0 && (
              <div className="max-h-40 overflow-y-auto custom-scrollbar flex flex-col gap-2 pr-1">
                {resultadosDj.map((v) => (
                  <div key={v.id} className="bg-[#1a1a1c] border border-neutral-800 p-2 rounded-lg flex items-center justify-between gap-2">
                    <div className="flex-1 min-w-0">
                      <p className="text-xs font-bold truncate">{v.titulo}</p>
                      <p className="text-[10px] text-neutral-400 truncate">{v.canal}</p>
                    </div>
                    <button onClick={() => agregarCancionDj(v)} className="bg-neutral-800 text-yellow-500 px-2 py-1 rounded text-xs font-bold hover:bg-neutral-700 transition-colors shrink-0">Agregar</button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Módulo Publicidad */}
          <div className="bg-[#161618] border border-neutral-800 rounded-2xl p-5">
            <div className="flex justify-between items-center mb-3">
              <h2 className="text-base font-bold"><span className="text-yellow-500">🖼️</span> Publicidad</h2>
              <button onClick={togglePublicidad} className={`px-2 py-1 rounded text-[10px] font-bold border transition-colors ${publicidad?.activa ? 'bg-emerald-500/20 text-emerald-500 border-emerald-500/30' : 'bg-neutral-800 text-neutral-400 border-neutral-700'}`}>
                {publicidad?.activa ? 'ACTIVA' : 'INACTIVA'}
              </button>
            </div>
            <input type="file" accept="image/*" onChange={handleImagenPublicidad} className="block w-full text-xs text-neutral-400 file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:bg-yellow-500/10 file:text-yellow-500 cursor-pointer mb-2 transition-colors" />
            {publicidad?.imagen && (
              <div className="flex items-center justify-between mt-2 gap-2">
                <img src={publicidad.imagen} className="h-12 w-20 object-cover rounded border border-neutral-800" />
                <button onClick={eliminarPublicidad} className="text-xs text-red-500 border border-red-500/30 px-3 py-1.5 rounded hover:bg-red-500/10 transition-colors font-bold">Quitar</button>
              </div>
            )}
          </div>
        </div>

        {/* COLUMNA DERECHA: COLA DE CANCIONES */}
        <div className="lg:col-span-8 bg-[#161618] border border-neutral-800 rounded-2xl p-6 flex flex-col min-h-[70vh]">
          <div className="flex justify-between items-center mb-6 shrink-0 border-b border-neutral-800 pb-4">
            <div>
              <h2 className="text-lg font-bold flex items-center gap-2">
                <span className="w-6 h-6 rounded bg-[#2a2a2c] border border-neutral-700 inline-block"></span> Cola de Pedidos
              </h2>
              <p className="text-xs text-neutral-400 mt-1">{pendientes.length} canciones pendientes</p>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={toggleAutoDj}
                className={`px-4 py-2 rounded-lg text-sm font-bold border transition-all flex items-center gap-2 ${autoDjActivo ? 'bg-purple-500/20 text-purple-400 border-purple-500/30 shadow-[0_0_15px_rgba(168,85,247,0.2)]' : 'bg-neutral-800 text-neutral-400 border-neutral-700'}`}
              >
                🤖 AUTO-DJ {autoDjActivo ? 'ON' : 'OFF'}
              </button>
              <button onClick={limpiarHistorial} className="bg-red-500 hover:bg-red-600 text-white font-bold px-4 py-2 rounded-lg text-sm transition-colors">
                🧹 Limpiar
              </button>
            </div>
          </div>

          <div className="flex-1 bg-[#1a1a1c] border border-neutral-800/80 rounded-xl overflow-hidden flex flex-col">
            <div className="flex-1 overflow-y-auto p-2 custom-scrollbar">
              {canciones.length === 0 ? (
                <div className="h-full flex flex-col items-center justify-center text-neutral-500 py-10">
                  <span className="text-4xl mb-3">💿</span>
                  <p>No hay canciones en el registro.</p>
                </div>
              ) : (
                <div className="flex flex-col">
                  {canciones.map((c, index) => {
                    const isRepro = c.estado === "reproducida";
                    const isError = c.estado === "error";

                    return (
                      <div key={c.id} className="flex items-center justify-between p-3 border-b border-neutral-800/50 hover:bg-[#222225] group transition-colors">
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-full border border-neutral-700 bg-[#161618] text-neutral-400 flex items-center justify-center text-xs font-bold shrink-0">
                            {index + 1}
                          </div>
                          <div>
                            <p className="font-bold text-white text-sm mb-0.5">{c.titulo}</p>
                            <p className="text-[10px] text-neutral-400">{c.artista}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-4">
                          <div className="text-right flex flex-col items-end">
                            {isRepro && <span className="inline-block border border-emerald-500/30 text-emerald-400 bg-emerald-500/10 text-[9px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded mb-1">✓ reproducida</span>}
                            {isError && <span className="inline-block border border-red-500/30 text-red-400 bg-red-500/10 text-[9px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded mb-1">✕ error</span>}
                            {!isRepro && !isError && <span className="inline-block border border-blue-500/30 text-blue-400 bg-blue-500/10 text-[9px] uppercase font-bold tracking-wider px-1.5 py-0.5 rounded mb-1">⏳ pendiente</span>}

                            <p className={`text-xs font-bold ${c.mesaId === 'DJ' ? 'text-purple-400' : 'text-neutral-300'}`}>
                              {c.mesaId === 'DJ' || c.mesaId === 'Auto-DJ' ? c.mesaId : `Mesa ${c.mesaId}`}
                            </p>
                          </div>
                          <button onClick={() => eliminarCancion(c.id)} className="text-neutral-600 hover:text-red-500 text-lg p-1 transition-colors">✕</button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
      <style>{`.custom-scrollbar::-webkit-scrollbar { width: 6px; } .custom-scrollbar::-webkit-scrollbar-track { background: transparent; } .custom-scrollbar::-webkit-scrollbar-thumb { background: #333; border-radius: 10px; } .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #555; }`}</style>
    </div>
  );
}