/* Zwijnaarde GTA — geluid, volledig gegenereerd met de Web Audio API (geen bestanden). */
window.ZSound = (function () {
  'use strict';
  let ac = null, master, engG, engO1, engO2, engF, skidG, sirenG, sirenO, hornG, radioG, noiseB;
  let muted = false, radioOn = true, radioTimer = null, step = 0, nextT = 0;
  const VOL = 0.55;

  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ac = new AC();
    master = ac.createGain(); master.gain.value = VOL; master.connect(ac.destination);
    noiseB = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = noiseB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    // motor: zaagtand + blok door een laagdoorlaatfilter
    engF = ac.createBiquadFilter(); engF.type = 'lowpass'; engF.frequency.value = 500;
    engG = ac.createGain(); engG.gain.value = 0; engF.connect(engG); engG.connect(master);
    engO1 = ac.createOscillator(); engO1.type = 'sawtooth'; engO1.connect(engF); engO1.start();
    engO2 = ac.createOscillator(); engO2.type = 'square'; const g2 = ac.createGain(); g2.gain.value = 0.45; engO2.connect(g2); g2.connect(engF); engO2.start();
    // piepende banden
    const ns = ac.createBufferSource(); ns.buffer = noiseB; ns.loop = true;
    const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1900; bp.Q.value = 3;
    skidG = ac.createGain(); skidG.gain.value = 0; ns.connect(bp); bp.connect(skidG); skidG.connect(master); ns.start();
    // sirene
    sirenO = ac.createOscillator(); sirenO.type = 'triangle'; sirenG = ac.createGain(); sirenG.gain.value = 0;
    sirenO.connect(sirenG); sirenG.connect(master); sirenO.start();
    // claxon
    const hf = ac.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 1400;
    hornG = ac.createGain(); hornG.gain.value = 0; hf.connect(hornG); hornG.connect(master);
    for (const f of [392, 494]) { const o = ac.createOscillator(); o.type = 'square'; o.frequency.value = f; o.connect(hf); o.start(); }
    // radio
    radioG = ac.createGain(); radioG.gain.value = 0; radioG.connect(master);
    nextT = ac.currentTime + 0.1; radioTimer = setInterval(radioTick, 50);
  }
  const set = (p, v, tc = 0.05) => { if (ac) p.setTargetAtTime(v, ac.currentTime, tc); };

  function update(s) {
    if (!ac) return;
    const f = (s.bus ? 28 : 38) + s.speed * (s.bus ? 2.2 : 3.4) + (s.throttle > 0 ? 16 : 0);
    set(engO1.frequency, f, 0.08); set(engO2.frequency, f * 0.502, 0.08);
    set(engF.frequency, 260 + s.speed * 38 + (s.throttle > 0 ? 450 : 0), 0.1);
    set(engG.gain, s.inCar ? (s.bus ? 0.15 : 0.1) * (0.55 + Math.min(1, s.speed / 25) * 0.45) : 0, 0.1);
    set(skidG.gain, s.skid ? 0.1 : 0, 0.04);
    set(sirenO.frequency, Math.floor(s.t * 1.6) % 2 ? 640 : 860, 0.015);
    set(sirenG.gain, s.siren * 0.07, 0.2);
    set(hornG.gain, s.horn ? 0.11 : 0, 0.015);
    set(radioG.gain, radioOn && s.inCar ? 0.3 : 0, 0.3);
  }
  function blip(freq, dur, type = 'square', vol = 0.15, when = 0, slide = 0) {
    if (!ac) return; const t = ac.currentTime + when;
    const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dur, vol, freq = 800, when = 0, dest) {
    if (!ac) return; const t = ac.currentTime + when;
    const s = ac.createBufferSource(); s.buffer = noiseB;
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
    const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest || master); s.start(t); s.stop(t + dur + 0.05);
  }
  const sfx = {
    crash(v) { noise(0.4, Math.min(0.5, v / 25), 450); blip(90, 0.3, 'sawtooth', Math.min(0.25, v / 40), 0, 40); },
    success() { [523, 659, 784, 1046].forEach((f, i) => blip(f, 0.2, 'square', 0.1, i * 0.11)); },
    fail() { [392, 330, 262].forEach((f, i) => blip(f, 0.32, 'sawtooth', 0.1, i * 0.18)); },
    pickup() { blip(880, 0.08, 'square', 0.1); blip(1320, 0.14, 'square', 0.1, 0.08); },
    cash() { blip(1568, 0.07, 'square', 0.08); blip(2093, 0.16, 'square', 0.08, 0.07); },
    goal() { noise(1.4, 0.22, 1400); [523, 659, 784, 1046, 1318].forEach((f, i) => blip(f, 0.22, 'square', 0.1, 0.1 + i * 0.09)); },
    wanted() { blip(233, 0.15, 'sawtooth', 0.13); blip(196, 0.28, 'sawtooth', 0.13, 0.15); },
    hit() { noise(0.18, 0.25, 1100); blip(300, 0.12, 'triangle', 0.12, 0, 120); },
    door() { noise(0.07, 0.2, 300); blip(110, 0.07, 'square', 0.08, 0.03); },
    busted() { [440, 415, 392, 370, 349].forEach((f, i) => blip(f, 0.26, 'triangle', 0.14, i * 0.2)); },
    kick() { blip(150, 0.12, 'sine', 0.35, 0, 60); noise(0.05, 0.12, 2200); },
    step() { noise(0.04, 0.04, 600); },
  };
  // ---- Radio Zwijnaarde: kleine chiptune-lus ----
  const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);
  const BASS = [45, 45, 48, 48, 43, 43, 50, 47];
  const MEL = [0, 3, 5, 7, 10, 7, 5, 3, 0, 3, 5, 7, 12, 10, 7, 5];
  const HITS = [0, 3, 6, 8, 11, 14, 16, 19, 22, 24, 27, 30];
  function note(f, d, type, vol, t) {
    const o = ac.createOscillator(); o.type = type; o.frequency.value = f;
    const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(radioG); o.start(t); o.stop(t + d + 0.05);
  }
  function radioTick() {
    if (!ac) return; const spb = 60 / 116 / 2;
    if (nextT < ac.currentTime) nextT = ac.currentTime + 0.05;
    while (nextT < ac.currentTime + 0.25) {
      const st = step % 32, bar = (step >> 5) % 4, t = nextT;
      if (st % 2 === 0) note(midi(BASS[((st >> 2) + bar * 2) % 8]), spb * 1.7, 'triangle', 0.32, t);
      if (st % 8 === 0) { const o = ac.createOscillator(); o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15); const g = ac.createGain(); g.gain.setValueAtTime(0.6, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18); o.connect(g); g.connect(radioG); o.start(t); o.stop(t + 0.2); }
      if (st % 8 === 4) noise(0.12, 0.25, 1800, t - ac.currentTime, radioG);
      if (st % 2 === 1) noise(0.03, 0.12, 7000, t - ac.currentTime, radioG);
      if (HITS.includes(st) && bar !== 3) note(midi(69 + MEL[(st + bar * 4) % 16]), spb * 0.9, 'square', 0.07, t);
      nextT += spb; step++;
    }
  }
  return {
    init, update, sfx,
    toggleMute() { muted = !muted; if (master) master.gain.value = muted ? 0 : VOL; return muted; },
    toggleRadio() { radioOn = !radioOn; return radioOn; },
    get radioOn() { return radioOn; },
  };
})();
