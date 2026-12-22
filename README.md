# e-Nify • prototype monoposte

Version d’essai pour Windows x64, Node.js 24.13 et Microsoft Edge. Utiliser exclusivement des données fictives. La version persistante nécessite le chiffrement Windows décrit ci-dessous. La traçabilité reste incomplète.

## Lancement

Double-cliquer sur e-Nify.cmd. Laisser le terminal ouvert pendant la session. Si Edge ne s’ouvre pas automatiquement, ouvrir http://127.0.0.1:47821 dans un navigateur sur le même PC. Fermer le terminal avec Ctrl+C après utilisation. Fermer Edge seul laisse le service actif.

La fenêtre utilise Edge en mode application. La base SQLite reste dans data/prototype.sqlite. Le serveur Node écoute uniquement sur la boucle locale. Aucun hébergement distant ni accès Internet ne sont nécessaires après installation.

Les listes Patients et Factures affichent les créations les plus récentes en haut. Le sélecteur permet de passer aux plus anciennes ou de trier par nom du patient. Modifier un dossier ou ajouter un versement ne change pas son ordre de création. Les articles et fournisseurs sont également classés par ajout récent. Les rendez-vous restent dans l’ordre horaire et les lots dans l’ordre de péremption.

La fiche patient accepte une adresse facultative. La facture affiche le nom et l’adresse actuels de la fiche, y compris en réimpression. Le numéro reste visible sous le titre. Le téléphone du cabinet et celui du patient acceptent le format local 032 00 000 00 ou international +261 32 00 000 00. La recherche accepte les deux écritures.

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

Pour découvrir les écrans sans modifier la base locale, ouvrir e-Nify-Demo.cmd ou exécuter npm.cmd run demo puis ouvrir http://127.0.0.1:47822. La démo utilise une base en mémoire avec huit patients fictifs. Les modifications disparaissent à l’arrêt du processus.

Le tableau de bord regroupe les visites du jour et les quatre prochaines visites prévues à partir de demain. Les boutons Arrivée, Commencer et Terminer font progresser chaque visite. La salle d’attente affiche les patients en attente et en consultation du jour. Dans Agenda, le crayon permet de déplacer une visite encore prévue. Un conflit conserve la réservation initiale.

Dans Agenda, le bouton Imprimer ouvre une feuille avec l’en-tête du cabinet et les rendez-vous non annulés du jour, triés par heure. Le bouton Imprimer de la feuille ouvre la boîte d’impression du navigateur.

Après une mise à jour, arrêter le service existant avec Ctrl+C puis le relancer pour servir les nouveaux fichiers.

## Comptes locaux

Au premier démarrage de la version persistante, la première personne qui configure le logiciel crée le compte Dentiste. Effectuer cette étape sur un poste de confiance. Il n’existe aucun identifiant par défaut ni procédure de récupération du mot de passe. Utiliser un mot de passe unique de 12 à 128 caractères. Les mots de passe sont hachés avec Argon2id et un sel distinct par compte.

Il existe deux rôles : Dentiste et Assistant dentaire. Le dentiste est le responsable du cabinet. Il gère tout : patients, rendez-vous, dossier médical, ordonnances, facturation, finances, stocks, sauvegardes, comptes et paramètres. L’assistant dentaire gère les patients, les rendez-vous, la facturation et les reçus. Il ne voit ni le dossier médical, ni les ordonnances, ni les stocks, ni les finances, ni les comptes, ni les paramètres du cabinet. Le premier compte créé à la configuration est le compte Dentiste. Depuis Personnel, le dentiste crée, désactive et réactive des comptes Assistant dentaire ou Dentiste. Chaque compte peut recevoir un nom affiché facultatif, par exemple « Dr Rakoto ». Ce nom signe les factures, les reçus, les ordonnances, les consultations et les mouvements de stock. Sans nom affiché, l’identifiant du compte apparaît à la place. Dans Personnel, le bouton Nom modifie le nom affiché d’un compte existant, y compris celui du dentiste. Les documents et consultations déjà enregistrés gardent le nom inscrit à ce moment. Le premier compte, celui du dentiste, reste toujours actif. Les autres comptes peuvent être désactivés. Chaque désactivation invalide les sessions du compte sur le serveur. Les écrans ouverts contrôlent la session toutes les 30 secondes environ. La session se ferme après 15 minutes sans activité. Utiliser Déconnexion avant de quitter le poste. Les formulaires non enregistrés sont perdus à la déconnexion. Une ancienne base est convertie automatiquement : les comptes Administrateur deviennent Dentiste et les comptes Accueil deviennent Assistant.

