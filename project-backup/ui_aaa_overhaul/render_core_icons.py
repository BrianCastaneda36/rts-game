#!/usr/bin/env python3
"""Studio-render the 9 core units & buildings from Starfall's own models.js at 512px supersampled -> 256px portraits & 128px icons."""
import os, sys, base64, threading, functools, time
from io import BytesIO
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from PIL import Image, ImageEnhance, ImageFilter
from playwright.sync_api import sync_playwright

ROOT = "/workspace/scratch_ui_aaa"
OUT_ICONS = os.path.join(ROOT, "assets/ui/icons")
OUT_PORTS = os.path.join(ROOT, "assets/ui/portraits")
SHEET_OUT = "/workspace/ui_aaa_overhaul/shots/core9_contact_sheet.png"
PORT = 8862

ITEMS = [
    ("power",     "C1_power_plant",  -0.65, 0.52, 0.45, 0.72, 0.88),
    ("refinery",  "C2_refinery",     -0.62, 0.58, 0.46, 0.70, 0.88),
    ("barracks",  "C3_barracks",     -0.58, 0.55, 0.44, 0.72, 0.90),
    ("factory",   "C4_war_factory",  -0.60, 0.56, 0.45, 0.72, 0.88),
    ("vault",     "C5_vault",         0.48, 0.52, 0.40, 0.74, 0.96),
    ("rifle",     "C6_rifleman",     -0.42, 0.35, 0.25, 0.82, 0.90),
    ("rocket",    "C7_rocketeer",    -0.45, 0.38, 0.26, 0.82, 0.90),
    ("tank",      "C8_tank",         -0.58, 0.52, 0.34, 0.74, 1.02),
    ("harvester", "C9_harvester",    -0.55, 0.54, 0.38, 0.74, 1.00),
]

HTML = """<!DOCTYPE html>
<html><head><meta charset="utf-8">
<script type="importmap">
{
  "imports": {
    "three": "https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js",
    "three/addons/": "https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/"
  }
}
</script>
</head><body style="margin:0;background:#000">
<canvas id="c" width="512" height="512"></canvas>
<script type="module">
import * as THREE from 'three';
import { setTHREE } from '/js/T.js';
setTHREE(THREE);
import { makeMesh } from '/js/models.js';

window.__renderCore = async (items) => {
  const cv = document.getElementById('c');
  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(512, 512, false);
  renderer.setPixelRatio(1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.28;

  const scene = new THREE.Scene();
  // AAA 3-point studio lighting
  const hemi = new THREE.HemisphereLight(0xcce6ff, 0x1a2636, 1.35);
  scene.add(hemi);
  const key = new THREE.DirectionalLight(0xfff5e6, 2.5);
  key.position.set(5, 8, 6);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x58c8ff, 2.1);
  rim.position.set(-6, 4, -5);
  scene.add(rim);
  const fill = new THREE.DirectionalLight(0x88b4e6, 0.9);
  fill.position.set(-4, 2, 5);
  scene.add(fill);

  const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 200);
  const out = {};

  for (const [type, fname, rotY, cxMul, cyMul, czMul, fillFactor] of items) {
    const m = makeMesh(type, 0, 1, type === 'tank' ? 1 : 0);
    if (m.userData && m.userData.ring) m.remove(m.userData.ring);
    // Remove selection ring or ground shadow decals if any
    m.traverse(o => {
      if (o.isMesh && o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const mt of mats) {
          if (mt.roughness !== undefined) mt.roughness = Math.min(mt.roughness, 0.62);
          if (mt.metalness !== undefined) mt.metalness = Math.max(mt.metalness, 0.28);
        }
      }
    });
    m.rotation.y = rotY;
    scene.add(m);
    m.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(m);
    const c = box.getCenter(new THREE.Vector3());
    const sz = box.getSize(new THREE.Vector3());
    const radius = Math.max(sz.x, sz.y, sz.z) * 0.56;
    const dist = (radius / Math.tan(THREE.MathUtils.degToRad(14))) / fillFactor;
    cam.position.set(c.x + dist * cxMul, c.y + dist * cyMul, c.z + dist * czMul);
    cam.lookAt(c.x, c.y - sz.y * 0.04, c.z);

    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(scene, cam);

    // Composite over studio gradient backdrop matching art_pass_portraits
    const comp = document.createElement('canvas');
    comp.width = comp.height = 512;
    const x = comp.getContext('2d');
    const bg = x.createRadialGradient(256, 210, 20, 256, 256, 360);
    bg.addColorStop(0, '#1e324a');
    bg.addColorStop(0.5, '#0e1928');
    bg.addColorStop(1, '#04080e');
    x.fillStyle = bg;
    x.fillRect(0, 0, 512, 512);

    // Subtle holographic studio grid behind unit
    x.strokeStyle = 'rgba(100, 185, 255, 0.055)';
    x.lineWidth = 1;
    for (let i = 32; i < 512; i += 32) {
      x.beginPath(); x.moveTo(0, i); x.lineTo(512, i); x.stroke();
      x.beginPath(); x.moveTo(i, 0); x.lineTo(i, 512); x.stroke();
    }

    // Soft studio rim glow behind model
    const glow = x.createRadialGradient(256, 250, 10, 256, 250, 210);
    glow.addColorStop(0, 'rgba(65, 175, 255, 0.24)');
    glow.addColorStop(0.6, 'rgba(40, 110, 180, 0.08)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    x.fillStyle = glow;
    x.fillRect(0, 0, 512, 512);

    // Draw 3D render
    x.drawImage(cv, 0, 0, 512, 512);

    // Subtle bottom vignette so button labels always pop
    const vig = x.createLinearGradient(0, 340, 0, 512);
    vig.addColorStop(0, 'rgba(4, 8, 14, 0)');
    vig.addColorStop(1, 'rgba(4, 8, 14, 0.68)');
    x.fillStyle = vig;
    x.fillRect(0, 340, 512, 172);

    // Crisp bottom accent rule matching art_pass_portraits
    x.fillStyle = '#38a8e8';
    x.fillRect(0, 504, 512, 8);

    out[fname] = comp.toDataURL('image/png');
    scene.remove(m);
  }
  return out;
};
window.__studioReady = true;
</script>
</body></html>
"""

