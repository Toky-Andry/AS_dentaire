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

## Consultations fictives

Se connecter avec un compte Dentiste créé dans Personnel, puis choisir Patients → Dossier médical → Nouvelle consultation. Le mode démo ouvre aussi les dossiers fictifs. Chaque consultation est datée à l’enregistrement et conserve le nom du compte, les observations, les allergies, les antécédents et le plan de traitement saisis. Une nouvelle consultation reprend les allergies et les antécédents du dernier enregistrement. Elle ne modifie pas les entrées précédentes.

Les comptes Accueil et Administrateur ne peuvent pas consulter ces notes dans l’application. Ils voient toujours les informations administratives et le motif des rendez-vous. Éviter tout détail clinique dans ce champ. La base reste non chiffrée. Aucune donnée réelle ne doit être utilisée.

## Odontogramme

Le dossier médical affiche un odontogramme des dents permanentes et des dents de lait (numérotation FDI). Chaque dent prend la couleur de son dernier état connu. Cliquer sur une dent affiche son historique de soins, de la plus récente à la plus ancienne. Dans Nouvelle consultation, sélectionner une dent, choisir son état et saisir un soin facultatif, puis Ajouter à la consultation. Chaque consultation enregistre au plus un changement par dent. Une dent sans changement garde son état précédent. Changer de dent ou enregistrer la consultation inclut aussi la dernière saisie. Le bouton Retirer annule une modification pour cette consultation. La vue Dents de lait utilise des numéros distincts. Les pointillés indiquent les dents non évaluées. Le schéma reste à valider par le praticien.

## Facturation de démonstration

Les nouvelles factures utilisent des Ariary entiers. Les factures de l’ancienne version restent en centimes d’euro, consultables en lecture seule. Aucune conversion de devise n’est effectuée.

Dans Facturation, sélectionner Nouvelle facture, choisir un patient et ajouter les actes. Dans le même formulaire, renseigner le montant payé ou cliquer sur Tout payer, puis choisir le mode de paiement. Laisser le montant vide ou à zéro pour différer le paiement. Enregistrer la facture valide également le premier versement et ouvre son reçu. Ajouter un versement reste disponible sur les factures avec un solde à régler. Le mode de paiement est une indication manuelle sans connexion à une banque ou à un opérateur. Le versement est définitif dans cette version. Chaque reçu conserve le nom et le solde au moment du paiement. Cliquer sur son numéro pour le réimprimer.

Pour tester avec npm.cmd run demo, ouvrir la facture de Mia Exemple (68 000 Ar, dont 20 000 Ar déjà reçus). Les données de la démo sont temporaires. Les reçus sont des exemples sans valeur comptable.
