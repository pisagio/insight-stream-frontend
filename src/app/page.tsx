"use client";

import { useState, useEffect, useRef } from "react";
import axios from "axios";
import { Search, Loader2, UploadCloud, FileAudio, CheckCircle, PlayCircle, X } from "lucide-react";

// --- 🔧 CONFIGURAZIONE ---
// Sostituisci questa stringa con il tuo link Hugging Face VERO
// Esempio: "https://giopisa-insight-stream-backend.hf.space"
// Nota: NON mettere lo slash "/" alla fine.
const API_BASE_URL = "https://giopisa-insight-stream-backend.hf.space"; 

// --- COMPONENTE PLAYER ---
function SmartVideoPlayer({ url, startTime, onClose }: { url: string; startTime: number; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;

    let hasSeeked = false;

    const forceJump = () => {
      if (!hasSeeked && startTime > 0) {
        try {
          // Aspetta che il video abbia abbastanza dati per il seeking
          if (video.readyState >= 2) { // HAVE_CURRENT_DATA o superiore
            const seekable = video.seekable;
            if (seekable.length > 0 && startTime >= seekable.start(0) && startTime <= seekable.end(0)) {
              video.currentTime = startTime;
              hasSeeked = true;
              console.log(`⏱️ Salto a: ${startTime}`);
            }
          }
        } catch (e) {
          console.warn("Errore durante seeking:", e);
        }
      }
    };

    const handleCanPlay = () => {
      forceJump();
      if (hasSeeked) {
        video.play().catch((e) => console.warn("Autoplay bloccato", e));
      }
    };

    const handleLoadedMetadata = () => {
      forceJump();
    };

    const handleLoadedData = () => {
      forceJump();
    };

    // Rimuovi Media Fragments dall'URL per evitare problemi con GCS signed URLs
    const cleanUrl = url.split('#')[0];
    if (video.src !== cleanUrl) {
      video.src = cleanUrl;
    }

    video.addEventListener("canplay", handleCanPlay);
    video.addEventListener("loadedmetadata", handleLoadedMetadata);
    video.addEventListener("loadeddata", handleLoadedData);
    
    return () => {
      video.removeEventListener("canplay", handleCanPlay);
      video.removeEventListener("loadedmetadata", handleLoadedMetadata);
      video.removeEventListener("loadeddata", handleLoadedData);
    };
  }, [url, startTime]);

  return (
    <div className="bg-black/90 p-4 rounded-3xl border border-emerald-500/30 shadow-2xl animate-in fade-in zoom-in duration-300 backdrop-blur-md">
      <div className="flex justify-between items-center mb-2 px-2">
        <span className="text-emerald-400 text-sm font-mono flex items-center gap-2">
          <PlayCircle size={16} /> Target: {new Date(startTime * 1000).toISOString().substr(14, 5)}
        </span>
        <button onClick={onClose} className="text-slate-400 hover:text-white transition-colors bg-slate-800/50 p-1 rounded-full hover:bg-red-500/80">
          <X size={20} />
        </button>
      </div>
      
      <video
        ref={videoRef}
        key={`${url}-${startTime}`} 
        controls
        autoPlay
        playsInline
        preload="metadata"
        className="w-full rounded-2xl aspect-video bg-black shadow-2xl"
        onError={(e) => {
          const error = e.currentTarget.error;
          console.error("Errore video:", error);
          if (error) {
            console.error(`Codice errore: ${error.code}, Messaggio: ${error.message}`);
          }
        }}
      />
    </div>
  );
}

