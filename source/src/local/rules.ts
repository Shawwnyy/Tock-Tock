// Règles de Tock Tock, EXPLIQUÉES : chaque règle dit ce qui se passe et pourquoi, et se rattache à l'un des 5 principes.
// Toute modification de fond doit changer RULES_VERSION : la personne devra alors accepter à nouveau (versionnage).
import { authServer } from './gotrue';

export const RULES_VERSION = '2026-12-03.1';

export const RULES_CHANGES = [
  'Nouvelle discussion entre membres (section 14) : salons, messages privés sur demande acceptée et images, avec des conditions à accepter avant d\'écrire. La haine, le racisme, le sexisme, le harcèlement, les contenus sexuels et la violence sont interdits, dans les messages comme dans les images.',
  'Nouveaux graphiques dans « Mon espace » : courbes, calendrier annuel, jours de la semaine, effets des habitudes, badges et bilan de la semaine à exporter en image. Rien n\'est inventé : un jour sans bilan reste un vide.',
  'Comptes avec code reçu par e-mail : sans compte, tu gardes le bilan du jour, l\'historique (courbes et calendrier), l\'aide et l\'écoute, les règles, l\'export et la suppression de tes données. Un compte gratuit ouvre en plus les objectifs, le bien-être, l\'assistant, la bibliothèque, la discussion et « Mon espace ».',
  'Nouvelle sauvegarde en ligne, facultative et désactivée par défaut : elle ne part qu\'après ton accord explicite. Elle n\'est pas chiffrée de bout en bout (section 7).',
  'Tu peux arrêter la sauvegarde en ligne, la supprimer, ou supprimer ton compte depuis « Mon espace » (section 9). Tes bilans restent alors sur ton appareil.',
  'La connexion par téléphone (SMS) est supprimée : seule la connexion par e-mail reste (section 8).',
  'Le texte sur la durée du code a été rendu exact : la durée dépend du service de connexion, l\'écran n\'en annonce plus de précise.',
];

export type PrincipleId = 'donnees' | 'invention' | 'main' | 'humain' | 'honnete';
export interface Principle { id: PrincipleId; title: string; text: string }

/** Les 5 idées dont découlent toutes les règles : si une règle te semble étrange, cherche le principe qu'elle protège. */
export const PRINCIPLES: Principle[] = [
  { id: 'donnees', title: 'Tes données sont à toi', text: 'Tu les saisis, tu les exportes, tu les supprimes. Elles ne servent ni à la publicité ni à te classer : il n\'y a dans Tock Tock ni publicité ni suivi d\'audience.' },
  { id: 'invention', title: 'Rien n\'est inventé', text: 'Chaque chiffre, moyenne ou chronique vient de ce que tu as réellement saisi. Sans donnée, on affiche un vide plutôt qu\'un faux chiffre, et aucun code de vérification n\'est simulé.' },
  { id: 'main', title: 'Tu gardes la main', text: 'Tout est facultatif, modifiable et réversible autant que possible : tu peux sauter une question, passer en bilan rapide, exporter ou tout effacer.' },
  { id: 'humain', title: 'L\'humain d\'abord', text: 'Tock Tock n\'est ni un soignant ni une urgence. Face à une détresse, des ressources humaines passent avant tout le reste, et les décisions importantes (modération) sont prises et expliquées par des personnes.' },
  { id: 'honnete', title: 'Honnête sur ses limites', text: 'On te dit ce qui est testé ou non, ce qui n\'est pas protégé (un code PIN ne chiffre rien, et la sauvegarde en ligne n\'est pas chiffrée de bout en bout) et ce qu\'on ne promet pas (aucun délai de réponse garanti).' },
];

export interface Rule { rule: string; why: string; p: PrincipleId }
export interface RuleSection { id: string; title: string; scope?: string; intro: string; rules: Rule[] }

const online = !!authServer;