class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path == "/__studio.html":
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            self.wfile.write(HTML.encode("utf-8"))
            return
        return super().do_GET()
    def log_message(self, format, *args):
        pass

def main():
    os.makedirs(OUT_ICONS, exist_ok=True)
    os.makedirs(OUT_PORTS, exist_ok=True)
    os.makedirs(os.path.dirname(SHEET_OUT), exist_ok=True)

    handler = functools.partial(Handler, directory=ROOT)
    httpd = ThreadingHTTPServer(("127.0.0.1", PORT), handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()

    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            headless=True,
            args=["--use-gl=angle", "--use-angle=swiftshader", "--enable-webgl", "--ignore-gpu-blocklist"]
        )
        try:
            page = browser.new_page(viewport={"width": 512, "height": 512})
            page.goto(f"http://127.0.0.1:{PORT}/__studio.html", wait_until="networkidle", timeout=60000)
            page.wait_for_function("() => window.__studioReady === true", timeout=30000)
            data = page.evaluate("(items) => window.__renderCore(items)", ITEMS)
        finally:
            browser.close()
            httpd.shutdown()

    sheet = Image.new("RGB", (256 * 3, 256 * 3), (8, 12, 18))
    sizes = []
    for idx, (t, fname, *_) in enumerate(ITEMS):
        raw = base64.b64decode(data[fname].split(",", 1)[1])
        im = Image.open(BytesIO(raw)).convert("RGB")
        # Gentle studio polish: slight contrast & sharpness boost
        im = ImageEnhance.Contrast(im).enhance(1.08)
        im = ImageEnhance.Sharpness(im).enhance(1.12)

        port = im.resize((256, 256), Image.Resampling.LANCZOS)
        icon = im.resize((128, 128), Image.Resampling.LANCZOS)

        # Quantize cleanly to keep file sizes tight (~7-18 KB)
        port_q = port.quantize(colors=128, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)
        icon_q = icon.quantize(colors=128, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.FLOYDSTEINBERG)

        p_path = os.path.join(OUT_PORTS, f"{fname}.png")
        i_path = os.path.join(OUT_ICONS, f"{fname}.png")
        port_q.save(p_path, optimize=True)
        icon_q.save(i_path, optimize=True)
        sizes.append((fname, os.path.getsize(i_path), os.path.getsize(p_path)))

        sheet.paste(port, ((idx % 3) * 256, (idx // 3) * 256))

    sheet.save(SHEET_OUT, optimize=True)
    for fname, isz, psz in sizes:
        print(f"{fname}: icon={isz}B portrait={psz}B")

if __name__ == "__main__":
    main()
