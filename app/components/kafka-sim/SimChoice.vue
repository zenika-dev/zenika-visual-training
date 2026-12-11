<script setup lang="ts" generic="T extends string">
/* Un réglage à quelques valeurs : contrôle segmenté, avec le nom du paramètre Kafka et une aide. */
import { computed } from 'vue';
import { Field, FieldDescription, FieldLabel } from '@ui-sdk/vue/field';
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from '@ui-sdk/vue/segmented-control';

const props = defineProps<{
  label: string;
  code?: string;
  help?: string;
  options: readonly { readonly value: T; readonly label: string; readonly description?: string }[];
}>();
const model = defineModel<T>({ required: true });

const description = computed(
  () => props.options.find((o) => o.value === model.value)?.description ?? props.help,
);

function choose(value: string | null): void {
  const option = props.options.find((o) => o.value === value);
  if (option) model.value = option.value;
}
</script>

<template>
  <Field class="sim-field">
    <FieldLabel class="sim-field__label">
      {{ label }} <code v-if="code">{{ code }}</code>
    </FieldLabel>
    <SegmentedControl class="sim-seg" :value="model" @value-change="choose">
      <SegmentedControlIndicator class="sim-seg__ind" />
      <SegmentedControlItem
        v-for="o in options"
        :key="o.value"
        class="sim-seg__item"
        :value="o.value"
        >{{ o.label }}</SegmentedControlItem
      >
    </SegmentedControl>
    <FieldDescription v-if="description" class="sim-field__help">{{
      description
    }}</FieldDescription>
  </Field>
</template>
