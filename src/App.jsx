import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { BrowserRouter, Routes, Route, useNavigate, useParams, Link } from "react-router-dom";
import { Folder, Camera, Download, Search, SlidersHorizontal, Settings, MoreVertical, Play, Pause, SkipBack, SkipForward, Lock, Unlock, Maximize, ArrowLeft, Star, ListPlus, Info, Trash2, Pencil, LayoutGrid, List, Plus, FolderPlus, Volume2, Sun, X, Film, House, ListVideo } from "lucide-react";

/* ---------- themes: [bg, accent] ---------- */
const THEMES = {
  "White + Green": { dark: false, bg: "#f6fbf7", ac: "#4cc38a" },
  "White + Blue": { dark: false, bg: "#f5f9ff", ac: "#4da3ff" },
  "White + Red": { dark: false, bg: "#fff6f6", ac: "#ef4b4b" },
  "White + Purple": { dark: false, bg: "#faf6ff", ac: "#9b6bff" },
  "Black + Green": { dark: true, bg: "#000", ac: "#6ee7a8" },
  "Black + Orange": { dark: true, bg: "#000", ac: "#ff9a3c" },
  "Black + Brown": { dark: true, bg: "#000", ac: "#b98156" },
};
const store = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };

/* ---------- saved library (IndexedDB): everything added stays until the user deletes it ---------- */
const VIDEO_RE = /\.(mp4|mkv|webm|mov|avi|m4v|3gp|flv|wmv|ts)$/i;
const iconFor = (n) => (/^camera$/i.test(n) ? Camera : /^downloads?$/i.test(n) ? Download : Folder);
const idb = () => new Promise((ok, no) => { const q = indexedDB.open("movie-app", 2); q.onupgradeneeded = () => { if (!q.result.objectStoreNames.contains("items")) q.result.createObjectStore("items", { keyPath: "id" }); }; q.onsuccess = () => ok(q.result); q.onerror = () => no(q.error); });
const tx = async (mode, fn) => { const d = await idb(); return new Promise((ok, no) => { const t = d.transaction("items", mode); const q = fn(t.objectStore("items")); t.oncomplete = () => ok(q?.result); t.onerror = () => no(t.error); }); };
const dbAll = () => tx("readonly", (s) => s.getAll());
const dbPut = (items) => tx("readwrite", (s) => { items.forEach((i) => s.put(i)); });
const dbDel = (id) => tx("readwrite", (s) => { s.delete(id); });
// source is { handle } (a saved link to the file, no copy) or { blob } (a saved copy, for browsers without file handles)
const rec = (file, folder, source) => ({ id: `${folder}/${file.name}/${file.size}`, folder, folderName: folder.split("/").pop(), title: file.name.replace(/\.[^.]+$/, ""), size: Math.round(file.size / 1e6), added: file.lastModified || Date.now(), dur: 0, ...source });
async function scanDir(dir, path, out) {
  for await (const [name, h] of dir.entries()) {
    if (h.kind === "directory") { if (!name.startsWith(".")) await scanDir(h, `${path}/${name}`, out); }
    else if (VIDEO_RE.test(name)) out.push(rec(await h.getFile(), path, { handle: h }));
  }
}

const App_ = createContext();
const useApp = () => useContext(App_);
const fmt = (s) => { s = Math.max(0, Math.floor(s)); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60); return `${h ? h + ":" + String(m).padStart(2, "0") : m}:${String(s % 60).padStart(2, "0")}`; };

const glass = "backdrop-blur-2xl backdrop-saturate-150 border border-[var(--line)] bg-[linear-gradient(135deg,var(--glass-hi),var(--glass))] shadow-[0_8px_32px_rgba(0,0,0,0.25),inset_0_1px_0_rgba(255,255,255,0.28)] rounded-3xl";

