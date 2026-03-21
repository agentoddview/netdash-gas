# Fix: Mobile UX Issues on Main Dashboard

**Project:** `C:\Users\Fritz\netgas\netdash-gas`
**Problem:** Six specific mobile UX issues on the main dashboard page (`/`).
**Scope:** ONLY fix mobile experience. Do NOT change desktop layout or behavior.

---

## Current State (What Was Already Done)

Previous fixes were applied:
- `MapShell.tsx`: Has `isMobile` state, collapsible drawer toggle, mobile server select in drawer
- `MapShell.css`: Has `@media (max-width: 768px)` block with compact HUD, bottom sheet drawer, hidden stat cards
- `LiveMapMaplibre.tsx`: Has `isMobileDevice()`, `MOBILE_MAX_ZOOM = 10`, hi-res tiles skipped on mobile, WebGL context handlers, `failIfMajorPerformanceCaveat: false`

---

## Issue 1: Cannot Zoom In — Only Zoom Out

**Root cause:** `MOBILE_MAX_ZOOM` is set to `10` in `src/map/LiveMapMaplibre.tsx` (line ~181). The `doInitialFit()` function runs `fitBounds()` which sets the initial zoom to roughly 8–9 for this map extent on a phone-sized viewport. That leaves only 1–2 zoom levels of zoom-in range, which feels like "can't zoom in at all."

**File:** `src/map/LiveMapMaplibre.tsx`

**Fix:** Increase `MOBILE_MAX_ZOOM` from `10` to `16`. Since hi-res tiles are already skipped, the map will get blurry past zoom ~12, but the user can still zoom in to see individual player dots more clearly. Blurry map is better than being locked out of zooming.

Find:
```tsx
const MOBILE_MAX_ZOOM = 10;
```
Replace with:
```tsx
const MOBILE_MAX_ZOOM = 16;
```

Also check `doInitialFit` — it currently does:
```tsx
const dynMax = isMobileDevice() ? MOBILE_MAX_ZOOM : MAX_ZOOM;
map.setMaxZoom(Math.max(Math.min(dynMax, fitZoom + 12), dynMax));
```
This is correct once `MOBILE_MAX_ZOOM` is raised — it will allow `fitZoom + 12` up to 16.

---

## Issue 2: Pinch-to-Zoom Not Working Properly

**Root cause:** Two things interfere with touch gestures on the map:

(A) The custom wheel handler in `LiveMapMaplibre.tsx` calls `map.scrollZoom.disable()` then adds its own wheel listener with `event.preventDefault()`. This is fine for desktop scroll-zoom-to-cursor behavior, but on some mobile browsers `preventDefault()` on the container can interfere with touch gesture detection. MapLibre's native `touchZoomRotate` is enabled (`touchZoomRotate: true` in the constructor), so pinch SHOULD work — but only if touch events reach the map canvas.

(B) The overlay elements sit on top of the map. On mobile, the `.overlayLayer` is `pointer-events: none`, but child elements like `.hudTopLeft`, `.map-shell-panel-mode-row`, `.topRightStack`, and the fixed-position drawer all have `pointer-events: auto`. If the user's fingers land on any of these elements while trying to pinch, the gesture goes to the overlay instead of the map.

**File:** `src/components/MapShell.css`

**Fixes:**

1. Make the top overlay elements smaller and leave more untouchable map surface. The HUD title card + panel buttons currently span the full left side. Add a CSS rule to limit their width on mobile so more of the screen is bare map:

Add inside the existing `@media (max-width: 768px)` block:
```css
/* Limit top-left overlay width so map is touchable on the right side */
.map-shell-top-left {
  width: min(65%, 280px);
}
```

2. The panel mode row should also be narrow:
```css
.map-shell-panel-mode-row {
  width: auto;
  max-width: min(65%, 280px);
}
```

3. Ensure the map canvas itself is not blocked. Add `touch-action: manipulation` to the map shell on mobile so the browser doesn't intercept pinch for page zoom:

