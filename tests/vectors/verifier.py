"""Contrôle indépendant des vecteurs du binôme 3 (spec commune v1.1).

Usage :  python tests/vectors/verifier.py      (Python 3, paquet `cryptography`)

Réécrit les règles 3.1 et 3.2 sans rien reprendre de generer.mjs, puis vérifie que chaque
requête des cas 23, 30, 32 et 36 échoue à la règle attendue, et seulement à celle-là.
"""
import base64
import hashlib
import json
import sys
from pathlib import Path

from cryptography.exceptions import InvalidSignature
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PublicKey

ICI = Path(__file__).parent
lire = lambda f: json.loads((ICI / f).read_text(encoding="utf-8"))
sha = lambda t: hashlib.sha256(t.encode("utf-8")).hexdigest()
ORDRE = ["noeud-a", "noeud-b", "noeud-c"]
PUB = {n: Ed25519PublicKey.from_public_bytes(base64.b64decode(v["cle_publique_base64"]))
       for n, v in lire("cles-de-test.json")["noeuds"].items()}

INTERDITS = set(range(0x00, 0x20)) | set(range(0x7F, 0xA0)) | {0x2028, 0x2029, 0xFEFF} | set(range(0xD800, 0xE000))
ESPACES = {0x20, 0xA0, 0x1680, *range(0x2000, 0x200B), 0x202F, 0x205F, 0x3000}


def sig_ok(node, texte, sig):
    try:
        PUB[node].verify(base64.b64decode(sig), texte.encode("ascii"))
        return True
    except (InvalidSignature, ValueError):
        return False


def valider_message(m, heure=None):
    """Règles 3.1.1 à 3.1.5, plus 3.1.7 si `heure` est donnée (POST /messages)."""
    champs = {"version", "id", "node", "timestamp", "content", "signature"}
    if set(m) != champs or m["version"] != 1 or type(m["timestamp"]) is not int or len(m["id"]) != 64 or len(m["signature"]) != 88:
        return "MESSAGE_FORMAT"
    c = m["content"]  # en Python, len() compte les points de code
    if not 1 <= len(c) <= 280 or any(ord(x) in INTERDITS for x in c) or ord(c[0]) in ESPACES or ord(c[-1]) in ESPACES:
        return "MESSAGE_LIMITS"
    if m["node"] not in PUB:
        return "UNKNOWN_NODE"
    if sha(f"v1|message|{m['node']}|{m['timestamp']}|{sha(c)}") != m["id"]:
        return "BAD_ID"
    if not sig_ok(m["node"], m["id"], m["signature"]):
        return "BAD_SIGNATURE"
    if heure is not None and abs(m["timestamp"] - heure) >= 60000:
        return "BAD_TIMESTAMP"
    return None


