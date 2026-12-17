# Skyline Astro — Your sky. Your real horizon.

[Ouvrir Skyline Astro](https://alexis-mignon.github.io/skyline-astro/)

Skyline Astro estime la visibilité géométrique du centre des astres en France continentale. Le navigateur interroge directement l’IGN. Deux workers exécutent en Rust/WASM le calcul de l’horizon et les éphémérides. Voir les [spécifications](SPECIFICATIONS.md).

Choisir une position, une hauteur en mètres ou en étages et un rayon. L’étage 0 correspond au rez-de-chaussée. Changer la date, l’heure locale du navigateur ou l’objet met à jour la position et la trajectoire sur six heures. Un point jaune représente le centre de l’objet et les petits points sa trajectoire. Les altitudes négatives apparaissent dans la vue panoramique. Une marge positive indique une position au-dessus du masque estimé. La visibilité est indéterminée si le calcul est incomplet ou la direction lacunaire.

## Carte de profondeur

**Profondeur** affiche la distance horizontale du premier pixel du MNS qui coupe la visée, par azimut et élévation. Les couleurs suivent une échelle logarithmique du rouge (proche) au violet (lointain). Les secteurs incomplets sont gris. Le bleu nuit signifie qu’aucun obstacle n’a été détecté dans le rayon acquis. Faire glisser la carte ou régler les curseurs. Dans toutes les vues, le petit diagramme conserve la distance de l’obstacle qui présente l’angle maximal par azimut, quelle que soit l’élévation de visée.

Le moteur Rust range chaque surface par élévation de son sommet et conserve la distance minimale. Un minimum cumulé du haut vers le bas résout les occultations, y compris entre niveaux successifs. Pas par défaut de 0,5° en azimut et 0,25° en élévation. Le tampon Float32 occupe environ 2,08 Mo à cette résolution. La distance est celle du centre de cellule en plan. Le MNS est considéré comme plein sous sa surface, y compris pour les arbres et les ponts. Les exports contiennent les colonnes compressées. Pour un ancien export sans profondeur, recalculer depuis les rasters.

## Vue cylindrique

Dans **Cylindre**, le point blanc central représente l’observateur. La ligne blanche rejoint le masque à l’azimut choisi. Faire glisser horizontalement ou déplacer le curseur pour tourner. **Depuis le centre** ouvre une fenêtre cylindrique de 120° (90° sur écran étroit). **Orienter vers l’astre** centre son azimut. La hauteur projetée est proportionnelle à la tangente de l’élévation. La plage verticale affichée est limitée pour éviter la divergence au zénith. Les astres hors plage restent consultables en vue panoramique. Tous les obstacles sont projetés au même rayon, leur distance réelle figure dans le relevé.

## Lancement

Depuis la racine avec Rust stable, la cible wasm32-unknown-unknown, Python 3 et Node 22 pour les tests JS, exécuter

```sh
rustup target add wasm32-unknown-unknown
cargo test
cargo clippy --all-targets -- -D warnings
sh build.sh
node --test tests/*.mjs
python3 -m http.server 8000 --bind 127.0.0.1 --directory web
```

Ouvrir http://localhost:8000. Les champs GPS sont vides au démarrage. Saisir une position ou choisir « Ma position », puis cliquer sur « Calculer avec l’IGN ». Aucun appel géographique au chargement. Pour publier, copier tout web/ après compilation, y compris pkg/ ignoré par Git. Utiliser HTTPS pour la géolocalisation hors localhost. Aucun serveur applicatif. Les exports et le cache contiennent les positions. Effacer les données du site pour purger le cache, dont les entrées expirées sont remplacées à la prochaine consultation.

## Déploiement sur GitHub Pages


1. Dans les [paramètres Pages du dépôt](https://github.com/alexis-mignon/skyline-astro/settings/pages), sélectionner **GitHub Actions** comme source sous **Build and deployment**.
2. Pousser la branche `main` avec le fichier [pages.yml](.github/workflows/pages.yml), les sources et `Cargo.lock`.
3. Suivre le [workflow GitHub Pages](https://github.com/alexis-mignon/skyline-astro/actions/workflows/pages.yml). Pour relancer sans nouveau commit, choisir **Run workflow** sur `main`.

Les demandes de fusion vers `main` exécutent les tests. Chaque envoi sur `main` publie uniquement le contenu de `web/` après compilation et validation. Le module `web/pkg/skyline_astro.wasm` est reconstruit en CI. Garder les chemins locaux relatifs pour le sous-répertoire `/skyline-astro/`. Aucun secret personnalisé ni branche de publication à maintenir.


Après publication, vérifier que le diagramme se remplit et que le navigateur charge le worker et le module WASM sans erreur 404.

## Acquisition numérique

Le [catalogue IGN](https://data.geopf.fr/altimetrie/resources) propose une ressource dédiée au terrain sans interpolation. Le calcul appelle elevation.json avec la ressource `ign_lidar_hd_mnt_multi_wld` et `zonly=true`. Aucune altitude GPS, grille MNT, couche MNH, bâtiment ou végétation supplémentaire n’est requise.

Le [GetCapabilities WMS-R](https://data.geopf.fr/wms-r?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetCapabilities) annonce la couche `IGNF_LIDAR-HD_MNS_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93`, EPSG:2154, dimensions maximales annoncées 5 010 × 5 010. L’emprise déclarée de −5,5° à 10° et de 41° à 52° ne garantit pas la couverture de chaque pixel. Le [descriptif IGN LiDAR HD](https://geoservices.ign.fr/sites/default/files/2023-10/DC_LiDAR_HD_1-0_PTS.pdf#page=16) donne IGN69 (EPSG:5720, mètres) pour la France continentale. Les réponses testées n’explicitent pas la verticale. La concordance locale est compatible avec cette convention, sans prouver le référentiel de chaque pixel. La Corse utilise un autre référentiel vertical.

Les essais GetMap WMS 1.3.0, style vide, sur une emprise de 500 m de côté ont fourni un GeoTIFF de 4 000 513 octets et un BIL de 4 000 000 octets. Les valeurs sont identiques octet pour octet. Le BIL32 est lu directement comme Float32 little-endian, en lignes du nord au sud. Le GeoTIFF de contrôle confirme l’origine nord-ouest, les pixels de 0,5 m, le CRS horizontal et NoData −9999. Le format, les dimensions et la longueur sont contrôlés. Les valeurs non finies et hors de [−1 000, 10 000[ m signalent une lacune.

| Rayon nominal | Pas à 50 km | Volume brut |
|---:|---:|---:|
| 250 m | 0,5 m | 4 Mo |
| 1 km | 2 m | 4 Mo |
| 4 km | 8 m | 4 Mo |
| 16 km | 32 m | 4 Mo |
| 50 km | 100 m | 4 Mo |

Les réglages dans [sampling.mjs](web/sampling.mjs) définissent la progression ×4, le dernier pas adapté au rayon, les secteurs et les budgets. Pour une nouvelle position, la grille est centrée au pixel près. La taille peut légèrement augmenter pour tenir compte de l’échelle de projection. Une petite distance réduit les dimensions. Le paramètre interne angularTarget est un pas spatial relatif en radians, sans garantie d’erreur verticale.

## Calcul et réutilisation

Le worker géographique traverse les centres des pixels du plus fin au plus grossier, en excluant les centres déjà couverts par le carré précédent. Il conserve le maximum par secteur de 0,5° et la provenance de l’obstacle. La convergence des méridiens et le facteur d’échelle Lambert-93 sont calculés à l’observateur. Les angles sont rapportés au nord géographique. Il s’agit d’une approximation locale, sans transformation précise par pixel vers un repère géocentrique. La cellule contenant l’observateur sert à l’avertissement de toiture. Les coins des cellules proches définissent leur empreinte angulaire, linéarisée au-delà de 64 pixels. La correction de courbure utilise 6 371 000 m sans réfraction. Une lacune du niveau fin reste signalée. L’écran affiche le rayon nominal atteint et chaque carré peut déjà inclure ses coins au-delà de ce rayon dans la limite de la distance demandée.

Le cache IndexedDB utilise une éviction par dernière utilisation, une durée de sept jours et un budget de 120 Mo. Chaque fenêtre identifie la couche, le CRS, la version locale, le pas, les indices x/y et les dimensions. Aucun identifiant stable de millésime n’a été confirmé. Incrémenter settings.version à un changement de produit. Le bouton de purge se trouve dans les détails. La mémoire de travail est limitée par un budget indicatif de 64 Mo, sans mesure du tas total du navigateur. Les exports contiennent le profil et les emprises, sans embarquer les rasters.

À pas égal, les intersections déjà stockées sont recopiées dans le tampon WASM et seuls les rectangles manquants sont demandés. Pour un même site, le plan est conservé si le rayon diminue et prolongé s’il augmente. La hauteur et la finesse angulaire peuvent changer sans appel IGN tant que les données sont présentes. Les géodonnées en cache ne suffisent pas à rendre le chargement du site hors ligne. La sérialisation des calculs et des requêtes évite les doublons dans une session, sans coordination entre onglets.

Les [CGU de la Géoplateforme](https://cartes.gouv.fr/cgu/) indiquent 5 requêtes/s/IP pour l’altimétrie et 40 pour le WMS raster. Par défaut, une seule requête est active, au plus quatre départs par seconde, 24 tentatives et 40 Mo décodés prévus par calcul. Trois essais maximum avec temporisation exponentielle, délai 45 s, traitement du 429 et de Retry-After si accessible. L’annulation interrompt le worker. Les deux services ont répondu avec Access-Control-Allow-Origin * et ont été lus directement dans Chromium depuis localhost. Gzip observé sur le JSON, aucune compression HTTP observée sur les rasters. Les compteurs distinguent octets décodés et Content-Length accessibles, sans comptabiliser les en-têtes.

## Mesures du 17 décembre 2026

Essais réels sur Chromium headless sous Linux, viewport mobile émulé et écran bureau. Site de mesure anonymisé, yeux à 1,70 m. Les scripts utilisent désormais la place Bellecour à Lyon et donneront des résultats différents. Les temps sont des observations individuelles, variables selon la machine et le réseau.

| Cas | Appels IGN | Résultat |
|---|---:|---|
| 50 km à froid | 6 | 20 Mo MNS, aperçu vers 1,23 s, 5,86 s réseau cumulé sur un essai |
| Version finale avec zonly | 6 | 4,87 s réseau cumulé, 164 ms de calcul d’horizon |
| Hauteur à 3 m | 0 | 174 ms de calcul |
| Rayon réduit à 1,5 km après redémarrage du worker | 0 | 78 ms de calcul |
| 3 600 secteurs | 0 | 197 ms de calcul |
| Déplacement de 22 m au nord | 7 | 4 938 056 pixels réutilisés, 247 776 octets de MNS supplémentaires |
| Soleil vers Sirius et changement d’heure | 0 | Mise à jour locale vérifiée |

Sur les mêmes cinq grilles, le parcours de pixels a pris 165 ms et le lancer de rayons au demi-pixel 59 ms pour 720 directions. La mémoire linéaire du worker était de 5 636 096 octets dans les deux cas. Écart absolu moyen entre méthodes de 0,163°, maximum de 3,646°. Le parcours complet est retenu pour mieux représenter les obstacles étroits. Six directions incomplètes détectées contre cinq avec les rayons. Aucun des deux résultats ne constitue une vérité terrain.

La grille expérimentale alignée sur 250 pixels aurait nécessité 31,25 Mo au départ et aucun pixel supplémentaire pour ce déplacement particulier, selon le calcul d’emprises. Les fenêtres centrées sont retenues pour minimiser le premier transfert. Ce calcul compare les volumes, sans chronométrage réseau de la variante alignée.

Sur la même emprise de 500 m de côté, voici les écarts absolus moyens entre le WMS grossier, les agrégations locales et l’horizon natif à 200 m.

| Pas WMS | Moyenne locale | Maximum local | Voisin central testé | Écart angulaire au natif |
|---|---:|---:|---:|---:|
| 2 m | 0,739 m | 1,138 m | 0,648 m | 1,453° |
| 4 m | 0,625 m | 2,199 m | 0,769 m | 2,503° |

Ces essais ne permettent pas d’identifier la méthode exacte de rééchantillonnage. Le lissage peut gommer crêtes, arbres ou bâtiments. Sur 200 m, un profil elevationLine archivé donne 5,91° au nord et 14,49° au sud, contre 5,98° et 14,30° sur le raster. Aucun contrôle physique de ces emplacements ni essai sur téléphone réel.

## Astronomie et limites

Les trois candidats ont compilé pour wasm32-unknown-unknown dans des projets séparés. [solar-ephemeris 0.2.0](https://docs.rs/solar-ephemeris/0.2.0/) est retenu pour les positions topocentriques et les 108 étoiles intégrées, sans dépendance transitive (MIT ou Apache-2.0, notice MIT livrée dans web/). Le WASM complet mesure 560 986 octets lors du test. [astro-rust 2.1.0](https://docs.rs/astro-rust/2.1.0/) est sous MIT et propose des algorithmes séparés. [siderust 0.19.0](https://docs.rs/siderust/0.19.0/) est sous AGPL-3.0 et sa configuration par défaut a résolu 90 paquets. Seule la bibliothèque retenue a été intégrée et testée sur les objets demandés. La précision absolue par rapport à une éphéméride indépendante, les tailles et les temps à fonctionnalités égales des deux autres restent à établir.

La date saisie suit le fuseau local du navigateur. Le calcul utilise alt_deg sans réfraction. La trace planétaire retire la correction standard du flux body_track. Les étoiles gardent leurs coordonnées équatoriales de date pendant la trace de six heures. La hauteur NGF sert d’approximation pour la parallaxe. Le seuil de prudence de 0,2° est expérimental. Le modèle 2,5D ne traite ni les ouvertures ni les surplombs. Les disques, les fenêtres de visibilité, les nuages et la luminosité du ciel restent hors du calcul.

## Reproduire les essais

Les tests ordinaires utilisent des données synthétiques. Les commandes suivantes séparent les expériences locales et les essais réseau.

- `node benchmarks/grid.mjs` compare les volumes des deux découpages sans accès réseau.
- `sh benchmarks/fetch.sh` télécharge les rasters IGN de contrôle dans un répertoire temporaire puis calcule les écarts. Un fichier JSON elevationLine nord-sud archivé peut être donné en argument. Le diagnostic utilise uniquement ses mesures MNS et ne demande jamais de MNH.
- `python3 benchmarks/check_tiff.py DIR/check.tif DIR/1000.bil` contrôle les métadonnées et compare les deux formats dans le répertoire obtenu.
- `node benchmarks/browser.mjs` utilise Playwright et Chromium installés séparément pour les essais sur le serveur local du port 8000, avec accès réel à l’IGN.