function Provider({ children }) {
  const [theme, setTheme] = useState(store("theme", "Black + Green"));
  const [videos, setVideos] = useState([]);
  const [passwords, setPasswords] = useState(store("passwords", []));
  const [unlocked, setUnlocked] = useState(false);
  const [opts, setOpts] = useState(store("opts", { view: "folders", layout: "list", sort: "title", asc: true }));
  const t = THEMES[theme];
  useEffect(() => localStorage.setItem("theme", JSON.stringify(theme)), [theme]);
  useEffect(() => localStorage.setItem("passwords", JSON.stringify(passwords)), [passwords]);
  useEffect(() => localStorage.setItem("opts", JSON.stringify(opts)), [opts]);
  const meta = useRef(store("meta", {}));
  const folderInput = useRef(); const fileInput = useRef();
  const decorate = (list) => list.map((v) => { const m = meta.current[v.id] || {}; return { ...v, fav: !!m.fav, playlist: !!m.playlist, played: m.played || 0, dur: v.dur || m.dur || 0, title: m.title || v.title, isNew: !m.seen && Date.now() - v.added < 7 * 864e5 }; });
  useEffect(() => { dbAll().then((r) => setVideos(decorate(r))).catch(() => {}); }, []);
  const addRecs = async (recs) => { if (!recs.length) return; await dbPut(recs); setVideos((vs) => decorate([...vs.filter((v) => !recs.some((x) => x.id === v.id)), ...recs])); };
  const fromInput = (files) => addRecs([...files].filter((f) => VIDEO_RE.test(f.name) || f.type.startsWith("video/")).map((f) => rec(f, (f.webkitRelativePath || "").split("/").slice(0, -1).join("/") || "My videos", { blob: f })));
  const addFolder = async () => {
    try {
      if (!window.showDirectoryPicker) return folderInput.current.click();
      const d = await window.showDirectoryPicker({ mode: "read" }); const out = []; await scanDir(d, d.name, out); await addRecs(out);
    } catch {}
  };
  const addVideos = async () => {
    try {
      if (!window.showOpenFilePicker) return fileInput.current.click();
      const hs = await window.showOpenFilePicker({ multiple: true, types: [{ description: "Videos", accept: { "video/*": [] } }] });
      await addRecs(await Promise.all(hs.map(async (h) => rec(await h.getFile(), "My videos", { handle: h }))));
    } catch {}
  };
  const patch = (id, p) => {
    const m = (meta.current[id] ||= {});
    if ("isNew" in p) m.seen = !p.isNew;
    for (const k of ["fav", "playlist", "title", "dur", "played"]) if (k in p) m[k] = p[k];
    localStorage.setItem("meta", JSON.stringify(meta.current));
    setVideos((vs) => vs.map((v) => (v.id === id ? { ...v, ...p } : v)));
  };
  const remove = async (id) => { await dbDel(id); setVideos((vs) => vs.filter((x) => x.id !== id)); };
  const folders = useMemo(() => { const m = new Map(); videos.forEach((v) => m.set(v.folder, v.folderName)); return [...m].map(([id, name]) => ({ id, name, icon: iconFor(name) })); }, [videos]);
  const style = { "--bg": t.bg, "--ac": t.ac, "--tx": t.dark ? "#f2f2f2" : "#17211b", "--mute": t.dark ? "#9a9a9a" : "#66736b",
    "--glass": t.dark ? "rgba(255,255,255,.05)" : "rgba(255,255,255,.4)", "--glass-hi": t.dark ? "rgba(255,255,255,.16)" : "rgba(255,255,255,.8)", "--line": t.dark ? "rgba(255,255,255,.12)" : "rgba(0,0,0,.08)" };
  return (
    <App_.Provider value={{ theme, setTheme, videos, patch, remove, folders, addFolder, addVideos, passwords, setPasswords, unlocked, setUnlocked, opts, setOpts }}>
      <div style={{ ...style, background: `radial-gradient(circle at 15% 8%, ${t.ac}66, transparent 38%), radial-gradient(circle at 90% 45%, ${t.ac}40, transparent 42%), radial-gradient(circle at 25% 95%, ${t.ac}50, transparent 42%), var(--bg)`, backgroundAttachment: "fixed", color: "var(--tx)" }} className="min-h-screen">{children}
        <input ref={folderInput} type="file" webkitdirectory="" multiple hidden onChange={(e) => { fromInput(e.target.files); e.target.value = ""; }} />
        <input ref={fileInput} type="file" accept="video/*" multiple hidden onChange={(e) => { fromInput(e.target.files); e.target.value = ""; }} /></div>
    </App_.Provider>
  );
}

