<script setup lang="ts">
defineProps<{
  title: string;
  description: string;
  diagram: 'kafka' | 'kubernetes' | 'index';
}>();

const partitions = [
  { id: '00', color: '#f3bb64' },
  { id: '01', color: '#f08c96' },
  { id: '02', color: '#b5a3f4' },
  { id: '03', color: '#f3bb64' },
];
</script>

<template>
  <div class="share">
    <div class="accent"></div>
    <div class="brand">zenika<span class="brand-point">.</span></div>
    <div class="copy">
      <div v-if="diagram !== 'index'" class="eyebrow">FORMATION INTERACTIVE</div>
      <div class="title">{{ title }}</div>
      <div class="description">{{ description }}</div>
    </div>
    <div class="figure">
      <svg viewBox="0 0 640 454" width="640" height="454" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <pattern id="grid" width="48" height="28" patternUnits="userSpaceOnUse">
            <path d="M0 14L24 0L48 14L24 28Z" fill="none" stroke="#ded5de" stroke-width="1" />
          </pattern>
        </defs>
        <rect x="22" y="46" width="596" height="365" rx="26" fill="url(#grid)" />
        <g v-if="diagram === 'kafka'" stroke-linejoin="round">
          <path
            d="M96 241L176 197M164 197L176 197L170 207M465 220L522 252M511 252L522 252L517 242"
            fill="none"
            stroke="#6c4ac4"
            stroke-width="3"
          />
          <path
            d="M184 164L326 83L464 163V251L326 332L184 251Z"
            fill="#a590e8"
            stroke="#382a53"
            stroke-width="2.5"
          />
          <path
            d="M184 164L326 83L464 163L326 245Z"
            fill="#dfd5fa"
            stroke="#382a53"
            stroke-width="2.5"
          />
          <path
            d="M326 245L464 163V251L326 332Z"
            fill="#b9a7ef"
            stroke="#382a53"
            stroke-width="2.5"
          />
          <g
            v-for="({ id, color }, index) in partitions"
            :key="id"
            :transform="`translate(${207 + index * 36} ${190 + index * 21})`"
          >
            <path
              d="M0 5L16 0L32 10V34L16 44L0 35Z"
              :fill="color"
              stroke="#382a53"
              stroke-width="1.5"
            />
          </g>
          <path
            d="M29 240L76 214L122 240V287L76 314L29 287Z"
            fill="#f3a5a9"
            stroke="#382a53"
            stroke-width="2.5"
          />
          <path
            d="M29 240L76 214L122 240L76 267Z"
            fill="#ffd7d8"
            stroke="#382a53"
            stroke-width="2.5"
          />
          <path
            d="M66 238H87L77 230M87 238L77 246"
            fill="none"
            stroke="#a51a41"
            stroke-width="3"
            stroke-linecap="round"
          />
          <path
            d="M522 258L569 232L615 258V305L569 332L522 305Z"
            fill="#f0bd73"
            stroke="#382a53"
            stroke-width="2.5"
          />
          <path
            d="M522 258L569 232L615 258L569 285Z"
            fill="#ffe1aa"
            stroke="#382a53"
            stroke-width="2.5"
          />
          <path
            d="M557 255L569 263L581 255M557 262L569 270L581 262"
            fill="none"
            stroke="#7d531c"
            stroke-width="3"
            stroke-linecap="round"
          />
        </g>

        <g v-if="diagram === 'kubernetes'" stroke-linejoin="round">
          <path
            d="M321 119V146M321 146L115 236M127 236L115 236L121 226M321 146L315 236M309 225L315 236L322 226M321 146L516 236M504 237L516 236L509 226"
            fill="none"
            stroke="#6c4ac4"
            stroke-width="3"
          />
          <path
            d="M263 70L321 38L379 70V107L321 140L263 107Z"
            fill="#a590e8"
            stroke="#382a53"
            stroke-width="2.5"
          />
          <path
            d="M263 70L321 38L379 70L321 103Z"
            fill="#e1d6fa"
            stroke="#382a53"
            stroke-width="2.5"
          />
          <path
            d="M309 68L320 62L331 68L320 74ZM309 75L320 81L331 75"
            fill="none"
            stroke="#5d3c9f"
            stroke-width="2.5"
          />
          <g
            v-for="(node, index) in [36, 236, 436]"
            :key="node"
            :transform="`translate(${node} 215)`"
          >
            <path
              d="M0 67L80 22L160 67V99L80 145L0 99Z"
              :fill="index === 1 ? '#efabb6' : '#b9a7ef'"
              stroke="#382a53"
              stroke-width="2.5"
            />
            <path
              d="M0 67L80 22L160 67L80 113Z"
              :fill="index === 1 ? '#fadbdf' : '#e1d6fa'"
              stroke="#382a53"
              stroke-width="2.5"
            />
            <g v-if="index !== 1">
              <path
                d="M51 53L79 37L107 53V76L79 92L51 76Z"
                fill="#f3b76d"
                stroke="#382a53"
                stroke-width="2"
              />
              <path
                d="M51 53L79 37L107 53L79 69Z"
                fill="#ffe1aa"
                stroke="#382a53"
                stroke-width="2"
              />
            </g>
            <path
              v-else
              d="M68 57L91 79M68 79L91 57"
              fill="none"
              stroke="#b22147"
              stroke-width="4"
              stroke-linecap="round"
            />
          </g>
          <path
            d="M356 212C400 158 459 159 500 213"
            fill="none"
            stroke="#6c4ac4"
            stroke-width="3"
            stroke-dasharray="6 6"
          />
          <path d="M489 205L500 213L498 200" fill="none" stroke="#6c4ac4" stroke-width="3" />
          <path
            d="M517 237L540 224L563 237V255L540 268L517 255Z"
            fill="#f492a4"
            stroke="#382a53"
            stroke-width="2"
          />
          <path
            d="M517 237L540 224L563 237L540 250Z"
            fill="#ffc7d0"
            stroke="#382a53"
            stroke-width="2"
          />
        </g>

        <g v-if="diagram === 'index'" stroke-linejoin="round">
          <path
            d="M99 236L223 162L348 233V287L223 359L99 287Z"
            fill="#a590e8"
            stroke="#382a53"
            stroke-width="2.5"
          />
          <path
            d="M99 236L223 162L348 233L223 307Z"
            fill="#ded4f8"
            stroke="#382a53"
            stroke-width="2.5"
          />
          <path
            d="M344 144L455 78L565 144V194L455 260L344 194Z"
            fill="#f3a5a9"
            stroke="#382a53"
            stroke-width="2.5"
          />
          <path
            d="M344 144L455 78L565 144L455 210Z"
            fill="#ffd7d8"
            stroke="#382a53"
            stroke-width="2.5"
          />
          <path
            d="M195 235H252M207 224H241M215 246H234"
            fill="none"
            stroke="#5d3c9f"
            stroke-width="4"
            stroke-linecap="round"
          />
          <path
            d="M431 137L455 123L479 137L455 151ZM431 146L455 160L479 146"
            fill="none"
            stroke="#a51a41"
            stroke-width="3"
          />
        </g>
      </svg>

      <template v-if="diagram === 'kafka'">
        <div class="label" style="top: 136px; left: 287px">Broker</div>
        <div class="label label--small" style="top: 168px; left: 268px">Partition 0</div>
        <div class="label label--small" style="top: 342px; left: 203px">Offsets 00 à 03</div>
        <div class="label" style="top: 322px; left: 22px">Producteur</div>
        <div class="label" style="top: 340px; left: 525px">Consumer</div>
        <div class="label label--small" style="top: 181px; left: 100px">écrit</div>
        <div class="label label--small" style="top: 206px; left: 492px">lit</div>
      </template>
      <template v-else-if="diagram === 'kubernetes'">
        <div class="label" style="top: 0; left: 251px">Déploiement</div>
        <div class="label label--small" style="top: 151px; left: 255px">3 réplicas</div>
        <div class="label label--small" style="top: 177px; left: 420px">pod recréé</div>
        <div class="label" style="top: 369px; left: 80px">Nœud 1</div>
        <div class="label label--failed" style="top: 369px; left: 244px">Nœud 2 en panne</div>
        <div class="label" style="top: 369px; left: 478px">Nœud 3</div>
      </template>
      <template v-else>
        <div class="label" style="top: 365px; left: 193px">Kafka</div>
        <div class="label" style="top: 267px; left: 400px">Kubernetes</div>
      </template>
    </div>
  </div>
