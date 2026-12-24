import { stripTypeScriptTypes } from "node:module";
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

export default function sumMore() {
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

  describe("default functions", () => {
    // Evaluates the worker output, so invalid modules and lost bindings fail
    const loadWorkerModule = async (code: string) => {
      const result = transformServerFunctions(
        code,
        "/actions.ts",
        "worker",
        new Set(),
      );
      const js = stripTypeScriptTypes(result!.code).replace(
        'import { registerServerReference } from "rwsdk/worker";',
        () =>
          "const registerServerReference = (fn, id, name) => Object.assign(fn, { $$id: `${id}#${name}` });",
      );
      return import(
        /* @vite-ignore */ `data:text/javascript,${encodeURIComponent(js)}`
      );
    };

    const cases = [
      ["named", "function load() { return 1; }", [], 1],
      ["anonymous", "function () { return 1; }", [], 1],
      ["typed parameter", "function load(n: number) { return n; }", [2], 2],
      ["generic", "function load<T>(value: T) { return value; }", [3], 3],
      ["anonymous generic", "function <T>(value: T) { return value; }", [3], 3],
      [
        "self-calling",
        "function load(n = 2) { return n === 0 ? 0 : load(n - 1); }",
        [],
        0,
      ],
    ] as const;
    const returnTypeCases = [
      ["return type, sync", "function load(): number { return 1; }"],
      [
        "return type, async",
        "async function load(): Promise<number> { return 1; }",
      ],
      [
        "anonymous return type, async",
        "async function (): Promise<number> { return 1; }",
      ],
    ] as const;

    const allCases: Array<[string, string, readonly unknown[], number]> = [
      ...cases.flatMap(([label, fn, args, expected]) =>
        ["", "async "].map(
          (prefix): [string, string, readonly unknown[], number] => [
            `${label}, ${prefix ? "async" : "sync"}`,
            prefix + fn,
            args,
            expected,
          ],
        ),
      ),
      ...returnTypeCases.map(
        ([label, fn]): [string, string, readonly unknown[], number] => [
          label,
          fn,
          [],
          1,
        ],
      ),
    ];

    it.each(allCases)(
      "registers the default export in the worker (%s)",
      async (_label, fn, args, expected) => {
        const module = await loadWorkerModule(
          `"use server";\nexport default ${fn}\n`,
        );
        expect(Object.keys(module)).toEqual(["default"]);
        expect(module.default.$$id).toBe("/actions.ts#default");
        expect(await module.default(...args)).toBe(expected);
      },
    );

    it("keeps the name in scope for the rest of the worker module", async () => {
      const module = await loadWorkerModule(`"use server";
export default async function load() { return 1; }
export async function loadTwice() { return (await load()) * 2; }
`);
      expect(await module.loadTwice()).toBe(2);
    });

    describe.each(["client", "ssr"] as const)("%s", (environment) => {
      it.each(allCases)("only references the default export (%s)", (_l, fn) => {
        const code = transformServerFunctions(
          `"use server";\nexport default ${fn}\n`,
          "/actions.ts",
          environment,
          new Set(),
        )?.code;
        expect(code?.match(/^export .*$/gm)).toEqual([
          'export default createServerReference("/actions.ts", "default");',
        ]);
      });
    });
  });
});
