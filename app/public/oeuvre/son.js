// O3 · Paysage sonore procédural de Terre commune (Web Audio API, zéro fichier audio, muet par défaut, D-077).
// - 100 % déterministe (bruits générés par Mulberry32, aucun Math.random()).
// - N'ouvre l'AudioContext qu'au premier clic utilisateur (respect strict des politiques navigateur).
// - 5 couches spatiales modulées en direct par la caméra, la houle et le ciel :
//   1) Ressac de l'océan (bruit brun filtré + deux LFO lents de vagues)
//   2) Brise dans les forêts et collines (bruit rose passe-bande doux)
//   3) Murmure cristallin des rivières quand on s'en approche
//   4) Grondement sourd du volcan actif à proximité du cratère
//   5) Petits appels lointains de mouettes le jour près du port, grillons fins la nuit.

import { mulberry32, smoothstep, clamp } from './alea.js';

/**
 * Fonction pure (testable dans Node) qui calcule le dosage des 6 couches sonores selon la position de la
 * caméra, la houle, l'heure du ciel et la proximité des lieux remarquables (distances en unités monde).
 */
export function calculerMixageSonore({
  altitude = 40,
  amplitude = 0.14,
  nuit = 0.2,
  distVolcan = Infinity,
  distRiviere = Infinity,
  densiteForet = 0,
  distPort = Infinity,
  nbMessages = 0,
} = {}) {
  const alt = Math.max(0, Number(altitude) || 0);
  const amp = clamp(Number(amplitude) || 0.08, 0.05, 0.8);
  const n = clamp(Number(nuit) || 0, 0, 1);
  const houle = clamp((amp - 0.08) / 0.45, 0, 1);

  // 1. Ressac : présent près de l'eau, plus feutré en altitude, gonflé par la houle
  const proxMer = 1 - smoothstep(10, 115, alt);
  const mer = (0.14 + 0.34 * proxMer) * (0.75 + 0.55 * houle);
  const merFreq = 260 + 240 * proxMer + 220 * houle;

  // 2. Brise dans les forêts & collines : monte au-dessus des îles boisées et en altitude intermédiaire
  const terre = nbMessages > 0 ? 1 : 0;
  const foret = clamp(Number(densiteForet) || 0, 0, 1);
  const bandeAlt = smoothstep(4, 22, alt) * (1 - smoothstep(75, 165, alt));
  const vent = terre * (0.04 + 0.16 * foret + 0.11 * bandeAlt) * (0.85 + 0.35 * houle);
  const ventFreq = 420 + 340 * foret + 180 * bandeAlt;

  // 3. Murmure de rivière : cristallin dès qu'on descend près d'un cours d'eau
  const proxRiv = Number.isFinite(distRiviere) ? 1 - smoothstep(2.5, 16, distRiviere) : 0;
  const riviere = terre * proxRiv * (1 - smoothstep(16, 42, alt)) * 0.28;

  // 4. Grondement sourd du volcan actif
  const proxVolc = Number.isFinite(distVolcan) ? 1 - smoothstep(6, 30, distVolcan) : 0;
  const volcan = terre * proxVolc * (1 - smoothstep(28, 70, alt)) * 0.34;

  // 5. Mouettes (le jour, près du port ou de la côte à moyenne/basse altitude)
  const jour = 1 - smoothstep(0.25, 0.55, n);
  const proxPort = Number.isFinite(distPort) ? 1 - smoothstep(8, 48, distPort) : 0.35;
  const mouette = terre * jour * (1 - smoothstep(26, 75, alt)) * (0.35 + 0.65 * proxPort);

  // 6. Grillons nocturnes dans les prairies et clairières
  const nuitPleine = smoothstep(0.42, 0.8, n);
  const grillon = terre * nuitPleine * (1 - smoothstep(18, 45, alt)) * (0.45 + 0.55 * foret) * 0.14;

  return { mer, merFreq, vent, ventFreq, riviere, volcan, mouette, grillon };
}