Add inside the existing `@media (max-width: 768px)` block:
```css
.map-shell {
  touch-action: manipulation;
}

.map-shell-map {
  touch-action: none; /* map handles its own gestures */
}
```

**File:** `src/map/LiveMapMaplibre.tsx`

4. On mobile, do NOT disable scrollZoom — let MapLibre handle all zoom natively. The custom wheel handler (zoom-to-cursor) is a desktop-only refinement. Find the effect that does `map.scrollZoom.disable()` and guard it:

Find:
```tsx
  useEffect(() => {
    const map = mapRef.current;
    const container = mapContainerRef.current;
    if (!map || !container || !mapReady) return undefined;
    map.scrollZoom.disable();
```

Replace with:
```tsx
  useEffect(() => {
    const map = mapRef.current;
    const container = mapContainerRef.current;
    if (!map || !container || !mapReady) return undefined;
    // On mobile, keep native scroll/touch zoom. Custom wheel handler is desktop-only.
    if (isMobileDevice()) return undefined;
    map.scrollZoom.disable();
```

This means on mobile, MapLibre's native `scrollZoom` + `touchZoomRotate` handle ALL zoom gestures without interference from the custom wheel handler.

---

## Issue 3: Map Should Be Expandable to Full Screen

**Root cause:** The bottom sheet drawer takes up to 50vh and collapsed is 48px. There's no way to fully hide it and let the map take 100% of the screen.

**File:** `src/components/MapShell.tsx`

Add a "fullscreen map" mode that hides ALL overlays on mobile. Add a small floating button to toggle it.

1. Add state:
```tsx
const [mobileMapFullscreen, setMobileMapFullscreen] = useState(false);
```

2. Add the fullscreen class to rootClassName:
```tsx
const rootClassName = [
  "map-shell",
  className,
  panelModeRow ? "map-shell--has-panel-mode-row" : "",
  drawerOpen ? "map-shell--drawer-open" : "map-shell--drawer-closed",
  isMobile && !mobileDrawerExpanded ? "map-shell--drawer-collapsed" : "",
  isMobile && mobileMapFullscreen ? "map-shell--mobile-fullscreen" : "",
].filter(Boolean).join(" ");
```

3. Import `Maximize2` and `Minimize2` from `lucide-react` (already a dependency, `X` is already imported).

4. Render a floating toggle button on mobile, OUTSIDE the `.overlayLayer` so it's always visible. Add it right after the `</div>` closing the `.overlayLayer`:

```tsx
      </div>
      {/* END overlayLayer */}

      {isMobile ? (
        <button
          className="mobile-map-expand-btn"
          onClick={() => setMobileMapFullscreen((v) => !v)}
          aria-label={mobileMapFullscreen ? "Show UI" : "Expand map"}
        >
          {mobileMapFullscreen ? <Minimize2 size={18} /> : <Maximize2 size={18} />}
        </button>
      ) : null}
    </div>
```

**File:** `src/components/MapShell.css`

Add these styles inside the `@media (max-width: 768px)` block:

```css
/* Fullscreen map mode: hide all overlays */
.map-shell--mobile-fullscreen .overlayLayer {
  display: none;
}

.map-shell--mobile-fullscreen .map-shell-content-grid {
  display: none;
}

/* Floating expand/collapse button */
.mobile-map-expand-btn {
  display: none;
}
```

And at the 768px media query level:
```css
.mobile-map-expand-btn {
  display: grid;
  place-items: center;
  position: fixed;
  bottom: 12px;
  right: 12px;
  z-index: 50;
  width: 44px;
  height: 44px;
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.15);
  background: rgba(10, 15, 30, 0.7);
  backdrop-filter: blur(10px);
  -webkit-backdrop-filter: blur(10px);
  color: #fff;
  cursor: pointer;
  box-shadow: 0 4px 16px rgba(0, 0, 0, 0.4);
}

.theme-light .mobile-map-expand-btn {
  background: rgba(255, 255, 255, 0.85);
  border-color: rgba(17, 24, 39, 0.15);
  color: #0b0f1e;
}

/* When drawer is expanded, move expand button above the drawer */
.map-shell--drawer-open:not(.map-shell--drawer-collapsed) .mobile-map-expand-btn {
  bottom: calc(50vh + 12px);
}

/* When fullscreen, button stays at bottom-right */
.map-shell--mobile-fullscreen .mobile-map-expand-btn {
  bottom: 12px;
}
```

