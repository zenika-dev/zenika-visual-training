/*
 * Le site peut être servi ailleurs qu'à la racine (GitHub Pages le sert sous /zenika-visual-training/).
 * NuxtLink et les fichiers de _nuxt suivent tout seuls `app.baseURL` ; ce qui ne passe pas
 * par le routeur (image d'aperçu, liens écrits dans le Markdown) passe par ici.
 */
import { useRuntimeConfig } from '#imports';

export interface Base {
  /** Préfixe un chemin absolu du site : « /kafka » devient « /zenika-visual-training/kafka ». */
  withBase: (path: string) => string;
  /** Réécrit les liens absolus (href="/…") d'un fragment HTML. */
  rebaseHtml: (html: string) => string;
}

export function useBase(): Base {
  const base = useRuntimeConfig().app.baseURL.replace(/\/$/, '');
  return {
    withBase: (path) => (path.startsWith('/') ? base + path : path),
    rebaseHtml: (html) => (base ? html.replaceAll('href="/', `href="${base}/`) : html),
  };
}
