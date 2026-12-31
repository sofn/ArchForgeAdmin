<script setup lang="ts">
import { useI18n } from "vue-i18n";
import Motion from "./utils/motion";
import { useRouter } from "vue-router";
import { message } from "@/utils/message";
import { loginRules } from "./utils/rule";
import TypeIt from "@/components/ReTypeit";
import { debounce } from "@pureadmin/utils";
import { useNav } from "@/layout/hooks/useNav";
import { useEventListener } from "@vueuse/core";
import type { FormInstance } from "element-plus";
import { $t, transformI18n } from "@/plugins/i18n";
import { useLayout } from "@/layout/hooks/useLayout";
import { useUserStoreHook } from "@/store/modules/user";
import { initRouter, getTopMenu } from "@/router/utils";
import { bg, avatar, illustration } from "./utils/static";
import { getCaptcha, getLoginConfig } from "@/api/user";
import { encryptPassword } from "@/utils/passwordCipher";
import { ref, toRaw, reactive, watch, onMounted } from "vue";
import { useRenderIcon } from "@/components/ReIcon/src/hooks";
import { useDataThemeChange } from "@/layout/hooks/useDataThemeChange";

import dayIcon from "@/assets/svg/day.svg?component";
import darkIcon from "@/assets/svg/dark.svg?component";
import Lock from "~icons/ri/lock-fill";
import User from "~icons/ri/user-3-fill";
import Info from "~icons/ri/information-line";
import Keyhole from "~icons/ri/shield-keyhole-line";

defineOptions({
  name: "Login"
});

const loginDay = ref(7);
const router = useRouter();
const loading = ref(false);
const checked = ref(false);
const disabled = ref(false);
const ruleFormRef = ref<FormInstance>();

const isCaptchaOn = ref(false);
/** server-admin's RSA public key (getConfig); the login password is encrypted with it. */
const rsaPublicKey = ref<string | null>(null);
const captchaImg = ref("");
const captchaCodeKey = ref("");

async function loadCaptcha() {
  const { code, data } = await getCaptcha();
  if (code === 0) {
    isCaptchaOn.value = data.isCaptchaOn;
    captchaCodeKey.value = data.captchaCodeKey ?? "";
    captchaImg.value = data.captchaCodeImg
      ? `data:image/jpeg;base64,${data.captchaCodeImg}`
      : "";
  }
}

async function loadLoginConfig() {
  const { code, data } = await getLoginConfig();
  if (code === 0) {
    isCaptchaOn.value = data.isCaptchaOn ?? false;
    rsaPublicKey.value = data.rsaPublicKey ?? null;
  }
  if (isCaptchaOn.value) {
    await loadCaptcha();
  }
}

loginRules.verifyCode = [
  {
    validator: (_rule, value, callback) => {
      if (!isCaptchaOn.value) {
        callback();
      } else if (!value) {
        callback(new Error(transformI18n($t("login.pureVerifyCodeReg"))));
      } else {
        callback();
      }
    },
    trigger: "blur"
  }
];

const { t } = useI18n();
const { initStorage } = useLayout();
initStorage();
const { dataTheme, themeMode, dataThemeChange } = useDataThemeChange();
dataThemeChange(themeMode.value);
const { title } = useNav();

const ruleForm = reactive({
  username: "",
  password: "",
  verifyCode: ""
});

/** 登录 TOTP 挑战只保存在当前页面内存中，绝不写入 cookie 或 storage。 */
const totpChallengeId = ref<string | null>(null);
const totpMode = ref<"code" | "recoveryCode">("code");
const totpCode = ref("");
const totpRecoveryCode = ref("");
const challengeError = ref("");

async function enterAfterLogin(passwordChangeRequired: boolean) {
  if (passwordChangeRequired) {
    totpChallengeId.value = null;
    disabled.value = true;
    await router.push("/account/password");
    return;
  }
  // 获取后端路由（仅在非受限的最终登录后初始化）
  await initRouter();
  disabled.value = true;
  void router.push(getTopMenu(true).path).then(() => {
    message(t("login.pureLoginSuccess"), { type: "success" });
  });
}

