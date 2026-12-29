#!/usr/bin/env bash
# Installe le serveur d'appels de Jigi (moteur LiveKit, open source) sur un VPS Ubuntu ou Debian vierge.
#
#   curl -fsSL https://raw.githubusercontent.com/Armelrik/jigi/main/infra/visio/installer.sh -o installer.sh
#   sudo bash installer.sh
#
# Options : --domaine visio.exemple.com   adresse du serveur (une seconde, « relais-… », en est déduite)
#           --site https://a,https://b    sites Jigi prévenus des entrées et sorties
#           --enregistrement              installe aussi l'enregistrement des réunions
# Relancer le script est sans risque : les clés et les réglages sont conservés.
set -euo pipefail
umask 077

DOSSIER=/opt/jigi-visio
LIVEKIT=v1.14.1 CADDY=v2.11.3 REDIS=8.12.2-alpine EGRESS=v1.16.0

dire() { printf '\n\033[1;34m▸ %s\033[0m\n' "$*"; }
note() { printf '  %s\n' "$*"; }
stop() { printf '\n\033[1;31m✖ %s\033[0m\n' "$*" >&2; exit 1; }

DOMAINE="" SITES="" ENREGISTREMENT="" ESSAI=${JIGI_ESSAI:-}
[ -f $DOSSIER/reglages ] && . $DOSSIER/reglages
while [ $# -gt 0 ]; do case "$1" in
  --domaine) DOMAINE=${2:?}; shift 2;;
  --site) SITES=${2:?}; shift 2;;
  --enregistrement) ENREGISTREMENT=oui; shift;;
  *) stop "Option inconnue : $1";;
esac; done
DOMAINE=${DOMAINE:-visio.erpkudi.com} SITES=${SITES:-https://jigi.erpkudi.com}
RELAIS="relais-$DOMAINE"
[[ $DOMAINE =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?\.[a-z]{2,}$ ]] || stop "Adresse invalide : $DOMAINE"
for s in ${SITES//,/ }; do [[ $s =~ ^https?://[A-Za-z0-9.:-]+$ ]] || stop "Site invalide : $s (attendu : https://exemple.com, sans barre finale)"; done

# ── Vérifications ────────────────────────────────────────────────────
dire "Vérification du serveur"
[ "$(id -u)" = 0 ] || stop "Lancez le script avec sudo."
. /etc/os-release
case "$ID" in ubuntu|debian) ;; *) stop "Il faut Ubuntu ou Debian (trouvé : ${PRETTY_NAME:-$ID}). Réinstallez le VPS avec Ubuntu 24.04.";; esac
[ "$(uname -m)" = x86_64 ] || [ "$(uname -m)" = aarch64 ] || stop "Processeur non pris en charge : $(uname -m)"
CPU=$(nproc) RAM=$(awk '/MemTotal/{printf "%d", $2/1024}' /proc/meminfo)
note "$PRETTY_NAME, $CPU cœurs, $RAM Mo de mémoire"
[ "$CPU" -ge 2 ] && [ "$RAM" -ge 1800 ] || stop "Serveur trop petit : 2 cœurs et 2 Go de mémoire au minimum."
if [ -n "$ENREGISTREMENT" ] && { [ "$CPU" -lt 4 ] || [ "$RAM" -lt 7000 ]; }; then stop "L'enregistrement demande 4 cœurs et 8 Go de mémoire. Relancez sans --enregistrement."; fi
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq; apt-get install -yqq ca-certificates curl openssl ufw iproute2 > /dev/null
if [ ! -f $DOSSIER/compose.yaml ]; then
  PRIS=$(ss -Hltn '( sport = :80 or sport = :443 or sport = :7880 or sport = :7881 or sport = :5349 )' | awk '{print $4}' | sort -u | xargs || true)
  [ -z "$PRIS" ] || stop "Ports déjà utilisés : $PRIS. Le serveur doit être réservé aux appels (désactivez Apache, Nginx ou le panneau préinstallé, ou réinstallez le VPS avec Ubuntu seul)."
