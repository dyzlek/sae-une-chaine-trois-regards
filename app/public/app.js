// P1 · Page minimale : lit l'état et la chaîne par le serveur de l'application, puis suit le flux SSE.
// P2 · La console d'écriture est dans ecrire.js.
// Le texte des messages est toujours inséré par textContent (jamais innerHTML) : un message ne peut pas
// injecter de HTML dans la page.

import { initConsole } from './ecrire.js';

const FORMES = { 'noeud-a': '▲', 'noeud-b': '■', 'noeud-c': '◆' }; // double encodage forme + couleur (bible §3.2)
const ETATS = { en_attente: 'en attente', dans_un_bloc: 'dans un bloc', confirme: 'confirmé', remis_en_attente: 'remis en attente' };
// P4 · Pastille d'état (bible DA, tableau des repères) : la forme dit l'état sans compter sur la couleur.
const PASTILLES = { en_attente: '○', dans_un_bloc: '◐', confirme: '●', remis_en_attente: '↺' };
const MAX_JOURNAL = 50;

const $ = (id) => document.getElementById(id);

function element(tag, { classe, texte, attrs } = {}) {
  const e = document.createElement(tag);
  if (classe) e.className = classe;
  if (texte !== undefined) e.textContent = texte;
  for (const [k, v] of Object.entries(attrs ?? {})) e.setAttribute(k, v);
  return e;
}

function ligneMessage(m) {
  const li = element('li', { attrs: { 'data-node': m.node, 'data-state': m.state ?? '' } });
  li.append(element('p', { classe: 'contenu', texte: m.content }));
  const meta = element('p', { classe: 'meta donnee' });
  meta.append(element('span', { classe: 'forme', texte: `${FORMES[m.node] ?? '·'} `, attrs: { 'aria-hidden': 'true' } }));
  const ou = m.block_index != null ? `bloc ${m.block_index}` : 'file';
  const rang = m.n != null ? `n° ${m.n} · ` : '';
  meta.append(`${rang}${m.node} · ${ou} · `);
  // Confirmé : 3 blocs au-dessus, ou 60 s sans changement et même tête chez les pairs (spec 5.3, décidé par le nœud).
  const infobulle = m.state === 'confirme' ? { title: 'définitif : 3 blocs au-dessus, ou 60 s stables avec la même tête chez les pairs' } : {};
  const etat = element('span', { classe: 'etat-message', attrs: infobulle });
  etat.append(element('span', { classe: 'pastille', texte: PASTILLES[m.state] ?? '·', attrs: { 'aria-hidden': 'true' } }), ` ${ETATS[m.state] ?? m.state ?? ''}`);
  meta.append(etat);
  li.append(meta);
  return li;
}

async function lireJSON(url) {
  const r = await fetch(url, { headers: { Accept: 'application/json' } });
  if (!r.ok) throw new Error(`${url} : ${r.status}`);
  return r.json();
}

async function rafraichirEtat() {
  const e = await lireJSON('/api/etat');
  $('noeud').textContent = e.node;
  $('chaine').textContent = e.chaine;
  $('hauteur').textContent = e.height < 0 ? 'base vide' : String(e.height);
  $('tete').textContent = e.tip_hash ? `${e.tip_hash.slice(0, 12)}…` : '—';
  $('file').textContent = String(e.queue_size);
  $('syncing').textContent = e.syncing ? 'en cours' : 'non';
  return e;
}

async function rafraichirMessages() {
  const c = await lireJSON('/api/chaine');
  $('total').textContent = c.total ? `(${c.total})` : '';
  $('vide').hidden = c.total + c.file.length > 0;
  $('messages').replaceChildren(...c.messages.slice().reverse().map(ligneMessage)); // le plus récent en haut
  $('titre-file').hidden = c.file.length === 0;
  $('liste-file').replaceChildren(...c.file.map(ligneMessage));
}

// Le journal parle comme un humain : une phrase par événement, au lieu du JSON brut.
const ETATS_LISIBLES = { en_attente: 'en attente', dans_un_bloc: 'dans un bloc', confirme: 'confirmé', remis_en_attente: 'remis en attente' };
function phraseEvenement(type, data) {
  const court = data?.id ? `${data.id.slice(0, 8)}…` : '';
  if (type === 'message_state') {
    const bloc = data.block_index != null ? ` (bloc ${data.block_index})` : '';
    return ['Message', `${court} ${ETATS_LISIBLES[data.state] ?? data.state}${bloc}`];
  }
  if (type === 'values_ready') return ["Lu par l'IA", `${court} ${data.values?.emotion ?? ''}`];
  if (type === 'chain_reorganized') return ['Chaîne réorganisée', `depuis le bloc ${data.depuis ?? '?'}`];
  return [type, ''];
}

function noterEvenement(type, data) {
  const li = element('li');
  const [titre, detail] = phraseEvenement(type, data);
  const heure = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  li.append(element('span', { texte: heure, classe: 'heure' }), ' ', element('b', { texte: titre }), ` ${detail}`);
  const j = $('journal');
  j.prepend(li);
  while (j.children.length > MAX_JOURNAL) j.lastChild.remove();
}

// Plusieurs événements arrivent souvent ensemble (un bloc = un événement par message) : un seul rafraîchissement.
let attente = null;
function planifierRafraichissement() {
  clearTimeout(attente);
  attente = setTimeout(() => {
    Promise.all([rafraichirEtat(), rafraichirMessages()]).catch((e) => console.error(e));
  }, 150);
}

// P2 · console d'écriture ; elle lit le texte d'un message entré dans un bloc pour la ligne de journal.
const ecran = initConsole({
  lireMessage: (id) => lireJSON(`/api/messages/${encodeURIComponent(id)}`).catch(() => null),
});

async function demarrer() {
  const etat = await rafraichirEtat();
  await rafraichirMessages();
  // On part du dernier événement déjà reflété par la chaîne lue ; ensuite le navigateur gère Last-Event-ID seul.
  const flux = new EventSource(`/api/evenements?depuis=${etat.dernier_evenement}`);
  flux.onopen = () => { $('flux').textContent = 'en direct'; $('flux').classList.remove('alerte'); };
  flux.onerror = () => { $('flux').textContent = 'coupé, reconnexion…'; $('flux').classList.add('alerte'); };
  for (const type of ['message_state', 'values_ready', 'chain_reorganized']) {
    flux.addEventListener(type, (ev) => {
      const data = JSON.parse(ev.data);
      noterEvenement(type, data);
      ecran.suivre(type, data).catch((e) => console.error(e));
      planifierRafraichissement();
    });
  }
}

demarrer().catch((e) => {
  $('flux').textContent = 'serveur injoignable';
  $('flux').classList.add('alerte');
  console.error(e);
});
