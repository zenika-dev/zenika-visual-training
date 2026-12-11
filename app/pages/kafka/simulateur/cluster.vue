<script setup lang="ts">
import { useHead, useSeoMeta } from '#imports';
import KafkaClusterSimulator from '../../../components/kafka-sim/KafkaClusterSimulator.vue';
import { favicon } from '../../../utils/favicon';

useHead({ link: [{ rel: 'icon', href: favicon('K') }] });
useSeoMeta({
  title: 'Simulateur Kafka · Cluster & Élection · Zenika',
  description:
    'Simulateur interactif de cluster Kafka KRaft : brokers, réplication, ISR, High Watermark, élections de leader et pannes en direct.',
});
</script>

<template>
  <KafkaClusterSimulator />
</template>
