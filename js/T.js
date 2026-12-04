// Shared live binding for the THREE namespace (either 'three/webgpu' or 'three').
export let THREE = null;
export function setTHREE(t) { THREE = t; }

// True when compileAsync can run without a long main-thread stall (WebGPU, or WebGL with
// KHR_parallel_shader_compile). SwiftShader has no such extension: compileAsync is just
// a synchronous compile of every material, and a Promise.race timeout cannot interrupt it.
export function canCompileAsync(renderer) {
  try {
    if (!renderer) return false;
    if (renderer.isWebGPURenderer && !(renderer.backend && renderer.backend.isWebGLBackend)) return typeof renderer.compileAsync === 'function';
    const gl = renderer.getContext && renderer.getContext();
    return !!(gl && gl.getExtension && gl.getExtension('KHR_parallel_shader_compile') && typeof renderer.compileAsync === 'function');
  } catch (e) { return false; }
}

// Warm remaining programs in the background when that work is actually async.
// Never used to block the first frame. A throw or a ~4 s cap is a no-op; the first
// render compiles what it needs (the v24 path).
export async function warmShaders(renderer, scene, camera, ms = 4000) {
  try {
    if (!renderer || !scene || !camera || !canCompileAsync(renderer)) return false;
    const work = renderer.compileAsync(scene, camera);
    let timedOut = false;
    await Promise.race([work, new Promise(r => setTimeout(() => { timedOut = true; r(); }, Math.max(0, ms)))]);
    return !timedOut;
  } catch (e) {
    return false;
  }
}
