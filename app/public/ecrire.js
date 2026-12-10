// P2 · Écran d'écriture (bible §8.1 et §8.2, charte §1 et §4.1). Le nœud décide de tout (N8 : filtre,
// débit, limites de la spec) ; la page ne fait que préparer le texte, l'envoyer et dire la réponse.
// Tout texte venu d'un message passe par textContent, jamais innerHTML.

export const LIMITE = 280; // points de code (spec §2.1)
export const PROCHE = 260; // bible §8.2 : « limite proche (≥ 260) »

// Le texte du champ vide tourne : la question, les exemples de la charte §1 et l'essentiel de l'avertissement,
// en alternance. Chaque indication a une forme longue et une forme courte (téléphone) : on prend la plus longue
// qui tient sur une ligne ; si aucune ne tient, l'indication est sautée au lieu d'être coupée.
export const INDICATIONS = [
  ['Qu’est-ce que vous traversez, là, maintenant ?', 'Que traversez-vous, là ?'],
  ['Journée électrique, tout m’agace aujourd’hui', 'Tout m’agace aujourd’hui'],
  ['Une phrase suffit, sans votre nom', 'Une phrase, sans votre nom'],
  ['Un peu fatigué ce soir, envie de silence', 'Fatigué, envie de silence'],
  ['Ni nom, ni adresse : il restera pour toujours', 'Sans nom, pour toujours'],
  ['Super fier de ce qu’on vient de finir ensemble', 'Fier de ce qu’on a fini'],
  ['Ce que vous ressentez, en une phrase', 'Ce que vous ressentez'],
];
export const PAUSE_INDICATION = 4500; // ms entre deux textes
export const SEUIL_COMPTEUR = 200; // le compteur n'apparaît qu'à partir de là

/**
 * Pour chaque indication, sa forme la plus longue qui tient sur `largeur` pixels ; celles dont aucune forme
 * ne tient sont sautées. S'il n'en reste aucune, la forme la plus courte de toutes, pour ne jamais laisser
 * le champ vide.
 * @param {string[][]} indications @param {number} largeur @param {(t: string) => number} mesurer
 */
export function indicationsQuiTiennent(indications, largeur, mesurer) {
  const tiennent = indications.map((formes) => formes.find((t) => mesurer(t) <= largeur)).filter(Boolean);
  if (tiennent.length) return tiennent;
  return [indications.flat().reduce((a, b) => (mesurer(b) < mesurer(a) ? b : a))];
}

// Espaces que la spec §2.1 interdit au début et à la fin (pas trim() : sa liste dépend du langage).
const ESPACES = '[\\u0020\\u00A0\\u1680\\u2000-\\u200A\\u202F\\u205F\\u3000]';
const BORDS = new RegExp(`^${ESPACES}+|${ESPACES}+$`, 'gu');

/** Le texte tel qu'il part au nœud : sauts de ligne et tabulations en espaces (interdits, spec §2.1), bords retirés. */
export function preparer(texte) {
  return texte.replace(/[\r\n\t\u2028\u2029]+/g, ' ').replace(BORDS, '');
}

/** Points de code (spec §2.1) : un emoji simple compte 1, jamais texte.length. */
export const longueur = (texte) => [...texte].length;

/** `vide`, `normal`, `proche` (≥ 260) ou `depasse` (> 280). */
export function niveau(n) {
  if (n === 0) return 'vide';
  if (n > LIMITE) return 'depasse';
  return n >= PROCHE ? 'proche' : 'normal';
}

// Ce que l'émotion fait à la carte (charte §2, colonne « repères »), pour la ligne de journal.
const EFFETS = {
  joie: 'terres vertes, forêts, soleil',
  calme: 'îlot doux, phare, mer d’huile',
  tristesse: 'baie ou haut-fond, pluie, brouillard',
  colere: 'volcan, lave, orage',
};
const FORMES = { 'noeud-a': '▲', 'noeud-b': '■', 'noeud-c': '◆' };
const PASTILLES = { en_attente: '○', dans_un_bloc: '◐', confirme: '●', remis_en_attente: '↺' };
const ETATS = { en_attente: 'en attente', dans_un_bloc: 'dans un bloc', confirme: 'confirmé', remis_en_attente: 'remis en attente' };