fi

dire "Docker"
if ! command -v docker > /dev/null || ! docker compose version > /dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL "https://download.docker.com/linux/$ID/gpg" -o /etc/apt/keyrings/docker.asc; chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/$ID $VERSION_CODENAME stable" > /etc/apt/sources.list.d/docker.list; chmod 644 /etc/apt/sources.list.d/docker.list
  apt-get update -qq; apt-get install -yqq docker-ce docker-ce-cli containerd.io docker-compose-plugin > /dev/null
fi
note "$(docker --version)"

LOCALE=$(ip -4 route get 1.1.1.1 | sed -n 's/.* src \([0-9.]*\).*/\1/p')
if [ -n "$ESSAI" ]; then IP=$LOCALE; else
  dire "Adresses internet"
  IP=$(curl -4fsS -m 10 https://api.ipify.org || echo "$LOCALE")
  [ "$IP" = "$LOCALE" ] || note "Attention : ce serveur est derrière une adresse partagée ($LOCALE). Les appels directs passeront, le relais de secours peut-être pas."
  for d in "$DOMAINE" "$RELAIS"; do
    VU=$(getent ahostsv4 "$d" | awk '{print $1}' | sort -u | xargs || true)
    [ "$VU" = "$IP" ] || stop "$d doit pointer vers $IP (trouvé : ${VU:-rien}). Chez votre registraire, ajoutez deux champs de type A, « ${DOMAINE%%.*} » et « ${RELAIS%%.*} », avec la valeur $IP. Attendez quelques minutes puis relancez."
    [ -z "$(getent ahostsv6 "$d" | grep -v '::ffff:' || true)" ] || stop "$d a aussi une adresse IPv6 (champ AAAA). Retirez-la : les appels passent par l'IPv4."
    note "$d → $IP"
  done
fi

# ── Réglages ─────────────────────────────────────────────────────────
dire "Réglages"
mkdir -p $DOSSIER/caddy; cd $DOSSIER
# Les clés ne sont créées qu'une fois : les changer couperait Jigi du serveur.
[ -s cles ] || printf 'CLE=JIGI%s\nSECRET=%s\n' "$(openssl rand -hex 6)" "$(openssl rand -hex 32)" > cles
. ./cles
printf 'DOMAINE=%s\nSITES=%s\nENREGISTREMENT=%s\nESSAI=%s\n' "$DOMAINE" "$SITES" "$ENREGISTREMENT" "$ESSAI" > reglages

# Le relais refuse de joindre des adresses privées ; seul un essai en réseau local en a besoin.
PRIVE=""; [ -z "$ESSAI" ] || PRIVE="  allow_restricted_peer_cidrs: [\"$IP/32\"]"
{ cat <<Y
port: 7880
bind_addresses: ["127.0.0.1"]
rtc:
  tcp_port: 7881
  port_range_start: 50000
  port_range_end: 60000
  use_external_ip: false
  node_ip: $IP
turn:
  enabled: true
  domain: $RELAIS
  udp_port: 3478
  tls_port: 5349
  external_tls: true
  # Firefox abandonne le relais s'il ne retrouve pas sa propre adresse : Caddy la transmet.
  proxy_protocol: true
$PRIVE
keys:
  $CLE: $SECRET
webhook:
  api_key: $CLE
  urls:
Y
  for s in ${SITES//,/ }; do echo "    - $s/api/v1/webhooks/livekit"; done
  [ -z "$ENREGISTREMENT" ] || printf 'redis:\n  address: 127.0.0.1:6379\n'
  printf 'logging:\n  level: info\n  json: true\n'; } > livekit.yaml

# Tout passe aussi par le port 443, le seul que beaucoup d'entreprises laissent ouvert : le nom demandé départage appels et relais.
EMETTEUR='{ module: acme }'; [ -z "$ESSAI" ] || EMETTEUR='{ module: internal }'
cat > caddy.yaml <<Y
storage: { module: file_system, root: /data }
logging: { logs: { default: { level: WARN } } }
apps:
  tls:
    certificates: { automate: ["$DOMAINE", "$RELAIS"] }
    automation: { policies: [{ issuers: [$EMETTEUR] }] }
  layer4:
    servers:
      appels:
        listen: [":443"]
        routes:
          - match: [{ tls: { sni: ["$RELAIS"] } }]
            handle: [{ handler: tls }, { handler: proxy, proxy_protocol: v2, upstreams: [{ dial: ["127.0.0.1:5349"] }] }]
          - match: [{ tls: { sni: ["$DOMAINE"] } }]
            handle: [{ handler: tls, connection_policies: [{ alpn: ["http/1.1"] }] }, { handler: proxy, upstreams: [{ dial: ["127.0.0.1:7880"] }] }]
Y

{ cat <<Y
name: jigi-visio
x-commun: &commun
  network_mode: host
  restart: unless-stopped
  logging: { driver: json-file, options: { max-size: 20m, max-file: "5" } }
services:
  appels:
    <<: *commun
    image: livekit/livekit-server:$LIVEKIT
    command: --config /etc/livekit.yaml
    volumes: ["./livekit.yaml:/etc/livekit.yaml:ro"]
    # Laisse finir les appels en cours lors d'une mise à jour.
    stop_grace_period: 2m
  acces:
    <<: *commun
    image: livekit/caddyl4:$CADDY
    command: run --config /etc/caddy.yaml --adapter yaml
    volumes: ["./caddy.yaml:/etc/caddy.yaml:ro", "./caddy:/data"]
Y
  [ -z "$ENREGISTREMENT" ] || cat <<Y
  redis:
    <<: *commun
    image: redis:$REDIS
    command: redis-server --bind 127.0.0.1 --save "" --appendonly no
  enregistrement:
    <<: *commun
    image: livekit/egress:$EGRESS
    environment: { EGRESS_CONFIG_FILE: /etc/egress.yaml }
    volumes: ["./egress.yaml:/etc/egress.yaml:ro"]
    cap_add: [SYS_ADMIN]
    depends_on: [redis, appels]
Y
} > compose.yaml
if [ -n "$ENREGISTREMENT" ]; then cat > egress.yaml <<Y
api_key: $CLE
api_secret: $SECRET
ws_url: ws://127.0.0.1:7880
insecure: true
redis: { address: 127.0.0.1:6379 }
logging: { level: info, json: true }
# Une réunion filmée lance deux captures, l'image et le son. Ces coûts en autorisent une à la fois sur 4 cœurs, sans étouffer les appels.
cpu_cost: { room_composite_cpu_cost: 2.0, audio_room_composite_cpu_cost: 0.5 }
Y
chown 1001:0 egress.yaml; fi

# Tampons réseau : sans cela, le son et l'image se perdent aux heures chargées.
printf 'net.core.rmem_max=5000000\nnet.core.wmem_max=5000000\n' > /etc/sysctl.d/90-jigi-visio.conf; chmod 644 /etc/sysctl.d/90-jigi-visio.conf
sysctl -q -p /etc/sysctl.d/90-jigi-visio.conf || note "Tampons réseau non modifiables sur ce serveur."

dire "Pare-feu"
# Les ports SSH réellement utilisés d'abord, pour ne jamais vous enfermer dehors.
for p in $( { sshd -T 2>/dev/null | awk '$1=="port"{print $2}'; awk '{print $4}' <<< "${SSH_CONNECTION:-}"; ss -Hltnp 2>/dev/null | awk '/"sshd"/{sub(/.*:/,"",$4); print $4}'; echo 22; } | grep -E '^[0-9]+$' | sort -u); do ufw allow "$p/tcp" > /dev/null; done
for p in 80/tcp 443/tcp 7881/tcp 3478/udp 50000:60000/udp; do ufw allow "$p" > /dev/null; done
if ufw --force enable > /dev/null 2>&1; then note "Ouverts : SSH, 80, 443, 7881 (TCP), 3478 et 50000 à 60000 (UDP)"; else note "Pare-feu non activé. Ouvrez ces ports dans l'espace client : 80, 443, 7881 (TCP), 3478 et 50000 à 60000 (UDP)."; fi

# ── Commande d'entretien ─────────────────────────────────────────────
cat > /usr/local/bin/jigi-visio <<'C'
#!/usr/bin/env bash
# Entretien du serveur d'appels de Jigi.
set -uo pipefail
[ "$(id -u)" = 0 ] || exec sudo "$0" "$@"
cd /opt/jigi-visio && . ./reglages && . ./cles
K=(); [ -z "${ESSAI:-}" ] || K=(-k --resolve "$DOMAINE:443:127.0.0.1" --resolve "relais-$DOMAINE:443:127.0.0.1")
vu() { if "${@:2}" > /dev/null 2>&1; then echo "  ✔ $1"; else echo "  ✖ $1"; MAL=1; fi; }
relais() { local r; r=$(openssl s_client -connect 127.0.0.1:443 -servername "relais-$DOMAINE" < /dev/null 2>/dev/null); grep -q 'BEGIN CERTIFICATE' <<< "$r"; }
case "${1:-etat}" in
  etat) MAL=0
    for s in $(docker compose config --services); do vu "$s en marche" test "$(docker inspect -f '{{.State.Running}}' "$(docker compose ps -aq "$s")" 2>/dev/null)" = true; done
    vu "https://$DOMAINE répond" curl "${K[@]}" -fsS -m 10 "https://$DOMAINE"
    vu "relais de secours (port 443)" relais
    for s in ${SITES//,/ }; do vu "$s joignable" curl -sS -m 10 -o /dev/null "$s"; done
    echo; echo "  Charge : $(cut -d' ' -f1-3 /proc/loadavg) sur $(nproc) cœurs · Disque utilisé : $(df -h --output=pcent / | tail -1 | xargs)"; exit $MAL;;
  cles) printf 'LIVEKIT_URL=wss://%s\nLIVEKIT_API_KEY=%s\nLIVEKIT_API_SECRET=%s\n' "$DOMAINE" "$CLE" "$SECRET";;
  appels) echo "Chemin pris par les dernières connexions (udp = direct, le meilleur ; tcp ou turn = réseau restrictif) :"
    docker compose logs --no-log-prefix --since 24h appels 2>/dev/null | grep '"participant active"' | grep -o '"connectionType": *"[^"]*"' | cut -d'"' -f4 | sort | uniq -c || echo "  aucune connexion";;
  journal) docker compose logs --tail "${2:-100}";;
  redemarrer) docker compose up -d --force-recreate;;
  *) echo "jigi-visio etat | cles | appels | journal [lignes] | redemarrer"; exit 2;;
esac
C
chmod 755 /usr/local/bin/jigi-visio

dire "Démarrage (le premier téléchargement prend quelques minutes)"
docker compose pull -q; docker compose up -d --remove-orphans --force-recreate 2>&1 | tail -4
systemctl enable docker > /dev/null 2>&1 || true
PRET=; for _ in $(seq 60); do if jigi-visio etat > /dev/null 2>&1; then PRET=oui; break; fi; sleep 2; done
dire "État"; jigi-visio etat || true
if [ -n "$PRET" ]; then
  dire "Le serveur d'appels est prêt."
  note "Affichez les trois valeurs à saisir dans Vercel avec : sudo jigi-visio cles"
else stop "Un point ci-dessus ne passe pas. Détails : sudo jigi-visio journal"; fi