def valider_bloc(b, prec, heure, post=True, vus=()):
    """Règles 3.2.1 à 3.2.10, dans l'ordre (9b seulement si post=True)."""
    if set(b) != {"version", "index", "timestamp", "previous_hash", "producer", "messages", "messages_hash", "hash", "signature"} or b["version"] != 1:
        return "BLOCK_FORMAT"
    if b["index"] != prec["index"] + 1 or b["previous_hash"] != prec["hash"]:
        return "BAD_LINK"
    if sha(f"v1|block|{b['index']}|{b['timestamp']}|{b['previous_hash']}|{b['producer']}|{b['messages_hash']}") != b["hash"]:
        return "BAD_HASH"
    if b["producer"] != ORDRE[(b["timestamp"] // 20000) % 3]:
        return "WRONG_PRODUCER"
    if b["timestamp"] // 20000 <= prec["timestamp"] // 20000:
        return "BAD_TIMESTAMP"
    if not sig_ok(b["producer"], b["hash"], b["signature"]):
        return "BAD_SIGNATURE"
    ms = b["messages"]
    cles = [(m["timestamp"], m["id"]) for m in ms]
    if not 1 <= len(ms) <= 50 or any(cles[i] >= cles[i + 1] for i in range(len(cles) - 1)) \
            or sha(",".join(m["id"] for m in ms)) != b["messages_hash"]:
        return "BAD_MESSAGES"
    for m in ms:
        e = valider_message(m)
        if e:
            return e
        if m["id"] in vus:
            return "DUPLICATE"
    if b["timestamp"] - heure > 5000:
        return "BAD_TIMESTAMP"  # 9a
    if post and heure - b["timestamp"] > 30000:
        return "BAD_TIMESTAMP"  # 9b
    if b["producer"] == prec["producer"]:
        return "SAME_PRODUCER"
    return None


echecs = 0


def attendre(nom, obtenu, attendu):
    global echecs
    ok = obtenu == attendu
    echecs += not ok
    print(f"  {'ok   ' if ok else 'ÉCHEC'}   {nom} : {obtenu!r}" + ("" if ok else f" (attendu {attendu!r})"))


chaines = lire("chaines.json")["chaines"]
genese = chaines["genese"][0]
bloc1 = chaines["genese+bloc1"][1]
attendre("bloc zéro recalculé", sha(f"v1|block|0|1796083200000|{'0' * 64}|genesis|{sha('')}"), genese["hash"])
attendre("bloc 1 valide après le bloc zéro (heure 1796889615000)", valider_bloc(bloc1, genese, 1796889615000), None)

print("Cas 23 :")
c = lire("cas-23.json")
b = c["etapes"][0]["requete"]["corps"]
attendre("version_spec", c["version_spec"], "1.1")
attendre("règles 3.2 à l'heure du cas", valider_bloc(b, bloc1, c["etat_initial"]["heure_du_noeud"], vus={bloc1["messages"][0]["id"]}), "SAME_PRODUCER")
attendre("à l'heure simulée par défaut (doit être 9 avant 10)", valider_bloc(b, bloc1, 1796889615000), "BAD_TIMESTAMP")

print("Cas 30 :")
c = lire("cas-30.json")
h = c["etat_initial"]["heure_du_noeud"]
m1, m2 = (e["requete"]["corps"] for e in c["etapes"])
attendre("étape 1 : points de code", len(m1["content"]), 280)
attendre("étape 1 : unités UTF-16", len(m1["content"].encode("utf-16-le")) // 2, 560)
attendre("étape 1 : un seul point de code par emoji (pas de U+FE0F ni U+200D)", any(ord(x) in (0xFE0F, 0x200D) for x in m1["content"]), False)
attendre("étape 1 : règles 3.1", valider_message(m1, h), None)
attendre("étape 2 : points de code", len(m2["content"]), 281)
attendre("étape 2 : règles 3.1", valider_message(m2, h), "MESSAGE_LIMITS")
attendre("étape 2 : sans la limite, le reste passe (id et signature justes)",
         sha(f"v1|message|{m2['node']}|{m2['timestamp']}|{sha(m2['content'])}") == m2["id"] and sig_ok(m2["node"], m2["id"], m2["signature"]), True)
attendre("étape 2 : corps sous 8 Ko", len(json.dumps(m2, ensure_ascii=False).encode()) < 8192, True)

print("Cas 32 :")
c = lire("cas-32.json")
for i, e in enumerate(c["etapes"], 1):
    attendre(f"étape {i} : bloc = bloc 1 de la spec", e["requete"]["corps"] == bloc1, True)
    attendre(f"étape {i} : règles 3.2 à {e['heure_du_noeud']}", valider_bloc(e["requete"]["corps"], genese, e["heure_du_noeud"]), "BAD_TIMESTAMP")
attendre("étape 1 : écart futur", bloc1["timestamp"] - c["etapes"][0]["heure_du_noeud"], 6000)
attendre("étape 2 : écart passé", c["etapes"][1]["heure_du_noeud"] - bloc1["timestamp"], 31000)
attendre("borne : 5 s avant, accepté", valider_bloc(bloc1, genese, bloc1["timestamp"] - 5000), None)
attendre("borne : 30 s après, accepté", valider_bloc(bloc1, genese, bloc1["timestamp"] + 30000), None)

print("Cas 36 :")
c = lire("cas-36.json")
b = c["etapes"][1]["requete"]["corps"]
attendre("étape 2 : seule la signature diffère du bloc 1", {k for k in b if b[k] != bloc1[k]}, {"signature"})
attendre("étape 2 : hors SYNCING, règles 3.2", valider_bloc(b, genese, c["etat_initial"]["heure_du_noeud"]), "BAD_SIGNATURE")
attendre("étape 2 : c'est bien la signature du hash par noeud-b", sig_ok("noeud-b", b["hash"], b["signature"]), True)
attendre("étape 4 : même bloc, attendu 422 BAD_SIGNATURE", c["etapes"][3]["attendu"], {"statut": 422, "error": "BAD_SIGNATURE"})
attendre("étapes 2 et 3 : 503 SYNCING", [c["etapes"][i]["attendu"] for i in (1, 2)], [{"statut": 503, "error": "SYNCING"}] * 2)

print(f"\n{'Tout est conforme.' if not echecs else f'{echecs} contrôle(s) en échec.'}")
sys.exit(1 if echecs else 0)
