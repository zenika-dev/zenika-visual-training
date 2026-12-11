import { defineGlossaire } from '~/utils/glossary';

export default defineGlossaire({
  browser: {
    motifs: [],
    titre: 'Navigateur',
    texte:
      'Exécute le front et gère les cookies selon leur portée. Un cookie `HttpOnly` est inaccessible au JavaScript, mais le navigateur continue à l’envoyer dans les requêtes admissibles.',
    lecon: 'sessions',
  },
  store: {
    motifs: [],
    titre: 'Magasin de sessions',
    texte:
      'Associe un identifiant opaque à un utilisateur et à une échéance. Les instances du backend peuvent partager ce magasin.',
    lecon: 'sessions',
  },
  idp: {
    motifs: [],
    titre: 'Fournisseur d’identité (IdP)',
    texte:
      'Vérifie l’identité de l’utilisateur et transmet une assertion à une application qui lui fait confiance. Sa propre session peut servir à plusieurs applications.',
    lecon: 'sso',
  },
  api: {
    motifs: [],
    titre: 'API protégée',
    texte:
      'Valide le justificatif présenté, puis décide si le sujet a le droit d’effectuer l’action. Dans OAuth 2.0, l’API reçoit un access token conçu pour elle.',
    lecon: 'jetons',
  },
});
