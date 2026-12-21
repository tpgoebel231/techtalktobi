import {
  FormEvent,
  TouchEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { BonnShell } from "@/components/bonn-shell";
import payload from "@/data/live-in-bonn-fotos.enc.json";
import {
  GALLERY_SECTIONS,
  decryptBinaryImage,
  decryptVideo,
  unlockGallery,
  type EncryptedGalleryPayload,
  type GalleryPhoto,
  type GallerySectionId,
  type UnlockedGallery,
} from "@/lib/live-in-bonn-fotos-crypto";

const STORAGE_KEY = "ttt-lib-details-pw";
const encPayload = payload as EncryptedGalleryPayload;

function isSectionId(value: string): value is GallerySectionId {
  return GALLERY_SECTIONS.some((s) => s.id === value);
}

function initialSectionFromHash(): GallerySectionId {
  if (typeof window === "undefined") return "draussen";
  const raw = window.location.hash.replace(/^#/, "").trim().toLowerCase();
  return isSectionId(raw) ? raw : "draussen";
}

export function LiveInBonnFotosPage() {
  const [unlocked, setUnlocked] = useState<UnlockedGallery | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [activeSection, setActiveSection] = useState<GallerySectionId>(initialSectionFromHash);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  // Decrypted blob URLs keyed by opaque .bin filename
  const [blobUrls, setBlobUrls] = useState<Record<string, string>>({});
  const inFlightRef = useRef<Set<string>>(new Set());
  const allUrlsRef = useRef<Set<string>>(new Set());
  const touchStartXRef = useRef<number | null>(null);

  // Auto-unlock if the visitor already unlocked Event-Details in this tab
  useEffect(() => {
    const saved = sessionStorage.getItem(STORAGE_KEY);
    if (!saved) return;
    let cancelled = false;
    void unlockGallery(saved, encPayload)
      .then((next) => {
        if (!cancelled) setUnlocked(next);
      })
      .catch(() => {
        sessionStorage.removeItem(STORAGE_KEY);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Revoke all blob URLs on unmount
  useEffect(() => {
    const urls = allUrlsRef.current;
    return () => {
      for (const url of urls) URL.revokeObjectURL(url);
      urls.clear();
    };
  }, []);

  // Sync active tab with browser hash changes
  useEffect(() => {
    function onHashChange() {
      const next = initialSectionFromHash();
      setActiveSection(next);
      setLightboxIndex(null);
    }
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  const sections = unlocked?.manifest.sections ?? GALLERY_SECTIONS;

  const photosBySection = useMemo(() => {
    const map: Record<GallerySectionId, GalleryPhoto[]> = {
      draussen: [],
      drinnen: [],
      danach: [],
      trivia: [],
    };
    if (!unlocked) return map;
    for (const photo of unlocked.manifest.photos) {
      map[photo.section].push(photo);
    }
    return map;
  }, [unlocked]);

  const activePhotos = photosBySection[activeSection];

  // Decrypted video Blob URLs keyed by entry id; loaded only when a video is opened.
  const [videoUrls, setVideoUrls] = useState<Record<string, string>>({});
  const videoLoadingRef = useRef<Set<string>>(new Set());

  const ensureDecrypted = useCallback(
    async (fileName: string, mime: string) => {
      if (!unlocked) return;
      if (inFlightRef.current.has(fileName)) return;
      inFlightRef.current.add(fileName);
      try {
        const res = await fetch(`/live-in-bonn/fotos/${fileName}`, {
          credentials: "same-origin",
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = await res.arrayBuffer();
        const blob = await decryptBinaryImage(buf, unlocked.key, mime);
        const url = URL.createObjectURL(blob);
        allUrlsRef.current.add(url);
        setBlobUrls((prev) => (prev[fileName] ? prev : { ...prev, [fileName]: url }));
      } catch {
        inFlightRef.current.delete(fileName);
      }
    },
    [unlocked],
  );

  // Decrypt thumbnails for the active section
  useEffect(() => {
    if (!unlocked) return;
    for (const photo of activePhotos) {
      if (!blobUrls[photo.thumb]) {
        void ensureDecrypted(photo.thumb, photo.mime);
      }
    }
  }, [unlocked, activePhotos, blobUrls, ensureDecrypted]);

  // Decrypt full image (and neighbors) when lightbox opens
  useEffect(() => {
    if (!unlocked || lightboxIndex === null) return;
    const current = activePhotos[lightboxIndex];
    if (!current) return;
    if (!blobUrls[current.full]) {
      void ensureDecrypted(current.full, current.mime);
    }
    const prev = activePhotos[(lightboxIndex - 1 + activePhotos.length) % activePhotos.length];
    const next = activePhotos[(lightboxIndex + 1) % activePhotos.length];
    if (prev && !blobUrls[prev.full]) void ensureDecrypted(prev.full, prev.mime);
    if (next && !blobUrls[next.full]) void ensureDecrypted(next.full, next.mime);
  }, [unlocked, lightboxIndex, activePhotos, blobUrls, ensureDecrypted]);

  // Decrypt a video only after the visitor opens it in the lightbox (no autoplay).
  useEffect(() => {
    if (!unlocked || lightboxIndex === null) return;
    const current = activePhotos[lightboxIndex];
    if (!current?.video || videoUrls[current.id] || videoLoadingRef.current.has(current.id)) return;
    videoLoadingRef.current.add(current.id);
    void decryptVideo(current.video, unlocked.key, async (name) => {
      const res = await fetch("/live-in-bonn/fotos/" + name, { credentials: "same-origin" });
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.arrayBuffer();
    })
      .then((blob) => {
        const url = URL.createObjectURL(blob);
        allUrlsRef.current.add(url);
        setVideoUrls((prev) => ({ ...prev, [current.id]: url }));
      })
      .catch(() => {
        videoLoadingRef.current.delete(current.id);
      });
  }, [unlocked, lightboxIndex, activePhotos, videoUrls]);

  // Lock body scroll and handle keyboard navigation while lightbox is open
  useEffect(() => {
    if (lightboxIndex === null) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        setLightboxIndex(null);
      } else if (e.key === "ArrowRight") {
        setLightboxIndex((i) => (i === null ? null : (i + 1) % activePhotos.length));
      } else if (e.key === "ArrowLeft") {
        setLightboxIndex((i) =>
          i === null ? null : (i - 1 + activePhotos.length) % activePhotos.length,
        );
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [lightboxIndex, activePhotos.length]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    const form = event.currentTarget;
    const password = String(new FormData(form).get("password") ?? "");
    setBusy(true);
    try {
      const next = await unlockGallery(password, encPayload);
      sessionStorage.setItem(STORAGE_KEY, password);
      setUnlocked(next);
    } catch {
      setError("Das Passwort stimmt nicht.");
    } finally {
      setBusy(false);
    }
  }

  function selectSection(id: GallerySectionId) {
    setActiveSection(id);
    setLightboxIndex(null);
    if (typeof window !== "undefined" && window.location.hash !== `#${id}`) {
      window.history.replaceState(null, "", `#${id}`);
    }
  }

  function onTouchStart(e: TouchEvent<HTMLDivElement>) {
    touchStartXRef.current = e.touches[0]?.clientX ?? null;
  }

  function onTouchEnd(e: TouchEvent<HTMLDivElement>) {
    const startX = touchStartXRef.current;
    touchStartXRef.current = null;
    if (startX === null || lightboxIndex === null || activePhotos.length < 2) return;
    const endX = e.changedTouches[0]?.clientX;
    if (endX === undefined) return;
    const delta = endX - startX;
    if (Math.abs(delta) < 40) return;
    if (delta < 0) {
      setLightboxIndex((lightboxIndex + 1) % activePhotos.length);
    } else {
      setLightboxIndex((lightboxIndex - 1 + activePhotos.length) % activePhotos.length);
    }
  }

  if (!unlocked) {
    return (
      <BonnShell>
        <section className="details-gate" aria-labelledby="h-fotos">
          <div className="wrap">
            <p className="label">Live in Bonn</p>
            <h1 id="h-fotos">Fotos vom Stammtisch</h1>
            <p className="fotos-gate-links">
              <a href="/de/live-in-bonn/details">Zurück zu den Event-Details</a>
              <span aria-hidden="true"> · </span>
              <a href="/de/live-in-bonn">Übersichtsseite</a>
            </p>
            <p className="lead">
              Eindrücke vom TeslaTobi Stammtisch am 19.12.2026 in Bonn. Die Galerie ist mit
              demselben Passwort wie die Event-Details geschützt.
            </p>
            <form className="pw-form" onSubmit={onSubmit}>
              <label htmlFor="lib-fotos-password">Passwort</label>
              <input
                id="lib-fotos-password"
                name="password"
                type="password"
                autoComplete="off"
                required
                disabled={busy}
              />
              <button className="btn btn-gold" type="submit" disabled={busy}>
                Anzeigen
              </button>
              {error ? (
                <p className="pw-error" role="alert">
                  {error}
                </p>
              ) : null}
            </form>
          </div>
        </section>
      </BonnShell>
    );
  }

  const activeSectionMeta =
    sections.find((s) => s.id === activeSection) ?? GALLERY_SECTIONS[0];
  const currentLightboxPhoto =
    lightboxIndex !== null ? activePhotos[lightboxIndex] ?? null : null;
  const currentLightboxSrc = currentLightboxPhoto
    ? blobUrls[currentLightboxPhoto.full] ?? blobUrls[currentLightboxPhoto.thumb] ?? ""
    : "";

  return (
    <BonnShell>
      <section className="fotos-header" aria-labelledby="h-fotos">
        <div className="wrap">
          <p className="label">Live in Bonn</p>
          <h1 id="h-fotos">Fotos vom Stammtisch</h1>
          <p className="fotos-sub">Bonn, 19.12.2026</p>
          <p className="fotos-back-row">
            <a className="details-back" href="/de/live-in-bonn/details">
              Zurück zu den Event-Details
            </a>
          </p>

          <div className="fotos-tabs" role="tablist" aria-label="Bereiche">
            {sections.map((sec) => {
              const count = photosBySection[sec.id].length;
              const isActive = sec.id === activeSection;
              return (
                <button
                  key={sec.id}
                  id={`tab-${sec.id}`}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  aria-controls={`panel-${sec.id}`}
                  className={isActive ? "fotos-tab is-active" : "fotos-tab"}
                  onClick={() => selectSection(sec.id)}
                >
                  <span className="fotos-tab-label">{sec.label}</span>
                  <span className="fotos-tab-count">{count}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      <section
        id={`panel-${activeSection}`}
        role="tabpanel"
        aria-labelledby={`tab-${activeSection}`}
        className="fotos-stage"
      >
        <div className="wrap">
          <h2 className="fotos-section-title">{activeSectionMeta.label}</h2>
          {activePhotos.length === 0 ? (
            <div className="fotos-empty">
              <p>Fotos folgen</p>
            </div>
          ) : (
            <div className="fotos-grid">
              {activePhotos.map((photo, index) => {
                const thumbSrc = blobUrls[photo.thumb];
                return (
                  <button
                    key={photo.id}
                    type="button"
                    className="fotos-tile"
                    onClick={() => setLightboxIndex(index)}
                    aria-label={`${photo.video ? "Video" : "Foto"} ${index + 1} von ${activePhotos.length} öffnen`}
                  >
                    {thumbSrc ? (
                      <img
                        src={thumbSrc}
                        alt=""
                        width={photo.tw}
                        height={photo.th}
                        loading="lazy"
                        decoding="async"
                      />
                    ) : (
                      <span className="fotos-tile-placeholder" aria-hidden="true" />
                    )}
                    {photo.video ? (
                      <span className="fotos-tile-play" aria-hidden="true">
                        ▶
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      {currentLightboxPhoto && lightboxIndex !== null ? (
        <div
          className="fotos-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label={`${activeSectionMeta.label}, Foto ${lightboxIndex + 1} von ${activePhotos.length}`}
          onClick={() => setLightboxIndex(null)}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        >
          <div className="fotos-lightbox-bar" onClick={(e) => e.stopPropagation()}>
            <span className="fotos-lightbox-counter">
              {activeSectionMeta.label} · {lightboxIndex + 1} / {activePhotos.length}
            </span>
            <button
              type="button"
              className="fotos-lightbox-close"
              aria-label="Schließen"
              onClick={() => setLightboxIndex(null)}
            >
              ×
            </button>
          </div>

          <div className="fotos-lightbox-body" onClick={(e) => e.stopPropagation()}>
            {activePhotos.length > 1 ? (
              <button
                type="button"
                className="fotos-lightbox-nav fotos-lightbox-prev"
                aria-label="Vorheriges Foto"
                onClick={() =>
                  setLightboxIndex((lightboxIndex - 1 + activePhotos.length) % activePhotos.length)
                }
              >
                ‹
              </button>
            ) : null}

            <div className="fotos-lightbox-media">
              {currentLightboxPhoto.video && videoUrls[currentLightboxPhoto.id] ? (
                <video
                  key={currentLightboxPhoto.id}
                  className="fotos-lightbox-video"
                  src={videoUrls[currentLightboxPhoto.id]}
                  poster={currentLightboxSrc || undefined}
                  controls
                  playsInline
                  preload="none"
                  width={currentLightboxPhoto.video.w}
                  height={currentLightboxPhoto.video.h}
                  onTouchStart={(e) => e.stopPropagation()}
                  onTouchEnd={(e) => e.stopPropagation()}
                />
              ) : currentLightboxPhoto.video ? (
                <span className="fotos-lightbox-loading">Video wird geladen…</span>
              ) : currentLightboxSrc ? (
                <img
                  src={currentLightboxSrc}
                  alt=""
                  width={currentLightboxPhoto.w}
                  height={currentLightboxPhoto.h}
                />
              ) : (
                <span className="fotos-lightbox-loading">Wird geladen…</span>
              )}
            </div>

            {activePhotos.length > 1 ? (
              <button
                type="button"
                className="fotos-lightbox-nav fotos-lightbox-next"
                aria-label="Nächstes Foto"
                onClick={() => setLightboxIndex((lightboxIndex + 1) % activePhotos.length)}
              >
                ›
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </BonnShell>
  );
}
