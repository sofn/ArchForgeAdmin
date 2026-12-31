import { $t } from "@/plugins/i18n";
const Layout = () => import("@/layout/index.vue");

export default [
  {
    path: "/account",
    component: Layout,
    meta: { title: "我的账号", showLink: false },
    children: [
      {
        path: "/account/profile",
        name: "AccountProfile",
        component: () => import("@/views/account/profile/index.vue"),
        meta: { title: "个人资料", showLink: false }
      },
      {
        path: "/account/password",
        name: "AccountPassword",
        component: () => import("@/views/account/password/index.vue"),
        meta: { title: "修改密码", showLink: false }
      },
      {
        path: "/account/security",
        name: "AccountSecurity",
        component: () => import("@/views/account/security/index.vue"),
        meta: { title: "账号安全", showLink: false }
      }
    ]
  },
  {
    path: "/login",
    name: "Login",
    component: () => import("@/views/login/index.vue"),
    meta: {
      title: $t("menus.pureLogin"),
      showLink: false
    }
  },
  // 全屏403（无权访问）页面
  {
    path: "/access-denied",
    name: "AccessDenied",
    component: () => import("@/views/error/403.vue"),
    meta: {
      title: $t("menus.pureAccessDenied"),
      showLink: false
    }
  },
  // 全屏500（服务器出错）页面
  {
    path: "/server-error",
    name: "ServerError",
    component: () => import("@/views/error/500.vue"),
    meta: {
      title: $t("menus.pureServerError"),
      showLink: false
    }
  },
  {
    path: "/redirect",
    component: Layout,
    meta: {
      title: $t("status.pureLoad"),
      showLink: false
    },
    children: [
      {
        path: "/redirect/:path(.*)",
        name: "Redirect",
        component: () => import("@/layout/redirect.vue")
      }
    ]
  },
  {
    path: "/meta-table/design",
    name: "MetaTableDesign",
    component: () => import("@/views/meta-table/design/index.vue"),
    meta: {
      title: "元表格设计",
      showLink: false,
      perms: ["meta-table:add", "meta-table:edit"]
    }
  }
] satisfies Array<RouteConfigsTable>;
