// Shared live binding for the THREE namespace (either 'three/webgpu' or 'three').
export let THREE = null;
export function setTHREE(t) { THREE = t; }

// Compile programs/pipelines before the first visible frame. compileAsync uses
// KHR_parallel_shader_compile where the backend supports it. A throw or a ~4 s
// cap falls through to ordinary first-frame compile so a hung compile cannot stall boot.
export async function warmShaders(renderer, scene, camera, ms = 4000) {
  try {
    if (!renderer || !scene || !camera) return false;
    const work = (typeof renderer.compileAsync === 'function')
      ? renderer.compileAsync(scene, camera)
      : Promise.resolve(typeof renderer.compile === 'function' ? renderer.compile(scene, camera) : undefined);
    let timedOut = false;
    await Promise.race([work, new Promise(r => setTimeout(() => { timedOut = true; r(); }, Math.max(0, ms)))]);
    return !timedOut;
  } catch (e) {
    return false; // first frames compile instead
  }
}
