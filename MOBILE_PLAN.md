# NetDash Mobile Responsiveness — Claude Code Prompt

**Project path:** `C:\Users\Fritz\netgas\netdash-gas`
**Stack:** TypeScript + React 19 + Vite (rolldown-vite) + MapLibre GL + React Query + lucide-react
**No Tailwind** — all styling is plain CSS via `.css` files + a `globalStyles` CSS-in-JS template literal exported from `dashboard.tsx`.

---

## Goal

Make the entire NetDash frontend usable on mobile (320px–768px) and tablets (768px–1024px). The viewport meta tag already exists in `index.html`. No new dependencies should be added.

---

## Architecture Overview (Read Before Coding)

The app has **two distinct layout systems**:

1. **MapShell layout** — used by the main dashboard (`/`). Full-viewport map with glassmorphism overlay panels. Key file: `src/components/MapShell.tsx` + `MapShell.css`. The dashboard at `/` renders inside `MapShell` which provides: a HUD top-left card (`MapHudTopLeft.tsx`), a panel mode row, a left drawer panel, top-right stat cards, account menu, server selector, and a fullscreen map behind everything.

2. **AppShell layout** — used by `/servers`, `/players`, `/statistics`, `/settings`, `/admin/users`. Traditional page layout via `AppShell.tsx` → `PageShell.tsx` + `AppHeader.tsx`. These pages inject the `globalStyles` string from `dashboard.tsx` via `<style>` tags.

**CSS locations to modify:**
- `src/dashboard.tsx` — contains `export const globalStyles` (a ~800-line template literal starting around line 780). This is THE central stylesheet for all AppShell pages plus many shared classes.
- `src/dashboardLayout.css` — `.content-grid`, `.resize-handle`, `.map-panel`, `.map-wrapper`, `.map-container`, `.map-viewport`
- `src/components/MapShell.css` — `.map-shell`, `.hudTopLeft`, `.topRightStack`, `.topRightHud`, `.drawerHost`, `.drawerPanel`, overlay layout. Already has media queries at 900px, 1080px, and 1200px.
- `src/components/LivePlayerMenu.css` — `.live-player-menu` and all its children
- `src/components/StopSelectMenu.css` — `.stop-select` and children
- `src/components/LiveBusMenu.css` — bus menu panel styles
- `src/components/RouteTimelineMenu.css` — route timeline styles
- `src/components/PageShell.css` — `.page-shell`, `--page-pad-x`, `--page-pad-top`
- `src/index.css` — global body/font styles
- `src/mapOnly.css` — `/map` standalone page

---

## Changes Required

### 1. AppHeader — Mobile Hamburger Menu

**File:** `src/components/AppHeader.tsx`

The header currently renders `.top-nav` (4 nav buttons: Main, Servers, Players, Statistics) and `.header-right` (game selector, live dot, account menu) side-by-side. On mobile these overflow.

**Changes:**
- Import `Menu` and `X` from `lucide-react` (already a dependency).
- Add a `const [mobileMenuOpen, setMobileMenuOpen] = useState(false)`.
- At ≤768px, hide `.top-nav` and `.header-right` via CSS and show a hamburger `<button>` with `<Menu size={24} />`.
- When tapped, render a full-width dropdown/overlay containing:
  - All 4 nav links (Main, Servers, Players, Statistics) as stacked buttons
  - Game selector (if `availableGames.length > 1`)
  - Theme toggle button
  - Settings link
  - Account Admin link (if admin)
  - Log out button
- The hamburger button should sit to the right of the `<h1>` title.
- Add CSS class `.mobile-menu-toggle` (hidden above 768px, shown below).
- Add CSS class `.mobile-menu-overlay` for the dropdown.

