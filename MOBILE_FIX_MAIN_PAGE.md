# Fix: Main Dashboard Page Mobile Layout (MapShell)

**Project:** `C:\Users\Fritz\netgas\netdash-gas`
**Problem:** The main dashboard page (`/`) is completely broken on mobile. The MapShell overlay UI covers 100% of the viewport — there is zero visible or touchable map area. The site is unusable/crashes on phones.
**Scope:** ONLY fix the main dashboard (`/`) mobile experience. Do NOT change desktop layout. Do NOT touch other pages (Servers, Players, Statistics, Settings).

---

## Root Cause Analysis

The main page uses `MapShell` (`src/components/MapShell.tsx` + `MapShell.css`). On desktop, it works because:
- The HUD title card sits top-left (absolute-like positioning)
- The top-right stats are `position: absolute; top: 0; right: 0`
- The drawer is a 420px sidebar on the left
- The map fills the background

On mobile (≤768px), the current CSS makes ALL of these stack vertically in a flex column:
- `.topRightStack` becomes `position: static` (was absolute)
- `.map-shell-content-grid` (drawer) becomes `position: fixed; bottom: 0` with `max-height: 55vh`
- Everything flows into a vertical column inside `height: 100%`

**The result:** ~370px of stacked UI at the top + 55vh bottom sheet = 100% of viewport covered. No map visible. No map touchable. Site appears crashed.

---

## Architecture (Read Before Coding)

**Files involved (ONLY modify these):**
- `src/components/MapShell.tsx` — The shell component. Contains: HUD title, panel mode row, drawer, top-right stat cards, account menu, server select. All rendered as overlay children on top of the map.
- `src/components/MapShell.css` — All MapShell styling. Already has media queries at 1200px, 1080px, 900px, 768px, and 480px.
- `src/components/MapHudTopLeft.tsx` — The title card with nav tabs (Main, Servers, Players, Statistics).
- `src/components/PanelModeRow.tsx` — The 5 icon buttons (Servers, Player, Buses, Route, Stops).

**Files to NOT modify:**
- `src/dashboard.tsx` — The page component. Passes props to MapShell. Don't change unless absolutely necessary.
- `src/LiveMap.tsx` — The map component. Don't touch.
- `src/map/LiveMapMaplibre.tsx` — MapLibre rendering. Don't touch.
- Any hooks, API logic, or other pages.

**Key DOM structure of MapShell (simplified):**
```
div.map-shell (100vw × 100vh, overflow: hidden)
├── div.map-shell-map (absolute inset 0, z-index 0) ← THE MAP
└── div.overlayLayer (absolute inset 0, z-index 10, pointer-events: none)
    └── div.map-shell-overlay-layout (absolute inset 0, padding)
        └── div.map-shell-overlay-container (flex column, height 100%)
            ├── div.map-shell-header-grid
            │   └── div.map-shell-top-left
            │       └── MapHudTopLeft (title + nav tabs) [~100px tall]
            ├── div.map-shell-panel-mode-row (5 icon buttons) [~54px tall]
            ├── div.map-shell-content-grid (flex: 1)
            │   └── div.drawerHost → aside.drawerPanel (THE DRAWER)
            └── div.topRightStack [on mobile: ~210px of stat cards + account + server select]
```

---

## The Fix: Compact Mobile Overlay

The goal is to leave **at least 50% of the viewport as visible, touchable map** on the smallest phones (375×667). Everything else collapses, hides, or becomes togglable.

### Part 1: CSS Changes in `src/components/MapShell.css`

**Replace the ENTIRE existing `@media (max-width: 768px)` block** with:

