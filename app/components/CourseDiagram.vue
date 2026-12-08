<script setup lang="ts">
import kafkaScene from '../assets/diagrams/kafka-first-scene.png';
import kubernetesScene from '../assets/diagrams/kubernetes-first-scene.png';

defineProps<{ variant: string }>();
</script>

<template>
  <figure class="course-snapshot">
    <figcaption>Première scène du cours</figcaption>
    <img
      :src="variant === 'kubernetes' ? kubernetesScene : kafkaScene"
      :alt="
        variant === 'kubernetes'
          ? 'Machines Kubernetes et conteneurs, avec une machine arrêtée'
          : 'Producer, broker, journal de messages et consumer Kafka'
      "
    />
  </figure>
</template>

<style scoped>
.course-snapshot {
  box-sizing: border-box;
  width: 100%;
  margin: 0;
  padding: 14px;
  border: 1px solid #e8dce2;
  border-radius: 18px;
  background: #fffafc;
}
figcaption {
  margin: 2px 4px 10px;
  color: #75566a;
  font-size: 12px;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}
img {
  display: block;
  width: 100%;
  aspect-ratio: 1.76;
  border-radius: 12px;
  background: #fafafb;
  object-fit: contain;
}
</style>