**Add to `globalStyles` in `dashboard.tsx`:**
```css
.mobile-menu-toggle {
  display: none;
  width: 44px;
  height: 44px;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--panel);
  color: var(--text);
  cursor: pointer;
  place-items: center;
}

.mobile-menu-overlay {
  display: none;
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 100;
  background: var(--bg);
  padding: 16px;
  flex-direction: column;
  gap: 8px;
  overflow-y: auto;
}

.mobile-menu-overlay.open {
  display: flex;
}

.mobile-menu-overlay .nav-link {
  width: 100%;
  text-align: left;
  padding: 14px 16px;
  font-size: 16px;
}

.mobile-menu-overlay .account-item {
  padding: 14px 16px;
  font-size: 16px;
}

@media (max-width: 768px) {
  .mobile-menu-toggle {
    display: grid;
  }

  .header .top-nav,
  .header .header-right {
    display: none;
  }

  .header {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }
}
```

### 2. MapShell Overlay Layout — Mobile Bottom Sheet

**File:** `src/components/MapShell.css`

The MapShell currently has overlays positioned absolutely: `hudTopLeft` (top-left), `topRightStack` (top-right), `drawerHost` (left side). On mobile, these overlap and are unusable.

**Add these media queries at the end of MapShell.css:**

```css
@media (max-width: 768px) {
  .map-shell {
    --hud-w: 100%;
    --drawer-w: 100%;
    --server-select-w: 100%;
    --hud-pad: 10px;
    --gap: 8px;
  }

  /* Make overlay a vertical scroll layout instead of absolute overlays */
  .map-shell-overlay-layout {
    padding: 8px 10px 0;
  }

  .map-shell-overlay-container {
    gap: 8px;
  }

  /* Compact the title HUD */
  .hudTopLeft {
    padding: 10px;
  }

  .hudTopLeft h1 {
    font-size: 20px;
  }

  .hudTopLeft-tabs {
    gap: 4px;
  }

  .hudTopLeft-tabs .nav-link {
    padding: 6px 10px;
    font-size: 12px;
  }

  /* Stack top-right stats horizontally wrapping */
  .topRightStack {
    position: static;
    max-width: 100%;
    flex-direction: column;
    align-items: stretch;
    pointer-events: auto;
    gap: 8px;
  }

  .topRightHud {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
    width: 100%;
  }

  .topRightStatCard {
    min-width: 0;
    height: auto;
    padding: 6px 8px;
  }

  .topRightStatCard .muted.small {
    font-size: 9px;
  }

  .topRightStatValue {
    font-size: 13px;
  }

  .topRightChipRow {
    grid-column: 1 / -1;
    height: auto;
    padding: 6px 8px;
    justify-content: space-between;
  }

  .topRightChipRow .account-name {
    display: none;
  }

  .topRightChipRow .status-chip {
    height: 32px;
    padding: 0 8px;
    font-size: 12px;
  }

  /* Server selector full width */
  .map-shell-server-select {
    width: 100%;
    min-height: auto;
    padding: 10px;
  }

  /* Panel mode row compact */
  .map-shell-panel-mode-row {
    width: 100%;
    min-height: auto;
    padding: 6px 10px;
  }

  .panel-mode-row__icon-btn {
    width: 40px;
    height: 40px;
  }

  /* Drawer becomes a bottom sheet */
  .map-shell-content-grid {
    position: fixed;
    bottom: 0;
    left: 0;
    right: 0;
    z-index: 40;
    height: auto;
    max-height: 55vh;
    grid-template-columns: 1fr;
  }

  .drawerHost {
    width: 100%;
    height: 100%;
    min-height: 0;
  }

  .drawerPanel {
    max-height: 55vh;
    border-radius: 16px 16px 0 0;
    transform: translateY(12px);
  }

  .drawerPanel--open {
    transform: translateY(0);
  }

  .map-shell-drawer-header {
    padding: 10px 14px;
  }

  .map-shell-drawer-header h2 {
    font-size: 15px;
  }

  .map-shell-drawer-body {
    padding: 8px;
  }

  /* Account dropdown on mobile */
  .map-shell .account-dropdown {
    position: fixed;
    right: 10px;
    top: auto;
    bottom: 10px;
    left: 10px;
    width: auto;
    z-index: 60;
    max-width: none;
  }
}

@media (max-width: 480px) {
  .hudTopLeft h1 {
    font-size: 18px;
  }

  .hudTopLeft .eyebrow {
    font-size: 10px;
  }

  .topRightHud {
    grid-template-columns: 1fr 1fr;
  }

  .topRightStatCard .muted.small {
    font-size: 8px;
    letter-spacing: 0.06em;
  }
}
```