```css
@media (max-width: 768px) {
  .map-shell {
    --hud-w: 100%;
    --drawer-w: 100%;
    --server-select-w: 100%;
    --hud-pad: 8px;
    --gap: 6px;
  }

  /* Overlay: thin strip at top, not full height */
  .map-shell-overlay-layout {
    position: absolute;
    inset: 0;
    padding: 8px 8px 0;
    pointer-events: none;
  }

  .map-shell-overlay-container {
    height: auto;          /* DON'T fill viewport */
    min-height: 0;
    gap: 6px;
    pointer-events: none;
  }

  /* Compact title — single row with smaller text */
  .hudTopLeft {
    padding: 8px 10px;
    pointer-events: auto;
  }

  .hudTopLeft h1 {
    font-size: 16px;
    margin: 0;
  }

  .hudTopLeft-head .eyebrow {
    display: none;  /* Hide "Network Dashboard" subtitle on mobile */
  }

  .hudTopLeft-tabs {
    gap: 3px;
    margin-top: 4px;
  }

  .hudTopLeft-tabs .nav-link {
    padding: 4px 8px;
    font-size: 11px;
    border-radius: 8px;
  }

  /* Panel mode row: compact single line */
  .map-shell-panel-mode-row {
    width: auto;
    min-height: auto;
    padding: 4px 8px;
    pointer-events: auto;
    display: inline-flex;  /* shrink to fit */
    align-self: flex-start;
  }

  .panel-mode-row {
    gap: 6px;
  }

  .panel-mode-row__label {
    display: none;  /* Hide "Panels" label */
  }

  .panel-mode-row__icon-btn {
    width: 34px;
    height: 34px;
  }

  /* HIDE top-right stat cards + server select on mobile by default */
  .topRightStack {
    position: fixed;
    top: 8px;
    right: 8px;
    left: auto;
    bottom: auto;
    z-index: 35;
    max-width: none;
    flex-direction: row;
    align-items: center;
    gap: 6px;
    pointer-events: auto;
  }

  /* Hide stat cards entirely — not useful on mobile */
  .topRightHud .topRightStatCard {
    display: none;
  }

  /* Keep only the chip row (Live dot + account button) */
  .topRightHud {
    display: flex;
    flex-direction: row;
    gap: 6px;
    width: auto;
  }

  .topRightChipRow {
    height: auto;
    padding: 4px 6px;
    gap: 6px;
  }

  .topRightChipRow .status-chip {
    height: 28px;
    padding: 0 8px;
    font-size: 11px;
  }

  .topRightChipRow .account-trigger {
    height: 28px;
    padding: 0 6px;
  }

  .topRightChipRow .account-avatar {
    width: 22px;
    height: 22px;
  }

  .topRightChipRow .account-name {
    display: none;
  }

  /* Server select: hide from topRightStack, show inline on drawer header */
  .map-shell-server-select {
    display: none;
  }

  /* =========================================
     DRAWER: collapsible bottom sheet
     ========================================= */
  .map-shell-content-grid {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    top: auto;
    z-index: 40;
    height: auto;
    max-height: 50vh;
    flex: none;
    grid-template-columns: 1fr;
    pointer-events: none;
  }

  .drawerHost {
    width: 100%;
    height: auto;
    min-height: 0;
    pointer-events: none;
  }

  .drawerPanel {
    max-height: 50vh;
    border-radius: 14px 14px 0 0;
    transform: translateY(8px);
    pointer-events: auto;
  }

  .drawerPanel--open {
    transform: translateY(0);
  }

  /* Drawer collapsed state — show only header as a pull-up tab */
  .map-shell--drawer-collapsed .drawerPanel--open {
    max-height: 48px;
    overflow: hidden;
  }

  .map-shell-drawer-header {
    padding: 8px 12px;
    cursor: pointer;
    -webkit-tap-highlight-color: transparent;
  }

  .map-shell-drawer-header h2 {
    font-size: 14px;
  }

  .map-shell-drawer-body {
    padding: 6px 8px;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
  }

  /* Account dropdown */
  .map-shell .account-dropdown {
    position: fixed;
    right: 8px;
    top: 44px;
    left: auto;
    bottom: auto;
    width: 180px;
    z-index: 60;
    max-width: calc(100vw - 16px);
  }

  .map-shell .account-dropdown .account-item {
    padding: 12px 14px;
    min-height: 44px;
  }

  /* Map controls — bigger touch targets */
  .map-shell .map-controls button {
    width: 36px;
    height: 36px;
  }

  .map-shell .map-controls svg {
    width: 18px;
    height: 18px;
  }

  .map-shell .map-overlay-ui {
    top: 8px;
    right: auto;
    left: 8px;
  }

  .map-shell .map-settings {
    width: calc(100vw - 16px);
    max-width: 280px;
  }
}

@media (max-width: 480px) {
  .hudTopLeft h1 {
    font-size: 14px;
  }

  .hudTopLeft-tabs .nav-link {
    padding: 3px 6px;
    font-size: 10px;
  }

  .panel-mode-row__icon-btn {
    width: 30px;
    height: 30px;
  }
}
```

### Part 2: MapShell.tsx — Collapsible Drawer Toggle

**File:** `src/components/MapShell.tsx`

The drawer needs a **collapse/expand toggle** on mobile. When collapsed, only the drawer header bar is visible (48px). When expanded, it shows up to 50vh. This is critical — without this, the drawer permanently covers the bottom half of the map.

**Changes required:**

1. Add state for mobile drawer collapse:
```tsx
const [mobileDrawerExpanded, setMobileDrawerExpanded] = useState(false);
```

2. Add a `useEffect` to detect mobile and auto-collapse:
```tsx
const [isMobile, setIsMobile] = useState(false);
useEffect(() => {
  const mq = window.matchMedia("(max-width: 768px)");
  setIsMobile(mq.matches);
  const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches);
  mq.addEventListener("change", handler);
  return () => mq.removeEventListener("change", handler);
}, []);
```

3. Add the `map-shell--drawer-collapsed` class to the root when on mobile and collapsed:
```tsx
const rootClassName = [
  "map-shell",
  className,
  panelModeRow ? "map-shell--has-panel-mode-row" : "",
  drawerOpen ? "map-shell--drawer-open" : "map-shell--drawer-closed",
  isMobile && !mobileDrawerExpanded ? "map-shell--drawer-collapsed" : "",
].filter(Boolean).join(" ");
```

