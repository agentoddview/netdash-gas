# Fix: Map Rendering Crash on Mobile Browsers

**Project:** `C:\Users\Fritz\netgas\netdash-gas`
**Problem:** The MapLibre GL map on the main dashboard (`/`) crashes or fails to render on mobile browsers. The map either shows a black/blank area, freezes the tab, or crashes the browser entirely.
**Scope:** ONLY fix mobile map rendering. Do NOT change the desktop map quality or behavior.

---

## Root Cause

The map in `src/map/LiveMapMaplibre.tsx` loads **7 raster image sources** as MapLibre image layers:

| Source | File | Max Dimension | Approx RGBA Texture RAM |
|--------|------|---------------|------------------------|
| `base-low` | `base_low.png` (880KB) | 2048px wide | ~10MB |
| `base-mid` | `base_mid.png` (2.6MB) | 4096px wide | ~41MB |
| `base-hi-q0` | `base_hi_q0.png` (1.8MB) | up to 8192px | ~165MB |
| `base-hi-q1` | `base_hi_q1.png` (2.3MB) | up to 8192px | ~165MB |
| `base-hi-q2` | `base_hi_q2.png` (2.7MB) | up to 8192px | ~165MB |
| `base-hi-q3` | `base_hi_q3.png` (2.9MB) | up to 8192px | ~165MB |
| **Total** | | | **~711MB GPU RAM** |

**Why this crashes mobile:**
1. Most mobile GPUs have `MAX_TEXTURE_SIZE` of **4096px**. The `base_hi_*.png` images are up to **8192px** — they exceed the hardware limit and either silently fail or crash the WebGL context.
2. Mobile GPUs typically have **256-512MB total texture memory**. Loading 711MB of textures causes OOM.
3. Even `base_mid.png` at 4096px is right at the limit for many mobile devices.
4. There is **no WebGL context lost handler** — when the GPU runs out of memory and loses context, the map dies permanently with no recovery.
5. The `loadMapExtent()` function calls `img.decode()` on the raster image to get dimensions — this can also OOM on mobile for large images.

The image layers are added in the `initMapContent` function around line ~3486 of `LiveMapMaplibre.tsx`:
```tsx
// Low-res: zoom 0 to 2.5
map.addSource("base-low", { type: "image", url: MAP_IMAGE_URL, coordinates: ... });
map.addLayer({ id: "base-low-layer", type: "raster", source: "base-low", maxzoom: 2.5 });

// Mid-res: zoom 2.5 to 5
map.addSource("base-mid", { type: "image", url: MAP_IMAGE_MID_URL, coordinates: ... });
map.addLayer({ id: "base-mid-layer", type: "raster", source: "base-mid", minzoom: 2.5, maxzoom: 5 });

// Hi-res (4 quadrants): zoom 5+
hiSources.forEach((source) => {
  map.addSource(`base-hi-${source.id}`, { type: "image", url: MAP_IMAGE_HI_URL(source.id), coordinates: ... });
  map.addLayer({ id: `base-hi-${source.id}-layer`, type: "raster", source: `base-hi-${source.id}`, minzoom: 5 });
});
```

---

## Files to Modify

**Primary:** `src/map/LiveMapMaplibre.tsx` — the 3879-line MapLibre component

**Do NOT modify:**
- `src/dashboard.tsx`
- `src/components/MapShell.tsx` / `MapShell.css`
- `src/LiveMap.tsx`
- Any hooks, APIs, or other components
- Image files in `public/map/generated/`
- `scripts/generateMapImages.mjs`

---

## The Fix

### 1. Add Mobile Detection Utility

Near the top of `LiveMapMaplibre.tsx` (after the imports), add a simple mobile detection function:

```tsx
const isMobileDevice = (): boolean => {
  if (typeof window === "undefined") return false;
  // Use multiple signals to detect mobile
  const hasTouch = "ontouchstart" in window || navigator.maxTouchPoints > 0;
  const isSmallScreen = window.innerWidth <= 768;
  // Also check user agent as backup
  const mobileUA = /Android|iPhone|iPad|iPod|webOS|BlackBerry|IEMobile|Opera Mini/i.test(
    navigator.userAgent
  );
  return (hasTouch && isSmallScreen) || mobileUA;
};
```

### 2. Skip Hi-Res Tile Loading on Mobile

In the `initMapContent` function (around line ~3478), wrap the hi-res and mid-res tile loading in a mobile check:

**Find this code block** (the hi-res quadrant loading):
```tsx
const hiSources = [
  { id: "q0", extent: q0 },
  { id: "q1", extent: q1 },
  { id: "q2", extent: q2 },
  { id: "q3", extent: q3 },
];
hiSources.forEach((source) => {
  map.addSource(`base-hi-${source.id}`, {
    type: "image",
    url: MAP_IMAGE_HI_URL(source.id),
    coordinates: getImageCoords(source.extent),
  });
  map.addLayer({
    id: `base-hi-${source.id}-layer`,
    type: "raster",
    source: `base-hi-${source.id}`,
    minzoom: 5,
    paint: { "raster-resampling": "linear", "raster-fade-duration": 0 },
  });
});
```

**Replace with:**
```tsx
const mobile = isMobileDevice();

if (!mobile) {
  const hiSources = [
    { id: "q0", extent: q0 },
    { id: "q1", extent: q1 },
    { id: "q2", extent: q2 },
    { id: "q3", extent: q3 },
  ];
  hiSources.forEach((source) => {
    map.addSource(`base-hi-${source.id}`, {
      type: "image",
      url: MAP_IMAGE_HI_URL(source.id),
      coordinates: getImageCoords(source.extent),
    });
    map.addLayer({
      id: `base-hi-${source.id}-layer`,
      type: "raster",
      source: `base-hi-${source.id}`,
      minzoom: 5,
      paint: { "raster-resampling": "linear", "raster-fade-duration": 0 },
    });
  });
}
```