La base SQLite reste lisible directement par un utilisateur ayant accès au fichier. Protéger le poste Windows. Réserver cette version aux tests avec des données fictives. Le mode démo contourne uniquement la connexion de sa base temporaire séparée.

## Paramètres du cabinet

Le compte Dentiste ou la démo ouvre Paramètres dans le menu. Le nom du cabinet est obligatoire. L’adresse et le téléphone sont facultatifs. Ces informations forment l’en-tête des ordonnances, des factures et des reçus de paiement. L’assistant dentaire peut lire cet en-tête mais ne peut pas le modifier. Les valeurs restent fictives dans cette version.

## Consultations fictives

Se connecter avec le compte Dentiste, puis choisir Patients → Dossier médical → Nouvelle consultation. Le mode démo ouvre aussi les dossiers fictifs. Chaque consultation est datée à l’enregistrement et conserve le nom affiché du compte (ou son identifiant), les observations, les allergies, les antécédents et le plan de traitement saisis. Une nouvelle consultation reprend les allergies et les antécédents du dernier enregistrement. Elle ne modifie pas les entrées précédentes.

Le compte Assistant dentaire ne peut pas consulter ces notes dans l’application. Ils voient toujours les informations administratives et le motif des rendez-vous. Éviter tout détail clinique dans ce champ. Aucune donnée réelle ne doit être utilisée.

## Odontogramme

Le dossier médical affiche un odontogramme des dents permanentes et des dents de lait (numérotation FDI). Chaque dent prend la couleur de son dernier état connu. Cliquer sur une dent affiche son historique de soins, de la plus récente à la plus ancienne. Dans Nouvelle consultation, choisir ou saisir le plan de traitement, puis sélectionner une dent, choisir son état et choisir ou saisir un soin facultatif, puis Ajouter à la consultation. Chaque consultation enregistre au plus un changement par dent. Une dent sans changement garde son état précédent. Changer de dent ou enregistrer la consultation inclut aussi la dernière saisie. Le bouton Retirer annule une modification pour cette consultation. La vue Dents de lait utilise des numéros distincts. Les pointillés indiquent les dents non évaluées. Le champ Filtrer par date (jj/mm/aaaa) du dossier limite l’historique des consultations et les ordonnances au jour indiqué. Vider le champ affiche tout. Le schéma reste à valider par le praticien.

### Prothèse · Solonify

Dans Nouvelle consultation, ouvrir Prothèse · Solonify ou choisir le plan correspondant. Sélectionner les positions concernées sur une même arcade. Un second clic retire la position. Pour une prothèse complète, utiliser le bouton de sélection de toute l’arcade. Une consultation peut enregistrer un appareil et des soins individuels. Les états dentaires sont conservés. Le statut Prévu ne produit aucune ligne pour l’appareil. Le statut Réalisé propose un acte unique en facturation. Éviter de ressaisir le même appareil comme soin individuel ou acte manuel.

## Ordonnances

