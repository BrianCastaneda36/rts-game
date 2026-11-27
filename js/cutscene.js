// Full-screen cutscene player: <video> overlay with sound, Skip button, Esc / tap to skip.
// C (or the menu's Cutscenes button) opens a preview list of all clips.
const BASE = 'assets/cutscenes/';
export const INTRO = { file: 'CUT_Intro_01_Scored.mp4', title: 'Opening Cinematic' };
export const CLIPS = [
  INTRO,
  { file: 'CUT_AgeTransition_Planetfall_01.mp4', title: 'Age I: Planetfall' },
  { file: 'CUT_AgeTransition_Colony_01.mp4', title: 'Age II: Colony' },
  { file: 'CUT_AgeTransition_Interstellar_01.mp4', title: 'Age III: Interstellar' },
  { file: 'CUT_AgeTransition_GalacticDominion_01.mp4', title: 'Age IV: Galactic Dominion' },
  { file: 'CUT_RaceIntro_BlueAvian_01.mp4', title: 'Race: Blue Avians' },
  { file: 'CUT_RaceIntro_Reptilian_01.mp4', title: 'Race: Reptilians' },
  { file: 'CUT_RaceIntro_Nordic_01.mp4', title: 'Race: Nordics' },
  { file: 'CUT_RaceIntro_Mantis_01.mp4', title: 'Race: Mantis' },
  { file: 'CUT_Ending_Victory_01.mp4', title: 'Ending: Victory' },
  { file: 'CUT_Ending_Defeat_01.mp4', title: 'Ending: Defeat' },
];

let root, video, cap, listEl, done = null, playing = false;
function build() {
  if (root) return;
  root = document.createElement('div'); root.id = 'cutscene'; root.className = 'hidden';
  root.innerHTML = `<video playsinline preload="auto"></video><div class="cs-cap"></div>
    <button class="cs-skip">Skip ▶▶</button><div class="cs-list hidden"></div>`;
  document.body.appendChild(root);
  video = root.querySelector('video'); cap = root.querySelector('.cs-cap'); listEl = root.querySelector('.cs-list');
  root.querySelector('.cs-skip').addEventListener('click', e => { e.stopPropagation(); stop(); });
  video.addEventListener('click', () => stop());           // tap / click video = skip
  video.addEventListener('ended', () => stop('ended'));
  video.addEventListener('error', () => { console.warn('Cutscene failed to load', video.src); stop('error'); });
  window.addEventListener('keydown', e => {
    if (root.classList.contains('hidden')) {
      if (e.code === 'KeyC' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || '')) openList();
      return;
    }
    if (e.code === 'Escape' || e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); e.stopImmediatePropagation(); playing ? stop() : closeList(); }
  }, true);
}
function stop(reason = 'skipped') { // resolves playCutscene() with 'ended' | 'skipped' | 'error'
  if (!playing) return;
  playing = false; video.pause(); video.removeAttribute('src'); video.load();
  const cb = done; done = null; window.dispatchEvent(new CustomEvent('cutscene', { detail: 'end' }));
  if (listEl.dataset.open === '1') { video.style.display = 'none'; root.querySelector('.cs-skip').style.display = 'none'; cap.textContent = ''; listEl.classList.remove('hidden'); }
  else root.classList.add('hidden');
  if (cb) cb(reason);
}
export function playCutscene(clip) {
  build();
  return new Promise(resolve => {
    if (playing) stop();
    done = resolve; playing = true; window.dispatchEvent(new CustomEvent('cutscene', { detail: 'start' }));
    root.classList.remove('hidden'); listEl.classList.add('hidden');
    video.style.display = ''; root.querySelector('.cs-skip').style.display = '';
    cap.textContent = clip.title || '';
    video.muted = false; video.src = BASE + clip.file;
    video.play().catch(() => { video.muted = true; video.play().catch(() => stop('error')); }); // autoplay policy fallback
  });
}
export function openList() {
  build();
  const md = document.getElementById('modal'); if (md && !md.classList.contains('hidden')) { if (window.menu && window.menu.closeModal) window.menu.closeModal(); else md.classList.add('hidden'); } // e.g. Daily Reward popup
  listEl.dataset.open = '1';
  listEl.innerHTML = '<h2>Cutscenes</h2>' + CLIPS.map((c, i) => `<button data-i="${i}">▶ ${c.title}</button>`).join('') + '<button class="cs-close">✕ Close</button>';
  listEl.querySelectorAll('button[data-i]').forEach(b => b.onclick = () => playCutscene(CLIPS[+b.dataset.i]));
  listEl.querySelector('.cs-close').onclick = closeList;
  video.style.display = 'none'; root.querySelector('.cs-skip').style.display = 'none'; cap.textContent = '';
  root.classList.remove('hidden'); listEl.classList.remove('hidden');
}
export function closeList() { if (!root) return; listEl.dataset.open = '0'; listEl.classList.add('hidden'); root.classList.add('hidden'); }
export const cutscenePlaying = () => playing;
// register the C hotkey at startup (previously only after the first build(), so C did nothing until the menu button was used)
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', build); else build();
