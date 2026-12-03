/* Zwijnaarde GTA — geluid, volledig gegenereerd met de Web Audio API (geen bestanden).
 * Motor: versnellingsbak met toerental, meerdere harmonischen, ontsteking-"puls", rommel,
 * schakelmomenten, terugslagen bij gas los, banden-/rijgeluid en wind. Plus voorbijrijdend verkeer. */
window.ZSound = (function () {
  'use strict';
  let ac = null, master, noiseB;
  let eng = null, other = null, road = null, wind = null, skidG, sirenG, sirenO, hornG, radioG;
  let muted = false, radioOn = true, step = 0, nextT = 0, lastGear = 0, lastThr = 0, popT = 0;
  const VOL = 0.55;

  function makeEngine(dest) {
    // drie oscillatoren (grondtoon, kwint, sub) -> waveshaper (vervorming) -> laagdoorlaat -> AM-puls -> gain
    const e = {};
    e.o1 = ac.createOscillator(); e.o1.type = 'sawtooth';
    e.o2 = ac.createOscillator(); e.o2.type = 'square';
    e.o3 = ac.createOscillator(); e.o3.type = 'triangle';
    const g1 = ac.createGain(), g2 = ac.createGain(), g3 = ac.createGain();
    g1.gain.value = 0.55; g2.gain.value = 0.22; g3.gain.value = 0.5;
    e.ws = ac.createWaveShaper(); e.ws.curve = shaperCurve(2.2); e.ws.oversample = '2x';
    e.lp = ac.createBiquadFilter(); e.lp.type = 'lowpass'; e.lp.Q.value = 2.5;
    e.peak = ac.createBiquadFilter(); e.peak.type = 'peaking'; e.peak.frequency.value = 180; e.peak.gain.value = 6; e.peak.Q.value = 1.2;
    e.am = ac.createGain(); e.am.gain.value = 0.75;
    e.lfo = ac.createOscillator(); e.lfo.type = 'sine'; const lfoG = ac.createGain(); lfoG.gain.value = 0.25;
    e.lfo.connect(lfoG); lfoG.connect(e.am.gain);
    e.out = ac.createGain(); e.out.gain.value = 0;
    // rommel (gefilterde ruis), sterker bij gas
    const ns = ac.createBufferSource(); ns.buffer = noiseB; ns.loop = true;
    e.rumbleF = ac.createBiquadFilter(); e.rumbleF.type = 'lowpass'; e.rumbleF.frequency.value = 180;
    e.rumbleG = ac.createGain(); e.rumbleG.gain.value = 0;
    ns.connect(e.rumbleF); e.rumbleF.connect(e.rumbleG); e.rumbleG.connect(e.out);
    e.o1.connect(g1); e.o2.connect(g2); e.o3.connect(g3);
    g1.connect(e.ws); g2.connect(e.ws); g3.connect(e.ws);
    e.ws.connect(e.lp); e.lp.connect(e.peak); e.peak.connect(e.am); e.am.connect(e.out); e.out.connect(dest);
    [e.o1, e.o2, e.o3, e.lfo].forEach((o) => o.start()); ns.start();
    return e;
  }
  function shaperCurve(k) {
    const n = 1024, c = new Float32Array(n);
    for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = Math.tanh(k * x) / Math.tanh(k); }
    return c;
  }
  function noiseLoop(type, freq, q) {
    const s = ac.createBufferSource(); s.buffer = noiseB; s.loop = true;
    const f = ac.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ac.createGain(); g.gain.value = 0; s.connect(f); f.connect(g); g.connect(master); s.start();
    return { f, g };
  }

  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    ac = new AC();
    master = ac.createGain(); master.gain.value = VOL;
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
    master.connect(comp); comp.connect(ac.destination);
    noiseB = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const d = noiseB.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    eng = makeEngine(master);
    other = makeEngine(master);           // dichtstbijzijnde andere auto
    road = noiseLoop('bandpass', 400, 0.7); // banden op asfalt
    wind = noiseLoop('highpass', 2500, 0.5);
    const sk = noiseLoop('bandpass', 1900, 3); skidG = sk.g;
    sirenO = ac.createOscillator(); sirenO.type = 'triangle'; sirenG = ac.createGain(); sirenG.gain.value = 0;
    sirenO.connect(sirenG); sirenG.connect(master); sirenO.start();
    const hf = ac.createBiquadFilter(); hf.type = 'lowpass'; hf.frequency.value = 1400;
    hornG = ac.createGain(); hornG.gain.value = 0; hf.connect(hornG); hornG.connect(master);
    for (const f of [392, 494]) { const o = ac.createOscillator(); o.type = 'square'; o.frequency.value = f; o.connect(hf); o.start(); }
    radioG = ac.createGain(); radioG.gain.value = 0; radioG.connect(master);
    nextT = ac.currentTime + 0.1; setInterval(radioTick, 50);
  }
  const set = (p, v, tc = 0.05) => { if (ac) p.setTargetAtTime(v, ac.currentTime, tc); };

  // s: { inCar, bus, speed, throttle, rpm (0..1), gear, tone, skid, siren, horn, t, other: {d, speed, bus} }
  function update(s) {
    if (!ac) return;
    // ---- eigen motor ----
    const tone = s.tone || 1, rpm = s.rpm || 0;
    const base = s.bus ? (20 + rpm * 85) : (27 + rpm * 165) * tone;
    set(eng.o1.frequency, base, 0.03); set(eng.o2.frequency, base * 1.5 * 1.003, 0.03); set(eng.o3.frequency, base * 0.5, 0.03);
    set(eng.lfo.frequency, base * 0.5, 0.03); // ontstekingspuls
    set(eng.lp.frequency, 220 + rpm * 1400 + s.throttle * 900, 0.06);
    set(eng.peak.frequency, 120 + rpm * 260, 0.08);
    set(eng.rumbleG.gain, (0.1 + s.throttle * 0.35) * (s.bus ? 1.5 : 1), 0.08);
    const load = 0.55 + s.throttle * 0.45;
    set(eng.out.gain, s.inCar ? (s.bus ? 0.16 : 0.12) * load : 0, 0.08);
    // schakelen: kort "pfft" + dip
    if (s.inCar && s.gear !== lastGear) { if (s.gear > lastGear) { noise(0.12, 0.07, 1800); eng.out.gain.setValueAtTime(0.03, ac.currentTime); } lastGear = s.gear; }
    // terugslag bij gas los op hoge toeren
    popT -= 1 / 60;
    if (s.inCar && !s.bus && lastThr > 0 && s.throttle === 0 && rpm > 0.6 && popT <= 0) { pops(); popT = 0.6; }
    lastThr = s.throttle;
    // ---- rijgeluid ----
    const v = s.inCar ? s.speed : 0;
    set(road.g.gain, Math.min(0.09, v * 0.004), 0.1); set(road.f.frequency, 250 + v * 25, 0.1);
    set(wind.g.gain, Math.max(0, (v - 12) * 0.003), 0.2);
    set(skidG.gain, s.skid ? 0.1 : 0, 0.04);
    // ---- ander verkeer (dichtstbijzijnde auto) ----
    const o = s.other;
    if (o) {
      const ob = o.bus ? 22 + o.speed * 3 : 30 + o.speed * 7;
      set(other.o1.frequency, ob, 0.1); set(other.o2.frequency, ob * 1.5, 0.1); set(other.o3.frequency, ob * 0.5, 0.1); set(other.lfo.frequency, ob * 0.5, 0.1);
      set(other.lp.frequency, 300 + o.speed * 30, 0.1); set(other.rumbleG.gain, 0.15, 0.2);
      set(other.out.gain, Math.max(0, 1 - o.d / 45) * 0.06, 0.15);
    } else set(other.out.gain, 0, 0.2);
    // ---- sirene, claxon, radio ----
    set(sirenO.frequency, Math.floor(s.t * 1.6) % 2 ? 640 : 860, 0.015);
    set(sirenG.gain, s.siren * 0.07, 0.2);
    set(hornG.gain, s.horn ? 0.11 : 0, 0.015);
    set(radioG.gain, radioOn && s.inCar ? 0.28 : 0, 0.3);
  }
  function pops() { const n = 2 + (Math.random() * 3 | 0); for (let i = 0; i < n; i++) { noise(0.05, 0.18, 300 + Math.random() * 300, i * 0.07 + Math.random() * 0.03); } }

  function blip(freq, dur, type = 'square', vol = 0.15, when = 0, slide = 0) {
    if (!ac) return; const t = ac.currentTime + when;
    const o = ac.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.05);
  }
  function noise(dur, vol, freq = 800, when = 0, dest) {
    if (!ac) return; const t = ac.currentTime + Math.max(0, when);
    const s = ac.createBufferSource(); s.buffer = noiseB;
    const f = ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
    const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(dest || master); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  const sfx = {
    crash(v) { noise(0.4, Math.min(0.5, v / 25), 450); noise(0.25, Math.min(0.3, v / 35), 2500, 0.02); blip(90, 0.3, 'sawtooth', Math.min(0.25, v / 40), 0, 40); },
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
    spray() { for (let i = 0; i < 6; i++) noise(0.35, 0.12, 4000 + i * 300, i * 0.25); [392, 523, 659, 784].forEach((f, i) => blip(f, 0.25, 'triangle', 0.1, 1.6 + i * 0.1)); },
    smash() { noise(0.2, 0.3, 900); noise(0.15, 0.2, 3500, 0.03); blip(220 + Math.random() * 200, 0.15, 'square', 0.08, 0, 80); },
    shot() { noise(0.09, 0.35, 2600); noise(0.18, 0.2, 500, 0.01); blip(110, 0.08, 'square', 0.12, 0, 50); },
    explosion() { noise(1.6, 0.6, 160); noise(0.8, 0.45, 600, 0.02); noise(0.4, 0.3, 2500, 0.04); blip(60, 1.2, 'sawtooth', 0.35, 0, 25); },
    gameover() { [392, 370, 349, 330, 311, 294].forEach((f, i) => blip(f, 0.35, 'sawtooth', 0.12, i * 0.22)); blip(98, 1.6, 'triangle', 0.25, 1.4); },
    frenzy() { [262, 330, 392, 523, 392, 523, 659].forEach((f, i) => blip(f, 0.15, 'sawtooth', 0.11, i * 0.09)); },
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
    setChip(v) { radioOn = !!v; },
    get radioOn() { return radioOn; },
  };
})();
