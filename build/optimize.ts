/**
 * 此文件作用于 `vite.config.ts` 的 `optimizeDeps.include` 依赖预构建配置项
 */
const include = [
  "qs",
  "mitt",
  "dayjs",
  "axios",
  "pinia",
  "vditor",
  "typeit",
  "vue-i18n",
  "vue-types",
  "js-cookie",
  "vue-tippy",
  "cropperjs",
  "pinyin-pro",
  "sortablejs",
  "@vueuse/core",
  "@pureadmin/utils",
  "responsive-storage"
];

/**
 * 在预构建中强制排除的依赖项
 */
const exclude = [
  "@iconify-json/bi",
  "@iconify-json/ep",
  "@iconify-json/lucide",
  "@iconify-json/ri"
];

export { include, exclude };
