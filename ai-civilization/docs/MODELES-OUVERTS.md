# Quatre modèles ouverts — étude initiale

État au 28 décembre 2026. **Recherche documentaire préliminaire, aucune inférence réelle exécutée et aucun modèle connecté au jeu.** Aucun poids volumineux n’a été téléchargé. Ce document ne constitue pas une certification juridique ni un classement exhaustif des meilleurs modèles disponibles.

## Décision produit validée

Le propriétaire a choisi quatre modèles ouverts distincts plutôt que quatre abonnements aux fournisseurs propriétaires. Les noms des civilisations restent ceux du cahier des charges. Un clan nommé ChatGPTien n’implique donc pas une connexion à ChatGPT. Le jeu affiche actuellement « Modèles ouverts : non connectés » et fonctionne avec un secours à règles.

## Sources officielles effectivement consultées

| Famille / outil | Constat documentaire | Prudence nécessaire |
| --- | --- | --- |
| [Qwen3](https://github.com/QwenLM/Qwen3) | Le README décrit plusieurs tailles, dont 4B, et une variante Qwen3-4B-Instruct-2507. Il présente aussi l’exécution locale avec différents moteurs. | Comparer une variante instruction compacte avec les variantes plus récentes avant choix définitif. Vérifier la licence du checkpoint exact, pas seulement celle du dépôt. |
| [Phi](https://github.com/microsoft/PhiCookBook) | Le Cookbook officiel contient des exemples d’inférence locale, de quantification et de Phi-4-mini. | La licence et les capacités d’un exemple de code ne suffisent pas à certifier celles des poids. Mesurer la qualité des décisions JSON et du français. |
| [Olmo-core](https://github.com/allenai/OLMo-core) | Le dépôt actuel répertorie OLMo-2 et OLMo-3, dont des variantes 7B. Il documente l’inférence via Transformers et vLLM. | Le dépôt [OLMo historique](https://github.com/allenai/OLMo) se déclare dépassé et non actif. Ne pas baser la nouvelle architecture sur cet ancien moteur. Choisir une variante instruction, pas un modèle de base sans adaptation. |
| [Mistral](https://github.com/mistralai/mistral-inference) | Le dépôt officiel historique référence Mistral 7B Instruct v0.3 et distingue des licences non commerciales pour certains autres modèles. | Le moteur `mistral-inference` consulté est archivé. Ne pas le retenir comme nouvelle dépendance. Ne pas généraliser la licence d’un modèle Mistral à toute la famille ; comparer les variantes récentes accessibles avant sélection. |
| [llama.cpp](https://github.com/ggml-org/llama.cpp) | Le dépôt présente l’inférence CPU/GPU, la quantification et un serveur compatible avec le format d’API OpenAI. Le moteur indique une licence MIT. | « Compatible OpenAI » décrit le protocole, pas le fournisseur ou la licence des modèles. Vérifier le support exact de chaque architecture et de la quantification choisie. |

Ces sources sont des documents techniques consultés, pas des commandes exécutées ni des garanties de disponibilité d’un hébergeur gratuit. Les cartes de chaque checkpoint et leurs licences restent à vérifier avant distribution des poids ou activation commerciale.

## Architecture d’intégration prévue, non encore implémentée

1. Passerelle Node sur le même domaine que le client Web.
2. Un adaptateur par chef, lié à un identifiant de modèle distinct et à une mémoire séparée.
3. Un moteur d’inférence sur la machine du propriétaire ou sur un serveur approuvé. Le navigateur Android ne doit pas charger automatiquement quatre modèles de plusieurs milliards de paramètres.
4. Observations filtrées par clan ; aucun accès aux inventaires privés des autres civilisations.
5. File d’attente globale bornée et requêtes stratégiques espacées. Quatre dirigeants indépendants n’exigent pas quatre générations GPU au même instant.
6. Sortie limitée à un plan structuré : priorités, affectations, propositions de projets et résumé public. Aucune restitution d’un raisonnement interne.
7. Validation des effectifs, ressources, cibles et prérequis avant application. Expiration des réponses devenues obsolètes.
8. Secours local lors d’un arrêt, d’une latence excessive, d’une sortie invalide ou d’une saturation mémoire.

Pas de requête depuis le navigateur vers `localhost` pour atteindre une machine distante : ce serait la machine du visiteur. Les appels client utiliseront une route relative ; l’adresse de l’inférence sera configurée uniquement côté passerelle.

## Gratuité, quotas et dimensionnement

- **Aucun quota d’API gratuite certifié.** Une exécution autohébergée n’est pas une offre gratuite d’API : ses limites sont le matériel et la capacité configurée.
- Les abonnements de chat grand public ne donnent pas automatiquement accès à une API utilisable par le jeu.
- Un service d’inférence hébergé peut facturer calcul, mémoire et trafic même si les poids sont accessibles sans paiement.
- Un modèle de N milliards de paramètres quantifié théoriquement à 4 bits représente environ N/2 Go décimaux de données brutes pour les paramètres. C’est un **plancher approximatif**, pas la mémoire totale : métadonnées, format de quantification, contexte, cache KV, moteur et buffers s’ajoutent.
- Quatre modèles résidents augmentent fortement les besoins. Le chargement successif réduit la mémoire mais ajoute des latences. Aucun chiffre de débit, de RAM/VRAM minimale ou de fluidité n’est annoncé sans mesure.
- Pas d’inférence lourde prévue sur le service gratuit d’un site Web par simple hypothèse. Le jeu local en pause à la fermeture n’exige actuellement aucun service permanent.

## Porte de validation avant connexion réelle

Pour chaque checkpoint candidat, enregistrer :

- éditeur, nom exact, révision, origine et empreinte du fichier distribué ;
- licence des poids, droit commercial, redistribution et obligations de notice ;
- moteur et version compatibles, format et taille effective ;
- RAM, VRAM, contexte maximal retenu et temps de chargement observés ;
- latences médiane et haute sur les quatre clans, séparément et en file commune ;
- taux de décisions valides, délais, pannes et repli ;
- test d’absence de fuite d’informations entre clans ;
- budget maximal et politique d’arrêt si l’inférence est hébergée.

**Prochaine étape de ce chantier :** choisir quatre checkpoints compacts après vérification des licences et mesurer un seul adaptateur isolé avant d’en activer quatre. L’implémentation actuelle du jeu n’attend pas ce service pour faire vivre ses habitants.
