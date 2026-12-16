// O1 · Point d'entrée de l'œuvre : monte la scène sous la console et choisit ses données.
//
// - Par défaut : la chaîne du nœud (/api/chaine).
// - Avec ?base=vide, ?base=10 ou ?base=300 : une base de test (bases-test.js), sans nœud ni IA.
// En O1 la scène montre l'état initial (océan vierge, bible §6.1) ; O2 sculptera le terrain avec ces messages.
// Sans WebGL, la page garde tout le reste (console, liste des messages) : l'œuvre n'est jamais indispensable
// pour lire la chaîne (bible §8.2, « Historique » double la scène).

import { creerScene } from './scene.js';
import { etatInitial, partDeTerre } from './terrain.js';
import { BASES, baseDemandee, genererBase } from './bases-test.js';
import { sculpter, ordreDeChaine } from './sculpture.js';
import { monterPanneauAdmin } from './admin.js';

async function chargerMessages(base) {
  if (base !== null) return genererBase(BASES[base]);
  const r = await fetch('/api/chaine', { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(`/api/chaine : ${r.status}`);
  return (await r.json()).messages;
}

function webglDisponible() {
  try {
    return Boolean(document.createElement('canvas').getContext('webgl2'));
  } catch {
    return false;
  }
}

export async function demarrerOeuvre() {
  const canvas = document.getElementById('scene');
  if (!canvas) return null;
  if (!webglDisponible()) {
    canvas.hidden = true;
    console.warn('Œuvre : WebGL 2 indisponible, la scène 3D n\'est pas affichée.');
    return null;
  }

  const base = baseDemandee(location.search);
  const mouvementReduit = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const scene = creerScene(canvas, { mouvementReduit });
  let etat = etatInitial();
  scene.afficher(etat);

  // Barre discrète de navigation caméra (D-074)
  const navCam = document.getElementById('nav-camera');
  if (navCam && scene.navigation) {
    navCam.hidden = false;
    const btnReset = document.getElementById('cam-reset');
    const btnLieu = document.getElementById('cam-lieu');
    const txtLieu = document.getElementById('cam-lieu-nom');
    const btnPlus = document.getElementById('cam-plus');
    const btnMoins = document.getElementById('cam-moins');
    const btnOrbite = document.getElementById('cam-orbite');
    const btnSon = document.getElementById('cam-son');
    btnReset?.addEventListener('click', () => scene.navigation.reinitialiser());
    btnLieu?.addEventListener('click', () => scene.navigation.lieuSuivant());
    btnPlus?.addEventListener('click', () => scene.navigation.zoomer(0.7));
    btnMoins?.addEventListener('click', () => scene.navigation.zoomer(1.42));
    btnOrbite?.addEventListener('click', () => scene.navigation.basculerOrbite());
    if (btnSon && scene.son) {
      btnSon.addEventListener('click', () => scene.son.basculer());
      scene.son.abonner(({ actif }) => btnSon.setAttribute('aria-pressed', String(Boolean(actif))));
      window.addEventListener('keydown', (ev) => {
        if (ev.code !== 'KeyM' || ev.ctrlKey || ev.metaKey || ev.altKey) return;
        const t = ev.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
        ev.preventDefault();
        scene.son.basculer();
      });
    }
    scene.navigation.abonner(({ nom, orbiteAuto, nbLieux }) => {
      if (btnOrbite) btnOrbite.setAttribute('aria-pressed', String(Boolean(orbiteAuto)));
      if (btnLieu) btnLieu.disabled = !nbLieux;
      if (txtLieu) txtLieu.textContent = nom && nom !== 'Vue d’ensemble' ? nom : (nbLieux ? 'Explorer' : 'Océan');
    });
  }

  const messages = await chargerMessages(base).catch((e) => {
    console.error(e);
    return [];
  });

  const terre = document.getElementById('part-terre');
  function majPartTerre(e) {
    if (!terre) return;
    terre.textContent = `${Math.round(partDeTerre(e) * 100)} % de terre`;
    terre.hidden = false;
  }

  let impacts = sculpter(etat, ordreDeChaine(messages));
  scene.afficher(etat, { messages });
  majPartTerre(etat);

  // T4 + O2 + O3 · La vraie chaîne : app.js relit /api/chaine à chaque événement du flux.
  function rejouer(lus, { transition = true } = {}) {
    etat = etatInitial();
    impacts = sculpter(etat, ordreDeChaine(lus));
    window.oeuvre.messages = lus;
    window.oeuvre.etat = etat;
    window.oeuvre.impacts = impacts;
    window.oeuvre.partDeTerre = () => partDeTerre(etat);
    scene.afficher(etat, { transition, messages: lus });
    majPartTerre(etat);
    window.dispatchEvent(new CustomEvent('oeuvre-a-jour', { detail: { total: lus.length } }));
  }
  if (base === null) window.addEventListener('chaine-lue', (ev) => rejouer(ev.detail.messages));

  if (base !== null) {
    const etiquette = document.getElementById('etiquette-base');
    etiquette.textContent = `Base de test · ${messages.length} message${messages.length > 1 ? 's' : ''}`;
    etiquette.hidden = false;
  }

  // Pour la console du navigateur et les vérifications à la main (O2, T6) : rien d'autre ne s'en sert.
  window.oeuvre = { base, messages, etat, impacts, scene, partDeTerre: () => partDeTerre(etat) };

  const admin = monterPanneauAdmin({
    scene,
    baseInitiale: base,
    messagesInitiaux: messages,
    onMiseAJour: ({ etat: e, impacts: imp }) => {
      etat = e;
      impacts = imp;
      window.oeuvre.etat = e;
      window.oeuvre.impacts = imp;
      window.oeuvre.partDeTerre = () => partDeTerre(e);
    },
  });
  if (admin) window.oeuvre.admin = admin;
  return window.oeuvre;
}