function LockScreen() {
  const { passwords, setUnlocked } = useApp();
  const [v, setV] = useState(""); const [bad, setBad] = useState(false);
  return (
    <div className="min-h-screen grid place-items-center p-6">
      <form onSubmit={(e) => { e.preventDefault(); passwords.includes(v) ? setUnlocked(true) : (setBad(true), setV("")); }} className={`${glass} p-8 w-full max-w-sm space-y-4 text-center`}>
        <Lock className="mx-auto" style={{ color: "var(--ac)" }} />
        <input autoFocus type="password" value={v} onChange={(e) => { setV(e.target.value); setBad(false); }} placeholder="Enter password" className="w-full rounded-2xl px-4 py-3 bg-transparent border border-[var(--line)] outline-none focus:border-[var(--ac)]" />
        {bad && <p className="text-sm text-red-500">Wrong password. Try again.</p>}
        <button className="w-full rounded-2xl py-3 font-semibold text-black" style={{ background: "var(--ac)" }}>Unlock</button>
      </form>
    </div>
  );
}

/* ---------- shared bits ---------- */
const IconBtn = ({ children, ...p }) => <button {...p} className="p-2 rounded-full hover:bg-[var(--glass)] focus-visible:outline outline-[var(--ac)]">{children}</button>;

function TopBar({ title, search, setSearch, onWidget, back }) {
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  return (
    <header className="sticky top-0 z-20 backdrop-blur-xl border-b border-[var(--line)] px-3 py-2 flex items-center gap-1">
      {back && <IconBtn onClick={() => nav(-1)} aria-label="Back"><ArrowLeft size={20} /></IconBtn>}
      {open ? (
        <input autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search" className="flex-1 bg-transparent outline-none px-2 py-1" />
      ) : <h1 className="flex-1 text-xl font-semibold px-2">{title}</h1>}
      <IconBtn onClick={() => { setOpen(!open); if (open) setSearch(""); }} aria-label="Search">{open ? <X size={20} /> : <Search size={20} />}</IconBtn>
      {onWidget && <IconBtn onClick={onWidget} aria-label="View options"><SlidersHorizontal size={20} /></IconBtn>}
      <Link to="/settings" className="p-2 rounded-full hover:bg-[var(--glass)]" aria-label="Settings"><Settings size={20} /></Link>
    </header>
  );
}

function Widget({ onClose }) {
  const { opts, setOpts } = useApp();
  const set = (p) => setOpts({ ...opts, ...p });
  const Chip = ({ on, onClick, children }) => (
    <button onClick={onClick} className="flex items-center gap-2 px-4 py-2 rounded-2xl border text-sm" style={{ borderColor: on ? "var(--ac)" : "var(--line)", background: on ? "color-mix(in srgb, var(--ac) 22%, transparent)" : "transparent" }}>{children}</button>
  );
  return (
    <div className="fixed inset-0 z-30 bg-black/40 grid items-end sm:place-items-center" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className={`${glass} p-5 m-3 space-y-5 max-w-md w-full bg-[var(--bg)]`}>
        <section><h3 className="mb-2 font-semibold">View mode</h3><div className="flex flex-wrap gap-2">
          <Chip on={opts.view === "folders"} onClick={() => set({ view: "folders" })}><Folder size={16} />All folders</Chip>
          <Chip on={opts.view === "files"} onClick={() => set({ view: "files" })}><Film size={16} />Files</Chip></div></section>
        <section><h3 className="mb-2 font-semibold">Layout</h3><div className="flex gap-2">
          <Chip on={opts.layout === "list"} onClick={() => set({ layout: "list" })}><List size={16} />List</Chip>
          <Chip on={opts.layout === "grid"} onClick={() => set({ layout: "grid" })}><LayoutGrid size={16} />Grid</Chip></div></section>
        <section><h3 className="mb-1 font-semibold">Sort</h3><p className="text-xs mb-2" style={{ color: "var(--mute)" }}>Tap the selected option again to flip the order.</p><div className="flex flex-wrap gap-2">
          {[["title", "Title"], ["added", "Date"], ["played", "Played time"], ["dur", "Length"], ["size", "Size"]].map(([k, l]) => (
            <Chip key={k} on={opts.sort === k} onClick={() => set(opts.sort === k ? { asc: !opts.asc } : { sort: k, asc: true })}>{l}{opts.sort === k && (opts.asc ? " ↑" : " ↓")}</Chip>))}</div></section>
      </div>
    </div>
  );
}

