# Jigi

Messagerie d'équipe et réunions vidéo pour les entreprises, pensées pour les réseaux lents. Application web installable (PWA) et application mobile.

- **Messages** : canaux publics et privés, discussions à deux, mentions, réponses, réactions, messages vocaux, recherche. Un message écrit hors connexion part au retour du réseau, sans doublon.
- **Images** : photo de profil par espace et logo de l'entreprise, réduits par le navigateur et réservés aux membres. Le logo figure aussi sur les invitations et à l'entrée des réunions.
- **Groupes** : discussion privée à plusieurs (50 au plus), nom facultatif, sans créer de canal.
- **Équipes** : canaux privés, réunions et fichiers partagés. Entrer dans une équipe ouvre ses canaux et ses réunions à venir ; en sortir les ferme aussitôt.
- **Réunions** : appel immédiat, réunion planifiée, invités externes par lien et sans compte, salle d'attente, partage d'écran, main levée, discussion.
- **Enregistrement** : son seul ou vidéo et son, dans les espaces où un administrateur l'a activé. Annonce à tous avant la capture, témoin permanent, réunions sensibles exclues, fichiers privés effacés après 30 jours par défaut.
- **Transcription et compte rendu** (facultatif, Groq) : e-mail et notification dès que le texte est prêt, puis résumé, décisions, questions et actions horodatés, partagés seulement après relecture de l'organisateur.
- **Jigi Lite** : vidéo réduite ou audio seul, avec l'estimation des données consommées.
- **Agenda** : mois et semaine, réunions répétées, invitations, réponses, export ICS.
- **Daily** : point d'équipe écrit ou vocal rattaché à un canal, récapitulatif relu avant publication (synthèse par IA facultative), actions confiées et suivies.
- **Documents et fichiers joints** : 50 Mo au plus par fichier, aperçu des images, quota par offre. Stockage S3 privé, liens signés de courte durée.
- **Notifications** : messages, mentions, appels, réunions et rappels, même application fermée. Sur Android, un appel privé ou de groupe fait sonner le téléphone (Firebase). Le texte des messages n'y figure que si la personne le demande.
- **Messages programmés** : une tâche planifiée (`vercel.json`, chaque minute, protégée par `CRON_SECRET`) lit des repères posés dans le stockage et n'interroge la base que lorsqu'un envoi est dû, pour la laisser en veille le reste du temps.
- **Messages non lus** : si Brevo est configuré, une mention ou un message privé non lu donne un e-mail après 30 minutes, sans le texte des messages. Il est programmé chez Brevo dès l'envoi et annulé si la personne lit entre-temps.
- **Console** (`/console`) : espaces, demandes d'offre, factures et réglages de facturation, pour les seules personnes inscrites par `DATABASE_URL=… pnpm operator <e-mail>` (`--retirer` pour fermer l'accès). Adresse confirmée et double authentification exigées. L'application peut lire la table `operators`, jamais l'écrire, et la base n'ouvre à la console que la liste des espaces et des membres : aucun message ni fichier.
- **Audience** : la console compte les visites des pages publiques (présentation, demande d'offre, inscription) et les téléchargements Android, par jour, page, provenance, pays et appareil. Ni cookie, ni adresse IP, ni identifiant ; robots exclus, « Do Not Track » respecté. L'application n'ajoute une vue que par la fonction `jigi.count_view` ; seules les personnes qui gèrent Jigi lisent les compteurs.
- **Facturation** : offre Entreprise seulement. La facture suivante est créée 10 jours avant la fin de la période, puis deux relances (échéance, puis 7 jours après), quand un membre est actif ou que la console s'ouvre. Rien n'est coupé automatiquement : le retour au gratuit se fait dans la console.
- **Application Android** : `/telecharger/android` remet la version déclarée dans `src/domain/app.ts`, déposée avec `S3_… pnpm app:publish <fichier.apk>`.
- **Présentation** : page publique `/presentation`, proposée aux visiteurs sans session. Ses captures se refont avec `pnpm exec tsx scripts/captures.ts` (serveur et LiveKit locaux), les prix sont dans `src/domain/plans.ts`.
- **Langues** : français et anglais, au choix de chacun (écrans, e-mails, notifications). Le texte français du code sert de clé ; les traductions sont dans `src/lib/i18n/en.ts`, et un test signale tout texte non traduit.
- **Connexion par numéro** : e-mail ou numéro de téléphone, au choix, avec le même mot de passe. Codes par SMS (confirmation, mot de passe oublié, création d'espace avec un numéro seul) si `SMS_SENDER` est renseigné et que le compte Brevo a des crédits SMS ; sinon, un administrateur remet un lien à usage unique au collègue inscrit avec son seul numéro.
- **Avatars** : personnage composé par chacun, affiché en réunion quand la caméra est coupée et animé par la voix. Seuls cinq chiffres circulent.
- **Annonces** : message écrit ou vocal que chaque membre confirme (bouton, ou écoute du vocal jusqu'au bout). Publiées par les responsables ; l'auteur et les responsables voient qui a confirmé et qui reste, les autres seulement le nombre.
- **Rapports de terrain** : photos, note vocale, texte et position facultative, rattachés à un site et rangés par jour. La position est prise une seule fois, à l'envoi, avec l'accord de la personne ; les photos perdent le lieu que l'appareil y a caché. Sur Android, un rapport fait sans réseau attend sur le téléphone.
- **Hors connexion** (application Android) : les dix conversations les plus récentes, les réunions à venir et les contacts restent lisibles sans réseau ; les messages écrits partent au retour du réseau. Tout est effacé à la déconnexion ou au retrait de l'accès.
- **Comptes** : double authentification par application, codes de secours, appareils connectés révocables, durée de conservation, dossiers de documents, suppression du compte ou de l'espace.
- **Espaces isolés** : chaque organisation est cloisonnée dans PostgreSQL (Row Level Security forcée), en plus des contrôles de l'API.

## Pile technique

Next.js 15, React 19, TypeScript, Tailwind CSS 4, Prisma 7, PostgreSQL 16, LiveKit (WebRTC). Mobile : Expo. Facultatif : Ably (temps réel), Brevo (e-mails), Web Push et Firebase (notifications).

```
src/domain      règles métier pures (offres, rôles, entrée en réunion)
src/server      base, sessions, messagerie, réunions, LiveKit, connexion Kudi
src/app/api/v1  API commune au web et au mobile
src/components  interface
mobile          application Expo
prisma          schéma et migrations (la migration « security » porte les règles RLS)
```

## Développement

Il faut Node 22, pnpm et PostgreSQL 16. Pour les appels, lancez aussi un [serveur LiveKit local](https://docs.livekit.io/home/self-hosting/local/).

```bash
pnpm install
psql -U postgres -f scripts/dev-roles.sql   # rôles et base de développement
cp .env.example .env                        # puis renseignez les valeurs
pnpm db:deploy
pnpm dev
```

Pour héberger soi-même le serveur d'appels sur un VPS : [infra/visio](infra/visio/README.md).

Le webhook LiveKit doit viser `/api/v1/webhooks/livekit` : il mesure les minutes consommées. Sans lui, les appels fonctionnent mais les quotas restent à zéro.

L'enregistrement utilise le service Egress de LiveKit : il dépose les fichiers directement dans le stockage S3, dont il reçoit les accès à chaque capture. Un enregistrement vidéo lance deux captures, l'image et le son seul, ce dernier servant à la transcription. La transcription avance par morceaux de dix minutes et reprend là où elle s'était arrêtée si le fournisseur limite le débit.

| Commande | Rôle |
| --- | --- |
| `pnpm typecheck` | types |
| `pnpm test` | règles métier et isolation en base |
| `pnpm e2e` | API et parcours navigateur, avec Jigi et LiveKit démarrés, un stockage S3 de test et `PUSH_TEST_ORIGIN=http://localhost:3999` et un `FCM_SERVICE_ACCOUNT` d'essai (clé RSA quelconque) dans `.env` (jamais en production) |

Les clés étrangères composées `(tenant_id, …)` sont écrites à la main dans la migration de sécurité. `prisma migrate dev` propose de les supprimer : relisez toujours une nouvelle migration avant de l'appliquer.

### Mobile

```bash
cd mobile && npm install
EXPO_PUBLIC_API_URL=http://<adresse-locale>:3000 npm start
```

Les appels s'ouvrent dans le navigateur du téléphone, avec l'identité du membre.

## Mise en ligne

1. Base PostgreSQL avec deux rôles : un propriétaire pour les migrations, `jigi_app` (sans `BYPASSRLS`) pour l'application.
2. `DATABASE_URL=… pnpm db:deploy` depuis un poste de confiance.
3. Variables de [`.env.example`](.env.example) sur l'hébergeur, **sauf `DATABASE_URL`** (rôle propriétaire).
4. Pour les fichiers : un espace S3 privé et ses cinq variables, puis `pnpm storage:cors https://<domaine>`.
5. Webhook LiveKit vers `https://<domaine>/api/v1/webhooks/livekit`.

## Droits

Code visible publiquement, sans licence d'utilisation : tous droits réservés.
