// O1 · Point d'entrée de l'œuvre : monte la scène sous la console et choisit ses données.
//
// - Par défaut : la chaîne du nœud (/api/chaine).
// - Avec ?base=vide, ?base=10 ou ?base=300 : une base de test (bases-test.js), sans nœud ni IA.
// O2 : les messages sont rejoués dans l'ordre de la chaîne sur l'état initial (bible §6.2), puis dessinés.
// Sans WebGL, la page garde tout le reste (console, liste des messages) : l'œuvre n'est jamais indispensable
// pour lire la chaîne (bible §8.2, « Historique » double la scène).

import { creerScene } from './scene.js';
import { etatInitial, partDeTerre } from './terrain.js';
import { BASES, baseDemandee, genererBase } from './bases-test.js';
import { sculpter, ordreDeChaine } from './sculpture.js';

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
  scene.afficher(etatInitial());

  const terre = document.getElementById('part-terre');
  const oeuvre = { base, messages: [], etat: null, impacts: [], scene, partDeTerre: () => partDeTerre(oeuvre.etat) };

  // T4 · Toute la carte est rejouée à chaque lecture (300 messages en quelques ms) : un nouveau message, des valeurs
  // de l'IA qui remplacent les valeurs locales (bible §6.3, « la carte s'affine ») ou une fourche donnent la même
  // carte qu'un chargement de la page. La scène passe de l'ancienne carte à la nouvelle en 1,5 s.
  function rejouer(messages, { transition = true } = {}) {
    const ordre = ordreDeChaine(messages);
    const etat = etatInitial();
    const impacts = sculpter(etat, ordre);
    scene.afficher(etat, { transition });
    // O4 · marques : prévision en filaire (valeurs locales, l'IA n'a pas encore répondu), brume des messages masqués.
    const marques = [];
    ordre.forEach((m, n) => {
      const impact = impacts[n];
      if (!impact) return;
      if (impact.masque) marques.push({ id: m.id, type: 'brume', ...impact });
      else if (m.values_source === 'local') marques.push({ id: m.id, type: 'prevision', ...impact });
    });
    scene.afficherMarques(marques, etat);
    if (terre) {
      terre.textContent = `${Math.round(partDeTerre(etat) * 100)} % de terre`;
      terre.hidden = false;
    }
    Object.assign(oeuvre, { messages, etat, impacts });
  }

  const messages = await chargerMessages(base).catch((e) => {
    console.error(e);
    return [];
  });
  rejouer(messages, { transition: false });
  // La vraie chaîne : app.js relit /api/chaine à chaque événement du flux et nous la passe.
  if (base === null) window.addEventListener('chaine-lue', (ev) => rejouer(ev.detail.messages));

  if (base !== null) {
    const etiquette = document.getElementById('etiquette-base');
    etiquette.textContent = `Base de test · ${messages.length} message${messages.length > 1 ? 's' : ''}`;
    etiquette.hidden = false;
  }

  // Pour la console du navigateur et les vérifications à la main (O2, T6) : rien d'autre ne s'en sert.
  window.oeuvre = oeuvre;
  return window.oeuvre;
}
