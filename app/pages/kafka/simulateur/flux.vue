<script setup lang="ts">
import { useHead, useSeoMeta } from '#imports';
import KafkaFluxSimulator from '../../../components/kafka-sim/KafkaFluxSimulator.vue';
import { favicon } from '../../../utils/favicon';

useHead({ link: [{ rel: 'icon', href: favicon('K') }] });
useSeoMeta({
  title: 'Simulateur Kafka · Flux · Zenika',
  description:
    'Simulateur interactif Kafka : configurez producers, partitions, consumer groups et simulez des incidents de production en direct.',
});
</script>

<template>
  <KafkaFluxSimulator />
</template>
