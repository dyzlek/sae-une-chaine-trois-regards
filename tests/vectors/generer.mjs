// Calcul des vecteurs de test du binôme 3 (spec commune v1.1, §10.2).
// Script accepté en S49 par l'équipe enseignante (point ouvert O6, réponse du 27/11/2026).
//
// Usage (Node.js 24, aucune dépendance) :   node tests/vectors/generer.mjs
//
// 1. Retrouve d'abord les valeurs publiées dans la spec (bloc zéro, message et bloc 1 de 2.1/2.2,
//    cas 19, bloc zéro réel d'exemple, clés publiques de test). Si une seule diffère, il s'arrête
//    sans rien écrire.
// 2. Écrit cas-30.json, cas-32.json, cas-36.json, et met cas-20.json et cas-23.json en version 1.1.
//    Le calcul est déterministe (Ed25519) : relancer le script redonne les mêmes fichiers.
//
// Les clés utilisées sont les CLÉS DE TEST PUBLIQUES de la spec (10.1). Ne jamais les utiliser en vrai.

import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ICI = dirname(fileURLToPath(import.meta.url));
const lire = (f) => JSON.parse(readFileSync(join(ICI, f), 'utf8'));
const ecrire = (f, obj) => {
  writeFileSync(join(ICI, f), JSON.stringify(obj, null, 2) + '\n', 'utf8');
  console.log(`  écrit   ${f}`);
};

// ---------- Primitives (spec 2.1, 2.2, 10.1) ----------

const sha256 = (texte) => createHash('sha256').update(Buffer.from(texte, 'utf8')).digest('hex');
const PREFIXE_PKCS8 = Buffer.from('302e020100300506032b657004220420', 'hex');
const PREFIXE_SPKI = Buffer.from('302a300506032b6570032100', 'hex');

const CLES = lire('cles-de-test.json').noeuds;
const clePrivee = (node) =>
  createPrivateKey({ key: Buffer.concat([PREFIXE_PKCS8, Buffer.from(CLES[node].graine_privee_hex, 'hex')]), format: 'der', type: 'pkcs8' });
const clePubliqueB64 = (node) =>
  createPublicKey(clePrivee(node)).export({ format: 'der', type: 'spki' }).subarray(PREFIXE_SPKI.length).toString('base64');
const clePublique = (node) =>
  createPublicKey({ key: Buffer.concat([PREFIXE_SPKI, Buffer.from(CLES[node].cle_publique_base64, 'base64')]), format: 'der', type: 'spki' });

const signer = (node, texteAscii) => sign(null, Buffer.from(texteAscii, 'ascii'), clePrivee(node)).toString('base64');
const signatureOk = (node, texteAscii, sigB64) =>
  verify(null, Buffer.from(texteAscii, 'ascii'), clePublique(node), Buffer.from(sigB64, 'base64'));

function message(node, timestamp, content, signePar = node) {
  const id = sha256(`v1|message|${node}|${timestamp}|${sha256(content)}`);
  return { version: 1, id, node, timestamp, content, signature: signer(signePar, id) };
}

function bloc(index, timestamp, previous_hash, producer, messages, signePar = producer) {
  const messages_hash = sha256(messages.map((m) => m.id).join(','));
  const hash = sha256(`v1|block|${index}|${timestamp}|${previous_hash}|${producer}|${messages_hash}`);
  return { version: 1, index, timestamp, previous_hash, producer, messages, messages_hash, hash, signature: signer(signePar, hash) };
}

const ORDRE = ['noeud-a', 'noeud-b', 'noeud-c'];
const creneau = (ts) => Math.floor(ts / 20000);
const producteurDu = (ts) => ORDRE[creneau(ts) % 3];

// ---------- 1. Retrouver les valeurs de la spec avant d'écrire quoi que ce soit ----------

let echecs = 0;
function controle(nom, obtenu, attendu) {
  const ok = obtenu === attendu;
  if (!ok) echecs++;
  console.log(`  ${ok ? 'ok   ' : 'ÉCHEC'}   ${nom}${ok ? '' : `\n          obtenu  ${obtenu}\n          attendu ${attendu}`}`);
}

