import { describe, expect, it } from "vitest";
import { transformServerFunctions } from "./transformServerFunctions.mjs";

describe("useServerPlugin", () => {
  let COMMENT_CODE = `
// Comment
"use server";

export function sum() {
  return 1 + 1;
}
`;

  let MULTI_LINE_COMMENT_CODE = `
// Multi-line
// Comment
"use server";

export function sum() {
  return 1 + 1
}
`;

  let COMMENT_BLOCK_CODE = `
/* Giant
 * Comment
 * Block
 */
"use server";

export function sum() {
  return 1 + 1
}
`;

  let DEFAULT_EXPORT_CODE = `
"use server";

export default function sum() {
  return 1 + 1;
}
`;

  let DEFAULT_AND_NAMED_EXPORTS_CODE = `
"use server";

export function sum() {
  return 1 + 1;
}

export default function sum() {
  return 1 + 2;
}
`;

  let PREDEFINED_DEFAULT_EXPORT_CODE = `
"use server";

const sum = () => {
  return 1 + 1;
}

export default sum;
`;

  let EXPORT_DEFAULT_FUNCTION_CODE = `
"use server";
export default function sum() {
  return 1 + 1;
}
`;

  let NAMED_EXPORT_CODE = `
"use server";

export function sum() {
  return 1 + 1
}
`;

  let ARROW_FUNCTION_EXPORT_CODE = `
"use server";

export const sum = () => {
  return 1 + 1
}
`;

  let ASYNC_FUNCTION_EXPORT_CODE = `
"use server";

export async function sum() {
  return 1 + 1
}
`;

  let RE_EXPORT_CODE = `
"use server";

export { sum } from './math';
export { default as multiply } from './multiply';
export * from './utils';
`;

  let SERVER_QUERY_GET_CODE = `
"use server";
export const getProject = serverQuery(async (id) => {
  return { id, name: "Project X" };
});
`;

  let SERVER_QUERY_POST_CODE = `
"use server";
export const getProject = serverQuery(async (id) => {
  return { id, name: "Project X" };
}, { method: "POST" });
`;

  let SERVER_ACTION_CODE = `
"use server";
export const upvote = serverAction(async (id) => {
  return { id, count: 1 };
});
`;

  let SERVER_QUERY_DEFAULT_CODE = `
"use server";
export default serverQuery(async (id) => {
  return { id, name: "Project X" };
});
`;

  let SERVER_ACTION_DEFAULT_CODE = `
"use server";
export default serverAction(async (id) => {
  return { id, name: "Project X" };
});
`;

  let SERVER_QUERY_ARRAY_CODE = `
"use server";
export const getProject = serverQuery([
  auth,
  async (id) => {
    return { id, name: "Project X" };
  }
]);
`;

  let SERVER_ACTION_ARRAY_CODE = `
"use server";
export const upvote = serverAction([
  auth,
  async (id) => {
    return { id, count: 1 };
  }
]);
`;

  let SERVER_QUERY_ARRAY_POST_CODE = `
"use server";
export const getProject = serverQuery([
  auth,
  async (id) => {
    return { id, name: "Project X" };
  }
], { method: "POST" });
`;

  const TEST_CASES = {
    COMMENT_CODE,
    MULTI_LINE_COMMENT_CODE,
    COMMENT_BLOCK_CODE,
    DEFAULT_EXPORT_CODE,
    NAMED_EXPORT_CODE,
    ARROW_FUNCTION_EXPORT_CODE,
    ASYNC_FUNCTION_EXPORT_CODE,
    DEFAULT_AND_NAMED_EXPORTS_CODE,
    RE_EXPORT_CODE,
    PREDEFINED_DEFAULT_EXPORT_CODE,
    EXPORT_DEFAULT_FUNCTION_CODE,
    SERVER_QUERY_GET_CODE,
    SERVER_QUERY_POST_CODE,
    SERVER_ACTION_CODE,
    SERVER_QUERY_DEFAULT_CODE,
    SERVER_ACTION_DEFAULT_CODE,
    SERVER_QUERY_ARRAY_CODE,
    SERVER_ACTION_ARRAY_CODE,
    SERVER_QUERY_ARRAY_POST_CODE,
  };

  describe("TRANSFORMS", () => {
    it("registers the local binding for a minified server export alias (#1319)", () => {
      const result = transformServerFunctions(
        '"use server";async function a(){}export{a as save}',
        "/actions.js",
        "worker",
        new Set(),
      );
      expect(result?.code).toContain(
        'export{a as save}\nregisterServerReference(a, "/actions.js", "save")',
      );
    });

    it("preserves client re-exports so serverQuery metadata comes from the defining module", () => {
      const barrelResult = transformServerFunctions(
        `
"use server";

export { getProject } from "./queries";
`,
        "/actions.ts",
        "client",
        new Set(),
      );

      expect(barrelResult?.code).toContain(
        `export { getProject } from "./queries";`,
      );
      expect(barrelResult?.code).not.toContain(
        `createServerReference("/actions.ts", "getProject")`,
      );

      const queryResult = transformServerFunctions(
        SERVER_QUERY_GET_CODE,
        "/queries.ts",
        "client",
        new Set(),
      );

      expect(queryResult?.code).toContain(
        `createServerReference("/queries.ts", "getProject", "GET", "query")`,
      );
    });

    const transformActions = (
      code: string,
      environment: "client" | "ssr" | "worker",
    ) =>
      transformServerFunctions(code, "/actions.ts", environment, new Set())
        ?.code;

    describe("export lists", () => {
      it.each(["client", "ssr"] as const)(
        "creates a default reference for `export { save as default }` (%s)",
        (environment) => {
          expect(
            transformActions(
              `"use server";
async function save() {}
export { save as default };
`,
              environment,
            ),
          ).toContain(
            `export default createServerReference("/actions.ts", "default");`,
          );
        },
      );

      it("registers `export { save as default }` in the worker", () => {
        expect(
          transformActions(
            `"use server";
async function save() {}
export { save as default };
`,
            "worker",
          ),
        ).toContain(`registerServerReference(save, "/actions.ts", "default")`);
      });

      it.each(["client", "ssr"] as const)(
        "keeps the method and source of wrapped functions (%s)",
        (environment) => {
          const code = transformActions(
            `"use server";
const getProject = serverQuery(async () => {});
const search = serverQuery(async () => {}, { method: "POST" });
const upvote = serverAction(async () => {});
const getDefault = serverQuery(async () => {});
export { getProject, search as searchProjects, upvote, getDefault as default };
`,
            environment,
          );

          expect(code).toContain(
            `export let getProject = createServerReference("/actions.ts", "getProject", "GET", "query");`,
          );
          expect(code).toContain(
            `export let searchProjects = createServerReference("/actions.ts", "searchProjects", "POST", "query");`,
          );
          expect(code).toContain(
            `export let upvote = createServerReference("/actions.ts", "upvote", "POST");`,
          );
          expect(code).toContain(
            `export default createServerReference("/actions.ts", "default", "GET", "query");`,
          );
        },
      );

      it("reads a single-quoted method", () => {
        const code = transformActions(
          `"use server";
const search = serverQuery(async () => {}, { method: 'POST' });
export { search, search as default };
`,
          "client",
        );
        expect(code).toContain(`"search", "POST", "query")`);
        expect(code).toContain(`"default", "POST", "query")`);
      });

      it("ignores a nested variable with the same name", () => {
        expect(
          transformActions(
            `"use server";
async function load() {}
function helper() {
  const load = serverQuery(async () => {});
}
export { load };
`,
            "client",
          ),
        ).toContain(`createServerReference("/actions.ts", "load");`);
      });

      it("does not treat a `$A` name as a wildcard", () => {
        expect(
          transformActions(
            `"use server";
const other = serverQuery(async () => {});
const $A = serverAction(async () => {});
export { other, $A as save };
`,
            "client",
          ),
        ).toContain(`createServerReference("/actions.ts", "save", "POST");`);
      });

      it.each(["client", "ssr", "worker"] as const)(
        "ignores a trailing comma (%s)",
        (environment) => {
          const list = (names: string) => `"use server";
async function save() {}
async function remove() {}
export { ${names} };
`;
          const references = (code?: string) =>
            code?.match(/(create|register)ServerReference\(.*\)/g);

          expect(
            references(transformActions(list("save, remove,"), environment)),
          ).toEqual(
            references(transformActions(list("save, remove"), environment)),
          );
        },
      );
    });

    describe("default exports of a declared function", () => {
      it.each(["client", "ssr"] as const)(
        "keeps the method and source (%s)",
        (environment) => {
          const reference = (declaration: string) =>
            transformActions(
              `"use server";\n${declaration}\nexport default load;\n`,
              environment,
            );

          expect(
            reference("const load = serverQuery(async () => {});"),
          ).toContain(
            `export default createServerReference("/actions.ts", "default", "GET", "query");`,
          );
          expect(
            reference(
              `const load = serverQuery(async () => {}, { method: "POST" });`,
            ),
          ).toContain(
            `export default createServerReference("/actions.ts", "default", "POST", "query");`,
          );
          expect(reference("async function load() {}")).toContain(
            `export default createServerReference("/actions.ts", "default");`,
          );
        },
      );

      it("registers the function once as the default export in the worker", () => {
        const code = transformActions(
          `"use server";
const load = serverQuery(async () => {});
export default load;
`,
          "worker",
        );
        expect(code?.match(/registerServerReference\(.*\)/g)).toEqual([
          `registerServerReference(__defaultServerFunction__, "/actions.ts", "default")`,
        ]);
      });
    });

    describe("re-exports", () => {
      it.each(["client", "ssr"] as const)(
        "keeps the original and exported names (%s)",
        (environment) => {
          for (const statement of [
            `export { default } from "./queries";`,
            `export { load as search } from "./queries";`,
            `export { load as default } from "./queries";`,
            `export { default as load } from "./queries";`,
          ]) {
            expect(
              transformActions(`"use server";\n${statement}\n`, environment),
            ).toBe(`${statement}\n`);
          }
        },
      );

      it.each([
        [
          `export { load as search } from "./queries";`,
          `import { load as search } from "./queries";`,
          `registerServerReference(search, "/actions.ts", "search")`,
        ],
        [
          `export { default } from "./queries";`,
          `import { default as __defaultServerFunction__ } from "./queries";`,
          `registerServerReference(__defaultServerFunction__, "/actions.ts", "default")`,
        ],
        [
          `export { load as default } from "./queries";`,
          `import { load as __defaultServerFunction__ } from "./queries";`,
          `registerServerReference(__defaultServerFunction__, "/actions.ts", "default")`,
        ],
      ])("registers `%s` in the worker", (statement, imported, registered) => {
        const code = transformActions(
          `"use server";\n${statement}\n`,
          "worker",
        );
        expect(code).toContain(imported);
        expect(code).toContain(statement);
        expect(code).toContain(registered);
      });
    });

    for (const [key, CODE] of Object.entries(TEST_CASES)) {
      describe(key, () => {
        it(`CLIENT`, () => {
          const result = transformServerFunctions(
            CODE,
            "/test.tsx",
            "client",
            new Set(),
          );
          expect(result?.code).toMatchSnapshot();
        });

        it(`WORKER`, () => {
          const result = transformServerFunctions(
            CODE,
            "/test.tsx",
            "worker",
            new Set(),
          );
          expect(result?.code).toMatchSnapshot();
        });

        it(`SSR`, () => {
          const result = transformServerFunctions(
            CODE,
            "/test.tsx",
            "ssr",
            new Set(),
          );
          expect(result?.code).toMatchSnapshot();
        });
      });
    }
  });
});