/* ---------- home: folders ---------- */
function Home() {
  const { videos, opts, folders: allFolders, addFolder, addVideos } = useApp();
  const [addOpen, setAddOpen] = useState(false);
  const [search, setSearch] = useState(""); const [widget, setWidget] = useState(false);
  const [tab, setTab] = useState("home");
  const TABS = { home: ["Home", House], videos: ["Videos", Film], playlist: ["Playlist", ListVideo], favs: ["Favorites", Star] };
  const tabList = tab === "playlist" ? videos.filter((v) => v.playlist) : tab === "favs" ? videos.filter((v) => v.fav) : videos;
  const folders = allFolders.filter((f) => f.name.toLowerCase().includes(search.toLowerCase()));
  return (
    <>
      <TopBar title={tab === "home" ? "Folders" : TABS[tab][0]} search={search} setSearch={setSearch} onWidget={() => setWidget(true)} />
      {tab !== "home" ? <VideoList list={tabList} search={search} /> : opts.view === "files" ? <VideoList list={videos} search={search} /> : (
        <main className={`p-4 pb-32 gap-4 ${opts.layout === "grid" ? "grid grid-cols-2" : "flex flex-col"}`}>
          {folders.map((f) => {
            const vs = videos.filter((v) => v.folder === f.id), n = vs.filter((v) => v.isNew).length;
            return (
              <Link key={f.id} to={`/folder/${encodeURIComponent(f.id)}`} className={`${glass} relative p-4 flex items-center gap-4 ${opts.layout === "grid" ? "flex-col text-center" : ""}`}>
                <div className="p-4 rounded-2xl" style={{ background: "color-mix(in srgb, var(--ac) 25%, transparent)", color: "var(--ac)" }}><f.icon size={32} /></div>
                <div><div className="font-semibold">{f.name}</div><div className="text-sm" style={{ color: "var(--mute)" }}>{vs.length} videos</div></div>
                {n > 0 && <span className="absolute -top-2 -right-2 min-w-7 h-7 px-1 grid place-items-center rounded-full text-xs font-bold text-black" style={{ background: "var(--ac)" }}>{n}</span>}
              </Link>
            );
          })}
          {!folders.length && <p className="col-span-2 text-center mt-16" style={{ color: "var(--mute)" }}>Nothing here yet. Tap + to add a folder or videos.</p>}
        </main>
      )}
      {addOpen && <div className={`${glass} fixed bottom-28 right-4 z-20 py-1 w-52 bg-[var(--bg)]`}>
        <button onClick={() => { setAddOpen(false); addFolder(); }} className="w-full flex items-center gap-3 px-4 py-3 text-sm hover:bg-[var(--glass)]"><FolderPlus size={18} />Add folder</button>
        <button onClick={() => { setAddOpen(false); addVideos(); }} className="w-full flex items-center gap-3 px-4 py-3 text-sm hover:bg-[var(--glass)]"><Film size={18} />Add videos</button></div>}
      <nav className="fixed bottom-5 inset-x-0 z-20 flex justify-center items-center gap-3 px-4">
        <div className={`${glass} !rounded-full p-2 flex items-center gap-1`}>
          {Object.entries(TABS).map(([k, [label, Icon]]) => (
            <button key={k} onClick={() => setTab(k)} aria-label={label} aria-current={tab === k} className="flex items-center gap-2 h-12 rounded-full transition-all"
              style={{ padding: tab === k ? "0 18px" : "0 14px", background: tab === k ? "color-mix(in srgb, var(--ac) 28%, transparent)" : "transparent", color: tab === k ? "var(--tx)" : "var(--mute)" }}>
              <Icon size={22} fill={tab === k && k === "home" ? "currentColor" : "none"} />{tab === k && <span className="text-sm font-semibold">{label}</span>}
            </button>
          ))}
        </div>
        <button onClick={() => setAddOpen(!addOpen)} aria-label="Add" className={`${glass} !rounded-full w-16 h-16 shrink-0 grid place-items-center transition-transform`} style={{ background: "color-mix(in srgb, var(--ac) 40%, transparent)", color: "var(--tx)", transform: addOpen ? "rotate(45deg)" : "none" }}><Plus size={30} /></button>
      </nav>
      {widget && <Widget onClose={() => setWidget(false)} />}
    </>
  );
}