Dans le dossier médical, le bouton Nouvelle ordonnance ajoute un médicament avec sa présentation, sa posologie et sa durée. Le médicament se choisit dans une liste alphabétique d’environ 38 médicaments courants au cabinet dentaire : taper M affiche uniquement les noms commençant par M, sans distinction de casse ou d’accent, puis cliquer ou utiliser les flèches et Entrée. La liste n’est pas exhaustive : chaque champ accepte aussi une saisie libre. La présentation donne la forme et le volume, par exemple « sirop 100 ml » ou « bain de bouche 200 ml ». La posologie est la dose et la fréquence du médicament, par exemple « 1 comprimé toutes les 12 h » ou « 10 ml 3 fois par jour » ; elle propose aussi des fréquences en heures (toutes les 6 h, 8 h, 12 h, 24 h). La durée propose des valeurs courantes (de 1 jour à 3 mois) et accepte une saisie libre. Le bouton Imprimer ouvre une feuille propre. Le dentiste peut annuler une ordonnance avec un motif obligatoire de 300 caractères maximum. Une fois confirmée, cette action est définitive. Le dossier conserve les lignes originales, le motif, la date et l’auteur de l’annulation. La réimpression indique l’annulation et masque la signature. Les ordonnances déjà supprimées avant cette mise à jour ne sont pas récupérées. Les médicaments, présentations et posologies proposés sont des exemples fictifs. Les ordonnances restent réservées au compte Dentiste dans la version persistante.

## Facturation

Les nouvelles factures utilisent des Ariary entiers. Les factures de l’ancienne version restent en centimes d’euro, consultables en lecture seule. Aucune conversion de devise n’est effectuée.

Dans Facturation, sélectionner Nouvelle facture et choisir un patient. Sélectionner les soins réalisés dans la liste des consultations et compléter les montants. Une consultation sans soin dentaire peut proposer son plan, à confirmer seulement après réalisation. Un acte sélectionné reste lié à sa consultation et à sa dent. Une fois facturé, il disparaît des choix. Un nouveau soin sur la même dent lors d’une autre consultation reste disponible. Les factures antérieures et les actes manuels ne portent pas ce lien. Vérifier ces lignes avant de valider. Dans le même formulaire, renseigner le montant payé ou cliquer sur Tout payer, puis choisir le mode de paiement. Laisser le montant vide ou à zéro pour différer le paiement. Enregistrer la facture valide également le premier versement et ouvre son reçu. Ajouter un versement reste disponible sur les factures avec un solde à régler. Le mode de paiement est une indication manuelle sans connexion à une banque ou à un opérateur. Le versement est définitif dans cette version. Chaque reçu conserve le nom et le solde au moment du paiement. Cliquer sur son numéro pour le réimprimer. Le bouton Imprimer d’une facture ouvre une feuille avec l’en-tête du cabinet, les actes, le total, les versements et le solde, puis la boîte d’impression du navigateur.

Pour tester avec npm.cmd run demo, ouvrir la facture de Mia Exemple (68 000 Ar, dont 20 000 Ar déjà reçus). Les données de la démo sont temporaires. Les reçus sont des exemples sans valeur comptable.

## Finances

Accès réservé au compte Dentiste et à la démo. Le journal utilise les dates de Madagascar (UTC+3) et les montants en Ariary. Les versements sont comptés une seule fois à la date de réception, y compris les acomptes. Les anciennes factures en euros sont exclues. Le solde de la période est la différence entre les encaissements et les dépenses réglées enregistrées. Ce chiffre ne donne ni le solde bancaire ni le bénéfice comptable.

Sélectionner une barre pour filtrer par jour et cliquer à nouveau pour revenir au mois. Une dépense annulée reste dans le journal avec le compte qui l’a annulée. En démo, un versement de 20 000 Ar et une dépense de 7 500 Ar donnent un solde de 12 500 Ar.

## Stocks

En démo ou avec le compte Dentiste, ajouter un fournisseur dans Stocks → Fournisseurs, puis un article dans Articles. Choisir son unité et son seuil. Utiliser Entrée pour enregistrer une livraison. Pour un lot existant, reprendre son numéro, son fournisseur et sa date de péremption. Les dates et fournisseurs sont facultatifs. Les arrivages ne créent pas automatiquement de dépenses dans Finances.

Les lots les plus proches de leur échéance apparaissent en premier. L’alerte couvre les 30 prochains jours, date du jour comprise à Madagascar. Une date passée bloque la sortie pour utilisation et exclut le lot du disponible. Le retrait par le dentiste exige un motif. Les articles à zéro sont en rupture. Un stock positif inférieur ou égal au seuil déclenche une alerte de stock faible.

Le compte Dentiste gère les stocks : articles, fournisseurs, livraisons, sorties et retraits. Le compte Assistant dentaire n’accède pas à ce module. L’onglet Mouvements affiche les 100 dernières opérations, avec date, lot, quantité et compte. Les alertes apparaissent à l’ouverture ou à l’actualisation de la page Stocks.

