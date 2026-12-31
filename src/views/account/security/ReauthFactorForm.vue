<script setup lang="ts">
import { ref } from "vue";

type FactorMode = "code" | "recoveryCode";

export interface ReauthFactorInput {
  password: string;
  mode: FactorMode;
  code: string;
  recoveryCode: string;
}

withDefaults(
  defineProps<{
    title: string;
    description: string;
    actionLabel: string;
    buttonType?: "primary" | "danger";
    loading?: boolean;
    disabled?: boolean;
    error?: string;
  }>(),
  { buttonType: "primary", loading: false, disabled: false, error: "" }
);

const emit = defineEmits<{
  submit: [value: ReauthFactorInput];
}>();

const password = ref("");
const mode = ref<FactorMode>("code");
const code = ref("");
const recoveryCode = ref("");

function handleSubmit() {
  emit("submit", {
    password: password.value,
    mode: mode.value,
    code: code.value,
    recoveryCode: recoveryCode.value
  });
}

function clearInputs() {
  password.value = "";
  code.value = "";
  recoveryCode.value = "";
}

defineExpose({ clearInputs });
</script>

<template>
  <el-card shadow="never" class="max-w-2xl">
    <template #header>{{ title }}</template>
    <p class="mb-4 text-sm text-gray-600">{{ description }}</p>
    <div v-if="error" role="alert" class="mb-4 text-red-600">{{ error }}</div>
    <el-form label-position="top" @submit.prevent="handleSubmit">
      <el-form-item label="当前密码">
        <el-input
          v-model="password"
          type="password"
          show-password
          autocomplete="current-password"
          :disabled="loading"
        />
      </el-form-item>
      <el-radio-group v-model="mode" class="mb-4">
        <el-radio value="code">动态验证码</el-radio>
        <el-radio value="recoveryCode">恢复码</el-radio>
      </el-radio-group>
      <el-form-item v-if="mode === 'code'" label="动态验证码">
        <el-input
          v-model="code"
          maxlength="6"
          inputmode="numeric"
          :disabled="loading"
        />
      </el-form-item>
      <el-form-item v-else label="恢复码">
        <el-input v-model="recoveryCode" :disabled="loading" />
      </el-form-item>
      <el-button
        :type="buttonType"
        :loading="loading"
        :disabled="disabled"
        @click="handleSubmit"
      >
        {{ actionLabel }}
      </el-button>
    </el-form>
  </el-card>
</template>
