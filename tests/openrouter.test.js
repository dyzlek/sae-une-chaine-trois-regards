// A2b · Appel OpenRouter réel, testé avec un faux `fetch` (aucun appel réseau, aucun quota consommé).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { chargerChaine } from '../node/chaines-test.js';
import { ouvrirStockage } from '../node/stockage.js';
import { ErreurIA } from '../worker/erreur-ia.js';
import { corpsDeRequete, creerAppelOpenRouter, erreurDeReponse, verifierCle } from '../worker/openrouter.js';
import { MESSAGE_SYSTEME, TEMPERATURE, VERSION_PROMPT } from '../worker/prompt.js';
import { creerWorker } from '../worker/worker.js';

const CLE = 'sk-or-v1-cle-de-test-jamais-reelle';
const LOT = [
  { n: 1, texte: 'Il pleut sur Béziers ce matin.' },
  { n: 2, texte: "J'AI EU MON PERMIS !!! Je suis tellement heureux 🎉" },
];
const BON = {
  energie: 0.2,
  chaleur: 0.3,
  densite: 0.3,
  emotion: 'calme',
  masquer: false,
};
const contenuValide = (taille) =>
  JSON.stringify({
    resultats: Array.from({ length: taille }, (_, i) => ({ n: i + 1, ...BON })),
  });

/** Réponse HTTP minimale, comme `fetch` la rend. */
function reponse(statut, corps, entetes = {}) {
  return new Response(typeof corps === 'string' ? corps : JSON.stringify(corps), { status: statut, headers: entetes });
}
const completion = (contenu, modele = 'baidu/ernie-5.5-flash-preview:free', extra = {}) => ({
  id: 'gen-1',
  model: modele,
  choices: [
    {
      index: 0,
      finish_reason: 'stop',
      message: { role: 'assistant', content: contenu },
      ...extra,
    },
  ],
});

/** Un faux fetch qui note ses appels et rend `reponses` dans l'ordre (la dernière se répète). */
function fauxFetch(...reponses) {
  const appels = [];
  const f = async (url, init) => {
    appels.push({ url, init, corps: init.body ? JSON.parse(init.body) : null });
    const r = reponses[Math.min(appels.length, reponses.length) - 1];
    return typeof r === 'function' ? r(url, init) : r.clone();
  };
  f.appels = appels;
  return f;
}

async function codeDe(promesse) {
  try {
    await promesse;
  } catch (e) {
    assert.ok(e instanceof ErreurIA, `ErreurIA attendue, reçu ${e}`);
    return e;
  }
  assert.fail('une erreur était attendue');
}

// ---------- Le prompt ----------

test('prompt p2 : identique, caractère pour caractère, au bloc « Message système » de la charte §3', () => {
  const charte = readFileSync(new URL('../docs/04-charte-editoriale.md', import.meta.url), 'utf8').replace(
    /\r\n/g,
    '\n',
  );
  const debut = charte.indexOf('**Message système :**');
  assert.ok(debut > 0, 'section introuvable dans la charte');
  const bloc = charte.slice(debut).match(/```\n([\s\S]*?)\n```/);
  assert.equal(MESSAGE_SYSTEME, bloc[1]);
  assert.equal(VERSION_PROMPT, 'p2');
  assert.equal(TEMPERATURE, 0.2);
});

test('requête : modèle demandé, température 0,2, data_collection deny, raisonnement court, lot en JSON sans id', () => {
  const c = corpsDeRequete(LOT, {
    modele: 'baidu/ernie-5.5-flash-preview:free',
  });
  assert.equal(c.model, 'baidu/ernie-5.5-flash-preview:free');
  assert.equal(c.temperature, 0.2);
  assert.deepEqual(c.provider, { data_collection: 'deny' });
  assert.deepEqual(c.reasoning, { effort: 'low', exclude: true }, 'raisonnement court, non renvoyé (D-047)');
  assert.deepEqual(
    c.messages.map((m) => m.role),
    ['system', 'user'],
  );
  assert.equal(c.messages[0].content, MESSAGE_SYSTEME);
  assert.deepEqual(JSON.parse(c.messages[1].content), LOT);

  const r = corpsDeRequete(LOT, { modele: 'x', rappel: true });
  assert.ok(r.messages[0].content.startsWith(MESSAGE_SYSTEME), 'le prompt p2 reste en tête');
  assert.match(r.messages[0].content, /Rappel : .*exactement 2 résultat\(s\)/);
});

