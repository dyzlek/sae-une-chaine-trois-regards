// Panneau admin d'exploration & statistiques d'évolution de l'archipel (0 → 1 → 2 → … → 300 messages).
// Aucun Math.random() : tout reste 100 % déterministe (Mulberry32).

import { mulberry32 } from './alea.js';
import { COTE, NB_SOMMETS, etatInitial, partDeTerre, biome, indice } from './terrain.js';
import { genererBase } from './bases-test.js';
import { sculpter, ordreDeChaine } from './sculpture.js';

/** Compte les îles distinctes (composantes connexes de sommets émergés h ≥ 0). */
function compterIles(etat) {
  const vu = new Uint8Array(NB_SOMMETS);
  let nb = 0;
  for (let z = 0; z < COTE; z++) {
    for (let x = 0; x < COTE; x++) {
      const i = indice(x, z);
      if (vu[i] || etat.h[i] < 0) continue;
      const pile = [[x, z]];
      vu[i] = 1;
      let taille = 0;
      while (pile.length) {
        const [cx, cz] = pile.pop();
        taille++;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx;
          const nz = cz + dz;
          if (nx < 0 || nx >= COTE || nz < 0 || nz >= COTE) continue;
          const ni = indice(nx, nz);
          if (!vu[ni] && etat.h[ni] >= 0) {
            vu[ni] = 1;
            pile.push([nx, nz]);
          }
        }
      }
      if (taille >= 2) nb++;
    }
  }
  return nb;
}

/** Calcule les statistiques détaillées d'un état du terrain et des messages appliqués. */
function calculerStats(etat, messagesAppliques) {
  let hMax = -Infinity;
  let nbTerre = 0;
  const biomes = { sable: 0, herbe: 0, roche: 0, volcan: 0 };

  for (let i = 0; i < NB_SOMMETS; i++) {
    const h = etat.h[i];
    if (h > hMax) hMax = h;
    if (h >= 0) {
      nbTerre++;
      const b = biome(h, etat.warm[i], etat.volc[i], etat.river[i] >= 0.5);
      if (b === 'sableDore' || b === 'sableNoir') biomes.sable++;
      else if (b === 'prairie' || b === 'mousse') biomes.herbe++;
      else if (b === 'falaise' || b === 'neige') biomes.roche++;
      else if (b === 'basalte' || b === 'magma') biomes.volcan++;
    }
  }

  const emotions = { joie: 0, calme: 0, tristesse: 0, colere: 0, masque: 0 };
  for (const m of messagesAppliques) {
    const v = m?.values;
    if (!v) continue;
    if (v.masquer) {
      emotions.masque++;
      continue;
    }
    if (Object.hasOwn(emotions, v.emotion)) emotions[v.emotion]++;
  }

  return {
    partTerre: partDeTerre(etat),
    nbIles: compterIles(etat),
    nbCentres: etat.centresIles?.length ?? 0,
    hMax: nbTerre > 0 ? hMax : 0,
    eruptions: etat.foyerVolcan?.eruptions ?? 0,
    emotions,
    biomes,
    nbTerre,
  };
}

/** Fabrique un message synthétique déterministe pour tester une émotion en direct dans le panneau admin. */
function creerMessageAdmin(emotion, rang) {
  const tirer = mulberry32(0x41444d00 + rang * 7919);
  let id = '';
  for (let i = 0; i < 8; i++) id += (Math.floor(tirer() * 0x1_0000_0000) >>> 0).toString(16).padStart(8, '0');
  const profils = {
    joie: { energie: 0.7, chaleur: 0.85, densite: 0.65 },
    calme: { energie: 0.25, chaleur: 0.6, densite: 0.55 },
    tristesse: { energie: 0.2, chaleur: 0.2, densite: 0.5 },
    colere: { energie: 0.85, chaleur: 0.25, densite: 0.7 },
  };
  return {
    id,
    block_index: 1000 + rang,
    position: 0,
    values: { ...(profils[emotion] ?? profils.joie), emotion, masquer: false },
    content: `[Admin] ${emotion} #${rang + 1}`,
  };
}

/**
 * Monte le panneau admin d'évolution dans `#panneau-admin`.
 * Permet de faire défiler de 0 à N messages (pas à pas ou lecture auto), d'injecter une émotion
 * et d'observer les stats de l'archipel en temps réel.
 */
