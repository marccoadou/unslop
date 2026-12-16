# Unslop pour Pinterest et Behance

## Installation dans Chrome

1. Ouvrir `chrome://extensions` et activer le mode développeur.
2. Cliquer sur **Charger l’extension non empaquetée** et sélectionner la racine du projet ou son sous-dossier `unslop`. Choisir un seul des deux pour éviter un double chargement. Pour la version ZIP, extraire l’archive et sélectionner le dossier contenant `manifest.json`.
3. Recharger les onglets Pinterest et Behance déjà ouverts. Épingler Unslop depuis le menu Extensions pour accéder aux réglages.

## Utilisation

Le bouton **Voir les épingles filtrées** ou **Voir les projets filtrés** apparaît en bas à gauche quand la grille contient des épingles masquées. Il affiche leur nombre dans la grille chargée. Cliquer pour les révéler avec un contour orange, puis sur **Réactiver le filtre** pour les masquer. La comparaison reste limitée à cet onglet jusqu’au rechargement. Pour désactiver le filtre partout sans contour, utiliser l’interrupteur du menu Unslop.

Le mode Standard est actif par défaut. Les réglages sont communs aux deux sites et s’appliquent aux onglets ouverts. Le compteur cumule les identifiants distincts masqués dans l’onglet depuis le chargement du document, y compris si le filtre est ensuite suspendu. Recharger la page le remet à zéro.

### Behance

Sur les grilles de projets Behance, le mode **Déclaré** utilise les outils et les tags disponibles. Le mode **Standard** ajoute des expressions dans le titre comme « Midjourney » ou « AI-generated ». Le mode **Strict** inclut aussi les mentions isolées « AI » et « IA ». La requête de recherche et les noms des auteurs sont ignorés.

Ces indices peuvent produire des faux positifs ou manquer des projets. Les résultats de recherche ne fournissent pas toujours les outils ou les tags. Unslop ne charge pas les fiches individuelles pour les récupérer. La comparaison permet de contrôler les résultats. Les cartes ajoutées pendant le défilement sont également analysées.

### Pinterest

| Mode | Codes de digital_media_source_type |
| --- | --- |
| Déclaré | 11, 12, 17, 18 |
| Standard | 11, 12, 16, 17, 18 |
| Strict | 11, 12, 15, 16, 17, 18 |

Les codes proviennent du client web observé de Pinterest. Le code 15 est un ajout expérimental. Les images retouchées peuvent aussi être filtrées. Unslop ne classe pas les pixels, ne modifie pas les recommandations du compte et laisse visibles les épingles sans signal reconnu. La fiche principale reste consultable.

### Confidentialité et compatibilité

Le script de page observe les réponses JSON de fetch et XMLHttpRequest sur Pinterest et les réponses GraphQL sur Behance. Le script isolé lit aussi les données initiales et ajuste les cartes présentes dans la grille. Aucune requête externe supplémentaire. Seuls le mode et l’état du filtre sont conservés dans le stockage local de Chrome.

Les domaines pris en charge sont behance.net, pinterest.com, .fr, .ca, .co.uk, .de, .es et .it, y compris leurs sous-domaines. Les changements de structure du site, certaines annonces et les grilles virtualisées peuvent laisser passer des cartes ou créer des espaces pendant le défilement.

## Tests hors ligne

Avec Node.js et npm, exécuter `npm ci`, puis `npx playwright install chromium --no-shell` et `npm test`. Le test charge l’extension dans Chromium et simule les réponses de Pinterest et Behance. Utiliser `npm run package` pour reconstruire Unslop.zip avec zip.