**Also modify the mid-res layer** — change its `maxzoom` on mobile so it stays visible at all zoom levels (since hi-res won't load):

Find:
```tsx
map.addSource("base-mid", {
  type: "image",
  url: MAP_IMAGE_MID_URL,
  coordinates: getImageCoords(extent),
});
map.addLayer({
  id: "base-mid-layer",
  type: "raster",
  source: "base-mid",
  minzoom: 2.5,
  maxzoom: 5,
  paint: { "raster-resampling": "linear", "raster-fade-duration": 0 },
});
```

Replace with:
```tsx
map.addSource("base-mid", {
  type: "image",
  url: MAP_IMAGE_MID_URL,
  coordinates: getImageCoords(extent),
});
map.addLayer({
  id: "base-mid-layer",
  type: "raster",
  source: "base-mid",
  minzoom: 2.5,
  maxzoom: mobile ? 24 : 5, // On mobile, mid-res is the max quality
  paint: { "raster-resampling": "linear", "raster-fade-duration": 0 },
});
```

Similarly, update the low-res layer so it extends further on mobile:
```tsx
map.addLayer({
  id: "base-low-layer",
  type: "raster",
  source: "base-low",
  maxzoom: mobile ? 4 : 2.5, // On mobile, use low-res longer before switching to mid
  paint: { "raster-resampling": "linear", "raster-fade-duration": 0 },
});
```

And adjust mid-res minzoom on mobile:
```tsx
map.addLayer({
  id: "base-mid-layer",
  type: "raster",
  source: "base-mid",
  minzoom: mobile ? 4 : 2.5,
  maxzoom: mobile ? 24 : 5,
  paint: { "raster-resampling": "linear", "raster-fade-duration": 0 },
});
```

### 3. Add WebGL Context Lost Recovery

In the same effect where the map is created (`new maplibregl.Map(...)`), add a WebGL context lost handler. After `mapRef.current = map;`:

```tsx
// Handle WebGL context loss on mobile
const canvas = map.getCanvas();
const handleContextLost = (event: Event) => {
  event.preventDefault();
  console.warn("[map] WebGL context lost — will attempt recovery");
};
const handleContextRestored = () => {
  console.info("[map] WebGL context restored");
  map.resize();
  // Trigger a re-render
  map.triggerRepaint();
};
canvas.addEventListener("webglcontextlost", handleContextLost);
canvas.addEventListener("webglcontextrestored", handleContextRestored);
```

And add cleanup in the return function of the same effect:
```tsx
canvas.removeEventListener("webglcontextlost", handleContextLost);
canvas.removeEventListener("webglcontextrestored", handleContextRestored);
```

### 4. Add `failIfMajorPerformanceCaveat: false` to Map Options

Find the `new maplibregl.Map({...})` call and add this option to prevent MapLibre from refusing to create a map on low-end GPUs:

```tsx
const map = new maplibregl.Map({
  container,
  style: buildBaseStyle(backgroundColor),
  center: [
    (extent.minLng + extent.maxLng) / 2,
    (extent.minLat + extent.maxLat) / 2,
  ],
  zoom: 0,
  minZoom: MIN_ZOOM,
  maxZoom: mobile ? 10 : MAX_ZOOM, // Limit max zoom on mobile since hi-res isn't loaded
  renderWorldCopies: false,
  dragRotate: false,
  pitchWithRotate: false,
  dragPan: true,
  scrollZoom: true,
  doubleClickZoom: true,
  touchZoomRotate: true,
  attributionControl: false,
  failIfMajorPerformanceCaveat: false, // Allow software rendering on weak GPUs
  maxCanvasSize: mobile ? [2048, 2048] : undefined, // Limit canvas size on mobile
});
```

Note: `maxCanvasSize` was added in MapLibre GL JS v4+ — check that it's supported in v5.17 (it should be). If it causes a TypeScript error, remove it and just use `failIfMajorPerformanceCaveat`.

### 5. Protect `loadMapExtent()` from Large Image Decode Failures

The `loadMapExtent` function loads the raster image to get its dimensions. On mobile, `img.decode()` on a large image can fail. The existing code already has a catch block that falls back to `getFallbackExtent()` — this is correct. But make the fallback more robust:

Find:
```tsx
const loadMapExtent = async (): Promise<ExtentInfo> => {
  const img = new Image();
  img.src = MAP_IMAGE_URL;
  await img.decode();
```

Replace with:
```tsx
const loadMapExtent = async (): Promise<ExtentInfo> => {
  const img = new Image();
  img.src = MAP_IMAGE_URL;
  try {
    await img.decode();
  } catch {
    // img.decode() can fail on mobile due to memory constraints
    // Fall back to natural dimensions if available, or use fallback
    if (!img.naturalWidth || !img.naturalHeight) {
      return getFallbackExtent();
    }
  }
```

### 6. Limit Max Zoom on Mobile

Since we're not loading hi-res tiles on mobile, cap the max zoom so users don't zoom into blurry nothingness. In the `doInitialFit` callback, add:

```tsx
const doInitialFit = useCallback(
  (map: maplibregl.Map, bounds: maplibregl.LngLatBoundsLike, imageAspect: number) => {
    map.resize();
    map.fitBounds(bounds, { padding: 40, duration: 0 });

    const canvas = map.getCanvas();
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    const containerAspect = w > 0 && h > 0 ? w / h : null;

    const fitZoom = map.getZoom();
    const mobile = isMobileDevice();
    const maxAllowedZoom = mobile ? 10 : MAX_ZOOM;
    map.setMinZoom(Math.max(fitZoom - 3, MIN_ZOOM));
    map.setMaxZoom(Math.max(Math.min(maxAllowedZoom, fitZoom + 12), mobile ? 10 : 22));
    // ... rest unchanged
```

---

## Summary of Changes

| What | Where | Effect |
|------|-------|--------|
| Skip 4× hi-res tiles on mobile | `initMapContent` | Saves ~660MB GPU RAM |
| Extend mid-res visibility range on mobile | `initMapContent` | Mid-res covers all zoom levels |
| Extend low-res visibility on mobile | `initMapContent` | Smoother transition |
| Add `failIfMajorPerformanceCaveat: false` | `new maplibregl.Map()` | Prevents refusal on weak GPUs |
| Add `maxCanvasSize` on mobile | `new maplibregl.Map()` | Limits WebGL canvas allocation |
| Limit max zoom on mobile | `new maplibregl.Map()` + `doInitialFit` | Prevents zoom past usable resolution |
| Add WebGL context lost handlers | Map init effect | Graceful recovery from GPU crashes |
| Protect `img.decode()` | `loadMapExtent` | Prevents image decode OOM |
| Add `isMobileDevice()` utility | Top of file | Shared detection function |

**Desktop is completely unaffected** — all changes are gated behind `isMobileDevice()` or `mobile` checks that only activate on mobile browsers.

---

## Rules

1. **ONLY modify** `src/map/LiveMapMaplibre.tsx`
2. **Do NOT change desktop behavior** — all changes must be inside `if (mobile)` or `isMobileDevice()` guards
3. **Do NOT modify** image files, MapShell, LiveMap.tsx, dashboard.tsx, or any other files
4. **Keep TypeScript strict** — no `any`, no unused vars
5. **Do NOT change the map's visual appearance on desktop** — same zoom levels, same image quality
6. **The `isMobileDevice()` function should be defined once** at module scope, not inside the component

---

## Testing

**Desktop (verify no changes):**
1. Map loads at full quality
2. Hi-res tiles visible when zoomed in past level 5
3. All zoom levels work
4. No console errors

**Mobile (Chrome DevTools → iPhone SE 375×667 + touch simulation):**
1. Map actually renders (not black/blank/crashed)
2. Map shows the low-res base image
3. Pinch-to-zoom works
4. Player dots render and are tappable
5. Zooming in shows mid-res quality (not hi-res, that's expected)
6. Max zoom is limited (around level 10)
7. No "WebGL context lost" errors in console
8. Tab doesn't crash or freeze
9. Memory usage stays reasonable (check Chrome DevTools → Performance Monitor → JS Heap)

**Real device testing (if available):**
- Test on an actual iPhone or Android phone
- The map should render and be interactive
- It will look slightly less sharp when zoomed in compared to desktop — this is the expected tradeoff
