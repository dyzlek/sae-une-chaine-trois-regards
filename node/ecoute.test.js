// N9 · Écoute avec nouvelles tentatives (node/ecoute.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import http from 'node:http';
import { ecouterAvecReprises } from './ecoute.js';

const muet = { warn: () => {} };

// Un faux serveur : l'adresse « arrive » après `echecs` tentatives (Tailscale qui se connecte).
function fauxServeur(echecs, code = 'EADDRNOTAVAIL') {
  const s = new EventEmitter();
  s.appels = 0;
  s.listen = () => {
    s.appels++;
    setImmediate(() => {
      if (s.appels <= echecs) s.emit('error', Object.assign(new Error(code), { code }));
      else s.emit('listening');
    });
  };
  return s;
}

test('adresse absente deux fois puis présente : écoute à la 3e tentative, 5 s entre deux', async () => {
  const s = fauxServeur(2);
  const pauses = [];
  const avertis = [];
  const r = await ecouterAvecReprises(s, {
    port: 8080,
    hote: '100.64.0.3',
    journal: { warn: (m) => avertis.push(m) },
    attendre: async (ms) => void pauses.push(ms),
  });
  assert.equal(r.tentatives, 3);
  assert.deepEqual(pauses, [5000, 5000]);
  assert.equal(avertis.length, 2);
  assert.match(avertis[0], /Tailscale/);
  assert.equal(s.listenerCount('error'), 0, 'pas d\'écouteur oublié');
  assert.equal(s.listenerCount('listening'), 0);
});

test('une autre erreur (port déjà pris) est renvoyée tout de suite', async () => {
  const s = fauxServeur(1, 'EADDRINUSE');
  await assert.rejects(ecouterAvecReprises(s, { port: 8080, hote: '127.0.0.3', journal: muet, attendre: async () => {} }), {
    code: 'EADDRINUSE',
  });
  assert.equal(s.appels, 1);
});

test('vrai serveur sur une adresse absente du poste (192.0.2.1) : nouvel essai, puis arrêt', async () => {
  const serveur = http.createServer();
  const avertis = [];
  const ecoute = ecouterAvecReprises(serveur, {
    port: 0,
    hote: '192.0.2.1', // TEST-NET-1 : jamais l'adresse d'un poste
    delai: 20,
    journal: { warn: (m) => avertis.push(m) },
  });
  while (avertis.length < 2) await new Promise((r) => setTimeout(r, 10));
  ecoute.arreter();
  await assert.rejects(ecoute, /abandonnée/);
  assert.match(avertis[0], /192\.0\.2\.1.*(EADDRNOTAVAIL|EINVAL)/);
});

test('vrai serveur sur 127.0.0.1 : écoute à la première tentative', async () => {
  const serveur = http.createServer();
  const r = await ecouterAvecReprises(serveur, { port: 0, hote: '127.0.0.1', journal: muet });
  assert.equal(r.tentatives, 1);
  assert.ok(serveur.listening);
  await new Promise((f) => serveur.close(f));
});
