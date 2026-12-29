# Serveur d'appels sur un VPS

Installe le moteur vidéo de Jigi ([LiveKit](https://github.com/livekit/livekit), open source) sur votre propre serveur : plus de quota de minutes. Le site, les messages et les comptes restent sur Vercel.

## 1. Le serveur

Un VPS **Ubuntu 24.04 vierge**, sans panneau d'administration, avec accès root et une adresse IPv4 à lui. 4 cœurs, 8 Go de mémoire et 200 Mbit/s conviennent pour démarrer. À demander à l'hébergeur avant de payer : les ports **UDP 50000 à 60000** sont-ils ouverts en entrée et en sortie ?

## 2. Les adresses

Chez le registraire, deux champs de type **A** vers l'adresse IPv4 du serveur, sans champ AAAA :

| Nom | Valeur |
| --- | --- |
| `visio` | adresse du serveur |
| `relais-visio` | la même |

## 3. L'installation

```bash
curl -fsSL https://raw.githubusercontent.com/Armelrik/jigi/main/infra/visio/installer.sh -o installer.sh
sudo bash installer.sh --domaine visio.erpkudi.com --site https://jigi-preprod.vercel.app,https://jigi.erpkudi.com
```

Le script vérifie le serveur et les adresses, installe Docker, crée les clés, règle le pare-feu et obtient les certificats. Il s'arrête avec une explication si quelque chose manque. Le relancer garde les clés, mais coupe les appels en cours.

Ajoutez `--enregistrement` pour enregistrer les réunions : 4 cœurs et 8 Go au minimum, une seule réunion filmée à la fois. Sans cette option, les appels fonctionnent, mais pas l'enregistrement.

## 4. Le branchement

`sudo jigi-visio cles` affiche les trois variables à saisir dans Vercel : `LIVEKIT_URL`, `LIVEKIT_API_KEY` et `LIVEKIT_API_SECRET`. Gardez-les secrètes. Redéployez ensuite, car l'adresse est inscrite dans les règles de sécurité du site.

1. Notez les trois valeurs actuelles : les remettre et redéployer suffit pour revenir en arrière.
2. Commencez par la **préproduction** et faites de vrais appels, en Wi-Fi, en 4G et depuis un réseau d'entreprise.
3. `sudo jigi-visio appels` montre le chemin suivi : `udp` partout est l'idéal. Si tout passe par `tcp` ou `turn`, l'hébergeur bloque l'UDP.
4. Passez ensuite la **production**, en dehors des heures de réunion.

## Entretien

| Commande | Rôle |
| --- | --- |
| `sudo jigi-visio etat` | tout fonctionne-t-il ? |
| `sudo jigi-visio appels` | chemin des connexions des dernières 24 h |
| `sudo jigi-visio journal` | dernières lignes des journaux |
| `sudo jigi-visio redemarrer` | relance tout, en coupant les appels en cours |

Après un redémarrage du serveur, tout repart seul. Les versions sont fixées en tête de `installer.sh` : pour mettre à jour, téléchargez-le de nouveau et relancez-le.

## Ports

| Port | Usage |
| --- | --- |
| 443 TCP | connexion, et relais de secours quand le reste est bloqué |
| 80 TCP | délivrance des certificats |
| 7881 TCP | son et image sans UDP |
| 3478 UDP | relais |
| 50000 à 60000 UDP | son et image, chemin normal |
