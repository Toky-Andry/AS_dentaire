# AS Dentaire • prototype monoposte

Version d’essai pour Windows x64, Node.js 24.13 et Microsoft Edge. Utiliser exclusivement des données fictives. La base n’est pas chiffrée, les sauvegardes automatiques et la traçabilité ne sont pas encore en place.

## Lancement

Double-cliquer sur AS-Dentaire.cmd. Laisser le terminal ouvert pendant la session. Si Edge ne s’ouvre pas automatiquement, ouvrir http://127.0.0.1:47821 dans un navigateur sur le même PC. Fermer le terminal avec Ctrl+C après utilisation. Fermer Edge seul laisse le service actif.

La fenêtre utilise Edge en mode application. La base SQLite reste dans data/prototype.sqlite. Le serveur Node écoute uniquement sur la boucle locale. Aucun hébergement distant ni accès Internet ne sont nécessaires après installation.

## Essai

1. Depuis Patients, créer une fiche fictive, puis utiliser Planifier.
2. Choisir la date, l’heure, la durée et le motif, puis enregistrer.
3. Dans Agenda, changer le statut du rendez-vous. Une annulation est définitive et libère le créneau.
4. Redémarrer pour vérifier la persistance.

## Développement

Depuis la racine sous PowerShell, utiliser npm.cmd ci pour réinstaller les dépendances sur un nouveau poste avec accès au registre npm. Sur ce poste, elles sont déjà installées.

- npm.cmd run check vérifie TypeScript.
- npm.cmd run build compile React et le CSS dans dist avec esbuild.
- npm.cmd test lance les tests sur des bases temporaires après compilation.
- npm.cmd run dev recompile puis lance le serveur local. Actualiser le navigateur après chaque compilation. Redémarrer le service pour les changements du backend ou des fichiers compilés.
- npm.cmd start ouvre la dernière compilation dans Edge.

## Limites

Un agenda partagé par tous les rendez-vous du poste. Un homonyme avec le même numéro ou deux homonymes sans téléphone sont considérés comme un doublon. Ce comportement doit être revu avant une utilisation réelle. Aucun module clinique, de paiement ou de gestion multiposte. La distribution native Tauri reste à réaliser. Chaque fenêtre hors démo demande une connexion.

## Tableau de bord et mode démo

Pour découvrir les écrans sans modifier la base locale, ouvrir AS-Dentaire-Demo.cmd ou exécuter npm.cmd run demo puis ouvrir http://127.0.0.1:47822. La démo utilise une base en mémoire avec huit patients fictifs. Les modifications disparaissent à l’arrêt du processus.

Le tableau de bord regroupe les visites du jour et les quatre prochaines visites prévues à partir de demain. Les boutons Arrivée, Commencer et Terminer font progresser chaque visite. La salle d’attente affiche les patients en attente et en consultation du jour. Dans Agenda, le crayon permet de déplacer une visite encore prévue. Un conflit conserve la réservation initiale.

Après une mise à jour, arrêter le service existant avec Ctrl+C puis le relancer pour servir les nouveaux fichiers.

## Comptes locaux

Au premier démarrage de la version persistante, la première personne qui configure le logiciel crée le compte administrateur. Effectuer cette étape sur un poste de confiance. Il n’existe aucun identifiant par défaut ni procédure de récupération du mot de passe. Utiliser un mot de passe unique de 12 à 128 caractères. Les mots de passe sont hachés avec Argon2id et un sel distinct par compte.

Depuis Personnel, l’administrateur crée, désactive et réactive des comptes Accueil ou Dentiste. Ces deux rôles disposent pour le moment des mêmes accès aux patients et aux rendez-vous. Le compte administrateur reste actif. Chaque désactivation invalide les sessions du compte sur le serveur. Les écrans ouverts contrôlent la session toutes les 30 secondes environ. La session se ferme après 15 minutes sans activité. Utiliser Déconnexion avant de quitter le poste. Les formulaires non enregistrés sont perdus à la déconnexion.

La base SQLite reste lisible directement par un utilisateur ayant accès au fichier. Protéger le poste Windows. Réserver cette version aux tests avec des données fictives. Le mode démo contourne uniquement la connexion de sa base temporaire séparée.