// Réponses sans texte de la charte (le serveur de l'application, pas le nœud).
const TEXTES_SECOURS = {
  NOEUD_INJOIGNABLE: 'Le nœud ne répond pas : réessayez dans un instant.',
  TOO_LARGE: 'Votre message doit faire de 1 à 280 caractères.',
};

/**
 * @param {{ envoyer?: (corps: object) => Promise<Response>, lireMessage?: (id: string) => Promise<object|null> }} [o]
 */
export function initConsole(o = {}) {
  const envoyer =
    o.envoyer ??
    ((corps) =>
      fetch('/api/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8', Accept: 'application/json' },
        body: JSON.stringify(corps),
      }));
  const $ = (id) => document.getElementById(id);
  const form = $('console');
  const saisie = $('saisie');
  const bouton = $('inscrire');
  const compteur = $('compteur');
  const retour = $('retour');
  const confirmation = $('confirmation');
  const ligne = $('ligne-journal');

  const info = $('info');
  const avertissement = $('avertissement');

  // --- Texte du champ vide qui tourne ---
  const pinceau = document.createElement('canvas').getContext('2d');
  let indications = INDICATIONS;
  let rang = 0;
  function mesurerIndications() {
    const s = getComputedStyle(saisie);
    pinceau.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    const largeur = saisie.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) - 4;
    const avant = saisie.placeholder;
    indications = indicationsQuiTiennent(INDICATIONS, largeur, (t) => pinceau.measureText(t).width);
    if (!indications.includes(avant)) {
      rang = 0;
      saisie.placeholder = indications[0];
    }
  }
  function indicationSuivante() {
    if (saisie.value || document.hidden || indications.length < 2) return;
    saisie.classList.add('fondu');
    setTimeout(() => {
      rang = (rang + 1) % indications.length;
      saisie.placeholder = indications[rang];
      saisie.classList.remove('fondu');
    }, 250);
  }
  saisie.placeholder = INDICATIONS[0][0];
  mesurerIndications();
  new ResizeObserver(mesurerIndications).observe(saisie);
  document.fonts?.ready.then(mesurerIndications);
  setInterval(indicationSuivante, PAUSE_INDICATION);

  // --- ⓘ : l'avertissement complet (charte §1), ouvert tout seul au premier clic dans le champ ---
  function montrerAvertissement(ouvert) {
    avertissement.hidden = !ouvert;
    info.setAttribute('aria-expanded', String(ouvert));
  }
  info.addEventListener('click', () => montrerAvertissement(avertissement.hidden));
  $('fermer-avertissement').addEventListener('click', () => {
    montrerAvertissement(false);
    saisie.focus();
  });
  let dejaVu = false;
  try { dejaVu = localStorage.getItem('avertissement-vu') === '1'; } catch { /* stockage refusé */ }
  saisie.addEventListener('focus', () => {
    if (dejaVu) return;
    dejaVu = true;
    try { localStorage.setItem('avertissement-vu', '1'); } catch { /* stockage refusé */ }
    montrerAvertissement(true);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !avertissement.hidden) montrerAvertissement(false);
  });

  // Le champ grandit avec le texte (jusqu'à la hauteur max du CSS), puis défile.
  function ajusterHauteur() {
    // Pendant qu'un message le remplace, le champ est étiré sous ce message : sa hauteur n'y veut rien dire.
    if (form.hasAttribute('data-masque')) return;
    if (!saisie.value) {
      // Vide : une ligne, quelle que soit la longueur du texte indicatif.
      saisie.style.height = '';
      form.dataset.lignes = 'une';
      return;
    }
    saisie.style.height = 'auto';
    saisie.style.height = `${saisie.scrollHeight}px`;
    form.dataset.lignes = saisie.scrollHeight > 48 ? 'plusieurs' : 'une'; // la barre perd sa forme de pilule
  }

  // Quand le champ passe de vide à rempli, la flèche grossit un peu puis revient à sa taille, en douceur,
  // pendant qu'elle tourne vers la droite. Une seule fois : pas à chaque caractère.
  const fleche = $('fleche');
  const sansMouvement = matchMedia('(prefers-reduced-motion: reduce)');
  function battre() {
    if (sansMouvement.matches || !fleche.animate) return;
    fleche.animate(
      [{ transform: 'scale(1)' }, { transform: 'scale(1.2)' }, { transform: 'scale(1)' }],
      { duration: 360, easing: 'ease-in-out' },
    );
  }

  let enCours = false;
  let bloqueJusqua = 0; // 429 : Retry-After
  let mien = null; // id du dernier message inscrit ici, suivi par le flux SSE
  let minuterie = null;

  const AIDE_INFO = info.getAttribute('aria-label');
  function dire(texte, ton = '') {
    retour.textContent = texte;
    if (ton) retour.dataset.ton = ton;
    else delete retour.dataset.ton;
    // Un refus colore la barre et change ⓘ en triangle d'alerte (CSS), qui ouvre toujours l'avertissement.
    const alerte = ton === 'refus' && texte !== '';
    form.toggleAttribute('data-alerte', alerte);
    info.setAttribute('aria-label', alerte ? `Refusé : ${texte} Voir les règles d'écriture` : AIDE_INFO);
    // Le message prend la place du texte tapé (CSS : .console[data-masque]) : un refus après un envoi, ou un
    // état de son message quand le champ est vide. « Trop long » ne masque rien : on est en train d'écrire.
    const masque = texte !== '' && (ton === 'refus' ? form.dataset.etat === 'refuse' : !saisie.value);
    form.toggleAttribute('data-masque', masque);
    if (masque) {
      saisie.style.height = ''; // le CSS l'étire sous le message
      form.dataset.lignes = 'une';
    }
    else ajusterHauteur(); // le texte revient : sa propre hauteur
  }

  /** Retour arrière, Suppr, Entrée ou Échap (sans rien effacer ni envoyer), une lettre ou un toucher : le texte revient. */
  function reafficher() {
    if (!form.hasAttribute('data-masque')) return;
    delete form.dataset.etat;
    dire('');
    mettreAJour();
  }
  saisie.addEventListener('keydown', (e) => {
    if (!form.hasAttribute('data-masque')) return;
    if (['Backspace', 'Delete', 'Enter', 'Escape'].includes(e.key)) {
      e.preventDefault();
      e.stopImmediatePropagation(); // ni envoi (Entrée) ni fermeture d'autre chose (Échap)
      reafficher();
    } else if (e.key.length === 1 && !e.ctrlKey && !e.metaKey) {
      reafficher(); // la lettre s'ajoute normalement
    }
  });
  saisie.addEventListener('pointerdown', reafficher);

  function mettreAJour() {
    const n = longueur(preparer(saisie.value));
    const niv = niveau(n);
    compteur.textContent = `${n} / ${LIMITE}`;
    compteur.dataset.niveau = niv;
    compteur.hidden = n < SEUIL_COMPTEUR;
    form.toggleAttribute('data-plein', n > 0); // la flèche tourne vers la droite (CSS)
    const bloque = Date.now() < bloqueJusqua;
    bouton.disabled = enCours || bloque || niv === 'vide' || niv === 'depasse';
    if (niv === 'depasse') dire(`Trop long de ${n - LIMITE} caractère(s) : 280 au plus.`, 'refus');
    else if (retour.dataset.ton === 'refus' && form.dataset.etat !== 'refuse') dire('');
  }

  async function inscrire(confirme = false) {
    const content = preparer(saisie.value);
    if (!content || longueur(content) > LIMITE || enCours) return;
    enCours = true;
    bouton.setAttribute('aria-busy', 'true');
    bouton.setAttribute('aria-label', 'Inscription…');
    mettreAJour();
    try {
      const r = await envoyer({ content, confirme });
      const corps = await r.json().catch(() => ({}));
      if (r.status === 201) {
        mien = corps.id;
        saisie.value = '';
        delete form.dataset.etat;
        confirmation.hidden = true;
        dire(`○ Inscrit, en attente d'un bloc · ${corps.id.slice(0, 8)}…`, 'ok');
      } else if (r.status === 409 && corps.error === 'CONFIRMATION_REQUIRED') {
        // Détresse (charte §4.1) : jamais refusé, mais seconde confirmation après l'avertissement 3114.
        $('texte-confirmation').textContent = corps.message;
        confirmation.hidden = false;
        dire('');
        $('annuler').focus(); // le bouton le moins risqué : Entrée ne doit pas envoyer un message de détresse
      } else {
        form.dataset.etat = 'refuse';
        const attente = Number(r.headers.get('retry-after'));
        if (r.status === 429 && attente > 0) {
          bloqueJusqua = Date.now() + attente * 1000;
          clearTimeout(minuterie);
          minuterie = setTimeout(mettreAJour, attente * 1000 + 50);
        }
        dire(corps.message ?? TEXTES_SECOURS[corps.error] ?? `Refusé (${corps.error ?? r.status}).`, 'refus');
        saisie.focus();
      }
    } catch {
      form.dataset.etat = 'refuse';
      dire(TEXTES_SECOURS.NOEUD_INJOIGNABLE, 'refus');
      saisie.focus(); // les touches qui réaffichent le texte arrivent au champ
    } finally {
      enCours = false;
      bouton.removeAttribute('aria-busy');
      bouton.setAttribute('aria-label', 'Inscrire');
      ajusterHauteur();
      mettreAJour();
    }
  }

  saisie.addEventListener('input', () => {
    // Un saut de ligne collé devient une espace dès la saisie : le visiteur voit ce qui partira.
    if (/[\r\n]/.test(saisie.value)) saisie.value = saisie.value.replace(/[\r\n]+/g, ' ');
    if (form.dataset.etat === 'refuse' || form.hasAttribute('data-masque')) {
      delete form.dataset.etat;
      dire('');
    }
    confirmation.hidden = true;
    const etaitVide = !form.hasAttribute('data-plein');
    ajusterHauteur();
    mettreAJour();
    if (etaitVide && form.hasAttribute('data-plein')) battre();
  });
  // Entrée envoie (les sauts de ligne sont interdits par la spec) ; Maj+Entrée ne fait rien non plus.
  saisie.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      if (!e.shiftKey && !bouton.disabled) inscrire();
    }
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    inscrire();
  });
  $('confirmer').addEventListener('click', () => inscrire(true));
  $('annuler').addEventListener('click', () => {
    confirmation.hidden = true;
    saisie.focus();
  });
  mettreAJour();

  /** Ligne de journal (bible §8.2) : le dernier message entré dans la chaîne, avec son effet sur la carte. */
  function montrer(m) {
    ligne.hidden = false;
    ligne.dataset.node = m.node ?? '';
    const forme = document.createElement('span');
    forme.className = 'forme';
    forme.setAttribute('aria-hidden', 'true');
    forme.textContent = `${FORMES[m.node] ?? '·'} `;
    const texte = document.createElement('span');
    if (m.values?.masquer) {
      texte.className = 'masque';
      texte.textContent = 'message masqué';
    } else {
      texte.textContent = `« ${m.content} »`;
    }
    const effet = document.createElement('span');
    effet.className = 'effet';
    const source = m.values_source === 'ia' ? 'observation' : 'prévision';
    const carte = m.values ? ` · ${source} : ${m.values.emotion}, ${EFFETS[m.values.emotion]}` : '';
    effet.textContent = `${carte} · ${PASTILLES[m.state] ?? '·'} ${ETATS[m.state] ?? m.state ?? ''}`;
    ligne.replaceChildren(forme, `${m.node} · `, texte, effet);
  }

  let affiche = null; // le message montré dans la ligne de journal

  /** Appelé par app.js pour chaque événement du flux SSE. */
  async function suivre(type, data) {
    if (!data?.id) return;
    if (type === 'message_state' && data.id === mien) {
      dire(`${PASTILLES[data.state] ?? '·'} Votre message : ${ETATS[data.state] ?? data.state}`, 'ok');
    }
    if (type === 'message_state' && data.block_index != null) {
      // L'événement porte l'état et les valeurs (A1) ; le texte et le nœud viennent de /api/messages/:id.
      const m = await o.lireMessage?.(data.id);
      affiche = { ...m, ...data };
      montrer(affiche);
    } else if (type === 'values_ready' && affiche?.id === data.id) {
      affiche = { ...affiche, values: data.values, values_source: 'ia' }; // la prévision devient observation
      montrer(affiche);
    }
  }

  return { suivre, inscrire, preparer };
}