4. Make the drawer header clickable to toggle on mobile:
```tsx
<div
  className="map-shell-drawer-header"
  onClick={() => {
    if (isMobile) setMobileDrawerExpanded((v) => !v);
  }}
  role={isMobile ? "button" : undefined}
  tabIndex={isMobile ? 0 : undefined}
>
  <div>
    <p className="muted small">
      {isMobile ? (mobileDrawerExpanded ? "▼ Tap to collapse" : "▲ Tap to expand") : "Selection"}
    </p>
    <h2>{drawerTitle}</h2>
  </div>
  {onCloseDrawer ? (
    <button className="map-shell-close" onClick={(e) => { e.stopPropagation(); onCloseDrawer(); }} aria-label="Close sidebar">
      <X size={16} />
    </button>
  ) : null}
</div>
```

5. On mobile, inline the server select into the drawer header area instead of the topRightStack (since we hid it there). Add it right after the drawer header inside the drawer body, wrapped in a check:
```tsx
<div className="map-shell-drawer-body">
  {isMobile && showServerSelect && serverSelect ? (
    <div className="mobile-server-select">
      <span className="muted small">Server</span>
      <div className="map-shell-server-select-control">{serverSelect}</div>
    </div>
  ) : null}
  {drawerContent}
</div>
```

6. Add CSS for `.mobile-server-select` in MapShell.css inside the 768px block:
```css
.mobile-server-select {
  display: grid;
  gap: 4px;
  padding: 6px 0;
  border-bottom: 1px solid rgba(148, 163, 184, 0.2);
  margin-bottom: 6px;
}

.mobile-server-select span {
  font-size: 10px;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--muted);
}
```

### Part 3: Expand Drawer When User Interacts

When the user taps a panel mode button (Servers, Player, Buses, etc.), auto-expand the drawer. Modify `dashboard.tsx` minimally:

**In `src/dashboard.tsx`**, the `PanelModeRow` `setMode` callback already exists. No change needed in dashboard.tsx itself — the drawer will expand when the user taps the header.

BUT: to auto-expand when panel mode changes, add an effect in MapShell.tsx:
```tsx
// Auto-expand drawer on mobile when panel mode changes (user tapped a mode button)
const prevPanelModeRef = useRef(panelModeRow);
useEffect(() => {
  if (isMobile && panelModeRow !== prevPanelModeRef.current) {
    setMobileDrawerExpanded(true);
  }
  prevPanelModeRef.current = panelModeRow;
}, [panelModeRow, isMobile]);
```

Actually, this won't work well since `panelModeRow` is a ReactNode. Instead, let MapShell accept an optional prop to trigger expansion. But the SIMPLEST approach: just don't auto-collapse. Start collapsed, user taps to expand, they tap the header again to collapse. This is standard bottom-sheet behavior.

---

## What This Achieves

On an iPhone SE (375×667):

**Top area (~90px):** Compact title card + panel mode buttons side by side
**Top-right (~36px):** Just Live dot + avatar (overlaps on map, small)
**Map (~490px visible!):** Full-width touchable map
**Bottom (~48px collapsed / 335px expanded):** Drawer header tab, tap to expand

The user can:
- See the map with player dots
- Pinch to zoom, drag to pan
- Tap player dots
- Tap drawer header to see server list / player details
- Tap panel mode buttons to switch views
- Tap account avatar for menu
- Navigate to other pages via nav tabs

---

## Rules

1. **ONLY modify** `MapShell.tsx`, `MapShell.css`, and if needed `MapHudTopLeft.tsx` and `PanelModeRow.tsx`
2. **Do NOT change desktop layout** — all changes must be inside `@media (max-width: 768px)` or guarded by the `isMobile` state
3. **Do NOT modify** `dashboard.tsx` unless absolutely unavoidable (it's 2000+ lines and fragile)
4. **Do NOT modify** `LiveMap.tsx`, `LiveMapMaplibre.tsx`, or any hooks
5. **Keep TypeScript strict** — no `any`, no unused vars
6. **Preserve ThemeContext** — test `.theme-light` overrides still work
7. **All touch targets minimum 34px** (nav tabs can be smaller since they're secondary, but buttons must be tappable)
8. **Test that the map is visible and touchable** — this is the #1 requirement

---

## Testing

Open Chrome DevTools, toggle device toolbar, select iPhone SE (375×667):

1. ✅ Map is visible (at least 50% of screen)
2. ✅ Map is touchable (pinch zoom, drag pan work)
3. ✅ Player dots visible and tappable
4. ✅ Drawer is collapsed by default, shows only header tab
5. ✅ Tapping drawer header expands it to show content
6. ✅ Tapping again collapses it
7. ✅ Nav tabs (Main/Servers/Players/Statistics) work
8. ✅ Panel mode buttons work
9. ✅ Account menu opens and is tappable
10. ✅ Server select is available (inside expanded drawer)
11. ✅ No horizontal overflow
12. ✅ Desktop layout is completely unchanged
13. ✅ Light mode works too
