<script setup lang="ts">
import type { SceneKind } from '../../utils/og-scene';

defineProps<{
  title: string;
  category?: string;
  description?: string;
  imageKind: SceneKind;
}>();
</script>

<template>
  <div class="share">
    <div class="share__accent"></div>
    <div class="share__ring share__ring--outer"></div>
    <div class="share__ring share__ring--inner"></div>
    <div class="share__brand">zenika</div>
    <div class="share__main">
      <div class="share__content">
        <div v-if="category" class="share__category">{{ category }}</div>
        <div class="share__title">{{ title }}</div>
        <div v-if="description" class="share__description">{{ description }}</div>
      </div>
      <div class="share__visual" aria-hidden="true">
        <div class="share__visual-label">Première scène du cours</div>
        <div v-if="imageKind === 'kafka'" class="kafka-flow">
          <div class="kafka-node kafka-node--producer">
            <span class="kafka-mark">P</span><b>Producer</b>
          </div>
          <span class="kafka-arrow"></span>
          <div class="kafka-broker">
            <b>Broker</b>
            <div class="kafka-log">
              <span class="kafka-log-mark">01</span><span class="kafka-log-mark">02</span
              ><span class="kafka-log-mark">03</span><span class="kafka-log-mark">04</span>
            </div>
            <small>journal de messages</small>
          </div>
          <span class="kafka-arrow"></span>
          <div class="kafka-node kafka-node--consumer">
            <span class="kafka-mark">C</span><b>Consumer</b>
          </div>
        </div>
        <div v-else class="kube-machines">
          <div class="kube-machine">
            <b>Machine 1</b><span class="kube-pod">Pod A</span><span class="kube-pod">Pod B</span>
          </div>
          <div class="kube-machine kube-machine--down">
            <b>Machine 2 <span>×</span></b
            ><span class="kube-pod">Pod C</span><span class="kube-pod empty">Arrêté</span>
          </div>
          <div class="kube-machine">
            <b>Machine 3</b><span class="kube-pod">Pod D</span><span class="kube-pod">Pod E</span>
          </div>
        </div>
      </div>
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
  max-width: 560px;
}
.share__main {
  position: relative;
  display: flex;
  flex: 1;
  align-items: center;
  gap: 42px;
}
.share__visual {
  box-sizing: border-box;
  display: flex;
  width: 410px;
  height: 260px;
  flex-shrink: 0;
  flex-direction: column;
  justify-content: center;
  gap: 18px;
  padding: 22px;
  border: 1px solid #e8dce2;
  border-radius: 20px;
  background: #fafafb;
}
.share__visual-label {
  color: #75566a;
  font-size: 15px;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}
.kafka-flow {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  color: #342832;
}
.kafka-node {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-width: 74px;
  min-height: 84px;
  padding: 8px;
  border: 2px solid #d5bdcb;
  border-radius: 14px;
  background: #fff;
  font-size: 14px;
}
.kafka-mark {
  display: flex;
  width: 23px;
  height: 23px;
  align-items: center;
  justify-content: center;
  border-radius: 7px;
  background: #ef6680;
  color: #fff;
  font-size: 15px;
  font-weight: 800;
}
.kafka-node--consumer .kafka-mark {
  border-radius: 50%;
  background: #8c75df;
}
.kafka-arrow {
  position: relative;
  width: 20px;
  height: 2px;
  flex: none;
  background: #a56a86;
}
.kafka-arrow::after {
  position: absolute;
  top: -4px;
  right: 0;
  width: 8px;
  height: 8px;
  border-top: 2px solid #a56a86;
  border-right: 2px solid #a56a86;
  content: '';
  transform: rotate(45deg);
}
.kafka-broker {
  flex: 1;
  border-color: #dbb8ca;
  background: #f7eef3;
}
.kafka-broker small {
  color: #75566a;
  font-size: 11px;
}
.kafka-log {
  display: flex;
  align-items: center;
  gap: 3px;
  padding: 5px;
  border-radius: 7px;
  background: #f4eaf0;
}
.kafka-log-mark {
  display: flex;
  width: 26px;
  height: 24px;
  align-items: center;
  justify-content: center;
  border-radius: 3px;
  background: #e85c77;
  color: #fff;
  font-size: 9px;
  font-weight: 800;
}
.kafka-log-mark:nth-child(2n) {
  background: #a78be2;
}
.kube-machines {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 14px;
}
.kube-machine {
  display: flex;
  width: 102px;
  min-height: 116px;
  flex-direction: column;
  justify-content: center;
  gap: 8px;
  padding: 10px;
  border: 2px solid #e8dce2;
  border-radius: 12px;
  background: #fff;
  color: #342832;
  font-size: 12px;
}
.kube-pod {
  display: block;
  padding: 3px 4px;
  border-radius: 5px;
  background: #9b83de;
  color: #fff;
  font-size: 10px;
  font-weight: 700;
}
.kube-machine .kube-pod:nth-of-type(2) {
  background: #ef7187;
}
.kube-machine--down {
  border-color: #ed6d7f;
  background: #fff2f3;
  transform: translateY(8px);
}
.kube-machine--down b {
  color: #c44259;
}
.kube-machine--down b span {
  float: right;
  font-size: 20px;
  line-height: 12px;
}
.kube-machine--down .kube-pod.empty {
  border: 1px dashed #d88a98;
  background: transparent;
  color: #c44259;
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