</template>

<style scoped>
.share {
  position: relative;
  display: flex;
  width: 1200px;
  height: 630px;
  background: linear-gradient(125deg, #fffafb, #f3edf6);
  color: #201921;
  font-family: Inter, sans-serif;
}
.accent {
  position: absolute;
  top: 0;
  left: 0;
  width: 1200px;
  height: 10px;
  background: linear-gradient(90deg, #df2147, #bf1d67, #a188ef);
}
.brand {
  position: absolute;
  top: 47px;
  left: 64px;
  display: flex;
  font-size: 41px;
  font-weight: 900;
  letter-spacing: -2px;
}
.brand-point {
  color: #df2147;
}
.copy {
  position: absolute;
  top: 162px;
  left: 64px;
  display: flex;
  width: 444px;
  height: 305px;
  flex-direction: column;
  justify-content: center;
  gap: 20px;
}
.eyebrow {
  color: #ac1c46;
  font-size: 20px;
  font-weight: 800;
  letter-spacing: 2px;
}
.title {
  font-size: 71px;
  font-weight: 800;
  line-height: 1.02;
  letter-spacing: -3px;
}
.description {
  color: #5b475d;
  font-size: 29px;
  line-height: 1.3;
}
.figure {
  position: absolute;
  top: 99px;
  left: 510px;
  display: flex;
  width: 640px;
  height: 454px;
}
.label {
  position: absolute;
  color: #30243c;
  font-size: 22px;
  font-weight: 800;
}
.label--small {
  color: #58416e;
  font-size: 17px;
  font-weight: 700;
}
.label--failed {
  color: #a51a41;
  font-size: 18px;
}
</style>
