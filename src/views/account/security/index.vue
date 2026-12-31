<script setup lang="ts">
import { onMounted, ref, type Ref } from "vue";
import {
  confirmTotp,
  disableTotp,
  getTotpStatus,
  rotateTotpRecovery,
  setupTotp
} from "@/api/profile";
import { getLoginConfig } from "@/api/user";
import { useUserStoreHook } from "@/store/modules/user";
import { assertOk } from "@/utils/http/envelope";
import { message } from "@/utils/message";
import { encryptPassword } from "@/utils/passwordCipher";
import ReauthFactorForm, {
  type ReauthFactorInput
} from "./ReauthFactorForm.vue";

defineOptions({ name: "AccountSecurity" });

type TotpStatus = {
  available: boolean;
  enabled: boolean;
  recoveryCodeCount: number;
};

type PendingSetup = {
  enrollmentId: string;
  secret: string;
  otpauthUri: string;
  expiresIn: number;
};

const userStore = useUserStoreHook();
const loading = ref(false);
const loadError = ref("");
const configReady = ref(false);
const rsaPublicKey = ref<string | null>(null);
const status = ref<TotpStatus | null>(null);

const setupPassword = ref("");
const setupLoading = ref(false);
const setupError = ref("");
const pendingSetup = ref<PendingSetup | null>(null);
const confirmCode = ref("");
const confirmLoading = ref(false);

const disableFormRef = ref<InstanceType<typeof ReauthFactorForm>>();
const rotateFormRef = ref<InstanceType<typeof ReauthFactorForm>>();
const disableLoading = ref(false);
const disableError = ref("");
const rotateLoading = ref(false);
const rotateError = ref("");

const recoveryDialogVisible = ref(false);
const recoveryCodes = ref<string[]>([]);
const recoverySaved = ref(false);
const recoveryLeaving = ref(false);

function errorMessage(cause: unknown): string {
  const data = (
    cause as { response?: { data?: Record<string, unknown> } } | undefined
  )?.response?.data;
  const detail = data?.detail ?? data?.message;
  if (typeof detail === "string" && detail) return detail;
  if (cause instanceof Error && cause.message) return cause.message;
  return "操作失败，请重试";
}

async function runExclusive(
  loadingRef: Ref<boolean>,
  errorRef: Ref<string>,
  task: () => Promise<void>
) {
  if (loadingRef.value) return;
  loadingRef.value = true;
  errorRef.value = "";
  try {
    await task();
  } catch (cause) {
    // 调用方自行决定保留哪些表单状态（如 pendingSetup 在确认失败时保留以便重试）
    errorRef.value = errorMessage(cause);
  } finally {
    loadingRef.value = false;
  }
}

async function encryptReauthPassword(password: string): Promise<string> {
  if (!password.trim()) throw new Error("请输入当前密码");
  if (rsaPublicKey.value && !globalThis.crypto?.subtle) {
    throw new Error("当前浏览器无法加密密码，请使用HTTPS或本机地址访问");
  }
  return encryptPassword(password, rsaPublicKey.value);
}

function factorBody(input: ReauthFactorInput) {
  if (input.mode === "code") {
    const value = input.code.trim();
    if (!/^[0-9]{6}$/.test(value)) throw new Error("请输入6位数字动态验证码");
    return { code: value };
  }
  const value = input.recoveryCode.trim();
  if (!/^[A-Za-z0-9_-]{24}$/.test(value))
    throw new Error("恢复码须为24位字母、数字或-_字符");
  return { recoveryCode: value };
}

function showRecoveryCodes(codes: string[]) {
  if (!Array.isArray(codes) || codes.length === 0) {
    throw new Error("服务端未返回恢复码，请勿继续操作");
  }
  recoveryCodes.value = [...codes];
  recoverySaved.value = false;
  recoveryDialogVisible.value = true;
}

async function loadPage() {
  await runExclusive(loading, loadError, async () => {
    const [config, totpStatus] = await Promise.all([
      assertOk(getLoginConfig()),
      assertOk(getTotpStatus())
    ]);
    rsaPublicKey.value = config.data.rsaPublicKey ?? null;
    configReady.value = true;
    status.value = totpStatus.data;
  });
}

async function startSetup() {
  if (!configReady.value) return;
  await runExclusive(setupLoading, setupError, async () => {
    const password = await encryptReauthPassword(setupPassword.value);
    const response = await assertOk(setupTotp({ password }));
    pendingSetup.value = response.data;
    confirmCode.value = "";
    setupPassword.value = "";
  });
}

async function submitConfirm() {
  const setup = pendingSetup.value;
  if (!setup) return;
  await runExclusive(confirmLoading, setupError, async () => {
    const code = confirmCode.value.trim();
    if (!/^[0-9]{6}$/.test(code)) throw new Error("请输入6位数字动态验证码");
    const response = await assertOk(
      confirmTotp({ enrollmentId: setup.enrollmentId, code })
    );
    const codes = response.data.recoveryCodes;
    pendingSetup.value = null;
    confirmCode.value = "";
    showRecoveryCodes(codes);
  });
}

function cancelPendingSetup() {
  if (confirmLoading.value) return;
  pendingSetup.value = null;
  confirmCode.value = "";
  setupError.value = "";
}

async function submitDisable(input: ReauthFactorInput) {
  if (!configReady.value) return;
  await runExclusive(disableLoading, disableError, async () => {
    const password = await encryptReauthPassword(input.password);
    const factor = factorBody(input);
    const response = await assertOk(disableTotp({ password, ...factor }));
    if (response.data !== true) throw new Error("解绑未完成，请重试");
    disableFormRef.value?.clearInputs();
    message("双重验证已解绑，请重新登录", { type: "success" });
    await userStore.logOut({ remote: false });
  });
}