/* ---------- video cards ---------- */
function VideoCard({ v, grid }) {
  const { patch, remove } = useApp();
  const [menu, setMenu] = useState(false); const [info, setInfo] = useState(false);
  const act = (fn) => () => { setMenu(false); fn(); };
  const items = [
    [Star, v.fav ? "Unfavorite" : "Favorite", () => patch(v.id, { fav: !v.fav })],
    [ListPlus, "Add to Playlist", () => patch(v.id, { playlist: true })],
    [Info, "Properties", () => setInfo(true)],
    [Trash2, "Delete", () => confirm(`Remove "${v.title}" from the list? The file stays on your device.`) && remove(v.id)],
    [Pencil, "Rename", () => { const n = prompt("New name", v.title); if (n) patch(v.id, { title: n }); }],
  ];
  return (
    <div className={`${glass} relative p-3 flex gap-3 ${grid ? "flex-col" : "items-center"}`}>
      <Link to={`/play/${encodeURIComponent(v.folder)}/${encodeURIComponent(v.id)}`} className={`relative grid place-items-center rounded-2xl bg-black/40 ${grid ? "aspect-video" : "w-28 h-16 shrink-0"}`}>
        <Play size={22} style={{ color: "var(--ac)" }} />
        <span className="absolute bottom-1 right-1 text-[11px] px-1 rounded bg-black/70 text-white">{fmt(v.dur)}</span>
      </Link>
      <div className="min-w-0 flex-1">
        {v.isNew && <span className="text-xs font-semibold mr-2" style={{ color: "var(--ac)" }}>New</span>}
        {v.fav && <Star size={12} className="inline" fill="currentColor" style={{ color: "var(--ac)" }} />}
        <div className="truncate font-medium">{v.title}</div>
        <div className="text-xs" style={{ color: "var(--mute)" }}>{new Date(v.added).toLocaleDateString(undefined, { month: "short", day: "numeric" })} {v.size ? ` • ${v.size} MB` : ""}</div>
      </div>
      <IconBtn onClick={() => setMenu(!menu)} aria-label="More"><MoreVertical size={18} /></IconBtn>
      {menu && (
        <div className={`${glass} absolute right-3 top-12 z-10 py-1 w-48 bg-[var(--bg)]`}>
          {items.map(([I, l, fn]) => <button key={l} onClick={act(fn)} className="w-full flex items-center gap-3 px-4 py-2 text-sm hover:bg-[var(--glass)]"><I size={16} />{l}</button>)}
        </div>
      )}
      {info && (
        <div className="fixed inset-0 z-30 grid place-items-center bg-black/50" onClick={() => setInfo(false)}>
          <div className={`${glass} p-5 w-72 bg-[var(--bg)] text-sm space-y-1`}>
            <b>{v.title}</b><p>Length: {fmt(v.dur)}</p><p>Size: {v.size} MB</p><p>Added: {new Date(v.added).toLocaleString()}</p><p>Folder: {v.folder}</p>
          </div>
        </div>
      )}
    </div>
  );
}

function VideoList({ list, search }) {
  const { opts } = useApp();
  const shown = useMemo(() => {
    const k = opts.sort, d = opts.asc ? 1 : -1;
    return list.filter((v) => v.title.toLowerCase().includes(search.toLowerCase()))
      .sort((a, b) => (k === "title" ? a.title.localeCompare(b.title) : a[k] - b[k]) * d);
  }, [list, search, opts]);
  if (!shown.length) return <p className="text-center mt-24" style={{ color: "var(--mute)" }}>Nothing here yet.</p>;
  return <main className={`p-4 pb-32 gap-3 ${opts.layout === "grid" ? "grid grid-cols-2" : "flex flex-col"}`}>{shown.map((v) => <VideoCard key={v.id} v={v} grid={opts.layout === "grid"} />)}</main>;
}