// --- PAGINA PRINCIPALE ---
export default function Home() {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<any[]>([]);
  const [videos, setVideos] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [currentVideo, setCurrentVideo] = useState<{ url: string; time: number } | null>(null);
  const [aiAnswer, setAiAnswer] = useState("");
  const [isThinking, setIsThinking] = useState(false);

  useEffect(() => { fetchVideos(); }, []);

  const fetchVideos = async () => {
    try {
      // Usa la variabile invece dell'URL fisso
      const res = await axios.get(`${API_BASE_URL}/api/videos`);
      setVideos(res.data);
    } catch (err) { console.error(err); }
  };

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query) return;
    setLoading(true);
    setAiAnswer(""); // Pulisci risposta AI se c'era
    try {
      const res = await axios.get(`${API_BASE_URL}/api/v1/search?query=${query}`);
      setResults(res.data.results);
    } catch (err) { alert("Errore ricerca."); } finally { setLoading(false); }
  };

  const handleChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query) return;

    setIsThinking(true);
    setAiAnswer("");
    setResults([]); // Pulisci risultati precedenti
    
    try {
      // Chiamata POST all'endpoint chat
      const res = await axios.post(`${API_BASE_URL}/api/v1/chat`, { query });
      setAiAnswer(res.data.answer);
      setResults(res.data.sources); // Mostriamo anche i video correlati!
    } catch (err) {
      console.error(err);
      setAiAnswer("Scusa, il mio cervello AI è momentaneamente irraggiungibile.");
    } finally {
      setIsThinking(false);
    }
  };

  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    const formData = new FormData();
    formData.append("file", file);
    try {
      await axios.post(`${API_BASE_URL}/api/v1/transcribe`, formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      alert("✅ Video in Cloud!");
      fetchVideos();
    } catch (err) { alert("Upload fallito."); } finally { setIsUploading(false); }
  };

  // Funzione per YouTube (Opzionale, se l'hai implementata)
  const handleYoutube = async (url: string) => {
      if (!url) return;
      setIsUploading(true);
      try {
          await axios.post(`${API_BASE_URL}/api/v1/process-youtube`, { url });
          alert("✅ YouTube scaricato! L'elaborazione continuerà in background.");
          
          // Diamo tempo al backend di elaborare prima di ricaricare la lista
          setTimeout(fetchVideos, 3000);
          
      } catch (err: any) {
          console.error(err);
          
          // Leggiamo l'errore specifico dal backend
          const errorDetail = err.response?.data?.detail || "";
          
          // Se l'errore parla di DNS o Network o è un 400 generico su YouTube
          if (errorDetail.includes("DNS") || errorDetail.includes("hostname") || err.response?.status === 400) {
              alert(
                  "⚠️ LIMITAZIONE CLOUD GRATUITO:\n\n" +
                  "Il download da YouTube è disabilitato sulla demo pubblica (Hugging Face Spaces) per restrizioni IP.\n\n" +
                  "💡 Per testare questa funzione, scarica il progetto e fallo girare in locale sul tuo Mac!"
              );
          } else {
              alert(`❌ Errore: ${errorDetail || "Impossibile scaricare il video"}`);
          }
      } 
      finally { 
          setIsUploading(false); 
          // Opzionale: pulire il campo input
      }
  };

  const playVideo = (filename: string, startTime: number = 0, cloudUrl: string = "") => {
    // Se c'è l'URL cloud, usa quello. Altrimenti prova a costruire un fallback (ma ormai usiamo solo cloud)
    const finalUrl = cloudUrl ? cloudUrl : `${API_BASE_URL}/videos/${filename}`;
    console.log("🎬 Playing URL:", finalUrl);
    setCurrentVideo({ url: finalUrl, time: startTime });
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <main className="min-h-screen bg-[#020617] text-slate-200 p-8 font-sans selection:bg-emerald-500/30">
      <div className="max-w-5xl mx-auto space-y-12">
        <div className="text-center space-y-6 pt-10">
          <h1 className="text-6xl font-extrabold tracking-tight bg-gradient-to-r from-emerald-400 via-teal-400 to-cyan-400 text-transparent bg-clip-text drop-shadow-2xl">
            Insight Stream
          </h1>
          <p className="text-slate-400 text-xl font-light">La tua memoria video semantica (Cloud Powered).</p>
        </div>

        {currentVideo && (
          <SmartVideoPlayer 
            url={currentVideo.url} 
            startTime={currentVideo.time} 
            onClose={() => setCurrentVideo(null)} 
          />
        )}

        <form onSubmit={(e) => { e.preventDefault(); }} className="relative group max-w-2xl mx-auto">
          <div className="absolute inset-0 bg-emerald-500/20 blur-2xl rounded-full opacity-0 group-hover:opacity-100 transition-duration-500 transition-opacity" />
          <div className="relative flex items-center bg-slate-900/80 backdrop-blur-xl border border-slate-800 rounded-2xl overflow-hidden shadow-2xl ring-1 ring-white/10 group-hover:ring-emerald-500/50 transition-all">
            <Search className="ml-6 text-slate-500 w-6 h-6" />
            <input 
              type="text" 
              placeholder="Cerca o fai una domanda sui tuoi video..." 
              className="w-full bg-transparent border-none px-6 py-5 text-xl focus:outline-none placeholder:text-slate-600 text-white" 
              value={query} 
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  // Default: esegui ricerca normale
                  handleSearch(e as any);
                }
              }}
            />
          </div>
        </form>

        {/* Bottoni Azione */}
        <div className="flex justify-center gap-4 mt-4">
          <button 
            onClick={handleSearch} 
            disabled={loading || isThinking}
            className="px-8 py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-medium rounded-xl transition-all disabled:opacity-50 flex items-center gap-2"
          >
            {loading ? <Loader2 className="animate-spin" /> : <Search size={18} />}
            Cerca Video
          </button>
          <button 
            onClick={handleChat} 
            disabled={isThinking || loading}
            className="px-8 py-3 bg-purple-600 hover:bg-purple-500 text-white font-medium rounded-xl transition-all disabled:opacity-50 flex items-center gap-2"
          >
            {isThinking ? <Loader2 className="animate-spin" /> : "✨"}
            Chiedi all'AI
          </button>
        </div>

        {/* Box Risposta AI */}
        {aiAnswer && (
          <div className="bg-slate-900/80 border border-purple-500/30 p-6 rounded-2xl animate-in fade-in slide-in-from-bottom-4 max-w-2xl mx-auto">
            <h3 className="text-purple-400 font-bold mb-2 flex items-center gap-2">
              ✨ Insight AI
            </h3>
            <p className="text-slate-200 leading-relaxed whitespace-pre-wrap">{aiAnswer}</p>
          </div>
        )}

        {/* Upload & YouTube */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-2xl mx-auto">
            <label className="cursor-pointer group flex flex-col items-center justify-center gap-3 p-8 border border-slate-800/50 hover:border-emerald-500/30 rounded-2xl bg-slate-900/40 hover:bg-slate-900/60 transition-all">
                {isUploading ? <Loader2 className="w-8 h-8 animate-spin text-emerald-500" /> : <UploadCloud className="w-8 h-8 text-slate-400 group-hover:text-emerald-400 group-hover:scale-110 transition-transform" />}
                <span className="text-sm font-medium text-slate-400 group-hover:text-emerald-400">Carica File Video</span>
                <input type="file" className="hidden" onChange={handleUpload} accept="audio/*,video/*,.mov,.mkv" />
            </label>

            <div className="flex flex-col gap-3 p-6 border border-slate-800/50 rounded-2xl bg-slate-900/40 justify-center">
                <input 
                    type="text" 
                    placeholder="Incolla link YouTube..." 
                    className="w-full bg-slate-950 border border-slate-800 rounded-lg px-4 py-2 text-sm text-white focus:border-emerald-500 focus:outline-none"
                    onKeyDown={async (e) => {
                        if (e.key === 'Enter') {
                            const url = e.currentTarget.value;
                            e.currentTarget.value = ""; // Pulisci subito il campo
                            await handleYoutube(url);
                        }
                    }}
                />
                <span className="text-xs text-slate-500 text-center">⚠️ YouTube non disponibile su Hugging Face Spaces</span>
            </div>
        </div>

        <div className="space-y-4 pt-8 border-t border-slate-800/50">
          <h2 className="text-xl font-semibold text-slate-400 flex items-center gap-2"><CheckCircle className="w-5 h-5 text-emerald-500" /> Video in Memoria</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {videos.length === 0 ? (
              <p className="text-slate-600 italic">Nessun video ancora caricato.</p>
            ) : (
              videos.map((v) => (
                <button key={v.id} onClick={() => playVideo(v.filename, 0, v.url)} className="bg-slate-900/40 p-4 rounded-xl border border-slate-800 flex items-center gap-3 hover:border-emerald-500/30 transition-colors text-left group w-full">
                  <div className="p-3 bg-slate-800 rounded-lg text-emerald-400 group-hover:bg-emerald-500 group-hover:text-white transition-colors"><PlayCircle size={24} /></div>
                  <span className="text-slate-300 font-medium truncate w-full">{v.filename}</span>
                </button>
              ))
            )}
          </div>
        </div>

        <div className="grid gap-4">
          {results.map((item, i) => (
            <button key={i} onClick={() => playVideo(item.video_id, item.start_time, item.url)} className="text-left bg-slate-900/40 border border-slate-800 p-6 rounded-2xl hover:border-emerald-500/50 hover:bg-slate-900/80 transition-all group cursor-pointer relative overflow-hidden w-full">
              <div className="flex justify-between items-start mb-4">
                <div className="flex items-center gap-2">
                    <div className="p-2 bg-emerald-500/10 rounded-lg text-emerald-400 group-hover:bg-emerald-500 group-hover:text-white transition-colors"><PlayCircle size={20} /></div>
                    <div>
                        <h3 className="text-sm font-medium text-slate-300 truncate max-w-[300px]">{item.video_id}</h3>
                        <p className="text-xs text-slate-500 font-mono">Minuto: {new Date(item.start_time * 1000).toISOString().substr(14, 5)}</p>
                    </div>
                </div>
                <span className="text-xs font-bold font-mono text-emerald-400 bg-emerald-500/10 px-3 py-1 rounded-full border border-emerald-500/20">{Math.round(item.score * 100)}% MATCH</span>
              </div>
              <p className="text-lg text-slate-300 leading-relaxed pl-4 border-l-2 border-slate-700 group-hover:border-emerald-500 transition-colors italic">"{item.text}"</p>
            </button>
          ))}
        </div>

      </div>
    </main>
  );
}
