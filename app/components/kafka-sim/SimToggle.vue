<script setup lang="ts">
/* Un réglage activé ou non : interrupteur, avec le nom du paramètre Kafka et une aide. */
import { Field, FieldDescription, FieldLabel } from '@ui-sdk/vue/field';
import { Switch, SwitchThumb } from '@ui-sdk/vue/switch';

defineProps<{
  label: string;
  code?: string;
  help?: string;
}>();
const model = defineModel<boolean>({ required: true });
</script>

<template>
  <Field class="sim-field">
    <div class="sim-field__row">
      <FieldLabel class="sim-field__label">
        {{ label }} <code v-if="code">{{ code }}</code>
      </FieldLabel>
      <Switch v-model:checked="model" class="sim-switch">
        <SwitchThumb class="sim-switch__thumb" />
      </Switch>
    </div>
    <FieldDescription v-if="help" class="sim-field__help">{{ help }}</FieldDescription>
  </Field>
</template>