export const RULE_SECTIONS: RuleSection[] = [
  {
    id: 'nature', title: '1. Ce qu\'est (et n\'est pas) Tock Tock',
    intro: 'Un carnet de bord personnel, pour te connaître mieux. Rien de plus, rien de moins.',
    rules: [
      { p: 'humain', rule: 'Tock Tock n\'est pas un dispositif médical et ne pose aucun diagnostic.', why: 'Quelques chiffres saisis chaque jour ne suffisent pas à évaluer une santé. Une appli qui prétendrait le contraire te mettrait en danger.' },
      { p: 'humain', rule: 'Tock Tock ne remplace ni un soignant, ni un service d\'urgence.', why: 'En cas de détresse ou de danger, un humain formé peut agir ; pas une page web. La page « Aide » liste les services d\'écoute de ton pays.' },
      { p: 'main', rule: 'Tu restes libre de ne rien répondre : chaque question peut être passée.', why: 'Un suivi qui force à répondre finit par être abandonné, ou rempli de réponses inexactes.' },
    ],
  },
  {
    id: 'calcul', title: '2. Règles de calcul des moyennes',
    intro: 'Les moyennes sont exactes, jamais arrondies avant l\'affichage, et ne comptent que ce que tu as réellement répondu.',
    rules: [
      { p: 'invention', rule: 'Une question laissée vide n\'est jamais comptée comme zéro.', why: 'Ne pas répondre ne veut pas dire « tout va mal ». Compter 0 ferait baisser artificiellement tes moyennes les jours où tu as simplement manqué de temps.' },
      { p: 'invention', rule: 'Chaque réponse est ramenée sur 10 : (valeur − minimum) ÷ (maximum − minimum) × 10.', why: 'Une échelle 1-5 et une échelle 0-10 deviennent comparables. Ex. : 4 sur une échelle 1-5 vaut 7,5/10.' },
      { p: 'invention', rule: 'La moyenne d\'une catégorie est la moyenne de ses réponses numériques ; la moyenne générale est la moyenne des catégories qui ont des données.', why: 'Une catégorie de 8 questions ne doit pas peser plus qu\'une catégorie de 2. Exemple : Moral 8 et Joie 6 (émotionnel = 7) + Sommeil 4 (santé = 4) donne (7 + 4) ÷ 2 = 5,5 — et non 6.' },
      { p: 'invention', rule: 'La douleur, les textes, les oui/non et les indicateurs retirés de la moyenne ne sont jamais comptés.', why: 'Une douleur n\'est pas « une mauvaise note de moral » : la mélanger fausserait les deux. Elle a son propre suivi, séparé.' },
      { p: 'invention', rule: 'Sans aucune réponse numérique, la moyenne affiche « Moyenne indisponible ».', why: 'Mieux vaut un blanc honnête qu\'un chiffre inventé.' },
      { p: 'invention', rule: 'Si tu modifies, désactives ou supprimes un indicateur, les anciens bilans gardent la définition d\'origine.', why: 'Sinon, changer une échelle aujourd\'hui réécrirait ton passé et rendrait les courbes trompeuses.' },
      { p: 'invention', rule: 'Sur les graphiques, un jour sans bilan est un vide, jamais un zéro.', why: 'Relier des jours inconnus par une ligne ou les mettre à 0 raconterait une histoire fausse.' },
    ],
  },
  {
    id: 'chroniques', title: '3. Règles des chroniques de minuit',
    intro: 'Une chronique est un résumé de ta journée écrit à partir de ce que tu as saisi.',
    rules: [
      { p: 'invention', rule: 'La chronique n\'invente rien : elle ne reprend que tes réponses, tes notes et tes objectifs.', why: 'Un récit crédible mais inexact pourrait te faire douter de ton propre ressenti.' },
      { p: 'invention', rule: 'Sans données suffisantes, aucune chronique n\'est fabriquée.', why: 'Une « fausse » chronique remplie de généralités n\'aurait aucune valeur.' },
      { p: 'honnete', rule: 'Les jours passés sont rattrapés à l\'ouverture (14 jours maximum). Le jour en cours se génère à la demande.', why: 'Une chronique « de minuit » raconte une journée terminée. Au-delà de 14 jours, on évite de recréer en masse de vieux résumés que tu n\'as pas demandés.' },
      { p: 'donnees', rule: 'La douleur et les notes personnelles sont exclues du PDF de chronique par défaut.', why: 'Un PDF circule facilement (e-mail, impression). Les éléments les plus sensibles ne doivent y figurer que si tu le décides.' },
      { p: 'main', rule: 'Tu peux régénérer ou supprimer une chronique à tout moment ; ton bilan n\'est jamais touché.', why: 'La chronique est dérivée de tes données, pas l\'inverse.' },
    ],
  },
  {
    id: 'observations', title: '4. Règles des observations et séries',
    intro: 'Tock Tock décrit tes données ; il ne les interprète pas à ta place.',
    rules: [
      { p: 'invention', rule: 'Aucune observation avant 7 jours de bilans. Une tendance exige au moins 5 jours avec données sur chacune des deux périodes comparées.', why: 'Avec trop peu de jours, le hasard fait des « tendances ». Mieux vaut attendre.' },
      { p: 'invention', rule: 'Une étiquette n\'est comparée que si elle compte au moins 3 jours avec et 3 jours sans, et si l\'écart atteint 0,5 point.', why: 'On évite de t\'annoncer qu\'un événement « change tout » sur la base d\'un seul jour.' },
      { p: 'honnete', rule: 'Le lien sommeil/moral exige au moins 10 jours de données et se présente toujours comme un lien constaté, jamais une cause.', why: 'Deux choses qui varient ensemble ne s\'expliquent pas forcément l\'une l\'autre.' },
      { p: 'humain', rule: 'La série de jours se calcule en jours consécutifs avec bilan ; une pause remet la série en cours à zéro mais n\'efface ni la meilleure série ni tes données.', why: 'La série motive sans punir : il n\'y a ni classement, ni perte.' },
    ],
  },
  {
    id: 'objectifs', title: '5. Objectifs, étapes et petites victoires',
    intro: 'Pour avancer à ton rythme, sans pression ni comparaison.',
    rules: [
      { p: 'invention', rule: 'L\'avancement d\'un objectif se calcule uniquement à partir des étapes que tu coches.', why: '2 étapes faites sur 4 = 50 %, point. Aucun pourcentage « encourageant » inventé, et un objectif sans étape n\'affiche pas de pourcentage.' },
      { p: 'humain', rule: 'Un objectif non atteint n\'est pas un échec : tu peux le mettre en pause, le terminer ou l\'archiver, sans pénalité.', why: 'Culpabiliser fait abandonner. Les plans changent, et c\'est normal.' },
      { p: 'main', rule: 'Une échéance est un repère, pas une sanction : la dépasser ne supprime et ne bloque rien.', why: 'Tu décides si la date compte encore ; l\'application ne décide pas à ta place.' },
      { p: 'main', rule: 'Supprimer un objectif supprime ses étapes, mais jamais tes bilans.', why: 'Chaque donnée a son propre espace : retirer un projet ne doit pas effacer ton historique.' },
      { p: 'humain', rule: 'Tes petites victoires sont notées par toi et ne sont jamais comparées à celles des autres.', why: 'Noter ce qui va bien aide, à condition de ne pas devenir une course.' },
    ],
  },
  {
    id: 'bienetre', title: '6. Respiration, ancrage, assistant et bibliothèque',
    intro: 'Des outils pour se poser et s\'informer, à utiliser avec bon sens.',
    rules: [
      { p: 'humain', rule: 'Les exercices de respiration et d\'ancrage sont des outils de détente, pas un traitement.', why: 'Ils peuvent aider à se poser ; ils ne soignent pas une anxiété ou une dépression. Si cela ne suffit pas, parle à un professionnel.' },
      { p: 'main', rule: 'Tu peux arrêter un exercice à tout moment. Si tu te sens mal à l\'aise ou pris de vertige, reprends une respiration normale.', why: 'Ton ressenti passe avant la consigne.' },
      { p: 'honnete', rule: 'L\'assistant de cette version est un guide aux réponses écrites à l\'avance : il n\'utilise aucune intelligence artificielle et ne diagnostique rien.', why: 'Tu sais toujours qui te répond : un script relu et fixe, pas un modèle qui improvise.' },
      { p: 'humain', rule: 'Si tes mots évoquent une détresse, l\'assistant s\'interrompt et te montre d\'abord des ressources humaines.', why: 'Une personne qui va mal a besoin d\'un humain avant d\'avoir besoin d\'un exercice.' },
      { p: 'honnete', rule: 'Les articles de la bibliothèque informent ; ils ne remplacent pas l\'avis d\'un professionnel.', why: 'Un texte général ne connaît pas ta situation.' },
    ],
  },
  {
    id: 'confidentialite', title: '7. Confidentialité, sauvegardes et code PIN',
    intro: online ? 'Tes bilans sont dans ton navigateur. Ils ne partent sur un serveur que si tu actives toi-même la sauvegarde en ligne, réservée aux membres : sans cela, seule la connexion par code contacte un serveur.' : 'Cette version fonctionne sans serveur : tes données sont dans ton navigateur.',
    rules: [
      online
        ? { p: 'donnees', rule: 'Tes bilans, notes, douleur et objectifs restent sur ton appareil tant que tu n\'actives pas la sauvegarde en ligne. Sans elle, seule la connexion par code contacte le serveur.', why: 'La page n\'est autorisée (politique de sécurité du navigateur) à parler qu\'à ce seul service. La sauvegarde est désactivée par défaut et ne part qu\'après ton accord explicite, case à cocher comprise.' }
        : { p: 'donnees', rule: 'Rien n\'est envoyé sur Internet : la page est bloquée en réseau par sa propre politique de sécurité.', why: 'Tes bilans n\'ont pas à quitter ton appareil. Tu peux le vérifier : la page fonctionne sans connexion.' },
      { p: 'honnete', rule: online ? 'Vider les données du navigateur efface tout ce qui n\'est pas sauvegardé en ligne. Fais quand même des sauvegardes PDF régulières ; un rappel apparaît après 14 jours.' : 'Vider les données du navigateur efface tout. Fais des sauvegardes PDF régulières ; un rappel apparaît après 14 jours.', why: online ? 'Le service en ligne peut être interrompu (panne, maintenance, pause après une longue inactivité) : une copie PDF chez toi reste la plus sûre.' : 'Il n\'existe pas de copie ailleurs. C\'est le prix de la confidentialité totale.' },
      { p: 'donnees', rule: 'Le PDF de sauvegarde contient TOUTES tes données (bilans, notes, douleur, objectifs). Garde-le comme un document privé.', why: 'Une sauvegarde incomplète ne servirait à rien le jour où tu en as besoin ; mais elle est aussi sensible que l\'original.' },
      { p: 'donnees', rule: 'Le rapport PDF de période n\'inclut ni la douleur ni tes notes, sauf si tu les coches une par une.', why: 'Ce document est fait pour être montré (à un soignant, par exemple) : tu décides à chaque fois de ce que tu partages.' },
      ...(online ? [
        { p: 'donnees' as const, rule: 'La sauvegarde en ligne envoie tes bilans, objectifs, chroniques, petites victoires, indicateurs et préférences d\'affichage. Elle n\'envoie jamais ton code PIN, ta clé de discussion, tes messages d\'aide ni tes brouillons.', why: 'On n\'envoie que ce qu\'il faut pour retrouver ton suivi sur un autre appareil, rien de ce qui protège ou prolonge ta session locale.' },
        { p: 'honnete' as const, rule: 'La sauvegarde en ligne passe par une connexion chiffrée (HTTPS) et n\'est lisible que par ton compte, mais elle n\'est pas chiffrée de bout en bout : la personne qui gère le service peut techniquement la lire.', why: 'Mieux vaut le dire que promettre un secret absolu. Si cela te gêne, n\'active pas la sauvegarde en ligne : la sauvegarde PDF fonctionne sans aucun serveur.' },
        { p: 'main' as const, rule: 'Tu peux arrêter la sauvegarde en ligne, supprimer ce qui est en ligne ou supprimer ton compte à tout moment, depuis Mon espace.', why: 'Le consentement ne vaut que s\'il peut être retiré. Tes bilans restent sur ton appareil dans tous les cas.' },
        { p: 'honnete' as const, rule: 'Les suppressions ne sont pas transmises d\'un appareil à l\'autre : un élément supprimé sur un appareil peut revenir depuis un autre. Si deux appareils modifient en même temps, on fusionne en gardant le plus récent plutôt que de perdre un bilan.', why: 'Perdre un bilan est plus grave que d\'avoir à supprimer deux fois la même chose.' },
      ] : []),
      { p: 'honnete', rule: 'Le code PIN masque l\'écran à l\'ouverture, il ne chiffre pas les données.', why: 'Il protège contre un regard de passage, pas contre quelqu\'un qui sait ouvrir les outils du navigateur. Mieux vaut ne pas laisser d\'autres personnes utiliser ta session.' },
      { p: 'donnees', rule: 'Les tickets d\'aide sont enregistrés sur ton appareil et ne contiennent que ce que tu écris, plus (si tu coches la case) des informations techniques sans aucun contenu de bilan.', why: 'Demander de l\'aide ne doit jamais t\'obliger à exposer tes données personnelles.' },
    ],
  },
  {
    id: 'compte', title: '8. Compte, e-mail et code de connexion', scope: online ? undefined : 'Version reliée à un service de connexion uniquement',
    intro: 'Pas de mot de passe à retenir : tu prouves que l\'adresse est à toi grâce à un code envoyé par e-mail.',
    rules: [
      { p: 'main', rule: 'Un compte n\'est jamais obligatoire pour le suivi de base : le bilan du jour, l\'historique (courbes et calendrier), l\'aide et l\'écoute, les règles, l\'export et la suppression de tes données restent ouverts à tous.', why: 'Ton suivi, ton accès à de l\'aide et tes droits sur tes données ne doivent pas dépendre d\'un service en ligne.' },
      { p: 'honnete', rule: 'Un compte gratuit ouvre en plus les objectifs, les exercices de bien-être, l\'assistant, la bibliothèque, la discussion, le détail de l\'historique (observations, chroniques, rapport PDF), tes propres indicateurs et « Mon espace » (tableau de bord, profil, rappels, sauvegarde en ligne).', why: 'Ces outils s\'appuient sur un compte. Il est gratuit, sans mot de passe et sans publicité ; la liste est dite ici pour que rien ne soit une surprise.' },
      { p: 'honnete', rule: 'Le format de l\'adresse est vérifié avant tout envoi, et l\'écran te dit précisément ce qui ne va pas.', why: 'Une faute de frappe enverrait un code à un inconnu. Attention : un format valide ne prouve pas que l\'adresse existe, seul le code le prouve.' },
      { p: 'invention', rule: 'Le code est envoyé et vérifié par le serveur d\'authentification. L\'application ne le génère jamais, ne l\'affiche jamais et ne le simule jamais.', why: 'Si l\'application connaissait le code, n\'importe qui pourrait entrer à ta place. Un faux code donnerait une fausse impression de sécurité.' },
      { p: 'honnete', rule: 'Le code ne sert qu\'une fois et expire ; utilise toujours le dernier code reçu. Sa durée exacte dépend du service de connexion, l\'écran n\'en annonce donc pas de précise.', why: 'Limiter la durée limite le risque si quelqu\'un voit ton écran ou ta boîte de réception. On préfère ne pas afficher un chiffre que le service ne garantit pas.' },
      { p: 'humain', rule: 'Au plus un envoi par minute, et un nombre d\'essais limité (5 par code dans l\'écran, plus les limites du service).', why: 'Un code à 6 chiffres a un million de possibilités : sans limite, on pourrait le deviner au hasard, ou t\'inonder de messages.' },
      { p: 'humain', rule: 'Personne de Tock Tock ne te demandera jamais ton code, ni par e-mail, ni par message, ni par téléphone.', why: 'C\'est l\'arnaque la plus courante : quelqu\'un te demande « le code que tu viens de recevoir » pour entrer dans ton compte.' },
      { p: 'donnees', rule: 'Ton adresse n\'est jamais visible des autres membres et ne sert qu\'à te connecter.', why: 'Un identifiant de connexion n\'a pas à devenir une coordonnée publique.' },
      { p: 'donnees', rule: 'L\'écran de connexion ne dit jamais si une adresse possède déjà un compte.', why: 'Sinon n\'importe qui pourrait vérifier si une personne précise utilise Tock Tock.' },
      { p: 'honnete', rule: 'L\'application ne garde de ton identifiant que sa forme masquée (par exemple p•••••@exemple.fr). La session de connexion, fournie par le serveur, reste dans ce navigateur jusqu\'à ta déconnexion, et ses jetons peuvent contenir ton adresse.', why: 'Se déconnecter efface la session de l\'appareil et la révoque côté serveur. Sur un appareil partagé, déconnecte-toi toujours.' },
      { p: 'main', rule: 'Si ta session prend fin (renouvellement refusé, session révoquée), l\'application te le dit et repasse en mode sans compte. Tes bilans restent sur l\'appareil.', why: 'Perdre l\'accès à un compte ne doit jamais faire perdre ton suivi.' },
    ],
  },
  {
    id: 'droits', title: '9. Tes droits : voir, exporter, corriger, supprimer',
    intro: 'Tes données restent les tiennes, à tout moment.',
    rules: [
      { p: 'main', rule: 'Tu peux exporter tout ce que tu as saisi : sauvegarde PDF (restaurable) et CSV de tes réponses.', why: 'Pouvoir partir avec ses données est la meilleure garantie de ne pas être enfermé.' },
      { p: 'main', rule: 'Tu peux modifier tes réponses et supprimer tes objectifs, chroniques et petites victoires.', why: 'Se tromper ou changer d\'avis est normal : l\'outil doit suivre.' },
      { p: 'main', rule: '« Tout supprimer » (Réglages) efface définitivement les données de cet appareil, après confirmation en tapant SUPPRIMER.', why: 'C\'est irréversible : la confirmation évite l\'erreur de clic. Fais d\'abord une sauvegarde si tu hésites.' },
      { p: 'donnees', rule: 'Les PDF déjà téléchargés restent chez toi et sous ta responsabilité tant que tu les gardes.', why: 'Tock Tock ne peut pas les effacer à ta place : range-les, ou supprime-les si tu n\'en as plus besoin.' },
      { p: 'main', rule: online ? 'Depuis Mon espace, tu peux supprimer ta sauvegarde en ligne, ou ton compte et tout ce qui est en ligne, définitivement. Tes bilans restent sur ton appareil.' : 'Avec la version serveur, tu peux supprimer ton compte et tes données depuis les Réglages.', why: 'Quitter le service doit être aussi simple que s\'y inscrire.' },
      ...(online ? [{ p: 'main' as const, rule: 'L\'export et la suppression de tes données sur l\'appareil restent accessibles sans compte.', why: 'Un droit sur tes données ne doit pas être réservé aux membres.' }] : []),
    ],
  },
  {
    id: 'aide', title: '10. Règles d\'aide, de tickets et d\'urgence',
    intro: 'Le centre d\'aide sert aux questions et aux problèmes d\'utilisation.',
    rules: [
      { p: 'humain', rule: 'Un ticket n\'est pas un service d\'urgence. Si tu écris quelque chose qui évoque une détresse, des ressources d\'aide humaines s\'affichent aussitôt.', why: 'Un ticket peut attendre plusieurs jours ; une personne en détresse, non.' },
      { p: 'honnete', rule: 'Dans cette version locale, un ticket n\'est pas envoyé automatiquement : tu l\'exportes (PDF, copie ou e-mail) et tu le transmets.', why: 'Aucun serveur ne reçoit les tickets : annoncer un « envoi » serait mentir. Avec la version serveur, le ticket arrive directement dans la file du support.' },
      { p: 'honnete', rule: 'Aucun délai de réponse n\'est promis tant qu\'aucune équipe de support n\'est désignée.', why: 'Promettre un délai que personne ne tient est pire que ne rien promettre.' },
      { p: 'donnees', rule: 'Évite de mettre dans un ticket des mots de passe, codes (y compris le code de connexion) ou données de santé détaillées.', why: 'Un ticket circule : mieux vaut décrire le problème que recopier tes données.' },
    ],
  },
  {
    id: 'communaute', title: '11. Règles de la communauté', scope: 'Version serveur uniquement',
    intro: 'Ces règles s\'appliquent à la version avec comptes (dossier « source »). Elles sont listées ici pour que tu saches à quoi t\'attendre.',
    rules: [
      { p: 'humain', rule: 'Bienveillance : pas d\'insultes, de harcèlement, de menaces ni de discrimination.', why: 'Un espace de soutien ne fonctionne que si chacun s\'y sent en sécurité.' },
      { p: 'donnees', rule: 'Pas de données privées (les tiennes ou celles d\'autres personnes), pas d\'arnaque ni de publicité.', why: 'Ce qui est publié peut être lu par beaucoup de gens, et ne se retire pas toujours.' },
      { p: 'humain', rule: 'Pas de conseil médical présenté comme certain, pas d\'incitation à des pratiques dangereuses.', why: 'Un témoignage est précieux ; une prescription déguisée peut faire du mal.' },
      { p: 'humain', rule: 'Les réactions sont uniquement positives et il n\'y a aucun classement.', why: 'La comparaison et la course aux « likes » nuisent au bien-être.' },
      { p: 'humain', rule: 'Chaque contenu peut être signalé ; des humains examinent, expliquent leurs décisions, et tu peux faire appel.', why: 'Un filtre automatique se trompe : la décision finale doit être humaine et contestable.' },
      { p: 'honnete', rule: 'Les sanctions sont graduées (avertissement, restriction, suspension) et tracées.', why: 'Pour rester proportionnées et vérifiables.' },
      { p: 'humain', rule: 'La communauté est fermée aux moins de 15 ans ; l\'âge est déclaratif.', why: 'Protection des plus jeunes. Limite connue : l\'âge n\'est pas vérifié.' },
    ],
  },
  {
    id: 'ia', title: '12. Assistant avec intelligence artificielle', scope: 'Version serveur uniquement',
    intro: 'Dans la version serveur, l\'assistant peut s\'appuyer sur une IA. Elle est facultative et encadrée.',
    rules: [
      { p: 'main', rule: 'L\'IA est désactivée tant que tu ne l\'as pas activée toi-même, et tu peux la désactiver à tout moment.', why: 'Envoyer ses mots à un fournisseur externe est un choix personnel, pas une obligation pour utiliser l\'appli.' },
      { p: 'donnees', rule: 'Tu choisis ce qu\'elle peut lire (bilans, objectifs, chroniques, douleur) : rien n\'est partagé par défaut, et la mémoire de l\'assistant est désactivée par défaut.', why: 'Moins l\'IA en sait, moins il y a de données exposées : tu n\'ouvres que ce dont tu as besoin.' },
      { p: 'humain', rule: 'Avant tout envoi à l\'IA, ton message est analysé : en cas de détresse, des ressources humaines passent avant toute réponse automatique.', why: 'Une IA peut répondre à côté ; une personne en détresse mérite mieux qu\'un texte généré.' },
      { p: 'humain', rule: 'Les moins de 15 ans n\'ont pas accès à l\'IA d\'un fournisseur externe.', why: 'Protection des plus jeunes, appliquée par la base de données et pas seulement par l\'écran.' },
      { p: 'honnete', rule: 'L\'IA peut se tromper : ses réponses ne sont ni un avis médical ni une vérité.', why: 'Un texte fluide peut être faux. Vérifie, et parle à un professionnel pour toute question de santé.' },
    ],
  },
  ...(online ? [] : [{
    id: 'discussion', title: '13. Discussion et partage de bilan (nom#)', scope: 'Version discussion (avec le petit serveur)',
    intro: online ? 'Réservée aux membres connectés. Tu discutes avec des personnes que tu connais : ton nom# (par exemple Léo#18428) sert d\'adresse, et n\'est pas lié à ton e-mail.' : 'Discuter avec des personnes que tu connais, sans compte : ton nom# (par exemple Léo#18428) sert d\'adresse.',
    rules: [
      { p: 'humain', rule: 'La discussion est réservée aux 15 ans et plus : tu l\'affirmes en l\'activant.', why: 'Protection des plus jeunes. Limite connue : l\'âge est déclaratif, il n\'est pas vérifié.' },
      { p: 'donnees', rule: 'Il n\'y a ni annuaire ni salon public : on ne peut écrire qu\'à quelqu\'un dont on connaît le nom#.', why: 'Ainsi personne ne peut être contacté en masse par des inconnus. Le nom ET le numéro doivent correspondre.' },
      { p: 'donnees', rule: 'Ton nom# est un pseudonyme : le numéro est tiré au hasard et ne contient ni ton e-mail ni ton téléphone. C\'est une clé secrète gardée sur ton appareil, qui n\'est pas liée à ton compte et n\'est pas envoyée avec ta sauvegarde en ligne, et qui prouve que le numéro est le tien.', why: 'Personne ne peut écrire ou lire à ta place. Si tu vides les données du navigateur, la clé disparaît : tu auras alors un nouveau numéro.' },
      { p: 'donnees', rule: 'Personne ne voit ton bilan sans ton accord à chaque demande. Seules les moyennes du jour sont partagées ; la douleur et ta note ne partent que si tu les coches.', why: 'Ton bilan est ce que tu as de plus privé. Tu choisis, à chaque fois, ce que l\'autre peut voir. Un jour sans bilan s\'affiche « pas encore de bilan », jamais comme un zéro.' },
      { p: 'main', rule: '« Toujours autoriser » ne donne que les moyennes du jour et se retire d\'un clic.', why: 'Un accord pratique ne doit jamais devenir un accord oublié.' },
      { p: 'main', rule: 'Tu peux bloquer quelqu\'un à tout moment ; la personne bloquée n\'en est pas informée.', why: 'Se protéger ne doit pas déclencher de représailles.' },
      { p: 'honnete', rule: 'Les messages ne sont pas chiffrés de bout en bout : le relais les garde en mémoire (24 h au plus, effacés dès réception) et celui qui l\'héberge pourrait les lire. N\'écris ni mot de passe, ni code, ni information de santé détaillée.', why: 'Mieux vaut savoir ce qui n\'est pas protégé que croire à une confidentialité qui n\'existe pas.' },
      { p: 'humain', rule: 'La discussion n\'est pas un service d\'urgence : si tu écris des mots qui évoquent une détresse, des ressources d\'aide s\'affichent (ton message part quand même).', why: 'On n\'empêche personne de parler, mais on s\'assure qu\'il sache où trouver une aide humaine.' },
      { p: 'humain', rule: 'Bienveillance : pas d\'insultes, de harcèlement ni de menaces. Il n\'y a pas de modération humaine ici : c\'est pour cela que le blocage existe et qu\'on ne parle qu\'à des personnes qu\'on connaît.', why: 'Sans équipe pour intervenir, les protections doivent être dans tes mains.' },
      { p: 'honnete', rule: 'Un message n\'est livré que si la personne a activé la discussion et que le relais fonctionne. Il n\'y a pas d\'accusé de lecture, et si le relais est éteint, l\'écran le dit.', why: 'Annoncer « envoyé » quand rien n\'est arrivé serait mentir.' },
    ],
  } as RuleSection]),
  {
    id: 'membres', title: '14. Discussion entre membres (salons, messages privés, images)', scope: online ? undefined : 'Version reliée à un service de connexion uniquement',
    intro: 'Réservée aux membres connectés. Tu écris sous un pseudo ; les autres membres ne voient pas ton adresse e-mail. Avant ton premier message, tu lis et tu acceptes des conditions détaillées (elles s\'affichent dans la discussion et peuvent être relues dans « Mes réglages »).',
    rules: [
      { p: 'humain', rule: 'La discussion est réservée aux 15 ans et plus : tu l\'affirmes en acceptant les conditions.', why: 'Protection des plus jeunes. Limite connue : l\'âge est déclaratif, il n\'est pas vérifié.' },
      { p: 'main', rule: 'Rien ne s\'ouvre sans ton accord : tu dois lire les conditions jusqu\'en bas puis cocher quatre engagements. Si tu refuses, le reste de Tock Tock continue de fonctionner normalement.', why: 'Un accord qu\'on ne lit pas ne protège personne. Et la discussion ne doit jamais être une condition pour utiliser l\'outil.' },
      { p: 'humain', rule: 'Sont interdits, dans les messages comme dans les images : la haine, le racisme, le sexisme, l\'homophobie et toute discrimination, le harcèlement, les menaces, les contenus sexuels, la violence ou les images choquantes, et tout contenu qui met un mineur en danger.', why: 'Un espace où l\'on parle de son bien-être n\'a de valeur que si chacun s\'y sent en sécurité. Ces limites sont écrites noir sur blanc pour que chacun sache ce qui est refusé.' },
      { p: 'humain', rule: 'Un message privé commence par une demande : l\'autre personne doit l\'accepter avant que vous puissiez échanger, et aucune image ne passe avant cet accord.', why: 'Personne ne doit recevoir d\'image d\'un inconnu sans l\'avoir voulu. Refuser une demande est définitif pour cette conversation.' },
      { p: 'main', rule: 'Tu peux bloquer quelqu\'un à tout moment ; la personne bloquée n\'en est pas informée. Tu peux aussi signaler n\'importe quel message.', why: 'Se protéger ne doit pas déclencher de représailles.' },
      { p: 'humain', rule: 'Un message signalé par 3 membres, par un modérateur ou pour un risque concernant un mineur est masqué en attendant qu\'une personne le vérifie. La décision (classer, supprimer, suspendre) est humaine.', why: 'Un filtre automatique se trompe dans les deux sens : la décision finale doit venir d\'une personne.' },
      { p: 'honnete', rule: 'Les images ne sont analysées par aucun logiciel : elles peuvent être vues avant d\'être vérifiées. Pour limiter les abus, l\'envoi d\'images n\'est possible que 10 minutes après ta première acceptation des conditions, avec un nombre limité d\'envois par heure.', why: 'Promettre une détection automatique serait faux. On préfère te dire le risque et te donner le moyen de signaler.' },
      { p: 'donnees', rule: 'Chaque image est recompressée sur ton appareil avant l\'envoi, ce qui retire les informations cachées (lieu, appareil, date). Les images sont stockées de façon privée : seuls les membres qui voient le message peuvent les afficher.', why: 'Une photo peut révéler où tu habites sans que tu le saches.' },
      { p: 'donnees', rule: 'Les modérateurs ne lisent pas les conversations privées. Ils ne voient que ce qui a été signalé, par une copie gardée le temps du traitement puis effacée.', why: 'Modérer ne doit pas devenir surveiller.' },
      { p: 'honnete', rule: 'Les messages ne sont pas chiffrés de bout en bout : la personne qui gère le service technique pourrait, techniquement, les lire, y compris les messages privés. Ne partage jamais de mot de passe, d\'information bancaire ni de détail médical sensible.', why: 'C\'est une limite réelle, mieux vaut la connaître que la découvrir.' },
      { p: 'donnees', rule: '« Quitter la discussion » efface ton pseudo, tes messages, tes images et tes conversations privées. Supprimer ton compte fait la même chose.', why: 'Tu dois pouvoir tout retirer, sans démarche compliquée. Les sauvegardes techniques de l\'hébergeur peuvent en garder une copie un temps limité.' },
      { p: 'humain', rule: 'La discussion n\'est pas un service d\'urgence et personne n\'y est soignant. En cas de détresse ou de danger : 3114 (prévention du suicide, 24 h/24, gratuit) ou 112. Pour le harcèlement entre jeunes : 3018.', why: 'Un message sans réponse immédiate peut coûter cher. Les numéros sont humains, gratuits et joignables.' },
      { p: 'honnete', rule: 'Les messages apparaissent après quelques secondes (l\'écran se met à jour régulièrement) et la modération n\'est pas assurée 24 h sur 24 : aucun délai de réponse n\'est garanti.', why: 'Ne pas promettre un temps réel ou une présence que le service ne peut pas tenir.' },
    ],
  },
];

/** Texte brut des règles (pour le PDF de sauvegarde et la copie). */
export function rulesAsText(): string {
  const principles = PRINCIPLES.map((p, i) => `${i + 1}. ${p.title} : ${p.text}`).join('\n');
  const label = (id: PrincipleId) => PRINCIPLES.find((p) => p.id === id)!.title;
  return `LES 5 PRINCIPES\n${principles}\n\n` + RULE_SECTIONS.map((s) => `${s.title}${s.scope ? ` (${s.scope})` : ''}\n${s.intro}\n${s.rules.map((r) => `- ${r.rule}\n  Pourquoi : ${r.why}\n  Principe : ${label(r.p)}`).join('\n')}`).join('\n\n');
}