Dans Nouvel article, saisir un nom libre ou choisir une suggestion avec la souris ou les flèches et Entrée. Une sélection propose une unité modifiable. Les unités déjà saisies restent disponibles pour les prochains articles.

## Sauvegardes locales

Hors démo, le serveur crée une archive à la création du premier compte et au démarrage si le cabinet est configuré. Toutes les deux heures, il sauvegarde les changements effectués depuis la dernière archive de la session. Avant de quitter, utiliser Sauvegarder maintenant pour inclure les dernières modifications.

## Chiffrement Windows et récupération

Sur Windows x64, installer les dépendances avec npm ci et compiler avec npm run build. La démo reste en mémoire. La version persistante utilise SQLite3 Multiple Ciphers (ChaCha20) et le fichier data/cabinet.dpapi lié au compte Windows. Utiliser le même profil Windows pour lancer le logiciel. Les clés de base et d’archive sont distinctes. Un programme exécuté sous ce profil peut accéder aux données. Protéger le compte et le disque.

### Ancienne installation en clair

1. Arrêter toutes les instances du serveur avec Ctrl+C. Fermer Edge seul ne suffit pas. Conserver une copie de secours du dossier data sur un support protégé.
2. Depuis le dossier du projet, exécuter npm run migrate une seule fois. Le programme sauvegarde la base, reconstruit une copie chiffrée puis vérifie son intégrité, ses références et les effectifs des tables avant de remplacer le fichier actif. Une interruption peut laisser un fichier migration-*.sqlite chiffré. Ne pas utiliser cette commande pour réparer une base chiffrée.
3. Relancer le logiciel, vérifier les dossiers et les soldes. L’ancienne clé data/backup.key est reprise si présente. Après contrôle de l’export, ranger cette ancienne clé hors du poste. Les anciennes copies en clair dans data/restored ou ailleurs restent à protéger séparément.

### Sauvegardes et changement de poste

Les archives AES-256-GCM de data/backups restent sur le même disque sans suppression automatique. Surveiller l’espace libre. La sauvegarde utilise une image SQLite en mémoire. Dans Sauvegardes, Restaurer une copie crée un fichier chiffré dans data/restored avec la clé locale et laisse la base active intacte.

1. Exporter la clé des archives une fois par installation avec npm run export-key -- E:\cabinet.key en adaptant le lecteur. Le fichier exporté est secret et non chiffré. Utiliser un support chiffré distinct des archives. L’export refuse d’écraser un fichier.
2. Copier régulièrement les fichiers .asd sur un autre support. La clé exportée sert à restaurer une archive, elle ne déverrouille pas directement le fichier SQLite. Sans cette clé et sans accès au profil d’origine, les archives sont inutilisables.
3. Sur le poste de destination, sous le profil Windows prévu, installer le projet puis exécuter npm run recover -- "F:\snapshot-….asd" "E:\cabinet.key" "D:\reprise" avec les chemins réels. Le dossier cible doit être inexistant. En cas d’échec, choisir un autre dossier pour réessayer.
4. Sur une installation neuve arrêtée, placer le dossier récupéré sous le nom data avant le premier démarrage. Ne jamais fusionner deux dossiers data. Contrôler les comptes, dossiers et soldes avant toute reprise.

## Plan proposé avant utilisation au cabinet

1. Annulation des ordonnances mise en place. Tester les copies sur une imprimante A4 et vérifier la lisibilité des mentions sur plusieurs pages.
2. Valider le transfert entre deux PC Windows distincts et les procédures de secours en conditions réelles.
3. Contrôler les anciennes factures non reliées et tester les actes manuels avec le cabinet.
4. Faire valider les listes de médicaments et les modèles de posologie par le dentiste. Tester sur des dossiers fictifs les deux rôles, les ordonnances longues et les impressions A4.
5. Préparer un installateur Windows hors ligne. Tester l’installation, le démarrage sans terminal, la mise à jour et le retour à la version précédente sur une copie de la base.
