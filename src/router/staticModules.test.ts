import { describe, expect, it } from "vitest";
import { selectStaticRouteModules } from "./staticModules";

describe("selectStaticRouteModules", () => {
  const sampleModules = {
    "./modules/home.ts": "home",
    "./modules/cms.ts": "cms",
    "./modules/error.ts": "error",
    "./modules/chatai.ts": "chatai",
    "./modules/able.ts": "able",
    "./modules/components.ts": "components",
    "./modules/table.ts": "table",
    "./modules/form.ts": "form"
  };

  it("keeps only core static routes and hides template demos and static chatai by default", () => {
    const selected = selectStaticRouteModules(sampleModules, false);

    expect(selected).toEqual(["home", "cms", "error"]);
  });

  it("includes template demo routes when explicitly enabled", () => {
    const selected = selectStaticRouteModules(sampleModules, true);

    expect(selected).toHaveLength(Object.keys(sampleModules).length);
    expect(selected).toContain("components");
    expect(selected).toContain("table");
  });
});
