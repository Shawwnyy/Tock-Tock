// Conditions d'utilisation et charte de la discussion entre membres, motifs de signalement et messages d'erreur.
// CHAT_TERMS_VERSION doit être IDENTIQUE à chat_terms_version() dans supabase-chat.sql (un test le vérifie).
// Si le texte change de façon importante : change la version ici ET dans le SQL, puis relance le SQL : chaque membre devra réaccepter.

export const CHAT_TERMS_VERSION = '2026-12-03.1';

/** Adresse de contact de la personne qui modère (pour contester une décision). Laisse vide tant qu'elle n'est pas choisie. */
export const CHAT_CONTACT = '';

export const MIN_AGE = 15;
export const IMAGE_DELAY_MINUTES = 10;
export const MAX_MESSAGE = 1000;
export const PSEUDO_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{2,19}$/;
export const PSEUDO_HINT = '3 à 20 caractères : lettres sans accent, chiffres, tiret, point ou tiret bas. Pas ton nom de famille, ton e-mail ni ton numéro.';
export const validPseudo = (p: string): boolean => PSEUDO_RE.test(p) && !/^[0-9]+$/.test(p);

export interface TermsSection { id: string; title: string; items: string[] }

export const CHAT_TERMS_INTRO = 'La discussion est un espace entre membres de Tock Tock, pour s\'entraider et partager. Pour que ça reste un endroit sûr, ces règles sont à lire et à accepter avant d\'écrire ou d\'envoyer une image.';