console.log('Contrôle des valeurs de la spec v1.1 :');
const ZERO64 = '0'.repeat(64);
const VIDE = sha256('');
const GENESE_HASH = sha256(`v1|block|0|1796083200000|${ZERO64}|genesis|${VIDE}`);
controle('bloc zéro d\'essai (2.3)', GENESE_HASH, '9af1db54d0c85ea360676841bb029ce5371987373ad199f80ba7d3f5ba652b08');

for (const n of ORDRE) controle(`clé publique de test ${n} (10.1)`, clePubliqueB64(n), CLES[n].cle_publique_base64);

const MSG_SPEC = message('noeud-a', 1796889603000, 'Il pleut sur Béziers ce matin.');
controle('empreinte du contenu (2.1)', sha256(MSG_SPEC.content), '6ee194b701f6073d0200e38d314c14d9451c59bd946eeb640a0daea2127afc67');
controle('id du message (2.1)', MSG_SPEC.id, 'b3bca9b7e87d09c8e6754051d2ec82ce06a3107ebf2f401e6e8945283e71192e');
controle('signature du message (2.1)', MSG_SPEC.signature, 'MDaU5p5ra2cUCfZuZeLzwTu/pAZQEmYH/AGL1c9fv0jQM9GdFIShIfxFq6Kx8ZtVU4+zLMM2++mKECqsdrRhDg==');

const BLOC1 = bloc(1, 1796889610000, GENESE_HASH, 'noeud-a', [MSG_SPEC]);
controle('messages_hash du bloc 1 (2.2)', BLOC1.messages_hash, '4960c0f56cd9d1c72f0cd9788cb50d3ddf89623a8bd6fe6fa4d86d2772d85cab');
controle('hash du bloc 1 (2.2)', BLOC1.hash, '7c8f7209446cda42875929688c6e65510decac8e0119d7cdc7ddf2b5ed5bc6be');
controle('signature du bloc 1 (2.2)', BLOC1.signature, 'i8Ahb43JUK56FnatEVe4e4lAEkvmMPOLJzBUhbpvS5YNUk4QlwlJpwweuKtpdC+Mzk/xC4RjE3CYMt4Z+FJsDw==');

controle('id du cas 19 (10.2)', message('noeud-a', 1796889604000, 'Café à Béziers 🎨').id, 'cd52fdfe602e662dd141a704350ccdcf605089af37fc7c48f8768fcd4db7bd1d');
controle('id après « Il » → « ll » (3.1)', sha256(`v1|message|noeud-a|1796889603000|${sha256('ll pleut sur Béziers ce matin.')}`), 'b138a215d7d950cdaf13d96b9efad582f5a0c6c359dca73f97873863017b09cc');

const EMPREINTE_CLES = sha256(`v1|keys|${ORDRE.map((n) => `${n}|${CLES[n].cle_publique_base64}`).join('|')}`);
controle('empreinte des clés de test (2.3.1)', EMPREINTE_CLES, 'ee98b5f5955490f7d16442fd8071cfddfcc8f0561f239b4452c567f5db1ba1f9');
controle('bloc zéro réel d\'exemple (2.3.1)', sha256(`v1|block|0|1796889600000|${EMPREINTE_CLES}|genesis|${VIDE}`), 'ec91e835ee5a01baa0d962afa32d8b2a7270e5baeb1c24912866214adaef0a7f');

const chaines = lire('chaines.json').chaines;
controle('chaines.json : bloc 1 de « genese+bloc1 »', JSON.stringify(chaines['genese+bloc1'][1]), JSON.stringify(BLOC1));

if (echecs > 0) {
  console.error(`\n${echecs} contrôle(s) en échec : rien n'est écrit.`);
  process.exit(1);
}

// ---------- 2. Les cas ----------

const HEURE_SIMULEE = 1796889615000; // spec 10.2
const POST = (chemin, corps) => ({ methode: 'POST', chemin: `/api/v1${chemin}`, corps });
console.log('\nÉcriture des cas :');