### 3. MapShell.tsx — Mobile Hamburger Integration

**File:** `src/components/MapShell.tsx`

The MapShell has its OWN account menu in the top-right chip row (separate from AppHeader). This needs the same hamburger treatment.

**Changes:**
- Import `Menu` and `X` from `lucide-react`.
- Add `mobileNavOpen` state.
- At ≤768px, replace the `.topRightChipRow` account trigger with a hamburger button.
- Tapping it opens a mobile menu overlay (same pattern as AppHeader) with:
  - Nav links (already in `MapHudTopLeft`, but replicate here for the overlay)
  - Theme toggle, Settings, Log out, Admin link
  - Game selector

**OR** (simpler approach): Keep the existing account trigger but make the `.account-dropdown` render as a full-width bottom sheet on mobile (the CSS above already handles positioning). Just ensure the dropdown items have 44px min-height touch targets.

### 4. MapHudTopLeft — Compact on Mobile

**File:** `src/components/MapHudTopLeft.tsx`

Currently renders title + 4 nav tabs. On very small screens, tabs may overflow.

**CSS changes (in MapShell.css, already partially covered above):**
- At ≤480px: Make tabs wrap and reduce font size further.
- Consider shortening tab labels on mobile: "Main" → icon only, using lucide icons. But this requires a code change — optional, CSS wrapping alone may suffice.

### 5. globalStyles Mobile Queries

**File:** `src/dashboard.tsx` — inside the `globalStyles` template literal

The existing `@media (max-width: 720px)` block only handles `.header` and `.panel-header` flex direction. Extend it significantly.

**Add/replace the 720px media query at the end of globalStyles (before the closing backtick):**

```css
@media (max-width: 768px) {
  .header {
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
    margin-bottom: 16px;
  }

  .header h1 {
    font-size: 24px;
  }

  .header-right {
    width: 100%;
    justify-content: space-between;
    flex-wrap: wrap;
    gap: 8px;
  }

  .top-nav {
    width: 100%;
    gap: 6px;
    flex-wrap: wrap;
  }

  .nav-link {
    padding: 8px 10px;
    font-size: 13px;
  }

  .panel-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
  }

  .stats {
    grid-template-columns: 1fr 1fr;
    gap: 10px;
  }

  .stat-card {
    padding: 12px;
  }

  .stat-value {
    font-size: 20px;
  }

  /* Server cards on Servers page — single column */
  .servers-grid {
    grid-template-columns: 1fr;
    gap: 12px;
  }

  .server-card-grid-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
  }

  .server-card-grid-actions {
    width: 100%;
    justify-content: flex-start;
  }

  /* Search bar */
  .servers-search {
    flex-direction: column;
    gap: 8px;
  }

  .servers-search input {
    width: 100%;
  }

  .servers-search button {
    width: 100%;
    min-height: 44px;
  }

  /* Player rows — make tags wrap below */
  .player-row {
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
  }

  .player-main {
    min-width: 0;
    width: 100%;
  }

  .player-tags {
    width: 100%;
    justify-content: flex-start;
  }

  /* Join buttons large enough to tap */
  .join-button {
    min-height: 44px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  .view-map {
    min-height: 44px;
    display: inline-flex;
    align-items: center;
    justify-content: center;
  }

  /* Account dropdown as bottom sheet */
  .account-dropdown {
    position: fixed;
    left: 10px;
    right: 10px;
    bottom: 10px;
    top: auto;
    width: auto;
    min-width: auto;
    z-index: 100;
    border-radius: 14px;
    max-height: 60vh;
    overflow-y: auto;
  }

  .account-item {
    padding: 14px 16px;
    min-height: 44px;
  }

  /* Panel padding reduction */
  .panel {
    padding: 14px;
  }

  /* Profile card */
  .profile-card {
    flex-direction: column;
    align-items: flex-start;
    gap: 12px;
  }

  .profile-avatar {
    width: 64px;
    height: 64px;
  }

  /* Permissions grid */
  .permission-row {
    flex-direction: column;
    align-items: flex-start;
    gap: 8px;
  }

  .permission-status {
    width: 100%;
  }

  /* Role grid */
  .role-grid {
    grid-template-columns: 1fr 1fr;
  }

  /* Login page buttons */
  .login-btn-row {
    flex-direction: column;
  }

  .login-btn-base {
    width: 100%;
    min-height: 48px;
  }

  /* Fullscreen map overlay */
  .map-fullscreen-inner {
    width: 100vw;
    height: 100vh;
    border-radius: 0;
    border: none;
  }
}

@media (max-width: 480px) {
  .header h1 {
    font-size: 20px;
  }

  .stats {
    grid-template-columns: 1fr;
  }

  .pill {
    font-size: 10px;
    padding: 3px 6px;
  }

  .role-grid {
    grid-template-columns: 1fr;
  }
}
```