export const CHAT_TERMS: TermsSection[] = [
  {
    id: 'qui', title: '1. Qui peut participer',
    items: [
      `Tu as au moins ${MIN_AGE} ans.`,
      'Tu es connecté·e avec un compte confirmé par code. Tu choisis un pseudo : ni ton nom de famille, ni ton e-mail, ni ton numéro de téléphone.',
      'Un compte, une personne. Tu ne te fais pas passer pour quelqu\'un d\'autre, ni pour la modération.',
    ],
  },
  {
    id: 'interdit', title: '2. Ce qui est interdit, dans les messages comme dans les images',
    items: [
      'La haine et la discrimination : propos ou images racistes, antisémites, islamophobes, xénophobes, sexistes, misogynes, homophobes, transphobes, validistes (moqueries sur un handicap ou une maladie, y compris psychique), grossophobes, ou visant une religion, une origine, un genre, une orientation sexuelle, un âge ou un physique.',
      'Le harcèlement : insultes, menaces, intimidation, moqueries répétées, insister auprès de quelqu\'un qui a dit non.',
      'Les contenus sexuels ou pornographiques, la nudité, les avances sexuelles non souhaitées. Tout contenu sexuel impliquant une personne mineure est interdit et peut être signalé aux autorités.',
      'La violence : images choquantes ou sanglantes, apologie de la violence, du terrorisme ou de crimes, négation de crimes contre l\'humanité.',
      'L\'incitation à l\'automutilation, au suicide, aux troubles alimentaires ou à la prise de produits dangereux. Si tu vas mal, tu peux en parler ici avec bienveillance ; ne pousse jamais quelqu\'un à se faire du mal.',
      'Dévoiler des informations privées sur quelqu\'un sans son accord : adresse, téléphone, photo, capture d\'une conversation privée, situation médicale.',
      'Le spam, la publicité, les arnaques, les liens suspects, la vente de produits ou de « cures », le recrutement.',
      'Les conseils médicaux présentés comme certains ou à la place d\'un professionnel, et les messages qui poussent à arrêter un traitement.',
      'Les contenus qui ne t\'appartiennent pas (droits d\'auteur) ou qui sont contraires à la loi.',
    ],
  },
  {
    id: 'images', title: '3. Les images',
    items: [
      'Une image par message. Les formats courants (JPEG, PNG, WebP) sont acceptés. L\'image est recompressée sur ton appareil avant l\'envoi : cela retire les informations cachées de la photo (lieu, appareil, date).',
      'Aucune image haineuse, raciste, sexiste, homophobe, sexuelle, violente ou choquante. Avant chaque envoi, tu confirmes que ton image respecte cette charte.',
      'Tu n\'envoies que des images qui t\'appartiennent ou que tu as le droit de partager. Pas de photo d\'une personne sans son accord, jamais de photo d\'un enfant, pas de pièce d\'identité, d\'ordonnance, de carte bancaire ni de capture d\'une conversation privée.',
      'Une image n\'est visible que par les membres qui peuvent voir le message : tout le salon, ou seulement les deux personnes d\'une conversation privée.',
      `Pour limiter les abus, l\'envoi d\'images n\'est possible que ${IMAGE_DELAY_MINUTES} minutes après ta première acceptation de ces règles.`,
      'Attention : aucune image n\'est analysée automatiquement. Elle peut être vue par des membres avant qu\'une vérification ait lieu : signale ce qui n\'est pas acceptable.',
    ],
  },
  {
    id: 'prive', title: '4. Les messages privés',
    items: [
      'Un premier message privé est une demande : l\'autre personne choisit de l\'accepter ou de la refuser. Aucune image n\'est possible avant l\'acceptation.',
      'Tu peux bloquer quelqu\'un à tout moment : cette personne ne peut plus t\'écrire et tu ne vois plus ses messages dans les salons. Elle n\'en est pas informée.',
      'La modération ne lit pas les messages privés, sauf ceux que l\'une des deux personnes signale.',
    ],
  },
  {
    id: 'moderation', title: '5. Signalement et modération',
    items: [
      'Chaque message a un bouton « Signaler ». Un message signalé par 3 membres, par un modérateur, ou pour un risque concernant un mineur, est masqué en attendant une vérification.',
      'Les signalements sont traités par une personne, pas 24 h sur 24, sans délai garanti. Ne compte pas sur la modération en cas d\'urgence.',
      'Ce qui peut arriver : suppression du message, suspension temporaire, exclusion définitive. Il n\'y a pas toujours d\'avertissement avant.',
      'Signaler à tort et de façon répétée pour nuire est aussi contraire à ces règles.',
      'Quand un message est signalé, une copie du message ou de l\'image est conservée pour la modération, même si tu le supprimes ensuite. Elle est effacée dès que le signalement est traité.',
      CHAT_CONTACT ? `Pour contester une décision : ${CHAT_CONTACT}.` : 'Les décisions sont prises par la personne qui gère le service.',
    ],
  },
  {
    id: 'urgence', title: '6. Urgences et santé',
    items: [
      'Cette discussion n\'est pas un service de soin ni d\'écoute professionnelle : les membres et la modération ne sont pas des soignants.',
      'Si tu penses à te faire du mal ou si quelqu\'un est en danger (en France) : 3114 (prévention du suicide, gratuit, 24 h sur 24), 15 (SAMU) ou 112 (urgence).',
      'Cyberharcèlement : 3018. Contenu illégal (pédocriminalité, terrorisme, haine…) : internet-signalement.gouv.fr (plateforme PHAROS).',
    ],
  },
  {
    id: 'donnees', title: '7. Tes données',
    items: [
      'Sont enregistrés : ton pseudo, la date à laquelle tu as accepté ces règles, tes messages, tes images, tes blocages, et les signalements que tu fais ou qui te concernent.',
      'Ce n\'est pas chiffré de bout en bout : la personne qui gère le service technique peut, techniquement, lire les messages, y compris privés. Ne partage jamais de mot de passe, d\'information bancaire ni de détail médical sensible.',
      'Ce que tu écris dans un salon est visible par tous les membres du chat, qui peuvent en faire une copie d\'écran.',
      'Tes bilans et tes données de santé dans Tock Tock ne sont jamais publiés dans la discussion et ne sont pas visibles des autres membres.',
      'Tu peux supprimer chacun de tes messages. « Quitter la discussion » (dans Mes réglages) efface ton pseudo, tes messages, tes images et tes conversations privées, qui disparaissent aussi pour l\'autre personne. Supprimer ton compte fait la même chose. Les sauvegardes techniques de l\'hébergeur peuvent en garder une copie pendant un temps limité.',
    ],
  },
  {
    id: 'reste', title: '8. Responsabilité et évolution',
    items: [
      'Chacun est responsable de ce qu\'il écrit et envoie. La discussion est proposée sans garantie de disponibilité et peut être suspendue.',
      'Les liens écrits dans les messages ne sont pas cliquables, volontairement : ne copie pas un lien venant d\'un inconnu.',
      'Ces règles peuvent changer ; tu devras alors les accepter de nouveau.',
    ],
  },
];

export const CHAT_CHECKS: { id: string; label: string }[] = [
  { id: 'lu', label: 'J\'ai lu les conditions ci-dessus et je les accepte.' },
  { id: 'age', label: `J'ai au moins ${MIN_AGE} ans.` },
  { id: 'haine', label: 'Je m\'engage à ne publier aucun message ni aucune image de haine, de racisme, de sexisme, de harcèlement, ni de contenu sexuel ou violent.' },
  { id: 'limites', label: 'Je comprends que mes messages et mes images peuvent être vus par d\'autres membres, que la discussion n\'est pas chiffrée de bout en bout et que la modération n\'est pas immédiate.' },
];

