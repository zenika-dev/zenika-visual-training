<script setup lang="ts">
defineProps<{ title: string; category?: string; description?: string }>();
</script>

<template>
  <div class="share">
    <div class="share__accent"></div>
    <div class="share__ring share__ring--outer"></div>
    <div class="share__ring share__ring--inner"></div>
    <div class="share__brand">zenika</div>
    <div class="share__content">
      <div v-if="category" class="share__category">{{ category }}</div>
      <div class="share__title">{{ title }}</div>
      <div v-if="description" class="share__description">{{ description }}</div>
    </div>
  </div>
</template>

<style scoped>
.share {
  position: relative;
  display: flex;
  flex-direction: column;
  width: 100%;
  height: 100%;
  padding: 64px 72px;
  overflow: hidden;
  background: #171319;
  color: #fff;
  font-family: Inter, sans-serif;
}
.share__accent {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 10px;
  background: linear-gradient(90deg, #df2147, #a188ef);
}
.share__ring {
  position: absolute;
  border: 1px solid #6a445c;
  border-radius: 50%;
}
.share__ring--outer {
  right: -255px;
  bottom: -416px;
  width: 850px;
  height: 850px;
  background: radial-gradient(circle, #482237, #1d151f);
}
.share__ring--inner {
  right: -145px;
  bottom: -306px;
  width: 630px;
  height: 630px;
}
.share__brand {
  position: relative;
  font-size: 41px;
  font-weight: 700;
  letter-spacing: -2px;
}
.share__content {
  position: relative;
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: center;
  gap: 20px;
  max-width: 1000px;
}
.share__category {
  color: #ff8296;
  font-size: 24px;
  font-weight: 700;
}
.share__title {
  font-size: 68px;
  font-weight: 700;
  line-height: 1.04;
  letter-spacing: -2px;
}
.share__description {
  max-width: 880px;
  color: #e6dce7;
  font-size: 27px;
  line-height: 1.3;
}
</style>
