# Christmas Party Live Photo Slideshow

A lightweight, local-first web app for capturing party photos via QR code, displaying them on a continuously rolling live projector slideshow, and letting guests browse/download them afterward. All photos are saved directly to `./photos/` on your machine.

## Option 1: Guests on Cellular Data (Recommended)

Use a free **Cloudflare Quick Tunnel** (`cloudflared`) so guests on cellular data get an `https://` link that forwards straight to your local `./photos/` folder—no account required.

1. **Install `cloudflared` once (Ubuntu/Debian x86_64):**
   ```bash
   curl -fsSL https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb -o /tmp/cloudflared.deb && sudo dpkg -i /tmp/cloudflared.deb
   ```
2. **Start the app + public HTTPS tunnel together:**
   ```bash
   cd ~/Desktop/christmas-party-slideshow
   npm run start:public
   ```
   This automatically generates the `https://...trycloudflare.com` URL and updates the QR code on `/slideshow` and `/admin` to point to it.
3. **Stop anytime:** Press `Ctrl+C` to shut down both the server and the tunnel.

> **Note:** Each time you run `npm run start:public`, Cloudflare gives you a new random URL, so print or display the QR code from `/admin` or `/slideshow` after starting it.

## Option 2: Guests on Home Wi-Fi Only

```bash
cd ~/Desktop/christmas-party-slideshow
npm start
```

## Pages & Controls

- **Projector Slideshow:** `http://localhost:3000/slideshow` (press `F` for fullscreen)
- **Host Admin & Printable QR:** `http://localhost:3000/admin`
- **Guest Upload & Gallery:** Scan the QR code

### Optional Party PIN
To require a short PIN before uploading:
```bash
PARTY_PIN=1225 npm run start:public
```

### Slideshow Keyboard Shortcuts
- `Space` — Pause / Resume
- `→` / `←` — Next / Previous photo
- `F` — Toggle Fullscreen
- `Q` — Show / Hide corner QR code
- `H` — Hide the current photo from the slideshow
