const CORE_STATIC_MODULES = new Set([
  "./modules/home.ts",
  "./modules/cms.ts",
  "./modules/error.ts"
]);

/**
 * 过滤自动导入的静态路由模块：默认仅保留产品核心静态路由（首页、CMS 占位、错误页），
 * 隐藏 vue-pure-admin 模板演示路由以及已改由后端动态下发的 chatai；
 * 仅在本地显式开启 VITE_SHOW_DEMO_MENUS=true 时加载模板演示路由。
 */
export function selectStaticRouteModules<T>(
  modules: Record<string, T>,
  showDemoMenus: boolean
): T[] {
  return Object.entries(modules)
    .filter(([key]) => showDemoMenus || CORE_STATIC_MODULES.has(key))
    .map(([, mod]) => mod);
}