Also hide the button on desktop by keeping `display: none` as the default (outside media queries).

When the user taps the expand button:
- All overlay UI disappears (HUD, panel buttons, drawer, stat chips)
- The map fills the entire screen
- Only the expand/collapse button remains visible
- Tapping again restores all UI

Also: when exiting fullscreen, auto-expand the drawer back:
```tsx
onClick={() => {
  setMobileMapFullscreen((v) => {
    if (v) setMobileDrawerExpanded(false); // restore collapsed drawer when leaving fullscreen
    return !v;
  });
}}
```

---

## Issue 4: "Operations Pulse" Title Under the Account Icon

**Root cause:** On mobile, `.hudTopLeft` (containing "Operations Pulse" + nav tabs) spans up to full width. Meanwhile `.topRightStack` is `position: fixed; top: 8px; right: 8px;`. They overlap visually — the title text runs under the account icon chip.

**File:** `src/components/MapShell.css`

Fix by adding right padding to the HUD card so it doesn't extend under the fixed account chip. The account chip is roughly 80px wide (Live dot + avatar). Add inside `@media (max-width: 768px)`:

```css
.hudTopLeft {
  padding-right: 90px; /* Leave room for the fixed top-right account chip */
}
```

This ensures the title and nav tabs wrap before they reach the account icon area.

---

## Issue 5: Better UI Sizes and Ratios

**File:** `src/components/MapShell.css`

Several elements need mobile-specific sizing tweaks. Add/update inside the existing `@media (max-width: 768px)` block:

```css
/* Drawer header: bigger tap target, clearer visual */
.map-shell-drawer-header {
  padding: 10px 14px;
  min-height: 48px;
  display: flex;
  align-items: center;
  border-bottom: 1px solid rgba(148, 163, 184, 0.2);
}

.map-shell-drawer-header h2 {
  font-size: 15px;
  font-weight: 600;
}

.map-shell-drawer-header .muted.small {
  font-size: 11px;
}

/* Close button bigger on mobile */
.map-shell-close {
  width: 36px;
  height: 36px;
  min-width: 36px;
}

/* Panel mode buttons: 38px for better touch */
.panel-mode-row__icon-btn {
  width: 38px;
  height: 38px;
}

/* Account trigger: ensure tappable */
.topRightChipRow .account-trigger {
  min-height: 36px;
  min-width: 36px;
  padding: 0 8px;
}

/* Account dropdown items: big tap targets */
.map-shell .account-dropdown .account-item {
  padding: 14px 16px;
  min-height: 48px;
  font-size: 15px;
}

/* Nav tabs: slightly bigger for tapping */
.hudTopLeft-tabs .nav-link {
  padding: 6px 10px;
  font-size: 12px;
  min-height: 32px;
  display: inline-flex;
  align-items: center;
}

/* Server select inside drawer */
.mobile-server-select {
  padding: 8px 0;
  margin-bottom: 8px;
}

.mobile-server-select .map-shell-server-select-control select {
  height: 42px;
  font-size: 14px;
  border-radius: 10px;
}

/* Player rows in drawer: ensure readable */
.mapDrawer .player-row {
  padding: 8px;
  gap: 8px;
}

.mapDrawer .avatar {
  width: 36px;
  height: 36px;
}

/* Server cards in drawer: tappable buttons */
.mapDrawer .server-card .view-map,
.mapDrawer .server-card .join-button {
  min-height: 38px;
  padding: 8px 12px;
  font-size: 13px;
}
```

---

## Issue 6: Scrolling Within the Drawer Panel is Difficult

**Root cause:** On mobile, scrolling inside a `position: fixed` bottom sheet is finicky. The browser can't distinguish "user wants to scroll the drawer content" from "user wants to pan the map underneath." The drawer body has `overflow-y: auto` but needs additional touch handling.

