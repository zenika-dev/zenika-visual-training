<script setup lang="ts">
/* Accueil du site : la liste des formations. */
import { NuxtLink } from '#components';
import { useHead, useSeoMeta } from '#imports';
import { defineOgImage } from '#og-image/app';
import { useJsonld } from '#jsonld';
import { createSitePathResolver } from '#site-config/app';
import { FORMATIONS } from '~~/formations';
import { favicon } from '../utils/favicon';
import { formationPath } from '../utils/paths';
import { courseSchema } from '../utils/course-schema';
import { sceneKind } from '../utils/og-scene';

const DESCRIPTION =
  'Des formations interactives où chaque notion devient une animation : ' +
  FORMATIONS.map((f) => f.titre).join(', ') +
  '.';

useHead({ link: [{ rel: 'icon', href: favicon('Z') }] });
const imageKind = sceneKind('kafka');
defineOgImage(
  'Formation.takumi',
  {
    title: 'Formations interactives',
    description: DESCRIPTION,
    imageKind,
  },
  {
    alt: 'Illustration des formations interactives Zenika',
  },
);
const resolveUrl = createSitePathResolver({ absolute: true, withBase: true });
useJsonld({
  '@context': 'https://schema.org',
  '@type': 'ItemList',
  itemListElement: FORMATIONS.map((formation, index) => ({
    '@type': 'ListItem',
    position: index + 1,
    item: courseSchema(formation, resolveUrl(formationPath(formation)).value),
  })),
});
useSeoMeta({
  title: 'Formations interactives · Zenika',
  description: DESCRIPTION,
  ogTitle: 'Formations interactives · Zenika',
  ogDescription: DESCRIPTION,
  ogType: 'website',
  ogLocale: 'fr_FR',
});
</script>

<template>
  <div class="site">
    <header class="site-hero">
      <div class="site-wrap">
        <div class="site-eyebrow">Zenika · formations</div>
        <h1>Formations interactives</h1>
        <p>
          Des cours interactifs où chaque notion devient une animation : on voit les messages
          circuler, les pods se déplacer, les pannes se réparer.
        </p>
      </div>
    </header>
    <main class="site-wrap site-grid">
      <NuxtLink v-for="f in FORMATIONS" :key="f.slug" :to="formationPath(f)" class="site-card">
        <span class="logo logo--lg" aria-hidden="true">{{ f.logo }}</span>
        <h2>{{ f.titre }}</h2>
        <small>{{ f.sousTitre }}</small>
        <p>{{ f.accroche }}</p>
        <span class="site-go">Découvrir →</span>
      </NuxtLink>
    </main>
    <footer class="site-wrap site-foot">Formations Zenika.</footer>
  </div>
</template>
