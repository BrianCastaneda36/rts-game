// Ages mode event names, identical to Sound Board Specialist's ages_audio_hooks.js (AGES_AUDIO_EVENTS).
// Dispatch CustomEvents on window so the audio hooks plug in with no glue code.
export const AGES_EVENTS = {
  workerGather: "sf:worker-gather",          // { resource, node, action?, depleted?, pos? }
  treeFall: "sf:tree-fall",                  // { pos? }
  resourceDropoff: "sf:resource-dropoff",    // { resource, pos? }
  buildStart: "sf:build-start",              // { id, type, pos? }
  buildProgress: "sf:build-progress",        // { id, progress: 0..1, active?, pos? }
  buildStop: "sf:build-stop",                // { id }
  buildComplete: "sf:build-complete",        // { id, type, tier?, landmark?, age?, pos? }
  landmarkStart: "sf:landmark-start",
  ageResearchStart: "sf:age-research-start",
  ageUpStart: "sf:age-up-start",             // { age }: camera sweep begins
  ageUpSwap: "sf:age-up-swap",               // { age }: building-swap frame
  ageUpEnd: "sf:age-up-end",
  popCapUp: "sf:popcap-up",
  popCapFull: "sf:popcap-full",
  reset: "sf:ages-reset",
};
export function emitAges(name, detail = {}) {
  try { window.dispatchEvent(new CustomEvent(name, { detail: { mode: 'ages', ...detail } })); } catch (e) {}
}
