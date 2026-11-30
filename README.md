# 🎄 Christmas Party Live Photo Slideshow

A lightweight, local-first web application for collecting party photos via QR code, displaying them on a continuously rolling live projector slideshow, and letting guests browse and download them afterward. All uploaded photos are saved directly to the `photos/` folder on your computer.

## Features

- **Mobile Photo Intake (`/`):** Guests scan a QR code to take a photo with their camera or choose one from their library (automatically resized in the browser for fast uploads).
- **Live Projector Slideshow (`/slideshow`):** Continuously looping, full-screen slideshow that receives new uploads in real time and plays them next without interrupting the show.
- **Post-Party Gallery (`/` → Party Gallery tab):** Guests can browse and download photos whenever the app is running.
- **Host Admin & Printable QR (`/admin`):** Print a QR poster for your party and hide or delete photos anytime.

---

## Prerequisites

- **Node.js** (v18 or newer) — download from [nodejs.org](https://nodejs.org/)
- *(Optional, for guests on cellular data)* **Cloudflare Tunnel (`cloudflared`)** — free, no account required

---

## Installation

Clone this repository (or download and extract the ZIP), then open a terminal inside the project folder and install dependencies:

```bash
git clone https://github.com/WilJonze/Chrismas-Party-Slideshow.git
cd Chrismas-Party-Slideshow
npm install
```

---

## Running the App

### Option 1: Guests on the Same Wi-Fi (Windows, macOS, Linux)

If everyone at the party is connected to the same Wi-Fi network as your computer:

```bash
npm start
```

Open `http://localhost:3000/admin` to print or display the QR code, and `http://localhost:3000/slideshow` on your projector.

---

### Option 2: Guests on Cellular Data (Free HTTPS Tunnel)

If guests will be uploading over cellular data instead of your Wi-Fi, use **Cloudflare Quick Tunnel (`cloudflared`)** to give your local server a temporary, secure `https://` link.

#### 1. Install `cloudflared` (one-time setup)
- **macOS (Homebrew):**
  ```bash
  brew install cloudflared
  ```
- **Windows (PowerShell):**
  ```powershell
  winget install --id Cloudflare.cloudflared
  ```
- **Linux (Ubuntu/Debian x86_64):**
  ```bash
  curl -fsSL https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-amd64.deb -o /tmp/cloudflared.deb && sudo dpkg -i /tmp/cloudflared.deb
  ```

#### 2. Start the server + public tunnel
- **macOS & Linux** (runs both automatically):
  ```bash
  npm run start:public
  ```
- **Windows** (open two terminals inside the project folder):
  1. In Terminal 1, start the tunnel and copy the `https://....trycloudflare.com` URL it prints:
     ```powershell
     cloudflared tunnel --url http://localhost:3000
     ```
  2. In Terminal 2, start the app with that URL:
     ```powershell
     $env:PUBLIC_URL="https://your-tunnel-url.trycloudflare.com"
     npm start
     ```

> **Note:** Each Quick Tunnel session generates a new random URL, so open `/slideshow` or print the QR code from `/admin` *after* starting the tunnel.

---

## Pages & Keyboard Shortcuts

- **Guest Upload & Gallery:** `http://localhost:3000/` (or scan the QR code)
- **Projector Slideshow:** `http://localhost:3000/slideshow`
  - `F` — Toggle Fullscreen
  - `Space` — Pause / Resume
  - `→` / `←` — Next / Previous photo
  - `Q` — Show / Hide corner QR code
  - `H` — Hide the current photo from the slideshow
- **Host Admin & Printable QR:** `http://localhost:3000/admin`

---

## Optional: Require a Party PIN

To require a short PIN before guests can upload photos:

- **macOS / Linux:**
  ```bash
  PARTY_PIN=1225 npm start
  # or with public tunnel:
  PARTY_PIN=1225 npm run start:public
  ```
- **Windows (PowerShell):**
  ```powershell
  $env:PARTY_PIN="1225"
  npm start
  ```

---

## Stopping & Accessing Photos

- **Stop anytime:** Press `Ctrl+C` in your terminal to shut down the server (and tunnel).
- **Start again later:** Run `npm start` (or `npm run start:public`) whenever you want guests to browse and download photos after the party.
- **Where photos live:** All uploaded images and captions are saved in the `photos/` directory inside this project folder.
