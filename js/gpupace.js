// v30: GPU frame pacing for idle/background loops (the 3D menu). On a software GPU (SwiftShader) one menu frame can take
// seconds to rasterise while rAF keeps submitting a new one every 16 ms, so the GPU queue grows to tens of seconds. Every later
// synchronous GL call (loseContext before an update reload, the match's first compile/draw after a click) then waits for that
// whole backlog: the 12-30 s "quiet" freeze. A fence per submitted frame keeps at most LAG frames in flight; a frame is skipped
// (not queued) while the GPU is behind. On a real GPU the fence from LAG frames ago is long signalled, so nothing is skipped.
export function gpuPacer(renderer, LAG = 3) {
  let gl = null; try { gl = renderer && !renderer.isWebGPURenderer && renderer.getContext ? renderer.getContext() : null; } catch (e) {}
  // a hardware GPU is allowed 3 frames in flight (a fence signals ~1-2 frames after submit, so a GPU that keeps up never skips);
  // a software rasteriser (SwiftShader / llvmpipe) is the case that falls behind: allow 2 so the backlog stays small
  try { const x = gl && gl.getExtension('WEBGL_debug_renderer_info'); const n = x && String(gl.getParameter(x.UNMASKED_RENDERER_WEBGL) || ''); if (n && /swiftshader|llvmpipe|software/i.test(n)) LAG = 2; } catch (e) {}
  if (!gl || typeof gl.fenceSync !== 'function') return { ready: () => true, mark() {}, skipped: 0, drop() {} };
  const ring = []; const p = {
    skipped: 0,
    ready() { // true when fewer than LAG submitted frames are still on the GPU
      while (ring.length) {
        const s = ring[0]; let st = null; try { st = gl.getSyncParameter(s, gl.SYNC_STATUS); } catch (e) {}
        if (st === gl.SIGNALED || st === null || gl.isContextLost()) { try { gl.deleteSync(s); } catch (e) {} ring.shift(); } else break;
      }
      if (ring.length < LAG) return true;
      p.skipped++; return false;
    },
    mark() { try { const s = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); if (s) { ring.push(s); gl.flush(); } } catch (e) {} },
    drop() { for (const s of ring) { try { gl.deleteSync(s); } catch (e) {} } ring.length = 0; },
  };
  return p;
}
