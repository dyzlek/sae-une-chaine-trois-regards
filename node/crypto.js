// N2 · Empreintes, signatures et bloc zéro (spec commune v1.1, sections 2 et 10.1).
//
// Module pur : aucun accès au disque, au réseau ni à l'heure du système. Les clés et l'heure
// arrivent en paramètres. Les mêmes fonctions servent aux tests (lundi), aux routes (N5)
// et à la vérification de notre propre bloc avant envoi (N6, spec 4.2).
//
// Le calcul reprend celui de tests/vectors/generer.mjs, qui retrouve les valeurs de la spec.

import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';

// ---------- Constantes de la spec ----------

/** Ordre des nœuds : créneaux (4.2) et empreinte des clés (2.3.1). */
export const ORDRE_NOEUDS = Object.freeze(['noeud-a', 'noeud-b', 'noeud-c']);

/** 64 zéros : `previous_hash` du bloc zéro d'essai (2.3). */
export const ZERO64 = '0'.repeat(64);

/** Horodatage du bloc zéro de la chaîne d'essai : 01/12/2026, 00:00 UTC (2.3). */
export const TIMESTAMP_ESSAI = 1796083200000;

/** Heure d'ouverture n° 1 de la chaîne réelle : 10/12/2026, 08:00 UTC (2.3.1). */
export const OUVERTURE_REELLE = 1796889600000;

// Préfixes DER pour passer d'une graine ou d'une clé brute de 32 octets à une clé Node (10.1).
const PREFIXE_PKCS8 = Buffer.from('302e020100300506032b657004220420', 'hex');
const PREFIXE_SPKI = Buffer.from('302a300506032b6570032100', 'hex');

// ---------- Empreintes (2.1, 2.2) ----------

/** SHA-256 hex (minuscules) d'un texte encodé en UTF-8. */
export function sha256(texte) {
  return createHash('sha256').update(texte, 'utf8').digest('hex');
}

/** `id` d'un message : SHA-256 de `v1|message|{node}|{timestamp}|{sha256(content)}` (2.1). */
export function idMessage({ node, timestamp, content }) {
  return sha256(`v1|message|${node}|${timestamp}|${sha256(content)}`);
}

/** `messages_hash` d'un bloc : SHA-256 des `id` reliés par `,`, dans l'ordre du bloc (2.2). */
export function messagesHash(messages) {
  return sha256(messages.map((m) => m.id).join(','));
}

/**
 * `hash` d'un bloc : SHA-256 de `v1|block|{index}|{timestamp}|{previous_hash}|{producer}|{messages_hash}` (2.2).
 * Utilise le champ `messages_hash` tel qu'il est dans le bloc : le comparer à `messagesHash(bloc.messages)`
 * est une règle de validité à part (3.2.7), pas un calcul d'empreinte.
 */
export function hashBloc({ index, timestamp, previous_hash, producer, messages_hash }) {
  return sha256(`v1|block|${index}|${timestamp}|${previous_hash}|${producer}|${messages_hash}`);
}

// ---------- Signatures Ed25519 (2.1, 10.1) ----------

const BASE64_SIGNATURE = /^[A-Za-z0-9+/]{86}==$/; // 64 octets = exactement 88 caractères
const BASE64_CLE = /^[A-Za-z0-9+/]{43}=$/; // 32 octets = 44 caractères
const HEX_GRAINE = /^[0-9a-f]{64}$/i;

function clePrivee(graineHex) {
  if (typeof graineHex !== 'string' || !HEX_GRAINE.test(graineHex)) {
    throw new TypeError('graine privée : 64 caractères hexadécimaux attendus');
  }
  return createPrivateKey({
    key: Buffer.concat([PREFIXE_PKCS8, Buffer.from(graineHex, 'hex')]),
    format: 'der',
    type: 'pkcs8',
  });
}

/**
 * Base64 de la bonne longueur (spec 6.2 : 88 caractères pour une signature), sinon `null`.
 * Pas de contrôle plus strict que la spec (bits de bourrage du dernier caractère) : Python et PHP
 * acceptent ces signatures, et un nœud plus sévère que les autres séparerait la chaîne.
 */
function decoderBase64(texte, motif) {
  if (typeof texte !== 'string' || !motif.test(texte)) return null;
  return Buffer.from(texte, 'base64');
}

/** Signe un texte ASCII (`id` ou `hash`) avec une graine privée hex ; renvoie la signature en Base64 (88 car.). */
export function signer(graineHex, texteAscii) {
  return sign(null, Buffer.from(texteAscii, 'utf8'), clePrivee(graineHex)).toString('base64');
}

/**
 * Vérifie une signature Ed25519. Ne lève jamais d'erreur : toute entrée mal formée
 * (clé ou signature qui n'est pas du Base64 de la bonne longueur, types faux) renvoie `false`.
 */
export function verifier(clePubliqueB64, texteAscii, signatureB64) {
  try {
    if (typeof texteAscii !== 'string') return false;
    const cle = decoderBase64(clePubliqueB64, BASE64_CLE);
    const sig = decoderBase64(signatureB64, BASE64_SIGNATURE);
    if (!cle || !sig) return false;
    const clePublique = createPublicKey({ key: Buffer.concat([PREFIXE_SPKI, cle]), format: 'der', type: 'spki' });
    return verify(null, Buffer.from(texteAscii, 'utf8'), clePublique, sig);
  } catch {
    return false;
  }
}

/** Clé publique Base64 (44 car.) d'une graine privée hex : pour vérifier `.env` au démarrage (O3). */
export function clePubliqueDepuisGraine(graineHex) {
  return createPublicKey(clePrivee(graineHex))
    .export({ format: 'der', type: 'spki' })
    .subarray(PREFIXE_SPKI.length)
    .toString('base64');
}

// ---------- Bloc zéro (2.3, 2.3.1) ----------

/**
 * Empreinte des clés : SHA-256 de `v1|keys|noeud-a|{clé A}|noeud-b|{clé B}|noeud-c|{clé C}` (2.3.1).
 * @param {Record<string, string>} cles clés publiques Base64 par nœud
 */
export function empreinteCles(cles) {
  for (const n of ORDRE_NOEUDS) {
    if (typeof cles?.[n] !== 'string') throw new TypeError(`clé publique de ${n} manquante`);
  }
  return sha256(`v1|keys|${ORDRE_NOEUDS.map((n) => `${n}|${cles[n]}`).join('|')}`);
}

/**
 * Le bloc zéro d'une chaîne (2.3, 2.3.1). Écrit en dur, jamais reçu du réseau.
 * @param {'essai' | 'reelle'} chaine le réglage du nœud
 * @param {Record<string, string>} [cles] clés publiques réelles (Base64), obligatoires pour `reelle`
 * @param {number} [ouverture] heure d'ouverture de la chaîne réelle (ms), n° 1 par défaut
 */
export function blocZero(chaine, cles, ouverture = OUVERTURE_REELLE) {
  let timestamp;
  let previous_hash;
  if (chaine === 'essai') {
    timestamp = TIMESTAMP_ESSAI;
    previous_hash = ZERO64;
  } else if (chaine === 'reelle') {
    timestamp = ouverture;
    previous_hash = empreinteCles(cles);
  } else {
    throw new TypeError(`chaîne inconnue : ${chaine} (essai ou reelle)`);
  }
  const bloc = {
    version: 1,
    index: 0,
    timestamp,
    previous_hash,
    producer: 'genesis',
    messages: [],
    messages_hash: messagesHash([]),
  };
  return { ...bloc, hash: hashBloc(bloc), signature: '' };
}
