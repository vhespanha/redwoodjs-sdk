import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { directivesPlugin, getLoader } from "./directivesPlugin.mjs";

const makeConfig = () => ({
  optimizeDeps: {} as any,
});

describe("directivesPlugin", () => {
  describe("transform", () => {
    it("strips optimizer ?v= query strings from the module id before normalizing", async () => {
      const plugin = directivesPlugin({
        projectRootDir: "/Users/test/project",
        clientFiles: new Set([
          "/node_modules/my-ui-lib/index.js",
        ]),
        serverFiles: new Set(),
      });

      const result = await (plugin as any).transform.call(
        { environment: { name: "worker" } },
        '"use client";\nexport const Foo = () => {};',
        "/Users/test/project/node_modules/my-ui-lib/index.js?v=abc123",
      );

      expect(result).toBeDefined();
      expect(result!.code).toContain(
        'registerClientReference(SSRModule, "/node_modules/my-ui-lib/index.js", "Foo")',
      );
      expect(result!.code).not.toContain("?v=abc123");
    });

    describe("server functions that are imported, then exported", () => {
      let projectRootDir: string;

      beforeAll(async () => {
        projectRootDir = await fs.realpath(
          await fs.mkdtemp(path.join(os.tmpdir(), "rwsdk-directives-")),
        );
        await fs.mkdir(path.join(projectRootDir, "src"));
        await fs.writeFile(
          path.join(projectRootDir, "src/queries.ts"),
          `"use server";
export const load = serverQuery(async () => {});
export * from "./impl";
export default load;
`,
        );
      });

      afterAll(() => fs.rm(projectRootDir, { recursive: true }));

      const resolve = async (specifier: string) => ({
        id: `${projectRootDir}/src/${specifier.replace("@/", "")}.ts`,
      });

      const transform = async (
        code: string,
        environment: string,
        context: object = { resolve },
        devServer?: object,
      ) => {
        const plugin = directivesPlugin({
          projectRootDir,
          clientFiles: new Set(),
          serverFiles: new Set(["/src/actions.ts", "/src/queries.ts"]),
        });
        if (devServer) {
          (plugin as any).configureServer(devServer);
        }
        const result = await (plugin as any).transform.call(
          { environment: { name: environment }, ...context },
          `"use server";\n${code}\n`,
          `${projectRootDir}/src/actions.ts`,
        );
        return result.code;
      };

      for (const environment of ["client", "ssr"]) {
        it.each([
          [
            `import { load } from "@/queries";\nexport { load };`,
            `export { load } from "@/queries";\n`,
          ],
          [
            `import { load as a } from "@/queries";\nexport { a as search };`,
            `export { load as search } from "@/queries";\n`,
          ],
          [
            `import load from "@/queries";\nexport { load };`,
            `export { default as load } from "@/queries";\n`,
          ],
          [
            `import { load } from "@/queries";\nexport default load;`,
            `export { load as default } from "@/queries";\n`,
          ],
          [
            `import { load } from "@/queries";\nexport { load as default };`,
            `export { load as default } from "@/queries";\n`,
          ],
        ])(
          `re-exports them from their "use server" module (${environment}): %s`,
          async (code, expected) => {
            expect(await transform(code, environment)).toBe(expected);
          },
        );

        it(`does not expose a module without "use server" (${environment})`, async () => {
          const code = await transform(
            `import { save } from "@/db";\nexport { save };`,
            environment,
          );
          expect(code).toContain(
            `createServerReference("/src/actions.ts", "save")`,
          );
          expect(code).not.toContain("@/db");
        });

        it(`keeps a reference when the "use server" module's transform drops the export (${environment})`, async () => {
          expect(
            await transform(
              `import { save } from "@/queries";\nexport { save };`,
              environment,
            ),
          ).toContain(`createServerReference("/src/actions.ts", "save")`);
        });

        it(`resolves with the worker in dev, so packages are not optimized for ${environment}`, async () => {
          const ownResolve = vi.fn();
          expect(
            await transform(
              `import { load } from "@/queries";\nexport { load };`,
              environment,
              { resolve: ownResolve },
              {
                middlewares: { use() {} },
                environments: {
                  worker: { pluginContainer: { resolveId: resolve } },
                },
              },
            ),
          ).toBe(`export { load } from "@/queries";\n`);
          expect(ownResolve).not.toHaveBeenCalled();
        });
      }

      it("registers them in the worker", async () => {
        expect(
          await transform(
            `import { load as a } from "@/queries";\nexport { a as search };`,
            "worker",
          ),
        ).toContain(`registerServerReference(a, "/src/actions.ts", "search")`);
      });
    });
  });

  describe("getLoader", () => {
    const testCases = [
      { path: "file.js", expected: "js" },
      { path: "file.mjs", expected: "js" },
      { path: "file.cjs", expected: "js" },
      { path: "file.ts", expected: "ts" },
      { path: "file.mts", expected: "ts" },
      { path: "file.cts", expected: "ts" },
      { path: "file.jsx", expected: "jsx" },
      { path: "file.tsx", expected: "tsx" },
      { path: "/path/to/component.ts", expected: "ts" },
      { path: "../relative/path.jsx", expected: "jsx" },
      { path: "file.css", expected: "js" }, // default case
      { path: "file.json", expected: "js" }, // default case
      { path: "file", expected: "js" }, // no extension
    ];

    testCases.forEach(({ path, expected }) => {
      it(`should return "${expected}" for "${path}"`, () => {
        expect(getLoader(path)).toBe(expected);
      });
    });
  });

  describe("configEnvironment", () => {
    it("registers the directive transform optimizer plugin for SDK environments", () => {
      const plugin = directivesPlugin({
        projectRootDir: "/Users/test/project",
        clientFiles: new Set(),
        serverFiles: new Set(),
      });

      for (const envName of ["client", "ssr", "worker"]) {
        const config = makeConfig();
        (plugin as any).configEnvironment(envName, config);
        expect(config.optimizeDeps.rolldownOptions?.plugins).toEqual(
          expect.arrayContaining([
            expect.objectContaining({ name: "rsc-directives-transform" }),
          ]),
        );
      }
    });

    it("does not register the directive transform for non-SDK environments", () => {
      const plugin = directivesPlugin({
        projectRootDir: "/Users/test/project",
        clientFiles: new Set(),
        serverFiles: new Set(),
      });

      for (const envName of ["aux_email_worker", "custom"]) {
        const config = makeConfig();
        (plugin as any).configEnvironment(envName, config);
        expect(config.optimizeDeps.rolldownOptions?.plugins).toBeUndefined();
      }
    });
  });
});