**Remove** the existing `@media (max-width: 720px)` block since the new 768px block supersedes it.

### 6. PageShell — Tighter Mobile Padding

**File:** `src/components/PageShell.css`

```css
@media (max-width: 768px) {
  :root {
    --page-pad-x: 12px;
    --page-pad-top: 16px;
    --page-pad-bottom: 16px;
  }
}
```

### 7. dashboardLayout.css — This is used by the OLD split-view layout

**File:** `src/dashboardLayout.css`

The `.content-grid` with the resize handle is part of an older layout. The main dashboard now uses MapShell. However, if any page still uses it:

```css
@media (max-width: 768px) {
  .content-grid {
    grid-template-columns: 1fr;
    height: auto;
  }

  .resize-handle {
    display: none;
  }

  .map-panel {
    height: 50vh;
    min-height: 300px;
  }
}
```

### 8. LivePlayerMenu — Mobile Compact

**File:** `src/components/LivePlayerMenu.css`

Add at end of file:

```css
@media (max-width: 768px) {
  .live-player-menu {
    padding: 8px;
    gap: 8px;
  }

  .live-player-menu__hero {
    padding: 10px;
  }

  .live-player-menu__title {
    font-size: 14px;
  }

  .live-player-menu__icon-btn {
    width: 40px;
    height: 40px;
  }
}
```

### 9. StopSelectMenu — Mobile Compact

**File:** `src/components/StopSelectMenu.css`

Add at end of file:

```css
@media (max-width: 768px) {
  .stop-select__search {
    grid-template-columns: 1fr;
  }

  .stop-select__search button {
    min-height: 44px;
  }

  .stop-select__bus-row {
    flex-wrap: wrap;
  }
}
```

### 10. LiveMap — Touch Target Enhancement

**File:** `src/LiveMap.tsx`

MapLibre GL JS (v5.17) has native touch support (pinch-to-zoom, drag-to-pan) — no changes needed for that. However:

- In the `.map-controls button` CSS (inside `globalStyles`), increase size for mobile:

```css
@media (max-width: 768px) {
  .map-controls button {
    width: 40px;
    height: 40px;
  }

  .map-controls svg {
    width: 20px;
    height: 20px;
  }

  .map-settings {
    width: calc(100vw - 24px);
    max-width: 320px;
  }
}
```

