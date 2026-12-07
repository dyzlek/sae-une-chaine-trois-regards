// Lance et relance les trois processus de noeud-c (dossier §2, backlog N1) :
// le nœud, le worker IA et le serveur de l'application. Sans dépendance (D-036).
//
//   npm start                                   les trois, avec .env
//   npm start -- --env .env.noeud-a             un autre fichier de configuration
//   npm start -- --seulement noeud,app          une partie des processus
//
// Chaque ligne affichée est préfixée par l'heure et le nom du processus.
// Ctrl+C arrête les trois proprement (pas de relance pendant l'arrêt).

import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { apresArret } from './relance.js';
import { CODE_CONFIG_INVALIDE } from './codes-sortie.js';

const RACINE = fileURLToPath(new URL('../', import.meta.url));

export const PROCESSUS = {
  noeud: 'node/index.js',
  worker: 'worker/index.js',
  app: 'app/server.js',
};

export function lireArguments(argv) {
  const options = { env: '.env', seulement: Object.keys(PROCESSUS) };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--env') options.env = argv[++i];
    else if (a === '--seulement') options.seulement = (argv[++i] || '').split(',').map((s) => s.trim()).filter(Boolean);
    else throw new Error(`Argument inconnu : ${a}`);
  }
  if (!options.env) throw new Error('--env attend un chemin de fichier');
  const inconnus = options.seulement.filter((n) => !Object.hasOwn(PROCESSUS, n));
  if (inconnus.length || options.seulement.length === 0) {
    throw new Error(`--seulement attend une liste parmi ${Object.keys(PROCESSUS).join(', ')}`);
  }
  return options;
}

function heure() {
  return new Date().toTimeString().slice(0, 8);
}

function journal(nom, ligne, flux = process.stdout) {
  flux.write(`${heure()} [${nom.padEnd(6)}] ${ligne}\n`);
}

function principal() {
  let options;
  try {
    options = lireArguments(process.argv.slice(2));
  } catch (e) {
    console.error(e.message);
    process.exit(2);
  }

  const fichierEnv = resolve(RACINE, options.env);
  const argsEnv = existsSync(fichierEnv) ? [`--env-file=${fichierEnv}`] : [];
  if (!argsEnv.length) journal('lanceur', `${options.env} absent : valeurs par défaut (copier .env.example en .env)`);

  let arretDemande = false;
  const etats = new Map(); // nom → { enfant, demarre, echecsRapides, minuterie }

  function demarrer(nom) {
    const etat = etats.get(nom) ?? { echecsRapides: 0 };
    etats.set(nom, etat);
    const enfant = spawn(process.execPath, [...argsEnv, resolve(RACINE, PROCESSUS[nom])], {
      cwd: RACINE,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: process.env,
    });
    etat.enfant = enfant;
    etat.demarre = Date.now();
    etat.minuterie = null;
    journal('lanceur', `${nom} démarré (pid ${enfant.pid})`);

    createInterface({ input: enfant.stdout }).on('line', (l) => journal(nom, l));
    createInterface({ input: enfant.stderr }).on('line', (l) => journal(nom, l, process.stderr));

    enfant.on('error', (e) => journal('lanceur', `${nom} : ${e.message}`, process.stderr));
    enfant.on('exit', (code, signal) => {
      etat.enfant = null;
      const duree = Date.now() - etat.demarre;
      const decision = apresArret({ code, dureeMs: duree, echecsRapides: etat.echecsRapides, arretDemande });
      etat.echecsRapides = decision.echecsRapides;
      const cause = signal ? `signal ${signal}` : `code ${code}`;
      if (arretDemande) {
        journal('lanceur', `${nom} arrêté (${cause})`);
        verifierFin();
      } else if (code === CODE_CONFIG_INVALIDE) {
        journal('lanceur', `${nom} arrêté : configuration invalide, pas de relance (corriger ${options.env})`, process.stderr);
        verifierFin();
      } else {
        journal('lanceur', `${nom} arrêté (${cause}) après ${Math.round(duree / 1000)} s, relance dans ${decision.delai / 1000} s`, process.stderr);
        etat.minuterie = setTimeout(() => demarrer(nom), decision.delai);
      }
    });
  }

  function verifierFin() {
    const vivants = [...etats.values()].some((e) => e.enfant || e.minuterie);
    if (!vivants) {
      journal('lanceur', 'plus aucun processus, fin');
      process.exit(arretDemande ? 0 : 1);
    }
  }

  function arreter(signal) {
    if (arretDemande) return;
    arretDemande = true;
    journal('lanceur', `${signal} reçu, arrêt des processus`);
    for (const etat of etats.values()) {
      if (etat.minuterie) clearTimeout(etat.minuterie);
      etat.minuterie = null;
      // Sous Windows, kill() termine le processus tout de suite ; ailleurs SIGTERM le laisse finir.
      etat.enfant?.kill('SIGTERM');
    }
    setTimeout(() => {
      for (const etat of etats.values()) etat.enfant?.kill('SIGKILL');
      process.exit(0);
    }, 5_000).unref();
    verifierFin();
  }
  process.on('SIGINT', () => arreter('SIGINT'));
  process.on('SIGTERM', () => arreter('SIGTERM'));

  for (const nom of options.seulement) demarrer(nom);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) principal();
