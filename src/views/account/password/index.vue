<script setup lang="ts">
import { onBeforeUnmount, onMounted, reactive, ref } from "vue";
import type { FormInstance, FormRules } from "element-plus";
import { changeMyPassword } from "@/api/profile";
import { getLoginConfig } from "@/api/user";
import { useUserStoreHook } from "@/store/modules/user";
import { assertOk } from "@/utils/http/envelope";
import { message } from "@/utils/message";
import { encryptPassword } from "@/utils/passwordCipher";

defineOptions({ name: "AccountPassword" });

const formRef = ref<FormInstance>();
const form = reactive({
  oldPassword: "",
  newPassword: "",
  confirmPassword: ""
});
const loadingConfig = ref(false);
const configReady = ref(false);
const saving = ref(false);
const error = ref("");
const rsaPublicKey = ref<string | null>(null);
const userStore = useUserStoreHook();

const rules: FormRules = {
  oldPassword: [{ required: true, message: "请输入当前密码", trigger: "blur" }],
  newPassword: [
    {
      validator: (_rule, value: string, callback) => {
        if (
          !/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,64}$/.test(value) ||
          new TextEncoder().encode(value).length > 72
        ) {
          callback(
            new Error(
              "新密码须为8–64个字符，包含大小写字母和数字，且不超过72字节"
            )
          );
        } else {
          callback();
        }
      },
      trigger: "blur"
    }
  ],
  confirmPassword: [
    {
      validator: (_rule, value: string, callback) => {
        if (!value || value !== form.newPassword) {
          callback(new Error("两次输入的新密码不一致"));
        } else {
          callback();
        }
      },
      trigger: "blur"
    }
  ]
};

function clearPasswords() {
  form.oldPassword = "";
  form.newPassword = "";
  form.confirmPassword = "";
}

async function loadConfig() {
  loadingConfig.value = true;
  configReady.value = false;
  error.value = "";
  try {
    const response = await assertOk(getLoginConfig());
    rsaPublicKey.value = response.data.rsaPublicKey ?? null;
    configReady.value = true;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "密码配置加载失败";
  } finally {
    loadingConfig.value = false;
  }
}

async function submit() {
  if (!configReady.value || saving.value || !formRef.value) return;
  saving.value = true;
  error.value = "";
  try {
    const valid = await formRef.value.validate().catch(() => false);
    if (!valid) return;
    if (rsaPublicKey.value && !globalThis.crypto?.subtle) {
      throw new Error("当前浏览器无法加密密码，请使用HTTPS或本机地址访问");
    }
    const [oldPassword, newPassword, confirmPassword] = await Promise.all([
      encryptPassword(form.oldPassword, rsaPublicKey.value),
      encryptPassword(form.newPassword, rsaPublicKey.value),
      encryptPassword(form.confirmPassword, rsaPublicKey.value)
    ]);
    const response = await assertOk(
      changeMyPassword({ oldPassword, newPassword, confirmPassword })
    );
    if (response.data !== true) throw new Error("密码修改未完成，请重试");
    clearPasswords();
    message("密码已修改，请重新登录", { type: "success" });
    await userStore.logOut({ remote: false });
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "密码修改失败";
  } finally {
    saving.value = false;
  }
}

onMounted(() => void loadConfig());
onBeforeUnmount(clearPasswords);
</script>

<template>
  <el-card v-loading="loadingConfig" shadow="never">
    <template #header>修改密码</template>
    <p class="mb-4">修改成功后，所有已登录会话将失效，请重新登录。</p>
    <el-alert
      v-if="userStore.passwordChangeRequired"
      type="warning"
      :closable="false"
      title="当前账号须先修改密码才能访问其他功能，修改成功后请使用新密码重新登录。"
      class="mb-4"
      data-test="password-change-required-hint"
    />
    <div v-if="error" role="alert" class="mb-4">
      <p>{{ error }}</p>
      <el-button v-if="!configReady" @click="loadConfig">重试</el-button>
    </div>
    <el-form
      ref="formRef"
      :model="form"
      :rules="rules"
      label-position="top"
      class="max-w-md"
      @submit.prevent="submit"
    >
      <el-form-item label="当前密码" prop="oldPassword">
        <el-input
          v-model="form.oldPassword"
          type="password"
          autocomplete="current-password"
          show-password
          :disabled="saving"
        />
      </el-form-item>
      <el-form-item label="新密码" prop="newPassword">
        <el-input
          v-model="form.newPassword"
          type="password"
          autocomplete="new-password"
          maxlength="64"
          show-password
          :disabled="saving"
        />
      </el-form-item>
      <p class="mb-4 text-sm">
        8–64个字符，包含大小写字母和数字，不超过72字节。
      </p>
      <el-form-item label="确认新密码" prop="confirmPassword">
        <el-input
          v-model="form.confirmPassword"
          type="password"
          autocomplete="new-password"
          maxlength="64"
          show-password
          :disabled="saving"
        />
      </el-form-item>
      <el-button
        type="primary"
        native-type="submit"
        :loading="saving"
        :disabled="!configReady || saving"
      >
        修改密码
      </el-button>
    </el-form>
  </el-card>
</template>
