# G1454 — Granary Caliper

Pure browser project scaffold for **Granary Caliper (G1454)** built strictly with:

- **HTML5**
- **CSS3**
- **Vanilla ES6+ JavaScript modules**
- **Canvas 2D**
- **Web Audio API**
- **`localStorage`**

No frameworks, no bundlers, no build tools, and no external assets or network requests.

## Project Structure

```text
G1454-Granary-Caliper/
├── index.html      # Main HTML5 entry shell (1280×720 16:9 stage)
├── favicon.svg     # Standalone SVG caliper & grain kernel favicon
├── README.md       # Project overview and local server instructions
├── css/
│   ├── tokens.css      # Color, spacing, typography & z-index tokens
│   ├── reset.css       # Reset, focus outlines, reduced-motion & a11y utilities
│   ├── layout.css      # Responsive locked 16:9 stage with zero scrollbars
│   ├── animations.css  # Keyframes & reduced-motion-safe animation utilities
│   ├── hud.css         # Top HUD & bottom clickable switch rack
│   ├── screens.css     # Menus, 5-level select, settings & shared controls
│   ├── overlays.css    # Countdown, banners, toasts & feedback vignettes
│   └── debug.css       # Hidden F3 diagnostic & log drawer
├── js/
│   └── main.js     # ES6+ module entry point and capability check
└── tests/          # Folder reserved for zero-dependency browser tests
```

## Running Locally

Because browsers block ES6+ module imports (`<script type="module">`) over the `file://` protocol, serve this folder over a local HTTP server.

### Option 1: Python (built-in)

```bash
python -m http.server 8080
```

(On some systems use `python3 -m http.server 8080` or `py -m http.server 8080`.)

### Option 2: Node.js (`http-server`)

```bash
npx http-server -p 8080 -c-1
```

### Option 3: PHP (built-in)

```bash
php -S localhost:8080
```

### Option 4: VS Code Live Server

Open this folder in VS Code, right-click `index.html`, and choose **Open with Live Server**.

---

Then open **http://localhost:8080/** in a modern browser.

## Verification

- No build step is required; edits to `index.html`, `css/`, `js/`, or `tests/` take effect immediately on reload.
- The initial canvas checks **Canvas 2D**, **Web Audio API**, and **`localStorage`** availability and displays a calibration scaffold frame at `1280×720`.