async function submitRotate(input: ReauthFactorInput) {
  if (!configReady.value) return;
  await runExclusive(rotateLoading, rotateError, async () => {
    const password = await encryptReauthPassword(input.password);
    const factor = factorBody(input);
    const response = await assertOk(
      rotateTotpRecovery({ password, ...factor })
    );
    const codes = response.data.recoveryCodes;
    rotateFormRef.value?.clearInputs();
    showRecoveryCodes(codes);
  });
}

async function confirmRecoverySaved() {
  if (!recoverySaved.value || recoveryLeaving.value) return;
  recoveryLeaving.value = true;
  try {
    // 恢复码明文只保留到用户确认；绑定/轮换已在服务端撤销全部会话
    recoveryCodes.value = [];
    recoveryDialogVisible.value = false;
    recoverySaved.value = false;
    await userStore.logOut({ remote: false });
  } finally {
    recoveryLeaving.value = false;
  }
}

onMounted(() => void loadPage());
</script>

<template>
  <div v-loading="loading" class="p-4">
    <div v-if="loadError" role="alert" class="mb-4">
      <p>{{ loadError }}</p>
      <el-button @click="loadPage">重试</el-button>
    </div>

    <el-alert
      v-if="status && !status.available"
      type="info"
      :closable="false"
      title="当前系统未开启双重验证功能"
      class="mb-4"
    />

    <template v-if="status && status.available">
      <div v-if="!status.enabled" data-test="setup-panel">
        <el-card shadow="never" class="mb-4 max-w-2xl">
          <template #header>绑定双重验证（TOTP）</template>
          <p class="mb-4 text-sm text-gray-600">
            先输入当前登录密码完成再认证，然后使用验证器扫描或输入密钥并填写6位动态验证码完成绑定。绑定成功后所有会话需要重新登录。
          </p>
          <div v-if="setupError" role="alert" class="mb-4 text-red-600">
            {{ setupError }}
          </div>
          <el-form
            v-if="!pendingSetup"
            label-position="top"
            @submit.prevent="startSetup"
          >
            <el-form-item label="当前密码">
              <el-input
                v-model="setupPassword"
                type="password"
                show-password
                autocomplete="current-password"
                :disabled="setupLoading"
              />
            </el-form-item>
            <el-button
              type="primary"
              :loading="setupLoading"
              :disabled="!configReady"
              @click="startSetup"
            >
              开始绑定
            </el-button>
          </el-form>

          <template v-else>
            <div class="mb-4">
              <p>密钥（手动输入验证器）：</p>
              <code data-test="totp-secret" class="block break-all">{{
                pendingSetup.secret
              }}</code>
              <p class="mt-2">otpauth 链接：</p>
              <code data-test="totp-otpauth" class="block break-all text-xs">{{
                pendingSetup.otpauthUri
              }}</code>
            </div>
            <el-form label-position="top" @submit.prevent="submitConfirm">
              <el-form-item label="6位动态验证码">
                <el-input
                  v-model="confirmCode"
                  maxlength="6"
                  inputmode="numeric"
                  autocomplete="one-time-code"
                  :disabled="confirmLoading"
                />
              </el-form-item>
              <el-button
                type="primary"
                :loading="confirmLoading"
                @click="submitConfirm"
              >
                确认绑定
              </el-button>
              <el-button :disabled="confirmLoading" @click="cancelPendingSetup">
                取消绑定
              </el-button>
            </el-form>
          </template>
        </el-card>
      </div>

      <template v-else>
        <div data-test="disable-panel" class="mb-4">
          <ReauthFactorForm
            ref="disableFormRef"
            title="解绑双重验证"
            :description="`当前剩余可用恢复码：${status.recoveryCodeCount} 个。解绑需验证当前密码及动态验证码或恢复码；解绑成功后所有会话将退出。`"
            action-label="解绑双重验证"
            button-type="danger"
            :loading="disableLoading"
            :disabled="!configReady || disableLoading"
            :error="disableError"
            @submit="submitDisable"
          />
        </div>

        <div data-test="rotate-panel">
          <ReauthFactorForm
            ref="rotateFormRef"
            title="轮换恢复码"
            description="生成一组新的10个恢复码，旧恢复码立即失效。轮换成功后所有会话将退出并显示新恢复码。"
            action-label="轮换恢复码"
            :loading="rotateLoading"
            :disabled="!configReady || rotateLoading"
            :error="rotateError"
            @submit="submitRotate"
          />
        </div>
      </template>
    </template>

    <el-dialog
      v-model="recoveryDialogVisible"
      title="请立即保存恢复码"
      width="600px"
      :teleported="false"
      :show-close="false"
      :close-on-click-modal="false"
      :close-on-press-escape="false"
    >
      <el-alert
        type="warning"
        :closable="false"
        title="恢复码仅显示这一次，服务器只保存哈希。关闭后无法再次查看。"
        class="mb-4"
      />
      <ul class="grid grid-cols-2 gap-2 mb-4" data-test="recovery-codes">
        <li v-for="code in recoveryCodes" :key="code" class="font-mono text-sm">
          {{ code }}
        </li>
      </ul>
      <el-checkbox v-model="recoverySaved">
        我已妥善保存以上恢复码
      </el-checkbox>
      <template #footer>
        <el-button
          type="primary"
          :disabled="!recoverySaved"
          :loading="recoveryLeaving"
          data-test="recovery-confirm"
          @click="confirmRecoverySaved"
        >
          我已保存，重新登录
        </el-button>
      </template>
    </el-dialog>
  </div>
</template>