/** Génère un AudioBuffer bouclable sans clic (fondu croisé sur les 0,25 dernières secondes) via Mulberry32. */
function creerTamponBruit(ctx, dureeSec, type, graine) {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * dureeSec);
  const buf = ctx.createBuffer(1, len, sr);
  const out = buf.getChannelData(0);
  const rng = mulberry32(graine);
  const brut = new Float32Array(len + Math.floor(sr * 0.3));

  let b0 = 0; let b1 = 0; let b2 = 0; let b3 = 0; let b4 = 0; let b5 = 0; let b6 = 0;
  let dernier = 0;
  for (let i = 0; i < brut.length; i++) {
    const w = rng() * 2 - 1;
    if (type === 'brun') {
      dernier = (dernier + 0.02 * w) / 1.02;
      brut[i] = dernier * 3.4;
    } else if (type === 'rose') {
      b0 = 0.99886 * b0 + w * 0.0555179;
      b1 = 0.99332 * b1 + w * 0.0750759;
      b2 = 0.96900 * b2 + w * 0.1538520;
      b3 = 0.86650 * b3 + w * 0.3104856;
      b4 = 0.55000 * b4 + w * 0.5329522;
      b5 = -0.7616 * b5 - w * 0.0168980;
      brut[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
      b6 = w * 0.115926;
    } else {
      brut[i] = w * 0.45;
    }
  }
  const fondu = Math.floor(sr * 0.25);
  for (let i = 0; i < len; i++) {
    if (i < fondu) {
      const k = i / fondu;
      out[i] = brut[i] * k + brut[len + i] * (1 - k);
    } else {
      out[i] = brut[i];
    }
  }
  return buf;
}

/**
 * Crée le contrôleur audio procédural de l'œuvre (muet au démarrage).
 * S'adapte automatiquement dans le navigateur et reste inoffensif si Web Audio est absent.
 */
