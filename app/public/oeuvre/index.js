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
  const etat = etatInitial();
  scene.afficher(etat);

  const messages = await chargerMessages(base).catch((e) => {
    console.error(e);
    return [];
  });

  // T4 · La vraie chaîne : app.js relit /api/chaine à chaque événement du flux (nouveau message, valeurs de l'IA,
  // fourche) et nous la passe. L'œuvre garde la dernière lecture ; O2 sculptera la carte ici (fonction rejouer),
  // et la scène passera de l'ancienne carte à la nouvelle en 1,5 s (scene.afficher avec transition).
  function rejouer(lus, { transition = true } = {}) {
    window.oeuvre.messages = lus;
    scene.afficher(etatInitial(), { transition }); // O2 : remplacer etatInitial() par la carte sculptée par `lus`
    window.dispatchEvent(new CustomEvent('oeuvre-a-jour', { detail: { total: lus.length } }));
  }
  if (base === null) window.addEventListener('chaine-lue', (ev) => rejouer(ev.detail.messages));

  if (base !== null) {
    const etiquette = document.getElementById('etiquette-base');
    etiquette.textContent = `Base de test · ${messages.length} message${messages.length > 1 ? 's' : ''}`;
    etiquette.hidden = false;
  }

  // Pour la console du navigateur et les vérifications à la main (O2, T6) : rien d'autre ne s'en sert.
  window.oeuvre = { base, messages, etat, scene, partDeTerre: () => partDeTerre(etat) };
  return window.oeuvre;
}
