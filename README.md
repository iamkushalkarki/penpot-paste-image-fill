# Paste Image as Fill (Figma-style) — Penpot Plugin

Makes Penpot behave like Figma when pasting or dropping images onto rectangles, ellipses, or boards: the image becomes a **Fill Image** on the selected shape(s) instead of creating a loose image layer.

## Features
- **Cmd/Ctrl + V** inside the plugin panel (or click **Paste Image from Clipboard**) to apply a copied image directly as a Fill on all selected shapes.
- **Drag & drop** (or click to browse) any image file directly onto the plugin panel.
- **Keep existing fills/gradients on top** checkbox — ideal for banners/trust cards that have dark gradient scrims over the photo.
- **Transfer Selected Image → Target Shape** — if you already pasted an image on the canvas, select both the image and your target rectangle/board and click this button to move the image into the target's Fill and delete the loose layer.

## How to Install in Penpot
1. In Penpot, open **Plugins → Manage plugins** (or press `Cmd/Ctrl + Alt + P`).
2. Paste this URL and click **Install**:
   ```
   https://iamkushalkarki.github.io/penpot-paste-image-fill/manifest.json
   ```
3. Open **Paste Image as Fill (Figma-style)** from the Plugins menu, select any shape in Penpot, and paste/drop your image!

### Local Development
```bash
python3 serve.py
```
Then install `http://localhost:4400/manifest.json` in Penpot.