const onLogin = async (formEl: FormInstance | undefined) => {
  if (!formEl || totpChallengeId.value) return;
  await formEl.validate(async valid => {
    if (valid) {
      loading.value = true;
      try {
        // prod rejects a password it cannot decrypt; non-prod servers offer no key and accept it as typed
        if (!rsaPublicKey.value) {
          await loadLoginConfig().catch(() => undefined);
        }
        const password = await encryptPassword(
          ruleForm.password,
          rsaPublicKey.value
        );
        const response = await useUserStoreHook().loginByUsername({
          username: ruleForm.username,
          password,
          captchaCode: ruleForm.verifyCode,
          captchaCodeKey: captchaCodeKey.value
        });
        if (response.data.totpRequired) {
          totpChallengeId.value = response.data.challengeId;
          totpMode.value = "code";
          totpCode.value = "";
          totpRecoveryCode.value = "";
          challengeError.value = "";
          return;
        }
        await enterAfterLogin(response.data.passwordChangeRequired === true);
      } catch (cause) {
        message(
          cause instanceof Error && cause.message
            ? cause.message
            : t("login.pureLoginFail"),
          { type: "error" }
        );
        if (isCaptchaOn.value) {
          ruleForm.verifyCode = "";
          await loadCaptcha().catch(() => undefined);
        }
      } finally {
        disabled.value = false;
        loading.value = false;
      }
    }
  });
};

function resetTotpChallenge() {
  totpChallengeId.value = null;
  totpCode.value = "";
  totpRecoveryCode.value = "";
  totpMode.value = "code";
  challengeError.value = "";
}

async function backToPasswordLogin() {
  resetTotpChallenge();
  if (isCaptchaOn.value) {
    ruleForm.verifyCode = "";
    await loadCaptcha().catch(() => undefined);
  }
}

async function onVerifyTotp() {
  if (!totpChallengeId.value || loading.value) return;
  loading.value = true;
  challengeError.value = "";
  try {
    const challengeId = totpChallengeId.value;
    const request =
      totpMode.value === "code"
        ? { challengeId, code: totpCode.value.trim() }
        : { challengeId, recoveryCode: totpRecoveryCode.value.trim() };
    const response = await useUserStoreHook().verifyTotpChallenge(request);
    totpChallengeId.value = null;
    totpCode.value = "";
    totpRecoveryCode.value = "";
    await enterAfterLogin(response.data.passwordChangeRequired === true);
  } catch (cause) {
    const code = Number((cause as { code?: unknown } | undefined)?.code);
    const text =
      cause instanceof Error && cause.message
        ? cause.message
        : "验证失败，请重试";
    challengeError.value = text;
    message(text, { type: "error" });
    // 10138（TOTP_CHALLENGE_INVALID）：挑战过期、已被消费或5次尝试耗尽，需重新登录获取新挑战
    if (code === 10138 || text.includes("验证挑战无效")) {
      resetTotpChallenge();
      if (isCaptchaOn.value) {
        ruleForm.verifyCode = "";
        await loadCaptcha().catch(() => undefined);
      }
    }
  } finally {
    loading.value = false;
  }
}

const immediateDebounce: any = debounce(
  formRef => onLogin(formRef),
  1000,
  true
);
const immediateTotpDebounce: any = debounce(onVerifyTotp, 1000, true);

useEventListener(document, "keydown", ({ code }) => {
  if (
    ["Enter", "NumpadEnter"].includes(code) &&
    !disabled.value &&
    !loading.value
  ) {
    if (totpChallengeId.value) immediateTotpDebounce();
    else immediateDebounce(ruleFormRef.value);
  }
});

watch(checked, bool => {
  useUserStoreHook().SET_ISREMEMBERED(bool);
});
watch(loginDay, value => {
  useUserStoreHook().SET_LOGINDAY(value);
});

onMounted(() => {
  void loadLoginConfig();
});
</script>