// --- Cas 30 : 280 emojis simples (560 unités UTF-16) acceptés, 281 refusés ---
// Quatre emojis d'un seul point de code chacun (hors BMP, sans sélecteur de variante ni U+200D).
const EMOJIS = ['🌋', '🌊', '🔥', '🌱'];
const emojis = (n) => Array.from({ length: n }, (_, i) => EMOJIS[i % EMOJIS.length]).join('');
const c280 = emojis(280);
const c281 = emojis(281);
if ([...c280].length !== 280 || c280.length !== 560 || [...c281].length !== 281) throw new Error('comptage des emojis');
const M30_OK = message('noeud-b', 1796889605000, c280);
const M30_KO = message('noeud-b', 1796889605001, c281);

ecrire('cas-30.json', {
  version_spec: '1.1',
  numero: 30,
  nom: '280 emojis simples acceptés, 281 refusés',
  section: '2.1 (M2), 3.1.2',
  type: 'requete',
  etat_initial: { chaine: 'genese', file_d_attente: [], heure_du_noeud: HEURE_SIMULEE },
  etapes: [
    { requete: POST('/messages', M30_OK), attendu: { statut: 201 } },
    { requete: POST('/messages', M30_KO), attendu: { statut: 422, error: 'MESSAGE_LIMITS' } },
  ],
  mesures: {
    etape_1: { points_de_code: 280, unites_utf16: 560, octets_utf8: 1120 },
    etape_2: { points_de_code: 281, unites_utf16: 562, octets_utf8: 1124 },
  },
  explication:
    "Quatre emojis d'un seul point de code (U+1F30B, U+1F30A, U+1F525, U+1F331) répétés dans cet ordre. Chacun compte 1 (spec 2.1) mais occupe 2 unités en UTF-16 : un nœud JavaScript qui compte avec texte.length trouve 560 et refuse à tort le premier message. Les deux messages sont recalculés et signés par noeud-b : seule la longueur fait échouer le second (règle 3.1.2, avant les règles 4 et 5). Les deux corps restent sous 8 Ko (pas de 413).",
});

// --- Cas 32 : bloc 1 valide, heure du nœud 6 s avant puis 31 s après ---
const AVANT = BLOC1.timestamp - 6000; // bloc à 6 s dans le futur : règle 9a
const APRES = BLOC1.timestamp + 31000; // bloc à 31 s dans le passé : règle 9b
ecrire('cas-32.json', {
  version_spec: '1.1',
  numero: 32,
  nom: 'Bloc 1 valide hors de la fenêtre d\'horloge : 6 s dans le futur, puis 31 s dans le passé',
  section: '3.2.9 (B1)',
  type: 'requete',
  etat_initial: { chaine: 'genese', file_d_attente: [], heure_du_noeud: AVANT },
  etapes: [
    { heure_du_noeud: AVANT, requete: POST('/blocks', BLOC1), attendu: { statut: 422, error: 'BAD_TIMESTAMP' } },
    { heure_du_noeud: APRES, requete: POST('/blocks', BLOC1), attendu: { statut: 422, error: 'BAD_TIMESTAMP' } },
  ],
  explication:
    `Le bloc est celui de la spec 2.2 (timestamp ${BLOC1.timestamp}, hash 7c8f7209…), valide sur la chaîne « genese ». Étape 1 : heure du nœud ${AVANT}, le bloc est 6 s dans le futur (> 5 s, règle 9a). Étape 2 : heure du nœud ${APRES}, le bloc est 31 s dans le passé (> 30 s, règle 9b, seulement par POST /blocks). Le bloc refusé à l'étape 1 n'est pas stocké (3.4) : l'étape 2 part toujours de « genese ». Chaque étape donne sa propre heure du nœud (champ heure_du_noeud de l'étape).`,
  bornes:
    `Contrôle conseillé (hors cas) : sur un nœud neuf, à ${BLOC1.timestamp - 5000} (5 s avant) ou à ${BLOC1.timestamp + 30000} (30 s après), le même bloc donne 201 : « pas plus de 5 s » et « pas plus de 30 s » incluent la borne.`,
});