export const IMAGE_CONFIRM = 'Je confirme que cette image respecte la charte : ni haine, ni racisme, ni sexisme, ni contenu sexuel ou violent, et elle ne montre personne sans son accord.';
export const COMPOSER_REMINDER = 'Pas de haine, de racisme, de sexisme ni de contenu sexuel ou violent. Les liens ne sont pas cliquables.';

export const REPORT_REASONS: { id: string; label: string; help: string }[] = [
  { id: 'haine', label: 'Haine, racisme, sexisme, discrimination', help: 'Propos ou image qui attaquent des personnes à cause de ce qu\'elles sont.' },
  { id: 'harcelement', label: 'Harcèlement, insultes, menaces', help: 'Intimidation, acharnement, menaces.' },
  { id: 'sexuel', label: 'Contenu sexuel ou nudité', help: 'Image ou message sexuel, avances non souhaitées.' },
  { id: 'violence', label: 'Violence ou image choquante', help: 'Image sanglante, apologie de la violence.' },
  { id: 'mineurs', label: 'Mise en danger d\'un mineur', help: 'Le message est masqué tout de suite par précaution.' },
  { id: 'danger', label: 'Automutilation, suicide, danger', help: 'Incitation à se faire du mal. Si quelqu\'un est en danger : 3114 ou 112.' },
  { id: 'spam', label: 'Spam, publicité, arnaque', help: 'Message commercial, lien suspect.' },
  { id: 'autre', label: 'Autre', help: 'Autre chose qui ne respecte pas la charte.' },
];
export const reasonLabel = (id: string): string => REPORT_REASONS.find((r) => r.id === id)?.label ?? id;

/** Codes d'erreur du serveur (« chat:… ») -> phrases claires. */
export const CHAT_ERRORS: Record<string, string> = {
  not_connected: 'Connecte-toi pour utiliser la discussion.',
  session_gone: 'Ton compte n\'existe plus sur le serveur : reconnecte-toi avec un nouveau code.',
  no_profile: 'Accepte d\'abord les conditions de la discussion.',
  terms_outdated: 'Les conditions ont changé : accepte-les de nouveau pour continuer.',
  terms_stale: 'Cette page est périmée : recharge-la pour voir les conditions à jour.',
  terms_required: 'Coche toutes les cases pour continuer.',
  banned: 'Ton accès à la discussion est suspendu.',
  pseudo_format: `Pseudo invalide. ${PSEUDO_HINT}`,
  pseudo_reserved: 'Ce pseudo est réservé : choisis-en un autre.',
  pseudo_taken: 'Ce pseudo est déjà pris : choisis-en un autre.',
  empty: 'Écris un message ou ajoute une image.',
  too_long: `Message trop long (${MAX_MESSAGE} caractères au maximum).`,
  bad_text: 'Le message contient un caractère non permis.',
  no_channel: 'Ce salon n\'existe pas.',
  rate_burst: 'Doucement : attends quelques secondes avant d\'envoyer un autre message.',
  rate_window: 'Tu as envoyé beaucoup de messages : fais une petite pause.',
  rate_images: 'Tu as atteint la limite d\'images pour cette heure.',
  rate_reports: 'Tu as fait beaucoup de signalements en peu de temps : réessaie plus tard.',
  rate_blocks: 'Tu as atteint la limite de personnes bloquées.',
  duplicate: 'Tu viens d\'envoyer exactement ce message.',
  bad_image: 'Cette image n\'a pas pu être utilisée : réessaie avec une autre image.',
  image_locked: `Les images sont possibles ${IMAGE_DELAY_MINUTES} minutes après ton acceptation des règles.`,
  image_missing: 'L\'image n\'a pas pu être envoyée : réessaie.',
  not_found: 'Ce message ou cette conversation n\'existe plus.',
  own_message: 'Tu ne peux pas signaler ton propre message.',
  bad_reason: 'Choisis un motif de signalement.',
  cannot_dm: 'Tu ne peux pas écrire à cette personne.',
  dm_pending: 'Ta demande est en attente : la personne doit l\'accepter avant que tu puisses écrire de nouveau.',
  dm_respond_first: 'Accepte ou refuse d\'abord cette demande.',
  dm_quota: 'Tu as fait trop de demandes de messages privés aujourd\'hui : réessaie demain.',
  bad_state: 'Cette demande a déjà été traitée.',
  cannot_block_self: 'Tu ne peux pas te bloquer toi-même.',
  forbidden: 'Action réservée à la modération.',
  report_closed: 'Ce signalement a déjà été traité.',
  bad_action: 'Action inconnue.',
  bad_days: 'Durée de suspension invalide (1 à 3650 jours).',
};