<template>
  <div class="select-none">
    <img :src="bg" class="wave" />
    <div class="flex-c absolute right-5 top-3">
      <!-- 主题 -->
      <el-switch
        v-model="dataTheme"
        inline-prompt
        :active-icon="dayIcon"
        :inactive-icon="darkIcon"
        @change="dataThemeChange"
      />
    </div>
    <div class="login-container">
      <div class="img">
        <component :is="toRaw(illustration)" />
      </div>
      <div class="login-box">
        <div class="login-form">
          <avatar class="avatar" />
          <Motion>
            <h2 class="outline-hidden">
              <TypeIt
                :options="{ strings: [title], cursor: false, speed: 100 }"
              />
            </h2>
          </Motion>

          <el-form
            v-if="totpChallengeId"
            label-position="top"
            size="large"
            data-test="totp-challenge-form"
            @submit.prevent="onVerifyTotp"
          >
            <h3 class="mb-4 text-center text-base">双重验证</h3>
            <p class="mb-4 text-sm text-gray-600">
              请输入验证器6位动态验证码，或切换到24位恢复码完成登录。
            </p>
            <div v-if="challengeError" role="alert" class="mb-4 text-red-600">
              {{ challengeError }}
            </div>
            <el-radio-group v-model="totpMode" class="mb-4">
              <el-radio value="code">动态验证码</el-radio>
              <el-radio value="recoveryCode">恢复码</el-radio>
            </el-radio-group>
            <el-form-item v-if="totpMode === 'code'">
              <el-input
                v-model="totpCode"
                aria-label="动态验证码"
                placeholder="6位动态验证码"
                maxlength="6"
                inputmode="numeric"
                autocomplete="one-time-code"
                :disabled="loading"
              />
            </el-form-item>
            <el-form-item v-else>
              <el-input
                v-model="totpRecoveryCode"
                aria-label="恢复码"
                placeholder="24位恢复码"
                autocomplete="off"
                :disabled="loading"
              />
            </el-form-item>
            <el-button
              class="w-full mt-4!"
              type="primary"
              native-type="submit"
              :loading="loading"
              :disabled="loading"
              data-test="totp-submit"
            >
              验证并登录
            </el-button>
            <el-button
              class="w-full ml-0! mt-3"
              link
              :disabled="loading"
              data-test="totp-back"
              @click="backToPasswordLogin"
            >
              返回账号密码登录
            </el-button>
          </el-form>

          <el-form
            v-else
            ref="ruleFormRef"
            :model="ruleForm"
            :rules="loginRules"
            size="large"
          >
            <Motion :delay="100">
              <el-form-item
                :rules="[
                  {
                    required: true,
                    message: transformI18n($t('login.pureUsernameReg')),
                    trigger: 'blur'
                  }
                ]"
                prop="username"
              >
                <el-input
                  v-model="ruleForm.username"
                  clearable
                  :placeholder="t('login.pureUsername')"
                  :prefix-icon="useRenderIcon(User)"
                />
              </el-form-item>
            </Motion>

            <Motion :delay="150">
              <el-form-item prop="password">
                <el-input
                  v-model="ruleForm.password"
                  clearable
                  show-password
                  :placeholder="t('login.purePassword')"
                  :prefix-icon="useRenderIcon(Lock)"
                />
              </el-form-item>
            </Motion>

            <Motion v-if="isCaptchaOn" :delay="200">
              <el-form-item prop="verifyCode">
                <el-input
                  v-model="ruleForm.verifyCode"
                  clearable
                  :placeholder="t('login.pureVerifyCode')"
                  :prefix-icon="useRenderIcon(Keyhole)"
                >
                  <template v-slot:append>
                    <img
                      v-if="captchaImg"
                      :src="captchaImg"
                      alt="captcha"
                      class="h-10 cursor-pointer"
                      @click="loadCaptcha"
                    />
                  </template>
                </el-input>
              </el-form-item>
            </Motion>

            <Motion :delay="250">
              <el-form-item>
                <div class="w-full h-5 flex-bc">
                  <el-checkbox v-model="checked">
                    <span class="flex">
                      <select
                        v-model="loginDay"
                        :aria-label="t('login.pureRemember')"
                        :style="{
                          width: loginDay < 10 ? '10px' : '16px',
                          outline: 'none',
                          background: 'none',
                          appearance: 'none',
                          border: 'none'
                        }"
                      >
                        <option value="1">1</option>
                        <option value="7">7</option>
                        <option value="30">30</option>
                      </select>
                      {{ t("login.pureRemember") }}
                      <IconifyIconOffline
                        v-tippy="{
                          content: t('login.pureRememberInfo'),
                          placement: 'top'
                        }"
                        :icon="Info"
                        class="ml-1"
                      />
                    </span>
                  </el-checkbox>
                </div>
                <el-button
                  class="w-full mt-4!"
                  size="default"
                  type="primary"
                  :loading="loading"
                  :disabled="disabled"
                  @click="onLogin(ruleFormRef)"
                >
                  {{ t("login.pureLogin") }}
                </el-button>
              </el-form-item>
            </Motion>
          </el-form>
        </div>
      </div>
    </div>
    <div
      class="w-full flex-c absolute bottom-3 text-sm text-[rgba(0,0,0,0.6)] dark:text-[rgba(220,220,242,0.8)]"
    >
      Copyright © 2024-present
      <a
        class="hover:text-primary!"
        href="https://github.com/sofn/ArchForge"
        target="_blank"
        rel="noopener noreferrer"
      >
        &nbsp;{{ title }}
      </a>
    </div>
  </div>
</template>

<style scoped>
@import url("@/style/login.css");
</style>

<style lang="scss" scoped>
:deep(.el-input-group__append, .el-input-group__prepend) {
  padding: 0;
}
</style>