// --- Cas 36 : nœud en SYNCING qui reçoit un bloc invalide ---
// Bloc 1 de la spec dont la signature est celle du même hash avec la clé de noeud-b : seule la règle 3.2.6 échoue.
const BLOC1_MAUVAISE_SIG = { ...BLOC1, signature: signer('noeud-b', BLOC1.hash) };
ecrire('cas-36.json', {
  version_spec: '1.1',
  numero: 36,
  nom: 'Nœud en SYNCING qui reçoit un bloc invalide',
  section: '6.2 (ordre des refus, M6), 7.1',
  type: 'requete',
  etat_initial: {
    chaine: 'genese',
    file_d_attente: [],
    heure_du_noeud: HEURE_SIMULEE,
    etat_du_noeud: 'SYNCING',
    comment_l_obtenir:
      "Démarrer le nœud en mode test (réglage essai) sans qu'aucun pair ne réponde : il reste en SYNCING pendant ses 10 essais de 3 s (spec 7.2), soit environ 30 à 60 s. Les étapes 1 à 3 se jouent dans ce délai.",
  },
  etapes: [
    { requete: { methode: 'GET', chemin: '/api/v1/status' }, attendu: { statut: 200, syncing: true } },
    { requete: POST('/blocks', BLOC1_MAUVAISE_SIG), attendu: { statut: 503, error: 'SYNCING' } },
    { requete: { methode: 'POST', chemin: '/api/v1/blocks', corps_brut: '{' }, attendu: { statut: 503, error: 'SYNCING' } },
    {
      apres: 'sortie de SYNCING (plus aucun essai en cours), même heure du nœud',
      requete: POST('/blocks', BLOC1_MAUVAISE_SIG),
      attendu: { statut: 422, error: 'BAD_SIGNATURE' },
    },
  ],
  explication:
    "Le bloc est le bloc 1 de la spec 2.2, avec la signature du même hash par la clé de noeud-b : seule la règle 3.2.6 échoue (contrôle de l'étape 4). Pendant le rattrapage, 503 SYNCING passe avant 400 et avant les codes de validité (6.2) : le bloc invalide (étape 2) et le JSON illisible (étape 3, corps_brut = le texte « { » envoyé tel quel) donnent tous deux 503, et GET /status répond toujours (étape 1). Rien n'est stocké.",
});

// --- Cas 23 : régénéré à l'identique, passé en v1.1 ---
const M23 = message('noeud-a', 1796889650000, "Brouillard sur l'Orb, on ne voit plus le pont.");
const B23 = bloc(2, 1796889670000, BLOC1.hash, 'noeud-a', [M23]);
const ancien23 = lire('cas-23.json');
controle('cas 23 : bloc identique à celui du 23/11', JSON.stringify(B23), JSON.stringify(ancien23.etapes[0].requete.corps));
if (echecs > 0) process.exit(1);
if (producteurDu(B23.timestamp) !== 'noeud-a' || creneau(B23.timestamp) !== 89844483) throw new Error('créneau du cas 23');
ecrire('cas-23.json', {
  version_spec: '1.1',
  numero: 23,
  nom: 'Même producteur que le bloc précédent, trois créneaux plus tard',
  section: '3.2.10',
  type: 'requete',
  etat_initial: { chaine: 'genese+bloc1', file_d_attente: [], heure_du_noeud: 1796889672000 },
  etapes: [{ requete: POST('/blocks', B23), attendu: { statut: 422, error: 'SAME_PRODUCER' } }],
  explication:
    "Créneau 89844483, 89844483 mod 3 = 0 : noeud-a est bien le producteur du créneau (règle 4 OK), mais il a aussi produit le bloc 1 (règle 10). Heure du nœud 1796889672000, 2 s après le bloc (spec v1.1, 10.2, I4) : la règle 9 passe (9a et 9b). Les règles 1 à 9 passent : hash, signature, messages et horloge sont justes. Le bloc et ses valeurs sont inchangés depuis la v1.0.",
});

// --- Cas 20 : scénario passé en v1.1 (60 s au plus, M8 validé) ---
const ancien20 = lire('cas-20.json');
ecrire('cas-20.json', {
  ...ancien20,
  version_spec: '1.1',
  attendu: {
    ...ancien20.attendu,
    sortie_de_SYNCING:
      "en 60 s au plus pour chaque nœud (spec v1.1, 7.2 et tableau 10.2, M8) : sortie immédiate dès qu’un pair répond sans être strictement meilleur, environ 60 s si aucun ne répond",
  },
});

console.log('\nTerminé : toutes les valeurs de la spec retrouvées, 5 fichiers écrits.');
