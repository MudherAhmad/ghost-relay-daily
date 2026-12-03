'use strict';

function connectGameSound(button, cues) {
  const Audio = window.AudioContext || window.webkitAudioContext;
  let context;
  let output;
  let enabled = false;
  const key = location.pathname + ':sound';
  try { enabled = localStorage.getItem(key) === 'on'; } catch {}
  button.disabled = !Audio;
  function render() {
    button.setAttribute('aria-pressed', String(enabled));
    button.textContent = enabled ? 'Sound on' : 'Sound off';
  }
  render();
  function volume() {
    if (output) output.gain.setTargetAtTime(enabled && !document.hidden ? .72 : 0, context.currentTime, .025);
  }
  async function unlock() {
    if (!Audio || !enabled || document.hidden) return;
    try {
      if (!context) {
        context = new Audio();
        output = context.createGain();
        output.gain.value = 0;
        const limiter = context.createDynamicsCompressor();
        limiter.threshold.value = -15;
        output.connect(limiter).connect(context.destination);
      }
      volume();
      if (context.state !== 'running') await context.resume();
    } catch {}
  }
  document.addEventListener('visibilitychange', volume);
  button.onclick = async () => {
    enabled = !enabled;
    render();
    volume();
    try { localStorage.setItem(key, enabled ? 'on' : 'off'); } catch {}
    if (enabled) {
      await unlock();
      play('ready');
    }
  };
  // Unlock synchronously from the same click that starts a round on a returning device.
  document.addEventListener('click', () => {
    if (enabled && context?.state !== 'running') void unlock();
  }, true);
  function play(name, transpose = 1) {
    if (!enabled || document.hidden || context?.state !== 'running') return;
    const cue = cues[name];
    if (!cue) return;
    const {notes, wave = 'sine', gap = .075, decay = .24, weight = .14} = cue;
    const start = context.currentTime + .005;
    notes.forEach((pitch, index) => {
      const time = start + index * gap;
      voice(pitch * transpose, time, decay, wave, weight);
      voice(pitch * transpose / 2, time, decay * .82, 'triangle', weight * .25);
    });
  }
  function voice(pitch, at, decay, wave, weight) {
    const tone = context.createOscillator();
    const gain = context.createGain();
    tone.type = wave;
    tone.frequency.value = pitch;
    gain.gain.setValueAtTime(.001, at);
    gain.gain.exponentialRampToValueAtTime(weight, at + .015);
    gain.gain.exponentialRampToValueAtTime(.001, at + decay);
    tone.connect(gain).connect(output);
    tone.onended = () => { tone.disconnect(); gain.disconnect(); };
    tone.start(at);
    tone.stop(at + decay + .01);
  }
  return play;
}
