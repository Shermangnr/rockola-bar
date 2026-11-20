"use client";

import { useEffect, useRef, useState } from "react";
import { collection, query, where, onSnapshot, doc, Timestamp, addDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { construirOrdenReproduccion, CancionPendiente } from "@/lib/ordenCola";
import Link from "next/link";

declare global { interface Window { YT: any; onYouTubeIframeAPIReady: () => void; } }
interface CancionFirestore extends CancionPendiente { youtubeVideoId: string; artista: string; }
interface Publicidad { activa: boolean; imagen: string; }

export default function VistaPantalla() {
  const [pendientes, setPendientes] = useState<CancionFirestore[]>([]);
  const [videoActual, setVideoActual] = useState<CancionFirestore | null>(null);
  const [iniciado, setIniciado] = useState(false);
  const [horaLocal, setHoraLocal] = useState("");
  const [volumen, setVolumen] = useState(80);

  const [mostrandoPub, setMostrandoPub] = useState(false);
  const [autoDjActivo, setAutoDjActivo] = useState(false); // Nuevo estado para el Auto-DJ

  const playerRef = useRef<any>(null);
  const apiListaRef = useRef(false);
  const videoActualRef = useRef<CancionFirestore | null>(null);
  const idsFinalizadosRef = useRef<Set<string>>(new Set());
  const contadorCanciones = useRef(0);
  const publicidadRef = useRef<Publicidad | null>(null);
  const agregandoAutoDjRef = useRef(false); // Evita que se inyecten múltiples canciones al mismo tiempo

  // Lista predeterminada para el Auto-DJ (Puedes modificarla o agregar más luego)
  const playlistPredeterminada = [
    { titulo: "La Bachata", artista: "Manuel Turizo", genero: "Bachata", youtubeVideoId: "Xv2VIEY9-A8" },
    { titulo: "TQM", artista: "Fuerza Regida", genero: "Regional", youtubeVideoId: "Y3p38T-E8Zk" },
    { titulo: "Ojitos Lindos", artista: "Bad Bunny", genero: "Reggaeton", youtubeVideoId: "21YJcWdiNfI" },
    { titulo: "Provenza", artista: "Karol G", genero: "Pop/Urbano", youtubeVideoId: "3X9RSv8Yq3g" },
    { titulo: "Memories", artista: "Maroon 5", genero: "Pop", youtubeVideoId: "SlPhMPnQ58k" }
  ];

  useEffect(() => {
    const timer = setInterval(() => setHoraLocal(new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' })), 1000);

    const unsubPub = onSnapshot(doc(db, "sistema", "publicidad"), (snap) => {
      if (snap.exists()) publicidadRef.current = snap.data() as Publicidad;
    });

    const unsubConfig = onSnapshot(doc(db, "sistema", "configuracion"), (snap) => {
      if (snap.exists()) setAutoDjActivo(snap.data().autoDjActivo || false);
    });

    const unsubCola = onSnapshot(query(collection(db, "colaCanciones"), where("estado", "==", "pendiente")), (snapshot) => {
      const canciones = snapshot.docs.map((doc) => ({
        id: doc.id, ...doc.data(), creadaEn: (doc.data().creadaEn as Timestamp)?.toMillis() || Date.now()
      })) as CancionFirestore[];

      for (const id of idsFinalizadosRef.current) { if (!canciones.some((c) => c.id === id)) idsFinalizadosRef.current.delete(id); }
      setPendientes(canciones);
    });

    return () => { clearInterval(timer); unsubPub(); unsubConfig(); unsubCola(); };
  }, []);

  useEffect(() => {
    if (apiListaRef.current) return;
    apiListaRef.current = true;
    const tag = document.createElement("script");
    tag.src = "https://www.youtube.com/iframe_api";
    document.body.appendChild(tag);

    window.onYouTubeIframeAPIReady = () => {
      playerRef.current = new window.YT.Player("reproductor-youtube", {
        height: "100%", width: "100%",
        playerVars: { controls: 1, disablekb: 1, rel: 0, modestbranding: 1, iv_load_policy: 3 },
        events: {
          onReady: () => {
            if (playerRef.current?.setVolume) playerRef.current.setVolume(volumen);
          },
          onStateChange: (event: any) => { if (event.data === window.YT.PlayerState.ENDED) actualizarEstadoCancion("reproducida"); },
          onError: (event: any) => actualizarEstadoCancion("error")
        },
      });
    };
  }, []);

  useEffect(() => {
    if (!iniciado || videoActual || !playerRef.current?.loadVideoById || mostrandoPub) return;
    const disponibles = pendientes.filter((c) => !idsFinalizadosRef.current.has(c.id));

    // LÓGICA AUTO-DJ
    if (disponibles.length === 0) {
      if (autoDjActivo && !agregandoAutoDjRef.current) {
        agregandoAutoDjRef.current = true;
        const randomSong = playlistPredeterminada[Math.floor(Math.random() * playlistPredeterminada.length)];

        addDoc(collection(db, "colaCanciones"), {
          titulo: randomSong.titulo,
          artista: randomSong.artista,
          genero: "Mix de la Casa",
          mesaId: "Auto-DJ",
          youtubeVideoId: randomSong.youtubeVideoId,
          estado: "pendiente",
          creadaEn: serverTimestamp()
        }).finally(() => {
          // Pequeño tiempo de espera para que Firebase se actualice sin duplicar canciones
          setTimeout(() => { agregandoAutoDjRef.current = false; }, 3000);
        });
      }
      return;
    }

    const siguiente = construirOrdenReproduccion(disponibles)[0] as CancionFirestore;
    videoActualRef.current = siguiente;
    setVideoActual(siguiente);
    playerRef.current.loadVideoById(siguiente.youtubeVideoId);
  }, [pendientes, videoActual, iniciado, mostrandoPub, autoDjActivo]);

  async function actualizarEstadoCancion(estadoNuevo: "reproducida" | "error") {
    const actual = videoActualRef.current;
    if (!actual || idsFinalizadosRef.current.has(actual.id)) return;
    idsFinalizadosRef.current.add(actual.id);

    if (estadoNuevo === "reproducida") {
      contadorCanciones.current += 1;
      if (contadorCanciones.current >= 3) {
        if (publicidadRef.current?.activa && publicidadRef.current?.imagen) {
          setMostrandoPub(true);
          setTimeout(() => {
            setMostrandoPub(false);
          }, 60000);
        }
        contadorCanciones.current = 0;
      }
    }

    videoActualRef.current = null;
    setVideoActual(null);
    await fetch("/api/marcar-reproducida", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cancionId: actual.id, estado: estadoNuevo }),
    });
  }

  function handleVolumenChange(e: React.ChangeEvent<HTMLInputElement>) {
    const nuevoVolumen = parseInt(e.target.value);
    setVolumen(nuevoVolumen);
    if (playerRef.current?.setVolume) {
      playerRef.current.setVolume(nuevoVolumen);
    }
  }

  function toggleFullScreen() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(err => console.error(err));
    } else {
      if (document.exitFullscreen) document.exitFullscreen();
    }
  }

  const pendientesVisibles = pendientes.filter((c) => !idsFinalizadosRef.current.has(c.id));
  const proximas = construirOrdenReproduccion(pendientesVisibles).filter((c) => c.id !== videoActual?.id);
  const siguienteTurno = proximas[0];

  return (
    <div className="h-screen bg-[#0a0a0c] text-white flex flex-col font-sans overflow-hidden">

      {!iniciado && (
        <button onClick={() => setIniciado(true)} className="absolute inset-0 z-50 bg-[#0a0a0c]/95 flex flex-col items-center justify-center text-white border-none cursor-pointer">
          <span className="text-6xl mb-6 animate-pulse">▶️</span>
          <h1 className="text-3xl font-bold tracking-widest text-yellow-500 animate-pulse">INICIAR TRANSMISIÓN</h1>
          <p className="text-neutral-400 mt-2">Haz clic para activar el reproductor</p>
        </button>
      )}

      {/* TOP NAVBAR */}
      <nav className="h-20 border-b border-white/5 bg-[#121214] flex items-center justify-between px-6 shrink-0 shadow-md">
        <div className="flex items-center gap-8">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 rounded-full border border-yellow-500/30 overflow-hidden flex items-center justify-center bg-[#0a0a0a]">
              <img src="/logo-la-oficina.jpg" alt="Logo" className="w-full h-full object-contain scale-110" />
            </div>
            <div>
              <h1 className="font-serif font-bold text-yellow-500 text-lg tracking-widest leading-tight">LA<br />OFICINA</h1>
              <div className="flex items-center gap-2 mt-1">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse"></span>
                <span className="text-[10px] text-emerald-500 font-bold uppercase tracking-wider">En transmisión en vivo</span>
              </div>
            </div>
          </div>

          <div className="h-10 w-[1px] bg-neutral-800"></div>

          <div className="flex flex-col">
            <span className="text-yellow-500 text-xs font-bold uppercase tracking-widest border border-yellow-500/20 bg-yellow-500/5 px-2 py-0.5 rounded w-fit mb-1">Rockola En Vivo</span>
            <span className="text-neutral-400 text-sm">Pantalla Principal Sala 1</span>
          </div>
        </div>

        <div className="flex items-center gap-6">
          <div className="flex items-center gap-4 bg-[#1a1a1c] border border-neutral-800 rounded-lg p-2 px-4">
            <div className="flex flex-col">
              <span className="text-[10px] text-neutral-500 uppercase tracking-wider">Turno Actual:</span>
              <span className="text-yellow-500 font-bold text-sm bg-yellow-500/10 px-2 rounded mt-0.5">
                MESA {videoActual ? videoActual.mesaId : "-"}
              </span>
            </div>
            <div className="w-[1px] h-8 bg-neutral-700"></div>
            <div className="flex flex-col">
              <span className="text-[10px] text-neutral-500 uppercase tracking-wider">Siguiente turno:</span>
              <span className="text-neutral-300 font-bold text-sm bg-neutral-800 px-2 rounded mt-0.5">
                MESA {siguienteTurno ? siguienteTurno.mesaId : "-"}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 border border-neutral-800 rounded-lg px-4 py-3 bg-[#1a1a1c]">
            <span className="text-yellow-500">🎵</span>
            <span className="text-white font-bold">{pendientesVisibles.length}</span>
            <span className="text-xs text-neutral-400">canciones en cola</span>
          </div>

          <div className="text-yellow-500 font-mono text-xl tracking-widest w-32 text-center">
            {horaLocal}
          </div>

          <div className="flex items-center gap-4 text-neutral-400 border-l border-neutral-800 pl-6">
            <span className="text-xl">🔊</span>
            <input
              type="range"
              min="0"
              max="100"
              value={volumen}
              onChange={handleVolumenChange}
              className="w-24 accent-yellow-500 cursor-pointer"
            />
            <span className="text-xs font-bold w-8">{volumen}%</span>
          </div>

          <Link href="/admin" className="border border-neutral-700 text-neutral-300 hover:text-white hover:bg-neutral-800 px-4 py-2 rounded-lg text-xs font-bold transition-colors">
            ↩ Panel DJ
          </Link>
          <button onClick={toggleFullScreen} className="border border-neutral-700 text-neutral-300 hover:text-white hover:bg-neutral-800 w-10 h-10 rounded-lg flex items-center justify-center transition-colors">
            ⛶
          </button>
        </div>
      </nav>

      {/* MAIN CONTENT */}
      <div className="flex-1 flex overflow-hidden p-6 gap-6">

        {/* LEFT COLUMN: PLAYER */}
        <div className="flex-1 flex flex-col border border-neutral-800/80 rounded-2xl bg-[#121214] overflow-hidden relative shadow-2xl">
          <div className="absolute top-6 right-6 z-10 pointer-events-none">
            <div className="bg-black/80 backdrop-blur-sm border border-neutral-700/50 rounded-lg px-3 py-1.5 flex items-center gap-2">
              <span className="w-2 h-2 bg-red-600 rounded-full"></span>
              <span className="text-neutral-300 text-xs font-bold">YouTube Live Player</span>
            </div>
          </div>

          <div className="flex-1 w-full bg-black relative">
            <div id="reproductor-youtube" className="absolute inset-0 w-full h-full" />
          </div>

          <div className="h-28 bg-[#0a0a0c] border-t border-neutral-800/80 flex items-center justify-between px-8 shrink-0">
            {videoActual ? (
              <div className="flex items-center gap-6">
                <div className="w-16 h-16 rounded-xl bg-[#1a1a1c] border border-neutral-700 flex items-center justify-center overflow-hidden shrink-0">
                  <div className="w-full h-full bg-[url('https://www.transparenttextures.com/patterns/stardust.png')] opacity-20"></div>
                  <div className="absolute w-6 h-6 bg-yellow-500 rounded-full border-4 border-black"></div>
                </div>
                <div>
                  <p className="text-xs text-yellow-500 font-bold tracking-widest uppercase mb-1">
                    Sonando Ahora: <span className="text-neutral-400 font-normal">{videoActual.genero}</span>
                  </p>
                  <h2 className="text-3xl font-bold text-white mb-1 leading-none">{videoActual.titulo}</h2>
                  <p className="text-neutral-400 text-lg">{videoActual.artista}</p>
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-4 text-neutral-600">
                <div className="w-16 h-16 rounded-xl border border-neutral-800 flex items-center justify-center text-3xl">💿</div>
                <div>
                  <h2 className="text-2xl font-bold">Sin música</h2>
                  <p>Escanea el código QR para pedir una canción</p>
                </div>
              </div>
            )}

            {siguienteTurno && (
              <div className="text-right border border-neutral-800 bg-[#121214] rounded-xl px-6 py-3 flex flex-col justify-center">
                <p className="text-[10px] text-neutral-500 font-bold uppercase tracking-widest mb-1">A continuación</p>
                <p className="text-sm font-bold text-white uppercase">{siguienteTurno.titulo} - {siguienteTurno.artista}</p>
                <p className="text-xs text-yellow-500 font-bold mt-1 text-right">Mesa {siguienteTurno.mesaId}</p>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: QUEUE & PUBLICIDAD & QR */}
        <div className="w-[400px] flex flex-col gap-6 shrink-0">

          <div className="flex-1 bg-[#121214] border border-neutral-800/80 rounded-2xl flex flex-col overflow-hidden shadow-xl">
            {mostrandoPub && publicidadRef.current?.imagen ? (
              <div className="flex-1 bg-black flex items-center justify-center p-4">
                <img src={publicidadRef.current.imagen} alt="Publicidad" className="w-full h-full object-contain rounded-xl animate-fade-in" />
              </div>
            ) : (
              <>
                <div className="p-5 border-b border-neutral-800 flex items-center justify-between bg-[#161618] shrink-0">
                  <div className="flex items-center gap-3">
                    <span className="text-2xl">🗃️</span>
                    <div>
                      <h3 className="font-bold text-white tracking-widest">COLA DE PEDIDOS</h3>
                      <p className="text-[10px] text-neutral-400 uppercase">Orden automático de llegada</p>
                    </div>
                  </div>
                  <span className="border border-yellow-600/50 text-yellow-500 text-xs font-bold px-3 py-1 rounded-full bg-yellow-600/10">
                    {pendientesVisibles.length} en lista
                  </span>
                </div>

                <div className="flex-1 overflow-y-auto p-4 custom-scrollbar flex flex-col gap-3">
                  {videoActual && (
                    <div className="border border-yellow-500/50 bg-[#1a1a1c] rounded-xl p-4 flex gap-4 relative overflow-hidden shrink-0">
                      <div className="absolute left-0 top-0 bottom-0 w-1 bg-yellow-500"></div>
                      <div className="w-8 h-8 rounded bg-yellow-500/10 flex items-center justify-center shrink-0">
                        <span className="text-yellow-500 text-xs animate-pulse">▶</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex justify-between items-start mb-1">
                          <p className="text-[10px] text-yellow-500 font-bold uppercase tracking-widest">Sonando Ahora</p>
                          <span className="text-[10px] bg-yellow-500 text-black font-bold px-2 py-0.5 rounded">
                            {videoActual.mesaId === 'Auto-DJ' || videoActual.mesaId === 'DJ' ? videoActual.mesaId : `Mesa ${videoActual.mesaId}`}
                          </span>
                        </div>
                        <p className="font-bold text-white text-sm truncate">{videoActual.titulo}</p>
                        <p className="text-xs text-neutral-400 truncate">{videoActual.artista} • {videoActual.genero}</p>
                      </div>
                    </div>
                  )}

                  {proximas.map((c, index) => (
                    <div key={c.id} className="border border-neutral-800/80 bg-[#161618] rounded-xl p-4 flex gap-4 hover:border-neutral-700 transition-colors shrink-0">
                      <div className="w-8 h-8 rounded bg-[#1a1a1c] border border-neutral-800 flex items-center justify-center text-neutral-500 font-mono text-xs font-bold shrink-0">
                        {String(index + 1).padStart(2, '0')}
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex justify-between items-start mb-1">
                          <p className="font-bold text-white text-sm truncate pr-2">{c.titulo}</p>
                          <span className="text-[10px] border border-neutral-700 text-neutral-400 font-bold px-2 py-0.5 rounded shrink-0">
                            {c.mesaId === 'Auto-DJ' || c.mesaId === 'DJ' ? c.mesaId : `Mesa ${c.mesaId}`}
                          </span>
                        </div>
                        <p className="text-[11px] text-neutral-500 truncate mb-1">{c.artista} • {c.genero}</p>
                        <div className="flex justify-between items-center mt-2">
                          <p className="text-[10px] text-neutral-500">Espera aprox: <strong className="text-white">~{(index + 1) * 4} min</strong></p>
                          <span className="text-[10px] text-emerald-500 font-medium">Validada</span>
                        </div>
                      </div>
                    </div>
                  ))}

                  {proximas.length === 0 && !videoActual && (
                    <div className="text-center py-10 text-neutral-600 text-sm">
                      La rockola está libre.
                    </div>
                  )}
                </div>
              </>
            )}
          </div>

          <div className="h-28 bg-[#121214] border border-neutral-800/80 rounded-2xl flex items-center p-4 gap-4 shadow-xl shrink-0">
            <div className="w-20 h-20 bg-white rounded-xl p-1 shrink-0 overflow-hidden">
              <img src="https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=rockola-la-oficina&color=dca54c&bgcolor=121214" alt="QR" className="w-full h-full object-contain" />
            </div>
            <div>
              <p className="text-sm font-bold text-white leading-tight mb-1">Escanea el código QR y pide tu tema favorito</p>
              <p className="text-[10px] text-yellow-600 font-serif italic">"HORAS EXTRAS ASEGURADAS"</p>
            </div>
          </div>

        </div>
      </div>
      <style>{`
        .animate-fade-in { animation: fadeIn 1s ease-in-out; } 
        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } } 
        .custom-scrollbar::-webkit-scrollbar { width: 6px; } 
        .custom-scrollbar::-webkit-scrollbar-track { background: transparent; } 
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #262626; border-radius: 10px; } 
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #404040; }
      `}</style>
    </div>
  );
}