export function creerPaysageSonore() {
  const ecouteurs = new Set();
  let ctx = null;
  let actif = false;
  let cache = false;
  let noeuds = null;
  let prochainCri = 5;
  let horlogeCri = 0;
  let dernierT = 0;
  const rngEvents = mulberry32(0x20260779);

  const notifier = () => {
    for (const fn of ecouteurs) fn({ actif });
  };

  function construireGraphe() {
    const AudioCtx = globalThis.AudioContext || globalThis.webkitAudioContext;
    if (!AudioCtx) return false;
    ctx = new AudioCtx();

    const master = ctx.createGain();
    master.gain.value = 0.0001;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.ratio.value = 4;
    master.connect(comp);
    comp.connect(ctx.destination);

    const bufBrun = creerTamponBruit(ctx, 7, 'brun', 0x1101);
    const bufRose = creerTamponBruit(ctx, 6, 'rose', 0x2202);
    const bufBlanc = creerTamponBruit(ctx, 5, 'blanc', 0x3303);

    const boucle = (buf) => {
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.start();
      return src;
    };

    // 1. Ressac de l'océan : bruit brun filtré + modulation lente des vagues (cycle ~7,5 s)
    const srcMer = boucle(bufBrun);
    const fltMer = ctx.createBiquadFilter();
    fltMer.type = 'bandpass';
    fltMer.frequency.value = 340;
    fltMer.Q.value = 0.55;
    const gainMer = ctx.createGain();
    gainMer.gain.value = 0.18;
    const gainMerMod = ctx.createGain();
    gainMerMod.gain.value = 0.78;
    const lfoMer = ctx.createOscillator();
    lfoMer.frequency.value = 0.135;
    const lfoMerAmp = ctx.createGain();
    lfoMerAmp.gain.value = 0.22;
    lfoMer.connect(lfoMerAmp).connect(gainMerMod.gain);
    lfoMer.start();
    srcMer.connect(fltMer).connect(gainMerMod).connect(gainMer).connect(master);

    // 2. Brise dans les forêts & collines
    const srcVent = boucle(bufRose);
    const fltVent = ctx.createBiquadFilter();
    fltVent.type = 'bandpass';
    fltVent.frequency.value = 540;
    fltVent.Q.value = 1.1;
    const gainVent = ctx.createGain();
    gainVent.gain.value = 0.001;
    srcVent.connect(fltVent).connect(gainVent).connect(master);

    // 3. Murmure de rivière (eau vive haute fréquence modulée)
    const srcRiv = boucle(bufBlanc);
    const fltRiv = ctx.createBiquadFilter();
    fltRiv.type = 'bandpass';
    fltRiv.frequency.value = 1450;
    fltRiv.Q.value = 1.8;
    const gainRiv = ctx.createGain();
    gainRiv.gain.value = 0.0001;
    const lfoRiv = ctx.createOscillator();
    lfoRiv.frequency.value = 2.7;
    const lfoRivAmp = ctx.createGain();
    lfoRivAmp.gain.value = 260;
    lfoRiv.connect(lfoRivAmp).connect(fltRiv.frequency);
    lfoRiv.start();
    srcRiv.connect(fltRiv).connect(gainRiv).connect(master);

    // 4. Grondement sourd du volcan
    const srcVolc = boucle(bufBrun);
    const fltVolc = ctx.createBiquadFilter();
    fltVolc.type = 'lowpass';
    fltVolc.frequency.value = 78;
    fltVolc.Q.value = 1.4;
    const gainVolc = ctx.createGain();
    gainVolc.gain.value = 0.0001;
    srcVolc.connect(fltVolc).connect(gainVolc).connect(master);

    // 5. Grillons nocturnes (trille douce très filtrée)
    const oscGrillon = ctx.createOscillator();
    oscGrillon.type = 'sine';
    oscGrillon.frequency.value = 4180;
    const gainGrillonMod = ctx.createGain();
    gainGrillonMod.gain.value = 0;
    const lfoGrillon = ctx.createOscillator();
    lfoGrillon.frequency.value = 14.5;
    const lfoGrillonAmp = ctx.createGain();
    lfoGrillonAmp.gain.value = 0.45;
    lfoGrillon.connect(lfoGrillonAmp).connect(gainGrillonMod.gain);
    const gainGrillon = ctx.createGain();
    gainGrillon.gain.value = 0.0001;
    oscGrillon.connect(gainGrillonMod).connect(gainGrillon).connect(master);
    oscGrillon.start();
    lfoGrillon.start();

    noeuds = {
      master, fltMer, gainMer, fltVent, gainVent, gainRiv, gainVolc, gainGrillon,
      sources: [srcMer, srcVent, srcRiv, srcVolc, lfoMer, lfoRiv, oscGrillon, lfoGrillon],
    };
    return true;
  }

  /** Petit appel doux et lointain de mouette (synthèse FM sinusoïdale glissante, ~0,45 s). */
  function jouerMouette(niveau) {
    if (!ctx || !noeuds || niveau < 0.05) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const flt = ctx.createBiquadFilter();
    const g = ctx.createGain();
    const base = 1350 + rngEvents() * 340;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(base * 0.86, now);
    osc.frequency.exponentialRampToValueAtTime(base * 1.18, now + 0.14);
    osc.frequency.exponentialRampToValueAtTime(base * 0.72, now + 0.44);
    flt.type = 'bandpass';
    flt.frequency.value = base;
    flt.Q.value = 2.4;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.028 * niveau, now + 0.07);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.46);
    osc.connect(flt).connect(g).connect(noeuds.master);
    osc.start(now);
    osc.stop(now + 0.48);
  }

  function appliquerVolumeMaster() {
    if (!ctx || !noeuds) return;
    const cible = actif && !cache ? 0.44 : 0.0001;
    noeuds.master.gain.setTargetAtTime(cible, ctx.currentTime, 0.16);
  }

  function activer() {
    if (!ctx && !construireGraphe()) return false;
    actif = true;
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    appliquerVolumeMaster();
    notifier();
    return true;
  }

  function couper() {
    actif = false;
    appliquerVolumeMaster();
    notifier();
  }

  function basculer() {
    return actif ? (couper(), false) : activer();
  }

  function mettreAJour(contexte, temps = 0) {
    if (!actif || cache || !ctx || !noeuds) return;
    const mix = calculerMixageSonore(contexte);
    const now = ctx.currentTime;
    noeuds.gainMer.gain.setTargetAtTime(mix.mer, now, 0.25);
    noeuds.fltMer.frequency.setTargetAtTime(mix.merFreq, now, 0.3);
    noeuds.gainVent.gain.setTargetAtTime(mix.vent, now, 0.3);
    noeuds.fltVent.frequency.setTargetAtTime(mix.ventFreq, now, 0.35);
    noeuds.gainRiv.gain.setTargetAtTime(mix.riviere, now, 0.2);
    noeuds.gainVolc.gain.setTargetAtTime(mix.volcan, now, 0.25);
    noeuds.gainGrillon.gain.setTargetAtTime(mix.grillon, now, 0.35);

    const dt = Math.max(0, Math.min(0.25, temps - dernierT));
    dernierT = temps;
    if (mix.mouette > 0.15) {
      horlogeCri += dt;
      if (horlogeCri >= prochainCri) {
        horlogeCri = 0;
        prochainCri = 7 + rngEvents() * 11;
        jouerMouette(mix.mouette);
      }
    }
  }

  const onVisibilite = () => {
    cache = typeof document !== 'undefined' && document.hidden;
    appliquerVolumeMaster();
  };
  if (typeof document !== 'undefined') document.addEventListener('visibilitychange', onVisibilite);

  function detruire() {
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onVisibilite);
    if (noeuds) {
      for (const s of noeuds.sources) {
        try { s.stop(); } catch { /* déjà arrêté */ }
      }
      noeuds = null;
    }
    if (ctx) {
      ctx.close().catch(() => {});
      ctx = null;
    }
    actif = false;
  }

  return {
    activer,
    couper,
    basculer,
    estActif: () => actif,
    mettreAJour,
    detruire,
    abonner(fn) {
      ecouteurs.add(fn);
      fn({ actif });
      return () => ecouteurs.delete(fn);
    },
  };
}