export function monterPanneauAdmin({ scene, baseInitiale, messagesInitiaux, onMiseAJour }) {
  const panneau = document.getElementById('panneau-admin');
  const estRouteAdmin = /^\/admin\/?$/.test(location.pathname);
  if (!panneau || !estRouteAdmin) return null;

  panneau.hidden = false;
  panneau.open = true;

  const baseSimulee = ordreDeChaine(genererBase(300));
  const messagesDirect = ordreDeChaine(messagesInitiaux);

  // Sur /admin : ouvre directement sur la simulation 0 → 300 (sauf si on bascule sur « Chaîne en direct »)
  let source = 'simulee';
  let listeCustom = null;
  let curseur = baseInitiale === 'vide' ? 0 : (baseInitiale !== null ? messagesDirect.length : 0);

  let lecture = false;
  let timerLecture = null;
  let vitesseMs = 350;

  const elSource = document.getElementById('admin-source');
  const elCurseur = document.getElementById('admin-curseur');
  const elCompteur = document.getElementById('admin-compteur');
  const elLecture = document.getElementById('admin-lecture');
  const elVitesse = document.getElementById('admin-vitesse');
  const elDernier = document.getElementById('admin-dernier');

  const elStatTerre = document.getElementById('stat-terre');
  const elStatIles = document.getElementById('stat-iles');
  const elStatHMax = document.getElementById('stat-hmax');
  const elStatVolcan = document.getElementById('stat-volcan');
  const elStatEmotions = document.getElementById('stat-emotions');
  const elStatBiomes = document.getElementById('stat-biomes');
  const elStatLod = document.getElementById('stat-lod');

  function majStatLOD() {
    if (!elStatLod || !scene.statsLOD) return;
    const s = scene.statsLOD();
    elStatLod.textContent = `LOD phares : ${s.total} (LOD0 ${s.lod0} · LOD1 ${s.lod1} · LOD2 ${s.lod2} · ${s.allumes} allumés)`;
    if (scene.statsLODBateaux) {
      const b = scene.statsLODBateaux();
      const [sl, ch, go, ba] = b.parModele;
      elStatLod.textContent += ` · LOD bateaux : ${b.total} (LOD0 ${b.lod0} · LOD1 ${b.lod1} · LOD2 ${b.lod2} · ${sl} sloops, ${ch} chalutiers, ${go} goélettes, ${ba} baliseurs)`;
    }
    if (scene.statsLODArbres) {
      const a = scene.statsLODArbres();
      const [sa, fe, bo, pi] = a.parEssence;
      elStatLod.textContent += ` · LOD arbres : ${a.total} (LOD0 ${a.lod0} · LOD1 ${a.lod1} · LOD2 ${a.lod2} · ${sa} sapins, ${fe} feuillus, ${bo} bouleaux, ${pi} pins)`;
    }
    if (scene.statsVillage) {
      const v = scene.statsVillage();
      elStatLod.textContent += v.total
        ? ` · Village : ${v.maisons} maisons${v.mairie ? ', mairie' : ''}${v.chapelle ? ', chapelle' : ''}${v.moulin ? ', moulin' : ''}, ${v.barques} barques, ${v.ponts ?? 0} pont${(v.ponts ?? 0) > 1 ? 's' : ''} (LOD0 ${v.lod0} · LOD1 ${v.lod1} · LOD2 ${v.lod2})`
        : ' · Village : pas encore (12 messages)';
    }
    if (scene.statsCampagne) {
      const c = scene.statsCampagne();
      const betes = (c.moutons ?? 0) + (c.vaches ?? 0) + (c.vachesPie ?? 0) + (c.chevaux ?? 0);
      const gens = (c.passants ?? 0) + (c.passantsChapeau ?? 0) + (c.figurants ?? 0) + (c.figurantsChapeau ?? 0) + (c.marchands ?? 0) + (c.enfants ?? 0) + (c.charretiers ?? 0);
      elStatLod.textContent += ` · Lieux : ${c.lieux.length ? c.lieux.join(', ') : 'aucun'} · Campagne : ${c.champs} champs, ${betes} bêtes, ${gens} habitants, ${c.charrettes ?? 0} charrettes, ${c.linges ?? 0} linges, ${c.dauphins ?? 0} dauphins${c.baleines ? ', une baleine' : ''}`;
    }
    if (scene.statsNature) {
      const n = scene.statsNature();
      elStatLod.textContent += ` · Nature : ${n.lacs ?? 0} lacs (${n.canards ?? 0} canards), ${n.rivieres} rivières, ${n.ruines} ruines, ${n.cerfs} cerfs, ${n.champignons} champignons, ${n.lucioles} lucioles`;
    }
  }
  setInterval(majStatLOD, 250);

  if (elSource) elSource.value = source;

  function listeActive() {
    if (listeCustom) return listeCustom;
    return source === 'simulee' ? baseSimulee : messagesDirect;
  }

  function arreterLecture() {
    lecture = false;
    if (timerLecture) {
      clearInterval(timerLecture);
      timerLecture = null;
    }
    if (elLecture) elLecture.textContent = '▶ Lecture';
  }

  function rendre(n) {
    const liste = listeActive();
    const max = liste.length;
    curseur = Math.max(0, Math.min(max, n));

    const tranche = liste.slice(0, curseur);
    const etat = etatInitial();
    const impacts = sculpter(etat, tranche);
    scene.afficher(etat, { messages: tranche });

    const stats = calculerStats(etat, tranche);

    if (elCurseur) {
      elCurseur.max = String(max);
      elCurseur.value = String(curseur);
    }
    if (elCompteur) elCompteur.textContent = `${curseur} / ${max}`;

    const terreHeader = document.getElementById('part-terre');
    if (terreHeader) {
      terreHeader.textContent = `${Math.round(stats.partTerre * 100)} % de terre`;
      terreHeader.hidden = false;
    }

    if (elStatTerre) elStatTerre.textContent = `${(stats.partTerre * 100).toFixed(1)} %`;
    if (elStatIles) elStatIles.textContent = `${stats.nbIles} (${stats.nbCentres}/8 centres)`;
    if (elStatHMax) elStatHMax.textContent = stats.hMax > 0 ? `${stats.hMax.toFixed(2)} u` : '0,00 u';
    if (elStatVolcan) {
      elStatVolcan.textContent = stats.eruptions > 0
        ? `actif · ${stats.eruptions} érupt.`
        : 'inactif';
    }

    if (elStatEmotions) {
      const e = stats.emotions;
      elStatEmotions.textContent = `Joie ${e.joie} · Calme ${e.calme} · Trist. ${e.tristesse} · Colère ${e.colere}${e.masque ? ` · Masq. ${e.masque}` : ''}`;
    }

    if (elStatBiomes) {
      if (stats.nbTerre === 0) {
        elStatBiomes.textContent = 'Océan vierge (0 sommet émergé)';
      } else {
        const pct = (v) => `${Math.round((v / stats.nbTerre) * 100)} %`;
        elStatBiomes.textContent = `Herbe ${pct(stats.biomes.herbe)} · Sable ${pct(stats.biomes.sable)} · Roche ${pct(stats.biomes.roche)} · Volcan ${pct(stats.biomes.volcan)}`;
      }
    }

    if (elDernier) {
      const dernier = tranche.at(-1);
      if (!dernier) {
        elDernier.textContent = 'État 0 : océan vierge avant le premier message.';
      } else {
        const v = dernier.values ?? {};
        const tag = v.masquer ? 'masqué (sans effet)' : `${v.emotion ?? '?'} · dens. ${(v.densite ?? 0).toFixed(2)}`;
        elDernier.textContent = `#${curseur} · ${tag}`;
      }
    }

    if (onMiseAJour) onMiseAJour({ etat, impacts, curseur, stats });
  }

  function basculerLecture() {
    if (lecture) {
      arreterLecture();
      return;
    }
    const max = listeActive().length;
    if (curseur >= max) curseur = 0;
    lecture = true;
    if (elLecture) elLecture.textContent = '⏸ Pause';
    timerLecture = setInterval(() => {
      const lim = listeActive().length;
      if (curseur >= lim) {
        arreterLecture();
        return;
      }
      rendre(curseur + 1);
    }, vitesseMs);
  }

  elSource?.addEventListener('change', () => {
    arreterLecture();
    source = elSource.value;
    listeCustom = null;
    const lim = listeActive().length;
    rendre(Math.min(curseur, lim));
  });

  elCurseur?.addEventListener('input', () => {
    arreterLecture();
    rendre(Number(elCurseur.value));
  });

  elLecture?.addEventListener('click', basculerLecture);

  elVitesse?.addEventListener('change', () => {
    vitesseMs = Number(elVitesse.value) || 350;
    if (lecture) {
      arreterLecture();
      basculerLecture();
    }
  });

  panneau.querySelectorAll('[data-admin-step]').forEach((btn) => {
    btn.addEventListener('click', () => {
      arreterLecture();
      const step = btn.getAttribute('data-admin-step');
      const lim = listeActive().length;
      if (step === 'zero') rendre(0);
      else if (step === 'max') rendre(lim);
      else rendre(curseur + Number(step));
    });
  });

  panneau.querySelectorAll('[data-admin-emotion]').forEach((btn) => {
    btn.addEventListener('click', () => {
      arreterLecture();
      const emotion = btn.getAttribute('data-admin-emotion');
      const tranche = listeActive().slice(0, curseur);
      const nouveau = creerMessageAdmin(emotion, tranche.length);
      listeCustom = [...tranche, nouveau];
      rendre(listeCustom.length);
    });
  });

  // Ciel : nuit (0) → aube (50) → plein soleil (100), comme `chaleur` dans la bible DA §6.3
  const elCiel = document.getElementById('admin-ciel');
  const elCielValeur = document.getElementById('admin-ciel-valeur');
  elCiel?.addEventListener('input', () => {
    const chaleur = Number(elCiel.value) / 100;
    scene.reglerCiel?.(chaleur);
    if (elCielValeur) elCielValeur.textContent = chaleur < 0.2 ? 'Nuit' : chaleur < 0.4 ? 'Crépuscule' : chaleur < 0.65 ? 'Aube' : chaleur < 0.85 ? 'Jour' : 'Plein soleil';
  });

  // Rendu : ce que le GPU dessine par image et par poste de la scène, pour savoir quoi optimiser
  const elPerfTri = document.getElementById('perf-tri');
  const elPerfAppels = document.getElementById('perf-appels');
  const elPerfFps = document.getElementById('perf-fps');
  const elPerfMs = document.getElementById('perf-ms');
  const elPerfScene = document.getElementById('perf-scene');
  const elPerfPostes = document.getElementById('perf-postes');
  const elOmbres = document.getElementById('admin-ombres');
  const elBloom = document.getElementById('admin-bloom');
  const elRatio = document.getElementById('admin-ratio');
  const nf = new Intl.NumberFormat('fr-FR');
  const k = (n) => (n >= 10000 ? `${nf.format(Math.round(n / 1000))} k` : nf.format(n));

  elOmbres?.addEventListener('change', () => scene.reglerOmbres?.(elOmbres.checked));
  elBloom?.addEventListener('change', () => scene.reglerBloom?.(elBloom.checked));
  if (elRatio && scene.statsRendu) {
    const ratio = scene.statsRendu().ecran.ratio;
    const proche = [...elRatio.options].reduce((a, o) => (Math.abs(o.value - ratio) < Math.abs(a.value - ratio) ? o : a));
    elRatio.value = proche.value;
  }
  elRatio?.addEventListener('change', () => scene.reglerRatio?.(Number(elRatio.value)));

  function majPerf() {
    if (!elPerfPostes || !scene.statsRendu) return;
    const s = scene.statsRendu();
    elPerfTri.textContent = k(s.image.triangles);
    elPerfAppels.textContent = nf.format(s.image.appels);
    elPerfFps.textContent = s.fps ? s.fps.toFixed(0) : '…';
    elPerfMs.textContent = `${s.msImage.toFixed(1)} ms`;
    elPerfScene.textContent = `Scène : ${k(s.scene.triangles)} triangles en ${s.scene.appels} appels`
      + (s.terrain ? ` · monde ${s.terrain.tailleMonde} × ${s.terrain.tailleMonde} u · terrain ${s.terrain.segments} × ${s.terrain.segments}` : '')
      + (s.ombres
        ? ` · carte d'ombre : ${k(s.scene.ombre)} triangles, recalculée ${s.ombresParSeconde.toFixed(0)} fois/s (seulement si une ombre change)`
        : ', ombres coupées')
      + ` · ${s.ecran.largeur} × ${s.ecran.hauteur} px (×${s.ecran.ratio})`
      + ` · ${s.memoire.geometries} géométries, ${s.memoire.textures} textures, ${s.memoire.programmes} shaders`;
    const total = s.scene.triangles || 1;
    elPerfPostes.replaceChildren(...s.postes.map((p) => {
      const tr = document.createElement('tr');
      const part = (p.triangles / total) * 100;
      const nom = document.createElement('td');
      nom.textContent = p.nom;
      const barre = document.createElement('span');
      barre.className = 'barre';
      barre.style.width = `${part.toFixed(1)}%`;
      nom.append(barre);
      tr.append(nom);
      for (const v of [k(p.triangles), part < 1 ? '< 1' : part.toFixed(0), nf.format(p.appels), nf.format(p.objets)]) {
        const td = document.createElement('td');
        td.textContent = v;
        tr.append(td);
      }
      return tr;
    }));
  }
  setInterval(majPerf, 500);

  // Synchronise les stats initiales sur /admin
  rendre(curseur);

  return { allerA: rendre, arreter: arreterLecture };
}
