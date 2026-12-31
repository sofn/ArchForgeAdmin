<script setup lang="ts">
import { onMounted, ref } from "vue";
import { getMyProfile, type UserProfile } from "@/api/profile";
import { assertOk } from "@/utils/http/envelope";

defineOptions({ name: "AccountProfile" });

const loading = ref(false);
const error = ref("");
const profile = ref<UserProfile | null>(null);

async function loadProfile() {
  loading.value = true;
  error.value = "";
  try {
    const response = await assertOk(getMyProfile());
    profile.value = response.data.userInfo;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "个人资料加载失败";
  } finally {
    loading.value = false;
  }
}

onMounted(() => void loadProfile());
</script>

<template>
  <el-card v-loading="loading" shadow="never">
    <template #header>个人资料</template>
    <div v-if="error" role="alert">
      <p>{{ error }}</p>
      <el-button @click="loadProfile">重试</el-button>
    </div>
    <template v-else-if="profile">
      <el-avatar :size="64" :src="profile.avatar">
        {{ (profile.nickname || profile.username).charAt(0) }}
      </el-avatar>
      <el-descriptions :column="1" border class="mt-4">
        <el-descriptions-item label="账号">{{
          profile.username
        }}</el-descriptions-item>
        <el-descriptions-item label="昵称">{{
          profile.nickname || "—"
        }}</el-descriptions-item>
        <el-descriptions-item label="部门">{{
          profile.deptName || "—"
        }}</el-descriptions-item>
        <el-descriptions-item label="角色">{{
          profile.roleName || "—"
        }}</el-descriptions-item>
        <el-descriptions-item label="邮箱">{{
          profile.email || "—"
        }}</el-descriptions-item>
        <el-descriptions-item label="手机">{{
          profile.phoneNumber || "—"
        }}</el-descriptions-item>
        <el-descriptions-item label="注册时间">{{
          profile.createTime || "—"
        }}</el-descriptions-item>
        <el-descriptions-item label="上次登录">{{
          profile.loginDate || "—"
        }}</el-descriptions-item>
      </el-descriptions>
    </template>
  </el-card>
</template>
