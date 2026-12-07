// P1 · Page minimale : lit l'état et la chaîne par le serveur de l'application, puis suit le flux SSE.
// Le texte des messages est toujours inséré par textContent (jamais innerHTML) : un message ne peut pas
// injecter de HTML dans la page.

const FORMES = { 'noeud-a': '▲', 'noeud-b': '■', 'noeud-c': '◆' }; // double encodage forme + couleur (bible §3.2)
const ETATS = { en_attente: 'en attente', dans_un_bloc: 'dans un bloc', confirme: 'confirmé', remis_en_attente: 'remis en attente' };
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
  const li = element('li', { attrs: { 'data-node': m.node } });
  li.append(element('p', { classe: 'contenu', texte: m.content }));
  const meta = element('p', { classe: 'meta donnee' });
  meta.append(element('span', { classe: 'forme', texte: `${FORMES[m.node] ?? '·'} `, attrs: { 'aria-hidden': 'true' } }));
  const ou = m.block_index != null ? `bloc ${m.block_index}` : 'file';
  const rang = m.n != null ? `n° ${m.n} · ` : '';
  meta.append(`${rang}${m.node} · ${ou} · ${ETATS[m.state] ?? m.state ?? ''}`);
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

function noterEvenement(type, data) {
  const li = element('li');
  li.append(element('b', { texte: type }), ` ${JSON.stringify(data)}`);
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

async function demarrer() {
  const etat = await rafraichirEtat();
  await rafraichirMessages();
  // On part du dernier événement déjà reflété par la chaîne lue ; ensuite le navigateur gère Last-Event-ID seul.
  const flux = new EventSource(`/api/evenements?depuis=${etat.dernier_evenement}`);
  flux.onopen = () => { $('flux').textContent = 'en direct'; $('flux').classList.remove('alerte'); };
  flux.onerror = () => { $('flux').textContent = 'coupé, reconnexion…'; $('flux').classList.add('alerte'); };
  for (const type of ['message_state', 'values_ready', 'chain_reorganized']) {
    flux.addEventListener(type, (ev) => {
      noterEvenement(type, JSON.parse(ev.data));
      planifierRafraichissement();
    });
  }
}

demarrer().catch((e) => {
  $('flux').textContent = 'serveur injoignable';
  $('flux').classList.add('alerte');
  console.error(e);
});