- For player dot touch targets, in `src/map/LiveMapMaplibre.tsx`, the MapLibre `circle-radius` paint property controls dot size. The `queryRenderedFeatures` hit-test uses this radius. Consider adding a `tolerance` option to click handlers, or increasing the `circle-radius` by 2-3px on mobile. This can be done by passing a `compact` or `isMobile` prop from the parent, or by checking `window.innerWidth` in the component.

**Specifically:** Find where `circle-radius` is set in the MapLibre layer paint spec (search for `circle-radius` in `LiveMapMaplibre.tsx`). If it uses the `DOT_SIZE_MAP` values (5/6/7), add +3 when viewport width ≤ 768px. Also increase `circle-stroke-width` slightly.

### 11. RouteTimelineMenu.css — Mobile Compact

**File:** `src/components/RouteTimelineMenu.css`

Add at end:

```css
@media (max-width: 768px) {
  .route-timeline-menu {
    padding: 8px;
    gap: 8px;
  }
}
```

### 12. LiveBusMenu.css — Mobile Compact

**File:** `src/components/LiveBusMenu.css`

Add at end:

```css
@media (max-width: 768px) {
  .live-bus-menu {
    padding: 8px;
    gap: 8px;
  }
}
```

### 13. mapOnly.css — Map-Only Page

**File:** `src/mapOnly.css`

Check if the `/map` page needs mobile adjustments. It likely already works since it's fullscreen, but verify toolbar buttons are 44px touch targets.

---

## Rules

1. **Reuse all existing hooks** — `useLiveSummary`, `useLivePlayers`, `useAvatar`, `useCurrentRouteRun`, `usePlayerTrack`, etc.
2. **Do NOT duplicate code** — no forking MapShell, LiveMap, or MapHudTopLeft. Only add CSS and minimal conditional rendering.
3. **Keep TypeScript strict** — `noImplicitAny`, no unused vars (TS6133).
4. **Preserve ThemeContext** — all mobile styles must work in both dark and light mode. Check `.theme-light` overrides in MapShell.css.
5. **Backend permissions** live in `/me` from the bbs-stats API — do NOT modify permissions client-side.
6. **Avatar system must stay cached** — no changes to `useAvatar` or `useAvatarMap`.
7. **No new dependencies** — use `lucide-react` (already installed) for any icons.
8. **All interactive elements** must have minimum 44x44px touch targets per WCAG guidelines.
9. **The `globalStyles` template literal** in `dashboard.tsx` is shared by ALL AppShell pages (Servers, Players, Statistics, Settings) — changes there affect everything.

---

## Testing Checklist

After implementation, verify in Chrome DevTools mobile emulator:

**Viewports:**
- 375x667 (iPhone SE)
- 390x844 (iPhone 14)
- 768x1024 (iPad portrait)

**Per-page checks:**

- **Main Dashboard (`/`):** MapShell renders correctly, drawer is a bottom sheet, stat cards fit in 2-column grid, HUD title/tabs are compact, map is touchable (pinch/drag), player dots are tappable, account dropdown works, server selector works, panel mode buttons (Servers/Player/Buses/Route/Stops) are all tappable at 40px, no horizontal overflow.

- **Servers (`/servers`):** Cards are single column, search bar is full-width stacked, Join/Tools buttons are tappable (44px), role rows wrap, no overflow.

- **Players (`/players`):** Player rows stack vertically (avatar+name above, pills below), search input is full-width, player items are tappable.

- **Statistics (`/statistics`):** Charts/panels stack and don't overflow (verify Recharts responsiveness).

- **Settings (`/settings`):** Permission rows stack vertically, link/unlink buttons are tappable, profile card is vertical.

- **Login page:** Buttons stack vertically, min-height 48px.

- **Map page (`/map`):** Fullscreen map works, controls are 40px, settings dropdown fits mobile.

- **Theme toggle:** Works in mobile menu for both layouts.

- **No horizontal scrollbar** on any page at any viewport.
