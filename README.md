# Unslop pour Pinterest, Behance et Dribbble

## Installation dans Chrome

1. Ouvrir `chrome://extensions` et activer le mode développeur.
2. Cliquer sur **Charger l’extension non empaquetée** et sélectionner la racine du projet ou son sous-dossier `unslop`. Choisir un seul des deux pour éviter un double chargement. Pour la version ZIP, extraire l’archive et sélectionner le dossier contenant `manifest.json`.
3. Recharger les onglets Pinterest, Behance et Dribbble déjà ouverts. Épingler Unslop depuis le menu Extensions pour accéder aux réglages.

## Utilisation

Le bouton **Voir les épingles filtrées**, **Voir les projets filtrés** ou **Voir les créations filtrées** apparaît en bas à gauche quand la grille contient des cartes masquées. Il affiche leur nombre dans la grille chargée. Cliquer pour les révéler avec un contour orange, puis sur **Réactiver le filtre** pour les masquer. La comparaison reste limitée à cet onglet jusqu’au rechargement. Pour désactiver le filtre partout sans contour, utiliser l’interrupteur du menu Unslop.

Le mode Standard est actif par défaut. Les réglages sont communs aux trois sites et s’appliquent aux onglets ouverts. Le compteur cumule les identifiants distincts masqués dans l’onglet depuis le chargement du document, y compris si le filtre est ensuite suspendu. Recharger la page le remet à zéro.

### Dribbble

Sur les grilles de shots, **Déclaré** recherche des tags explicites tels que `ai-generated` et `midjourney`. **Standard** ajoute les titres, descriptions et textes alternatifs disponibles sur la carte. **Strict** inclut les mentions ambiguës comme « AI » et « IA ». Ainsi, « AI SaaS Dashboard » reste visible en mode Standard en l’absence d’autre indice.

Unslop ne consulte ni les fiches individuelles ni les réponses réseau de Dribbble. Si les cartes ne contiennent aucun indice, elles restent visibles. Les sélecteurs ont été testés sur une grille simulée. La vérification anti-robot a empêché le test sur le site en direct.

### Behance

Sur les grilles de projets Behance, le mode **Déclaré** utilise les outils et les tags disponibles. Le mode **Standard** ajoute des expressions dans le titre comme « Midjourney » ou « AI-generated ». Le mode **Strict** inclut aussi les mentions isolées « AI » et « IA ». La requête de recherche et les noms des auteurs sont ignorés.

Ces indices peuvent produire des faux positifs ou manquer des projets. Les résultats de recherche ne fournissent pas toujours les outils ou les tags. Unslop ne charge pas les fiches individuelles pour les récupérer. La comparaison permet de contrôler les résultats. Les cartes ajoutées pendant le défilement sont également analysées.

### Pinterest

L’option **« Moins d’IA » sur Pinterest** est activée par défaut. Tu peux la désactiver dans le menu d’Unslop sans modifier le filtrage local ni les filtres déjà sélectionnés sur Pinterest. Quand Unslop et cette option sont actifs, chaque nouvelle recherche d’épingles sur `/search/pins/?q=…` utilise le filtre natif **Moins d’IA** (`filter_genai=true`). Si le paramètre manque, l’extension recharge les résultats avec le filtre en conservant les autres paramètres. Tu peux décocher le filtre pour la recherche en cours. La pause suspend l’activation automatique sans retirer le filtre déjà sélectionné dans Pinterest.

Par défaut, Unslop filtre les listes d’épingles renvoyées pour l’accueil, la recherche et les suggestions avant que Pinterest ne calcule la grille. L’ordre des éléments conservés et les curseurs de pagination sont préservés. Si tout un lot est filtré, une carte masquée reste dans le lot pour éviter de signaler la fin du fil. Les contenus déjà intégrés à la page ou détectés uniquement par leur libellé peuvent encore laisser des espaces. L’ancien compactage manuel reste disponible sur demande et peut perturber le défilement.

**Voir les épingles filtrées** affiche dans un panneau les dernières épingles retirées de la liste (100 au maximum par page, avec miniature si disponible). Les cartes déjà présentes dans la grille sont révélées avec un contour orange. La comparaison suspend le filtrage des nouveaux lots dans cet onglet. Après un changement de réglage, recharger Pinterest pour reconstruire les lots déjà traités.

L’option **Masquer les publicités** est activée par défaut. Elle masque les cartes identifiées par le champ `is_promoted` ou une mention publicitaire reconnue en français ou en anglais. La comparaison les révèle avec les épingles IA. Désactiver cette option laisse le filtre IA actif, y compris pour les publicités qui répondent aussi aux critères IA. La pause générale suspend les deux filtres. Les annonces restent téléchargées par Pinterest.

| Mode | Codes de digital_media_source_type |
| --- | --- |
| Déclaré | 11, 12, 17, 18 |
| Standard | 11, 12, 16, 17, 18 |
| Strict | 11, 12, 15, 16, 17, 18 |

Les codes proviennent du client web observé de Pinterest. Le code 15 est un ajout expérimental. Les images retouchées peuvent aussi être filtrées. Unslop ne classe pas les pixels, ne modifie pas les recommandations du compte et laisse visibles les épingles sans signal reconnu. La fiche principale reste consultable.

### Confidentialité et compatibilité

Le script de page filtre localement les réponses JSON des listes Pinterest prises en charge (fetch et XMLHttpRequest) et observe les réponses GraphQL sur Behance. Le script isolé lit aussi les données initiales et ajuste les cartes présentes dans la grille. Le panneau de comparaison peut charger des miniatures depuis i.pinimg.com à son ouverture. Seuls les réglages sont conservés dans le stockage local de Chrome.

Les domaines pris en charge sont dribbble.com, behance.net, pinterest.com, .fr, .ca, .co.uk, .de, .es et .it, y compris leurs sous-domaines. Les changements de structure du site, certaines annonces et les grilles virtualisées peuvent laisser passer des cartes ou créer des espaces pendant le défilement.

## Tests hors ligne

Avec Node.js et npm, exécuter `npm ci`, puis `npx playwright install chromium --no-shell` et `npm test`. Le test charge l’extension dans Chromium et simule les réponses de Pinterest, Behance et Dribbble. Utiliser `npm run package` pour reconstruire Unslop.zip avec zip.