function FolderPage() {
  const { id } = useParams(); const { videos, folders } = useApp();
  const [search, setSearch] = useState(""); const [widget, setWidget] = useState(false);
  const f = folders.find((x) => x.id === id);
  return (<><TopBar back title={f?.name || "Folder"} search={search} setSearch={setSearch} onWidget={() => setWidget(true)} />
    <VideoList list={videos.filter((v) => v.folder === id)} search={search} />{widget && <Widget onClose={() => setWidget(false)} />}</>);
}

/* ---------- player ---------- */
const FITS = [["Fit", "contain"], ["Stretch", "fill"], ["Crop", "cover"], ["100%", "none"]];
function Player() {
  const { folderId, id } = useParams(); const nav = useNavigate();
  const { videos, patch } = useApp();
  const siblings = videos.filter((v) => v.folder === folderId);
  const idx = siblings.findIndex((v) => v.id === id), v = siblings[idx];
  const ref = useRef();
  const [t, setT] = useState(0); const [dur, setDur] = useState(v?.dur || 0); const [playing, setPlaying] = useState(false);
  const [ui, setUi] = useState(true); const [locked, setLocked] = useState(false); const [menu, setMenu] = useState(false);
  const [fit, setFit] = useState(0); const [rate, setRate] = useState(1); const [muted, setMuted] = useState(false);
  const [loop, setLoop] = useState(false); const [subs, setSubs] = useState(true); const [sleep, setSleep] = useState(0);
  const go = (d) => siblings[idx + d] && nav(`/play/${encodeURIComponent(folderId)}/${encodeURIComponent(siblings[idx + d].id)}`, { replace: true });
  useEffect(() => { if (ref.current) ref.current.playbackRate = rate; }, [rate]);
  useEffect(() => { if (!sleep) return; const h = setTimeout(() => ref.current?.pause(), sleep * 60000); return () => clearTimeout(h); }, [sleep]);
  useEffect(() => { patch(id, { isNew: false }); }, [id]);
  const [rot, setRot] = useState("land"); const box = useRef();
  const [bri, setBri] = useState(1); const [vol, setVol] = useState(1); const [hud, setHud] = useState(null);
  const g = useRef(null); const swiped = useRef(false); const hudT = useRef();
  useEffect(() => { // fill the screen and follow the phone into either landscape side
    (async () => { try { await box.current.requestFullscreen?.(); await screen.orientation.lock("landscape"); } catch {} })();
    return () => { try { screen.orientation.unlock(); } catch {} try { document.fullscreenElement && document.exitFullscreen(); } catch {} };
  }, []);
  const [src, setSrc] = useState(""); const [err, setErr] = useState("");
  useEffect(() => {
    if (!v) return; let url; setSrc(""); setErr("");
    (async () => {
      try {
        if (v.blob) url = URL.createObjectURL(v.blob);
        else {
          const ok = (await v.handle.queryPermission({ mode: "read" })) === "granted" || (await v.handle.requestPermission({ mode: "read" })) === "granted";
          if (!ok) throw new Error("denied");
          url = URL.createObjectURL(await v.handle.getFile());
        }
        setSrc(url);
      } catch { setErr("Can't open this video. It may have been moved or renamed, or access was declined."); }
    })();
    return () => url && URL.revokeObjectURL(url);
  }, [id, !!v]);
  if (!v) return <div className="p-8">Video not found. <Link to="/" className="underline">Go home</Link></div>;
  const toggle = () => (ref.current.paused ? ref.current.play() : ref.current.pause());
  const shot = () => { const c = document.createElement("canvas"), el = ref.current; c.width = el.videoWidth; c.height = el.videoHeight; c.getContext("2d").drawImage(el, 0, 0); const a = document.createElement("a"); a.href = c.toDataURL("image/png"); a.download = `${v.title}.png`; a.click(); };
  const rotate = async () => { try { if (rot === "land") { screen.orientation.unlock(); setRot("auto"); } else { await screen.orientation.lock("landscape"); setRot("land"); } } catch {} };
  const down = (e) => { if (locked || e.target.closest("button,input")) return; const left = e.clientX < window.innerWidth / 2; g.current = { x: e.clientX, y: e.clientY, side: left ? "bri" : "vol", v0: left ? bri : vol, on: false }; };
  const move = (e) => {
    const k = g.current; if (!k) return;
    const dy = k.y - e.clientY, dx = e.clientX - k.x;
    if (!k.on) { if (Math.abs(dy) < 14 || Math.abs(dy) < Math.abs(dx)) return; k.on = true; swiped.current = true; e.currentTarget.setPointerCapture(e.pointerId); }
    const min = k.side === "vol" ? 0 : 0.2, range = k.side === "vol" ? 1 : 1.6;
    const val = Math.min(min + range, Math.max(min, k.v0 + (dy / (window.innerHeight * 0.7)) * range));
    if (k.side === "vol") { setVol(val); ref.current.volume = val; } else setBri(val);
    setHud({ kind: k.side, pct: Math.round(((val - min) / range) * 100) }); clearTimeout(hudT.current);
  };
  const up = () => { g.current = null; hudT.current = setTimeout(() => setHud(null), 700); };
  const rows = [
    ["Sleep timer", sleep ? `${sleep} min` : "Off", () => setSleep([0, 15, 30, 60][([0, 15, 30, 60].indexOf(sleep) + 1) % 4])],
    ["Subtitle", subs ? "On" : "Off", () => setSubs(!subs)], ["Mute", muted ? "On" : "Off", () => setMuted(!muted)],
    ["Screen rotation", rot === "land" ? "Landscape" : "Auto", rotate], ["Speed", `${rate}x`, () => setRate([1, 1.25, 1.5, 2, 0.5][([1, 1.25, 1.5, 2, 0.5].indexOf(rate) + 1) % 5])],
    ["Loop", loop ? "On" : "Off", () => setLoop(!loop)], ["Screenshot", "", shot],
  ];
  return (
    <div ref={box} style={{ touchAction: "none" }} className="fixed inset-0 bg-black text-white select-none" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
      onClick={() => { if (swiped.current) { swiped.current = false; return; } !locked && setUi(!ui); }}>
      <video ref={ref} src={src || undefined} autoPlay loop={loop} muted={muted} style={{ objectFit: FITS[fit][1], filter: `brightness(${bri})` }} className="w-full h-full"
        onTimeUpdate={(e) => { setT(e.target.currentTime); if (Math.floor(e.target.currentTime) % 5 === 0) patch(id, { played: e.target.currentTime }); }} onLoadedMetadata={(e) => { setDur(e.target.duration); patch(id, { dur: e.target.duration }); }}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => !loop && go(1)} />
      {hud && <div className={`${glass} absolute top-6 left-1/2 -translate-x-1/2 px-4 py-3 flex items-center gap-3 pointer-events-none !bg-black/40`}>
        {hud.kind === "vol" ? <Volume2 size={20} /> : <Sun size={20} />}
        <div className="w-28 h-1.5 rounded-full bg-white/25"><div className="h-full rounded-full" style={{ width: `${hud.pct}%`, background: "var(--ac)" }} /></div>
        <span className="text-xs w-8">{hud.pct}%</span></div>}
      {err && <p className="absolute inset-0 grid place-items-center p-8 text-center text-white/70 pointer-events-none">{err}</p>}
      {ui && (
        <div onClick={(e) => e.stopPropagation()}>
          {!locked && <div className="absolute top-0 inset-x-0 p-3 flex items-center bg-gradient-to-b from-black/80 to-transparent">
            <IconBtn onClick={() => nav(-1)} aria-label="Back"><ArrowLeft /></IconBtn><span className="flex-1 truncate px-2">{v.title}</span>
            <IconBtn onClick={() => setMenu(!menu)} aria-label="Player options"><MoreVertical /></IconBtn></div>}
          {menu && !locked && <div className="absolute top-14 right-3 w-60 rounded-3xl backdrop-blur-xl bg-white/10 border border-white/15 py-1">
            {rows.map(([l, val, fn]) => <button key={l} onClick={fn} className="w-full flex justify-between px-4 py-2 text-sm hover:bg-white/10"><span>{l}</span><span style={{ color: "var(--ac)" }}>{val}</span></button>)}</div>}
          <div className="absolute bottom-0 inset-x-0 p-4 bg-gradient-to-t from-black/80 to-transparent">
            {!locked && <div className="flex items-center gap-3 text-xs">
              <span>{fmt(t)}</span>
              <input type="range" min={0} max={dur || 1} value={t} onChange={(e) => (ref.current.currentTime = +e.target.value)} className="flex-1" style={{ accentColor: "var(--ac)" }} aria-label="Seek" />
              <span>-{fmt(dur - t)}</span></div>}
            <div className="flex items-center justify-between mt-2">
              <IconBtn onClick={() => setLocked(!locked)} aria-label="Lock controls">{locked ? <Lock /> : <Unlock />}</IconBtn>
              {!locked && <div className="flex items-center gap-6">
                <IconBtn onClick={() => go(-1)} aria-label="Previous"><SkipBack /></IconBtn>
                <button onClick={toggle} aria-label="Play or pause" className="p-3 rounded-full text-black" style={{ background: "var(--ac)" }}>{playing ? <Pause /> : <Play />}</button>
                <IconBtn onClick={() => go(1)} aria-label="Next"><SkipForward /></IconBtn></div>}
              {!locked ? <button onClick={() => setFit((fit + 1) % 4)} className="flex items-center gap-1 px-3 py-2 rounded-full bg-white/10 text-xs"><Maximize size={16} />{FITS[fit][0]}</button> : <span />}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/* ---------- settings ---------- */
function SettingsPage() {
  const { theme, setTheme, passwords, setPasswords } = useApp();
  const [pw, setPw] = useState("");
  return (
    <>
      <TopBar back title="Settings" search="" setSearch={() => {}} />
      <main className="p-4 space-y-6 max-w-xl mx-auto">
        <section className={`${glass} p-5 space-y-3`}>
          <h2 className="font-semibold">Passwords</h2>
          <p className="text-sm" style={{ color: "var(--mute)" }}>With at least one password saved, the app asks for it every time it opens.</p>
          <form onSubmit={(e) => { e.preventDefault(); if (pw && !passwords.includes(pw)) setPasswords([...passwords, pw]); setPw(""); }} className="flex gap-2">
            <input value={pw} onChange={(e) => setPw(e.target.value)} placeholder="New password" className="flex-1 rounded-2xl px-4 py-2 bg-transparent border border-[var(--line)] outline-none focus:border-[var(--ac)]" />
            <button className="px-4 rounded-2xl text-black font-medium" style={{ background: "var(--ac)" }}>Add</button></form>
          {passwords.map((p) => <div key={p} className="flex items-center justify-between rounded-2xl px-4 py-2 border border-[var(--line)]"><span>{"•".repeat(p.length)}</span>
            <IconBtn onClick={() => setPasswords(passwords.filter((x) => x !== p))} aria-label="Remove password"><Trash2 size={16} /></IconBtn></div>)}
        </section>
        <section className={`${glass} p-5`}>
          <h2 className="font-semibold mb-3">App theme</h2>
          <div className="grid grid-cols-2 gap-3">
            {Object.entries(THEMES).map(([n, t]) => (
              <button key={n} onClick={() => setTheme(n)} className="flex items-center gap-3 rounded-2xl p-3 border text-sm text-left" style={{ borderColor: theme === n ? "var(--ac)" : "var(--line)" }}>
                <span className="w-8 h-8 rounded-full border border-[var(--line)]" style={{ background: `linear-gradient(135deg, ${t.bg} 50%, ${t.ac} 50%)` }} />{n}</button>))}
          </div>
        </section>
      </main>
    </>
  );
}

function Gate() {
  const { passwords, unlocked } = useApp();
  if (passwords.length && !unlocked) return <LockScreen />;
  return <Routes><Route path="/" element={<Home />} /><Route path="/folder/:id" element={<FolderPage />} />
    <Route path="/play/:folderId/:id" element={<Player />} /><Route path="/settings" element={<SettingsPage />} /></Routes>;
}

export default function App() {
  useEffect(() => {
    const base = import.meta.env.BASE_URL || "/";
    const l = document.createElement("link"); l.rel = "manifest"; l.href = `${base}manifest.webmanifest`; document.head.append(l);
    if ("serviceWorker" in navigator) navigator.serviceWorker.register(`${base}sw.js`).catch(() => {});
  }, []);
  return <BrowserRouter><Provider><Gate /></Provider></BrowserRouter>;
}