// ---------- Réponses ----------

test('200 : texte de la réponse et modèle qui a RÉELLEMENT répondu (openrouter/free)', async () => {
  const f = fauxFetch(reponse(200, completion(contenuValide(2), 'recursive/flint-v1.0:free')));
  const appeler = creerAppelOpenRouter({ cleApi: CLE, fetcher: f });
  const r = await appeler(LOT, { modele: 'openrouter/free', delai: 1000 });
  assert.deepEqual(r, {
    texte: contenuValide(2),
    modele: 'recursive/flint-v1.0:free',
  });
  assert.equal(f.appels[0].url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(f.appels[0].init.headers.Authorization, `Bearer ${CLE}`);
  assert.equal(f.appels[0].corps.model, 'openrouter/free');
});

test('200 sans JSON exploitable : rendu tel quel, le worker le range en invalid_format', async () => {
  const f = fauxFetch(reponse(200, completion('Bien sûr ! Voici mon analyse.')));
  const r = await creerAppelOpenRouter({ cleApi: CLE, fetcher: f })(LOT, {
    modele: 'm',
  });
  assert.equal(r.texte, 'Bien sûr ! Voici mon analyse.');
  const vide = fauxFetch(reponse(200, completion(null)));
  assert.equal(
    (
      await creerAppelOpenRouter({ cleApi: CLE, fetcher: vide })(LOT, {
        modele: 'm',
      })
    ).texte,
    '',
  );
});

test('erreurs HTTP rangées dans les codes du worker (A3), sans jamais la clé dans le message', async () => {
  const cas = [
    [
      429,
      {
        error: {
          code: 429,
          message:
            'Rate limit exceeded: free-models-per-day. Add 10 credits to unlock 1000 free model requests per day',
        },
      },
      {},
      'QUOTA',
    ],
    [429, { error: { code: 429, message: 'Provider returned error' } }, { 'Retry-After': '7' }, 'HTTP_429'],
    [402, { error: { code: 402, message: 'Insufficient credits' } }, {}, 'QUOTA'],
    [
      403,
      {
        error: {
          code: 403,
          message: 'Your chosen model requires moderation and your input was flagged',
        },
      },
      {},
      'REFUSED',
    ],
    [408, { error: { code: 408, message: 'Request timed out' } }, {}, 'TIMEOUT'],
    [401, { error: { code: 401, message: 'No auth credentials found' } }, {}, 'RESEAU'],
    [400, { error: { code: 400, message: 'bad request' } }, {}, 'RESEAU'],
    [502, { error: { code: 502, message: 'Provider down' } }, {}, 'RESEAU'],
    [503, '<html>Service Unavailable</html>', {}, 'RESEAU'],
  ];
  for (const [statut, corps, entetes, code] of cas) {
    const f = fauxFetch(reponse(statut, corps, entetes));
    const e = await codeDe(creerAppelOpenRouter({ cleApi: CLE, fetcher: f })(LOT, { modele: 'm' }));
    assert.equal(e.code, code, `HTTP ${statut}`);
    assert.ok(!e.message.includes(CLE), 'la clé ne sort jamais');
    if (code === 'HTTP_429') assert.equal(e.retryAfter, 7);
  }
});

test('429 sans Retry-After : X-RateLimit-Reset (heure en ms) donne la pause ; rien → le worker attend 60 s', () => {
  const maintenant = 1_000_000;
  const avecReset = erreurDeReponse(
    429,
    { error: { message: 'Rate limit exceeded: limit_rpm/x' } },
    new Headers({ 'X-RateLimit-Reset': String(maintenant + 12_300) }),
    maintenant,
  );
  assert.equal(avecReset.code, 'HTTP_429');
  assert.equal(avecReset.retryAfter, 13);
  assert.equal(erreurDeReponse(429, null, new Headers(), maintenant).retryAfter, undefined);
});

test('200 avec un objet error, ou un choix en erreur : RESEAU ; content_filter ou refusal : REFUSED', async () => {
  const erreur200 = fauxFetch(reponse(200, { error: { code: 502, message: 'Provider returned error' } }));
  assert.equal(
    (
      await codeDe(
        creerAppelOpenRouter({ cleApi: CLE, fetcher: erreur200 })(LOT, {
          modele: 'm',
        }),
      )
    ).code,
    'RESEAU',
  );
  const choixEnErreur = fauxFetch(
    reponse(
      200,
      completion('', 'm', {
        finish_reason: 'error',
        error: { code: 502, message: 'coupé' },
      }),
    ),
  );
  assert.equal(
    (
      await codeDe(
        creerAppelOpenRouter({ cleApi: CLE, fetcher: choixEnErreur })(LOT, {
          modele: 'm',
        }),
      )
    ).code,
    'RESEAU',
  );
  const filtre = fauxFetch(reponse(200, completion('', 'm', { finish_reason: 'content_filter' })));
  assert.equal(
    (
      await codeDe(
        creerAppelOpenRouter({ cleApi: CLE, fetcher: filtre })(LOT, {
          modele: 'm',
        }),
      )
    ).code,
    'REFUSED',
  );
  const refus = fauxFetch(
    reponse(200, {
      model: 'm',
      choices: [
        {
          finish_reason: 'stop',
          message: { content: null, refusal: 'Je ne peux pas.' },
        },
      ],
    }),
  );
  assert.equal(
    (
      await codeDe(
        creerAppelOpenRouter({ cleApi: CLE, fetcher: refus })(LOT, {
          modele: 'm',
        }),
      )
    ).code,
    'REFUSED',
  );
  const sansChoix = fauxFetch(reponse(200, { model: 'm', choices: [] }));
  assert.equal(
    (
      await codeDe(
        creerAppelOpenRouter({ cleApi: CLE, fetcher: sansChoix })(LOT, {
          modele: 'm',
        }),
      )
    ).code,
    'RESEAU',
  );
});

test('réseau coupé → RESEAU ; pas de réponse dans le délai → TIMEOUT, et la requête est vraiment coupée', async () => {
  const coupe = async () => {
    throw new TypeError('fetch failed', { cause: { code: 'ENOTFOUND' } });
  };
  const e = await codeDe(creerAppelOpenRouter({ cleApi: CLE, fetcher: coupe })(LOT, { modele: 'm' }));
  assert.equal(e.code, 'RESEAU');
  assert.match(e.message, /ENOTFOUND/);

  let annulee = false;
  const lent = (url, init) =>
    new Promise((_, rejeter) => {
      init.signal.addEventListener('abort', () => {
        annulee = true;
        rejeter(init.signal.reason);
      });
    });
  const t = await codeDe(
    creerAppelOpenRouter({ cleApi: CLE, fetcher: lent })(LOT, {
      modele: 'm',
      delai: 30,
    }),
  );
  assert.equal(t.code, 'TIMEOUT');
  assert.ok(annulee, 'le signal coupe la requête au lieu de la laisser tourner');
});

test('sans clé : refus immédiat', () => {
  assert.throws(() => creerAppelOpenRouter({ cleApi: '' }), /OPENROUTER_API_KEY manque/);
});

test('verifierCle : GET /key, sans consommer de requête ni renvoyer le libellé de la clé', async () => {
  const f = fauxFetch(
    reponse(200, {
      data: {
        label: 'sk-or-v1-abc...xyz',
        usage: 0,
        limit: null,
        is_free_tier: true,
      },
    }),
  );
  const v = await verifierCle({ cleApi: CLE, fetcher: f });
  assert.deepEqual(v, { ok: true, gratuit: true, limite: null, utilise: 0 });
  assert.equal(f.appels[0].url, 'https://openrouter.ai/api/v1/key');
  assert.ok(!JSON.stringify(v).includes('sk-or'));
  assert.deepEqual(
    await verifierCle({
      cleApi: CLE,
      fetcher: fauxFetch(reponse(401, { error: { code: 401 } })),
    }),
    { ok: false, raison: 'clé refusée (401)' },
  );
});

// ---------- Avec le worker ----------

const HEURE = 1796889700000;

function monter(fetcher) {
  const temps = { t: 0 };
  const chaine = chargerChaine('chaine-12');
  const s = ouvrirStockage(':memory:', { blocZero: chaine[0] });
  for (const b of chaine.slice(1)) s.ajouterBloc(b, 1796889600000);
  const w = creerWorker({
    db: s.db,
    appeler: creerAppelOpenRouter({ cleApi: CLE, fetcher }),
    modeleDemande: 'baidu/ernie-5.5-flash-preview:free',
    modeleSecours: 'openrouter/free',
    reglages: {
      tailleLot: 10,
      attenteLot: 45,
      intervalleMin: 30,
      maxParJour: 50,
    },
    horloge: { maintenant: () => HEURE },
    chrono: () => temps.t,
    attendre: async () => {},
    journal: { info: () => {}, warn: () => {} },
  });
  return { s, w, temps };
}
const lignes = (s) => s.db.prepare('SELECT * FROM ai_results ORDER BY id').all();

test('worker + OpenRouter : un lot de 10, model_used enregistré, values_ready', async () => {
  const f = fauxFetch(reponse(200, completion(contenuValide(10))));
  const { s, w } = monter(f);
  assert.equal(await w.tour(), 'lot_traite');
  const ai = lignes(s);
  assert.equal(ai.length, 10);
  assert.ok(
    ai.every(
      (l) =>
        l.status === 'ok' &&
        l.model_requested === 'baidu/ernie-5.5-flash-preview:free' &&
        l.model_used === 'baidu/ernie-5.5-flash-preview:free',
    ),
  );
  assert.equal(JSON.parse(f.appels[0].corps.messages[1].content).length, 10);
  assert.equal(s.lireEvenements(0, 100).filter((e) => e.type === 'values_ready').length, 10);
});

test('worker + OpenRouter : 502, puis nouvel essai par openrouter/free, qui répond avec un autre modèle', async () => {
  const f = fauxFetch(
    reponse(502, { error: { code: 502, message: 'Provider down' } }),
    reponse(200, completion(contenuValide(10), 'recursive/flint-v1.0:free')),
  );
  const { s, w } = monter(f);
  assert.equal(await w.tour(), 'lot_traite');
  assert.deepEqual(
    f.appels.map((a) => a.corps.model),
    ['baidu/ernie-5.5-flash-preview:free', 'openrouter/free'],
  );
  const ok = lignes(s).filter((l) => l.status === 'ok');
  assert.equal(ok.length, 10);
  assert.ok(
    ok.every(
      (l) => l.model_requested === 'openrouter/free' && l.model_used === 'recursive/flint-v1.0:free' && l.essai === 2,
    ),
  );
  assert.deepEqual(w.compteur(), { jour: '2026-12-10', n: 2 }, 'chaque tentative compte');
});

test('worker + OpenRouter : réponse hors format, puis nouvel essai avec le rappel du format', async () => {
  const f = fauxFetch(reponse(200, completion('Voici mon analyse.')), reponse(200, completion(contenuValide(10))));
  const { s, w } = monter(f);
  assert.equal(await w.tour(), 'lot_traite');
  assert.equal(f.appels.length, 2);
  assert.doesNotMatch(f.appels[0].corps.messages[0].content, /Rappel/);
  assert.match(f.appels[1].corps.messages[0].content, /Rappel : .*exactement 10 résultat/);
  assert.equal(f.appels[1].corps.model, 'baidu/ernie-5.5-flash-preview:free', 'même modèle');
  assert.equal(lignes(s).filter((l) => l.status === 'ok').length, 10);
});

test("worker + OpenRouter : quota du jour (429 free-models-per-day) → plus aucun appel aujourd'hui", async () => {
  const f = fauxFetch(
    reponse(429, {
      error: { code: 429, message: 'Rate limit exceeded: free-models-per-day' },
    }),
  );
  const { s, w, temps } = monter(f);
  assert.equal(await w.tour(), 'quota');
  temps.t = 120_000;
  assert.equal(await w.tour(), 'quota');
  assert.equal(f.appels.length, 1);
  assert.equal(lignes(s).length, 0, "rien d'écrit : valeurs locales");
});
