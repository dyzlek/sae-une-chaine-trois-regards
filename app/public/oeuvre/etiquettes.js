// O3 · Noms des lieux au-dessus de la scène (D-067), à la manière d'une carte (bible §4 et §8, « carnet
// cartographique ») : le nom en Bricolage Grotesque, le rang et le nombre de maisons en Recursive Mono,
// précédés de la forme et de la couleur du nœud qui a fondé le lieu (double encodage, bible §3.2), et un
// filet qui descend jusqu'aux toits.
// Des éléments HTML (texte net à toutes les tailles, polices de la page) placés à chaque image sur la
// projection du lieu ; ils s'effacent quand le relief les cache, quand le lieu sort de l'écran ou est trop
// loin. aria-hidden : l'œuvre reste décorative, la page dit déjà tout (bible §8.2).

import * as THREE from 'three';
import { NOEUDS_VISUEL } from './decors.js';

const HAUTEUR = { ville: 2.6, village: 2.0, hameau: 1.7 }; // au-dessus du sol, en u du monde (au ras des toits)
const DISTANCE_MAX = 420;
/** Au-delà de ce multiple de la distance caméra → cible, un lieu est « au loin » : son nom s'efface. */
const PORTEE = 2.6;

export function creerEtiquettes(canvas, { onClic = null } = {}) {
  const calque = document.createElement('div');
  calque.className = 'toponymes';
  calque.setAttribute('aria-hidden', 'true');
  canvas.after(calque);
  /** @type {Map<string, {el: HTMLElement, point: THREE.Vector3, visible: boolean, cache: boolean, rang: string}>} */
  const etiquettes = new Map();
  const v = new THREE.Vector3();
  let yTerrain = null;
  let E = 1;
  let image = 0;

  /** Crée, met à jour ou retire les étiquettes des lieux (village.lieux). */
  function poser(lieux, echelle, hauteurSol) {
    yTerrain = hauteurSol;
    E = echelle;
    const vus = new Set();
    for (const l of lieux ?? []) {
      vus.add(l.nom);
      let e = etiquettes.get(l.nom);
      if (!e) {
        const el = document.createElement('div');
        el.className = 'toponyme';
        el.innerHTML = '<span class="toponyme-nom"></span><span class="toponyme-rang"><i class="toponyme-noeud"></i><span></span></span>';
        if (onClic) {
          el.classList.add('cliquable');
          el.title = `S’approcher de ${l.nom}`;
          el.addEventListener('click', (ev) => {
            ev.stopPropagation();
            onClic(l.nom);
          });
        }
        calque.append(el);
        e = { el, point: new THREE.Vector3(), visible: false, cache: false, rang: '' };
        etiquettes.set(l.nom, e);
      }
      const noeud = NOEUDS_VISUEL[l.fondateur] ? l.fondateur : 'noeud-c';
      e.el.dataset.rang = l.rang;
      e.el.querySelector('.toponyme-nom').textContent = l.nom;
      const forme = e.el.querySelector('.toponyme-noeud');
      forme.dataset.forme = NOEUDS_VISUEL[noeud].forme;
      forme.style.setProperty('--c', NOEUDS_VISUEL[noeud].couleur);
      e.el.querySelector('.toponyme-rang > span').textContent = `${l.rang} · ${l.maisons} maison${l.maisons > 1 ? 's' : ''}`;
      e.point.set(l.x * E, Math.max(0, hauteurSol(l.x, l.z)) + (HAUTEUR[l.rang] ?? 2), l.z * E);
      e.rang = l.rang;
    }
    for (const [nom, e] of etiquettes) {
      if (!vus.has(nom)) {
        e.el.remove();
        etiquettes.delete(nom);
      }
    }
  }

  /** Le relief cache-t-il le point `p` vu de `cam` ? (on suit le rayon et on compare à la hauteur du sol) */
  function cachePar(cam, p) {
    if (!yTerrain) return false;
    const demi = 18 * E + 2;
    const N = 16;
    for (let k = 1; k < N; k++) {
      const t = (k / N) * 0.93;
      const x = cam.x + (p.x - cam.x) * t;
      const y = cam.y + (p.y - cam.y) * t;
      const z = cam.z + (p.z - cam.z) * t;
      if (Math.abs(x) > demi || Math.abs(z) > demi) continue;
      if (yTerrain(x / E, z / E) > y + 0.2) return true;
    }
    return false;
  }

  /**
   * Place les étiquettes pour la caméra (à chaque image ; le test du relief une image sur quatre). De près,
   * seuls les noms des lieux voisins restent : ceux de l'horizon encombreraient la vue.
   */
  function mettreAJour(camera, cible = null) {
    if (!etiquettes.size) return;
    image++;
    const rect = canvas.getBoundingClientRect();
    const portee = cible ? Math.max(60, PORTEE * camera.position.distanceTo(cible)) : DISTANCE_MAX;
    for (const e of etiquettes.values()) {
      v.copy(e.point).project(camera);
      const d = camera.position.distanceTo(e.point);
      const dansEcran = v.z < 1 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.15;
      if (dansEcran && image % 4 === 0) e.cache = cachePar(camera.position, e.point);
      const visible = dansEcran && !e.cache && d < Math.min(DISTANCE_MAX, portee);
      if (visible !== e.visible) {
        e.visible = visible;
        e.el.dataset.visible = visible ? '1' : '0';
      }
      if (!dansEcran) continue;
      const x = rect.left + ((v.x + 1) / 2) * rect.width;
      const y = rect.top + ((1 - v.y) / 2) * rect.height;
      // un peu plus grand de près, jamais illisible de loin
      const s = Math.min(1.25, Math.max(0.78, 140 / d));
      e.el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -100%) scale(${s.toFixed(3)})`;
    }
  }

  return {
    poser,
    mettreAJour,
    noms: () => [...etiquettes.keys()],
    detruire() {
      calque.remove();
      etiquettes.clear();
    },
  };
}
