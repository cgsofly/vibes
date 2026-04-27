"use client";

import { useEffect, useMemo, useState } from "react";
import { MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

const STORAGE_KEY = "vibes-next-v1";
const EXPIRY_MS = 12 * 60 * 60 * 1000;
/** Show “click anywhere” only after the pointer has lingered on the map this long (no draft pin). */
const IDLE_HINT_DELAY_MS = 4000;

type VibeStatus = "active" | "expired" | "memory";

type MemoryMedia = {
  by: string;
  dataUrl: string;
};

type Vibe = {
  id: string;
  avatar: string;
  name: string;
  text: string;
  type: string;
  lat: number;
  lng: number;
  createdAt: number;
  expiresAt: number;
  status: VibeStatus;
  attendees: string[];
  media: MemoryMedia[];
};

function escapeForHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

type EmojiPinKind = "draft" | "active" | "expired" | "memory";

function makeEmojiPinIcon(emoji: string, kind: EmojiPinKind): L.DivIcon {
  const safe = escapeForHtml(emoji.trim() || "😎");
  return L.divIcon({
    className: `vibe-emoji-marker vibe-emoji-marker--${kind}`,
    html: `<span class="vibe-emoji-inner">${safe}</span>`,
    iconSize: [48, 56],
    iconAnchor: [24, 56],
    popupAnchor: [0, -50],
  });
}

function VibeMapMarker({
  vibe,
  nowMs,
  onJoin,
  onConvert,
  onAddMedia,
}: {
  vibe: Vibe;
  nowMs: number;
  onJoin: (id: string) => void;
  onConvert: (id: string) => void;
  onAddMedia: (id: string) => void;
}) {
  const kind: EmojiPinKind =
    vibe.status === "memory" ? "memory" : vibe.status === "expired" ? "expired" : "active";
  const icon = useMemo(() => makeEmojiPinIcon(vibe.avatar, kind), [vibe.avatar, kind]);
  const mins = Math.max(0, Math.floor((vibe.expiresAt - nowMs) / 60000));
  return (
    <Marker position={[vibe.lat, vibe.lng]} icon={icon} zIndexOffset={100}>
      <Popup>
        <div className="popup">
          <p>
            <strong>
              {vibe.avatar} {vibe.name}
            </strong>{" "}
            - {vibe.type}
          </p>
          <p>{vibe.text}</p>
          <p>{vibe.status === "active" ? `Expires in ${mins}m` : vibe.status}</p>
          <p>Attendees: {vibe.attendees.length}</p>
          <div className="popup-actions">
            <button type="button" onClick={() => onJoin(vibe.id)}>
              I&apos;m Going
            </button>
            {vibe.status === "expired" ? (
              <button type="button" onClick={() => onConvert(vibe.id)}>
                Save Memory
              </button>
            ) : null}
            {vibe.status === "memory" ? (
              <button type="button" onClick={() => onAddMedia(vibe.id)}>
                Add Media
              </button>
            ) : null}
          </div>
        </div>
      </Popup>
    </Marker>
  );
}

/** Keeps map data attribution (OSM, etc.) but removes the default “Leaflet” link in the corner. */
function AttributionNoLeafletPrefix() {
  const map = useMap();
  useEffect(() => {
    map.attributionControl.setPrefix(false);
  }, [map]);
  return null;
}

/** Places or moves the draft pin on any map click (vibe markers / popups consume the event). */
function DropPin({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({
    click: (event) => {
      onPick(event.latlng.lat, event.latlng.lng);
    },
  });
  return null;
}

function HeatLayer({ points }: { points: [number, number, number][] }) {
  const map = useMapEvents({});

  useEffect(() => {
    let layer: L.Layer | null = null;

    async function mountHeat() {
      await import("leaflet.heat");
      const heatFactory = L as unknown as { heatLayer: (pts: [number, number, number][], opts: object) => L.Layer };
      const heatLayer = heatFactory.heatLayer(points, {
        radius: 28,
        blur: 20,
        maxZoom: 17,
      });
      layer = heatLayer.addTo(map);
      const withEl = layer as L.Layer & { getElement?: () => HTMLElement | undefined };
      const el = withEl.getElement?.();
      if (el) {
        el.style.pointerEvents = "none";
      }
    }

    void mountHeat();
    return () => {
      if (layer) {
        map.removeLayer(layer);
      }
    };
  }, [map, points]);

  return null;
}

function createId() {
  return `vibe_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function hydrateVibes(): Vibe[] {
  if (typeof window === "undefined") return [];
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as { vibes?: Vibe[] };
    return Array.isArray(parsed.vibes) ? parsed.vibes : [];
  } catch {
    return [];
  }
}

export default function VibesMap() {
  const [vibes, setVibes] = useState<Vibe[]>(() => hydrateVibes());
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [picked, setPicked] = useState<{ lat: number; lng: number } | null>(null);
  const [pointerOverMap, setPointerOverMap] = useState(false);
  const [showIdleClickHint, setShowIdleClickHint] = useState(false);
  const [form, setForm] = useState({
    avatar: "😎",
    name: "Guest",
    text: "",
    type: "hangout",
  });

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ vibes }));
  }, [nowMs, vibes]);

  useEffect(() => {
    if (picked || !pointerOverMap) {
      return;
    }
    const t = window.setTimeout(() => {
      setShowIdleClickHint(true);
    }, IDLE_HINT_DELAY_MS);
    return () => window.clearTimeout(t);
  }, [picked, pointerOverMap]);

  useEffect(() => {
    const timer = setInterval(() => {
      setNowMs(Date.now());
      setVibes((current) => {
        let changed = false;
        const next = current.map((vibe) => {
          if (vibe.status === "active" && vibe.expiresAt <= Date.now()) {
            changed = true;
            return { ...vibe, status: "expired" as const };
          }
          return vibe;
        });
        return changed ? next : current;
      });
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  const memories = useMemo(() => vibes.filter((v) => v.status === "memory"), [vibes]);
  const heatPoints = useMemo<[number, number, number][]>(() => {
    return vibes
      .filter((vibe) => vibe.status === "active")
      .map((vibe) => {
        const ageHours = (nowMs - vibe.createdAt) / 3600000;
        const recencyBoost = Math.max(0.2, 1.2 - ageHours / 4);
        const attendanceBoost = 1 + Math.min(3, vibe.attendees.length) * 0.2;
        return [vibe.lat, vibe.lng, recencyBoost * attendanceBoost];
      });
  }, [nowMs, vibes]);

  const draftIcon = useMemo(
    () => makeEmojiPinIcon(form.avatar, "draft"),
    [form.avatar],
  );

  const submitVibe = () => {
    if (!picked || !form.text.trim()) return;
    const now = Date.now();
    const next: Vibe = {
      id: createId(),
      avatar: form.avatar || "😎",
      name: form.name || "Guest",
      text: form.text.trim(),
      type: form.type,
      lat: picked.lat,
      lng: picked.lng,
      createdAt: now,
      expiresAt: now + EXPIRY_MS,
      status: "active",
      attendees: [],
      media: [],
    };
    setVibes((prev) => [next, ...prev]);
    setPicked(null);
    setShowIdleClickHint(false);
    setForm((prev) => ({ ...prev, text: "" }));
  };

  const clearDraft = () => {
    setPicked(null);
    setShowIdleClickHint(false);
  };

  const joinVibe = (id: string) => {
    const name = window.prompt("Your name for attendance", "Guest");
    if (!name) return;
    setVibes((prev) =>
      prev.map((vibe) =>
        vibe.id === id && !vibe.attendees.includes(name) ? { ...vibe, attendees: [...vibe.attendees, name] } : vibe,
      ),
    );
  };

  const convertToMemory = (id: string) => {
    setVibes((prev) => prev.map((vibe) => (vibe.id === id ? { ...vibe, status: "memory" } : vibe)));
  };

  const addMedia = (id: string) => {
    const by = window.prompt("Your name", "Guest");
    if (!by) return;
    const input = document.createElement("input");
    input.type = "file";
    input.accept = "image/*,video/*";
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || "");
        setVibes((prev) =>
          prev.map((vibe) =>
            vibe.id === id ? { ...vibe, media: [...vibe.media, { by, dataUrl: dataUrl.slice(0, 200000) }] } : vibe,
          ),
        );
      };
      reader.readAsDataURL(file);
    };
    input.click();
  };

  return (
    <div className={`vibes-shell${picked ? " vibes-shell--composing" : ""}`}>
      <div className="topbar topbar--wrap">
        <h1>Vibes</h1>
      </div>

      <div
        className="map-wrap map-wrap--placing map-aesthetic"
        onPointerEnter={() => {
          setPointerOverMap(true);
        }}
        onPointerLeave={() => {
          setPointerOverMap(false);
          setShowIdleClickHint(false);
        }}
      >
        {picked || showIdleClickHint ? (
          <div className="map-hint" role="status" aria-live="polite">
            {picked
              ? "Click the map to move the pin, or drag it — then add text and post"
              : "Click anywhere on the map to drop a pin"}
          </div>
        ) : null}
        <MapContainer center={[40.7128, -74.006]} zoom={13} className="map">
        <AttributionNoLeafletPrefix />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>'
          url="https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png"
        />
        <DropPin
          onPick={(lat, lng) => {
            setPicked({ lat, lng });
            setShowIdleClickHint(false);
          }}
        />
        <HeatLayer points={heatPoints} />
        {picked ? (
          <Marker
            position={[picked.lat, picked.lng]}
            icon={draftIcon}
            draggable
            zIndexOffset={1000}
            eventHandlers={{
              dragend: (e) => {
                const p = e.target.getLatLng();
                setPicked({ lat: p.lat, lng: p.lng });
              },
            }}
          />
        ) : null}
        {vibes.map((vibe) => (
          <VibeMapMarker
            key={vibe.id}
            vibe={vibe}
            nowMs={nowMs}
            onJoin={joinVibe}
            onConvert={convertToMemory}
            onAddMedia={addMedia}
          />
        ))}
      </MapContainer>
      </div>

      {picked ? (
        <div className="composer">
          <h2>Post your vibe at the pin</h2>
          <div className="composer-grid">
            <input
              value={form.avatar}
              onChange={(event) => setForm((prev) => ({ ...prev, avatar: event.target.value }))}
              maxLength={2}
              placeholder="😎"
            />
            <input
              value={form.name}
              onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
              maxLength={20}
              placeholder="Name"
            />
            <select value={form.type} onChange={(event) => setForm((prev) => ({ ...prev, type: event.target.value }))}>
              <option value="hangout">hangout</option>
              <option value="event">event</option>
              <option value="food">food</option>
              <option value="study">study</option>
              <option value="chill">chill</option>
            </select>
            <input
              value={form.text}
              onChange={(event) => setForm((prev) => ({ ...prev, text: event.target.value }))}
              maxLength={120}
              placeholder="What is the vibe?"
            />
          </div>
          <div className="composer-row">
            <button type="button" className="btn-ghost" onClick={clearDraft}>
              Clear pin
            </button>
            <button type="button" disabled={!form.text.trim()} onClick={submitVibe}>
              Post Vibe
            </button>
          </div>
        </div>
      ) : null}

      <div className="memories">
        <h2>Memories</h2>
        {memories.length === 0 ? <p>No memories yet.</p> : null}
        {memories.map((vibe) => (
          <article key={vibe.id} className="memory-card">
            <p>
              <strong>
                {vibe.avatar} {vibe.name}
              </strong>{" "}
              - {vibe.text}
            </p>
            <p>Contributions: {vibe.media.length}</p>
            {vibe.media.slice(0, 3).map((item, index) => (
              <a key={`${item.by}-${index}`} href={item.dataUrl} target="_blank" rel="noreferrer">
                {item.by}: open upload
              </a>
            ))}
          </article>
        ))}
      </div>
    </div>
  );
}