**File:** `src/components/MapShell.css`

Add inside the existing `@media (max-width: 768px)` block:

```css
/* Drawer body: proper mobile scroll container */
.map-shell-drawer-body {
  overflow-y: auto;
  overflow-x: hidden;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain; /* CRITICAL: prevents scroll from leaking to map */
  touch-action: pan-y; /* Tell browser: vertical scroll only, don't interfere with map pinch */
  min-height: 0;
  flex: 1;
}

/* The drawer panel itself should also contain overscroll */
.drawerPanel {
  overscroll-behavior: contain;
  touch-action: pan-y;
}

/* Server grid inside drawer: must scroll properly */
.map-shell .server-grid {
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
  max-height: 100%;
}

/* Left panel views: all scrollable */
.left-panel-view--player,
.left-panel-view--buses,
.left-panel-view--stops {
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  overscroll-behavior: contain;
}

/* Ensure the drawer captures all touches inside it */
.drawerPanel--open {
  touch-action: pan-y;
}
```

**File:** `src/components/MapShell.tsx`

Add a touch event handler on the drawer panel to stop propagation to the map. This is critical — without it, touching the drawer can accidentally interact with the map underneath:

Find the `<aside className={...drawerPanel...}>` and add `onTouchStart`:

```tsx
<aside
  className={`drawerPanel mapDrawer ${drawerOpen ? "drawerPanel--open" : ""}`}
  onTouchMove={(e) => e.stopPropagation()}
>
```

This prevents touch-move events on the drawer from reaching the map's touch gesture handlers.

---

## Files Modified Summary

| File | Changes |
|------|---------|
| `src/map/LiveMapMaplibre.tsx` | Raise `MOBILE_MAX_ZOOM` to 16. Skip custom wheel handler on mobile. |
| `src/components/MapShell.tsx` | Add `mobileMapFullscreen` state + expand button. Import `Maximize2`, `Minimize2`. Add `onTouchMove` stopPropagation on drawer. |
| `src/components/MapShell.css` | HUD padding for account overlap. Fullscreen mode class. Expand button styles. Better touch targets. Scroll containment. Width limits on overlays. |

---

## Rules

1. **Do NOT change desktop layout** — all CSS changes inside `@media (max-width: 768px)`, all JS changes guarded by `isMobile` or `isMobileDevice()`
2. **Do NOT modify** `dashboard.tsx`, `LiveMap.tsx`, or any hooks/APIs
3. **Keep TypeScript strict** — no `any`, no unused vars
4. **Preserve ThemeContext** — add `.theme-light` overrides for the expand button
5. **Test pinch-to-zoom CAREFULLY** — after changes, verify two-finger pinch zooms the map in AND out on mobile emulator with touch simulation enabled

---

## Testing Checklist (Chrome DevTools → iPhone SE 375×667, touch simulation ON)

1. ✅ **Zoom in works** — pinch to zoom IN on the map (should now go significantly deeper than before)
2. ✅ **Zoom out works** — pinch to zoom out
3. ✅ **Map expand button visible** — bottom-right corner, 44×44px
4. ✅ **Tap expand button** — ALL overlay UI disappears, map fills entire screen
5. ✅ **Tap collapse button** — UI comes back, drawer is collapsed
6. ✅ **"Operations Pulse" title** does NOT overlap with the account icon in top-right
7. ✅ **Drawer scrolling** — expand drawer, scroll the server list or player list with one finger. Scrolling should be smooth and NOT move the map underneath.
8. ✅ **Drawer tap-to-expand/collapse** — still works
9. ✅ **Nav tabs** are tappable (Main, Servers, Players, Statistics)
10. ✅ **Panel mode buttons** are tappable (Servers, Player, Buses, Route, Stops)
11. ✅ **Account menu** opens when tapping avatar, items are tappable
12. ✅ **Desktop unchanged** — test at 1920×1080, everything works exactly as before
13. ✅ **Light mode** — expand button and all mobile UI looks correct in light theme
