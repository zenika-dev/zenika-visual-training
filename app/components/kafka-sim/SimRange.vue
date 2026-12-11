<script setup lang="ts">
/* Un réglage numérique : curseur, avec la valeur lisible, le nom du paramètre Kafka et une aide. */
import { computed } from 'vue';
import { Field, FieldDescription, FieldLabel } from '@ui-sdk/vue/field';
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
} from '@ui-sdk/vue/slider';

const props = defineProps<{
  label: string;
  code?: string;
  help?: string;
  min: number;
  max: number;
  step: number;
  /** Affichage de la valeur (par défaut : le nombre). */
  format?: (v: number) => string;
}>();
const model = defineModel<number>({ required: true });
const shown = computed(() => (props.format ? props.format(model.value) : String(model.value)));

function change(value: number | readonly number[]): void {
  const v = typeof value === 'number' ? value : value[0];
  if (v !== undefined) model.value = v;
}
</script>

<template>
  <Field class="sim-field">
    <div class="sim-field__row">
      <FieldLabel class="sim-field__label">
        {{ label }} <code v-if="code">{{ code }}</code>
      </FieldLabel>
      <output class="sim-field__value">{{ shown }}</output>
    </div>
    <Slider
      class="sim-slider"
      :value="model"
      :min="min"
      :max="max"
      :step="step"
      thumb-alignment="edge"
      @value-change="change"
    >
      <SliderControl class="sim-slider__control">
        <SliderTrack class="sim-slider__track">
          <SliderIndicator class="sim-slider__ind" />
          <SliderThumb class="sim-slider__thumb" :aria-label="label" />
        </SliderTrack>
      </SliderControl>
    </Slider>
    <FieldDescription v-if="help" class="sim-field__help">{{ help }}</FieldDescription>
  </Field>
</template>
