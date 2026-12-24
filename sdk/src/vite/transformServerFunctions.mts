import {
  Lang,
  Lang as SgLang,
  parse as sgParse,
  type SgRoot,
} from "@ast-grep/napi";
import debug from "debug";
import MagicString from "magic-string";
import path from "path";
import { findExports } from "./findSpecifiers.mjs";
import { hasDirective } from "./hasDirective.mjs";

const log = debug("rwsdk:vite:transform-server-functions");

interface TransformResult {
  code: string;
  map?: any;
}

type ReExport = {
  localName: string;
  originalName: string;
  moduleSpecifier: string;
};

type ExportInfoCompat = {
  localFunctions: Set<string>;
  localBindings: Map<string, string>;
  reExports: ReExport[];
  // Local exports whose binding is imported: `import { x } from "./y"; export { x }`
  importedExports: ReExport[];
};

const parseCode = (code: string, normalizedId: string): SgRoot => {
  const ext = path.extname(normalizedId).toLowerCase();
  return sgParse(
    ext === ".tsx" || ext === ".jsx" ? Lang.Tsx : SgLang.TypeScript,
    code,
  );
};

export const findExportedFunctions = (
  code: string,
  normalizedId?: string,
): Set<string> => {
  return findExportInfo(code, normalizedId).localFunctions;
};

export const findExportInfo = (
  code: string,
  normalizedId?: string,
): ExportInfoCompat => {
  process.env.VERBOSE && log("Finding exported functions in source file");

  const localFunctions = new Set<string>();
  const localBindings = new Map<string, string>();
  const reExports: ExportInfoCompat["reExports"] = [];

  const exportInfos = findExports(normalizedId || "file.ts", code, log);

  for (const exportInfo of exportInfos) {
    if (exportInfo.isReExport && exportInfo.moduleSpecifier) {
      // For "export { default as multiply }", we want localName="multiply", originalName="default"
      // For "export { sum }", we want localName="sum", originalName="sum"
      const originalName = exportInfo.originalName ?? exportInfo.name;

      reExports.push({
        localName: exportInfo.name,
        originalName: originalName,
        moduleSpecifier: exportInfo.moduleSpecifier,
      });
      process.env.VERBOSE &&
        log(
          "Found re-exported function: %s (original: %s) from %s",
          exportInfo.name,
          originalName,
          exportInfo.moduleSpecifier,
        );
    } else {
      localFunctions.add(exportInfo.name);
      if (
        exportInfo.alias &&
        exportInfo.originalName &&
        !reExports.some((r) => r.localName === exportInfo.name)
      ) {
        localBindings.set(exportInfo.name, exportInfo.originalName);
      }
      process.env.VERBOSE &&
        log("Found exported function: %s", exportInfo.name);
    }
  }

  const root = parseCode(code, normalizedId || "file.ts");

  const defaultExport = root
    .root()
    .find("export default $NAME")
    ?.getMatch("NAME");
  if (defaultExport?.kind() === "identifier") {
    localBindings.set("default", defaultExport.text());
  }

  const imports = findImports(root);
  const importedExports: ReExport[] = [];
  for (const localName of localFunctions) {
    const imported = imports.get(localBindings.get(localName) ?? localName);
    if (imported) {
      importedExports.push({ localName, ...imported });
    }
  }

  log(
    "Found %d local functions: %O",
    localFunctions.size,
    Array.from(localFunctions),
  );
  log(
    "Found %d re-exports: %O",
    reExports.length,
    reExports.map((r) => `${r.localName} from ${r.moduleSpecifier}`),
  );

  return { localFunctions, localBindings, reExports, importedExports };
};

// Maps each imported local binding to its name in the module it comes from
function findImports(root: SgRoot): Map<string, Omit<ReExport, "localName">> {
  const imports = new Map<string, Omit<ReExport, "localName">>();

  for (const statement of root.root().children()) {
    if (statement.kind() !== "import_statement") continue;

    const moduleSpecifier = statement.field("source")?.text().slice(1, -1);
    const clause = statement
      .children()
      .find((child) => child.kind() === "import_clause");
    if (!moduleSpecifier || !clause) continue;

    const defaultImport = clause
      .children()
      .find((child) => child.kind() === "identifier");
    if (defaultImport) {
      imports.set(defaultImport.text(), {
        originalName: "default",
        moduleSpecifier,
      });
    }

    for (const specifier of clause.findAll({
      rule: { kind: "import_specifier" },
    })) {
      const originalName = specifier.field("name")?.text();
      if (!originalName) continue;
      imports.set(specifier.field("alias")?.text() ?? originalName, {
        originalName,
        moduleSpecifier,
      });
    }
  }

  return imports;
}

// Helper function to find default function names using ast-grep
function findDefaultFunctionName(
  code: string,
  normalizedId: string,
): string | null {
  const ext = path.extname(normalizedId).toLowerCase();
  const lang = ext === ".tsx" || ext === ".jsx" ? Lang.Tsx : SgLang.TypeScript;

  try {
    const root = sgParse(lang, code);
    const matches = root
      .root()
      .findAll("export default function $NAME($$$) { $$$ }");
    if (matches.length > 0) {
      const nameCapture = matches[0].getMatch("NAME");
      return nameCapture?.text() || null;
    }
  } catch (err) {
    process.env.VERBOSE && log("Error finding default function name: %O", err);
  }
  return null;
}

// Helper function to check if there's a default export (not re-export)
function hasDefaultExport(code: string, normalizedId: string): boolean {
  const ext = path.extname(normalizedId).toLowerCase();
  const lang = ext === ".tsx" || ext === ".jsx" ? Lang.Tsx : SgLang.TypeScript;

  try {
    const root = sgParse(lang, code);
    // Check for any export default statements
    const patterns = [
      "export default function $$$",
      "export default function($$$) { $$$ }",
      "export default $$$",
    ];

    for (const pattern of patterns) {
      const matches = root.root().findAll(pattern);
      if (matches.length > 0) {
        return true;
      }
    }
  } catch (err) {
    process.env.VERBOSE && log("Error checking for default export: %O", err);
  }
  return false;
}

// Finds the extra `createServerReference` arguments (method and source) for a
// serverQuery or serverAction, declared as a top-level `const <binding>` or, when
// there is no binding, inline as `export default`
function findServerFunctionArgs(root: SgRoot, binding?: string): string {
  const find = (call: string) =>
    binding
      ? root
          .root()
          .findAll(`const $NAME = ${call}`)
          .find(
            (match) =>
              match.getMatch("NAME")?.text() === binding &&
              ["program", "export_statement"].includes(
                String(match.parent()?.kind()),
              ),
          )
      : root.root().find(`export default ${call}`);

  if (find("serverQuery($$$)")) {
    const match =
      find(`serverQuery($$$, { method: "$METHOD" })`) ??
      find(`serverQuery($$$, { method: '$METHOD' })`);
    const method = match?.getMatch("METHOD")?.text() ?? "GET";
    return `, ${JSON.stringify(method)}, "query"`;
  }

  return find("serverAction($$$)") ? `, "POST"` : "";
}

export const transformServerFunctions = (
  code: string,
  normalizedId: string,
  environment: "client" | "worker" | "ssr",
  serverFiles: Set<string>,
  // Import specifiers in this file that resolve to "use server" modules
  serverImports: Set<string> = new Set(),
): TransformResult | undefined => {
  if (!serverFiles.has(normalizedId) && !hasDirective(code, "use server")) {
    return;
  }

  process.env.VERBOSE &&
    log(
      "Processing 'use server' module: normalizedId=%s, environment=%s",
      normalizedId,
      environment,
    );

  if (environment === "ssr" || environment === "client") {
    process.env.VERBOSE &&
      log(
        `Transforming for ${environment} environment: normalizedId=%s`,
        normalizedId,
      );

    const exportInfo = findExportInfo(code, normalizedId);
    // The defining module knows the method and source of a function, so a function
    // imported from another "use server" module is re-exported from there. Other
    // modules must not reach the client, so their functions get a reference here.
    const reExports = [
      ...exportInfo.reExports,
      ...exportInfo.importedExports.filter((r) =>
        serverImports.has(r.moduleSpecifier),
      ),
    ];
    const reExportNames = new Set(reExports.map((r) => r.localName));
    const allExports = new Set(
      Array.from(exportInfo.localFunctions).filter(
        (name) => !reExportNames.has(name),
      ),
    );

    // Check for default function exports that should also be named exports
    const defaultFunctionName = findDefaultFunctionName(code, normalizedId);
    if (defaultFunctionName) {
      allExports.add(defaultFunctionName);
    }

    // Generate completely new code for SSR
    const s = new MagicString("");
    const hasDefExport =
      !reExportNames.has("default") &&
      (hasDefaultExport(code, normalizedId) ||
        exportInfo.localBindings.has("default"));
    if (allExports.size > 0 || hasDefExport) {
      if (environment === "ssr") {
        s.append('import { createServerReference } from "rwsdk/__ssr";\n\n');
      } else {
        s.append('import { createServerReference } from "rwsdk/client";\n\n');
      }
    }

    for (const reExport of reExports) {
      const reExportStatement =
        reExport.originalName === reExport.localName
          ? `export { ${reExport.originalName} } from ${JSON.stringify(reExport.moduleSpecifier)};\n`
          : `export { ${reExport.originalName} as ${reExport.localName} } from ${JSON.stringify(reExport.moduleSpecifier)};\n`;

      s.append(reExportStatement);
      log(
        `Preserved ${environment} re-export for function: %s (original: %s) from %s in normalizedId=%s`,
        reExport.localName,
        reExport.originalName,
        reExport.moduleSpecifier,
        normalizedId,
      );
    }

    if (reExports.length > 0 && allExports.size > 0) {
      s.append("\n");
    }

    const root = parseCode(code, normalizedId);

    for (const name of allExports) {
      if (name !== "default" && name !== defaultFunctionName) {
        const extraArgs = findServerFunctionArgs(
          root,
          exportInfo.localBindings.get(name) ?? name,
        );

        s.append(
          `export let ${name} = createServerReference(${JSON.stringify(normalizedId)}, ${JSON.stringify(name)}${extraArgs});\n`,
        );
        log(
          `Added ${environment} server reference for function: %s (args: %s) in normalizedId=%s`,
          name,
          extraArgs || "default",
          normalizedId,
        );
      }
    }

    // Check for default export in the actual module (not re-exports)
    if (hasDefExport) {
      const extraArgs = findServerFunctionArgs(
        root,
        exportInfo.localBindings.get("default"),
      );

      s.append(
        `\nexport default createServerReference(${JSON.stringify(normalizedId)}, "default"${extraArgs});\n`,
      );
      log(
        `Added ${environment} server reference for default export (args: %s) in normalizedId=%s`,
        extraArgs || "default",
        normalizedId,
      );
    }

    process.env.VERBOSE &&
      log(
        `${environment} transformation complete for normalizedId=%s`,
        normalizedId,
      );
    return {
      code: s.toString(),
      map: s.generateMap({
        source: normalizedId,
        includeContent: true,
        hires: true,
      }),
    };
  } else if (environment === "worker") {
    process.env.VERBOSE &&
      log("Transforming for worker environment: normalizedId=%s", normalizedId);

    const exportInfo = findExportInfo(code, normalizedId);
    const s = new MagicString(code);

    // Remove "use server" directive first
    const directiveRegex = /^(\s*)(['"]use server['"])\s*;?\s*$/gm;
    let match;
    while ((match = directiveRegex.exec(code)) !== null) {
      const start = match.index;
      const end = match.index + match[0].length;
      s.remove(start, end);
      process.env.VERBOSE &&
        log(
          "Removed 'use server' directive from normalizedId=%s",
          normalizedId,
        );
      break; // Only remove the first one
    }

    // Add imports at the very beginning
    let importsToAdd = [];

    // `default` is a reserved word, so a default re-export needs another binding
    const reExportBinding = (reExport: ReExport) =>
      reExport.localName === "default"
        ? "__defaultServerFunction__"
        : reExport.localName;

    // Add imports for re-exported functions so they exist in scope
    for (const reExport of exportInfo.reExports) {
      const binding = reExportBinding(reExport);
      // Fix the import statement - the originalName is what we import, localName is the alias
      const importStatement =
        reExport.originalName === binding
          ? `import { ${binding} } from "${reExport.moduleSpecifier}";`
          : `import { ${reExport.originalName} as ${binding} } from "${reExport.moduleSpecifier}";`;

      importsToAdd.push(importStatement);
      log(
        "Added import for re-exported function: %s from %s in normalizedId=%s",
        reExport.localName,
        reExport.moduleSpecifier,
        normalizedId,
      );
    }

    // Add registerServerReference import
    importsToAdd.push(
      'import { registerServerReference } from "rwsdk/worker";',
    );

    // Add imports - position depends on whether file starts with block comment
    if (importsToAdd.length > 0) {
      const trimmedCode = code.trim();
      if (trimmedCode.startsWith("/*")) {
        // Find the end of the block comment
        const blockCommentEnd = code.indexOf("*/");
        if (blockCommentEnd !== -1) {
          // Insert after the block comment
          const insertPos = blockCommentEnd + 2;
          // Find the next newline after the block comment
          const nextNewline = code.indexOf("\n", insertPos);
          const actualInsertPos =
            nextNewline !== -1 ? nextNewline + 1 : insertPos;
          s.appendLeft(actualInsertPos, importsToAdd.join("\n") + "\n");
        } else {
          s.prepend(importsToAdd.join("\n") + "\n");
        }
      } else {
        // No block comment at start, add at beginning
        s.prepend(importsToAdd.join("\n") + "\n");
      }
    }

    // Handle default export renaming if present
    const hasDefExport = hasDefaultExport(code, normalizedId);

    if (hasDefExport) {
      // Find and rename default function export using ast-grep
      const ext = path.extname(normalizedId).toLowerCase();
      const lang =
        ext === ".tsx" || ext === ".jsx" ? Lang.Tsx : SgLang.TypeScript;

      try {
        const root = sgParse(lang, code);

        // Handle named default function: export default function myFunc() {}
        const namedMatches = root
          .root()
          .findAll("export default function $NAME($$$) { $$$ }");
        if (namedMatches.length > 0) {
          const match = namedMatches[0];
          const range = match.range();
          const funcName = match.getMatch("NAME")?.text();

          if (funcName) {
            // Replace "export default function myFunc" with "function __defaultServerFunction__"
            const newText = match
              .text()
              .replace(
                `export default function ${funcName}`,
                "function __defaultServerFunction__",
              );
            s.overwrite(range.start.index, range.end.index, newText);
            s.append("\nexport default __defaultServerFunction__;\n");
          }
        } else {
          // Handle anonymous default function: export default function() {}
          const anonMatches = root
            .root()
            .findAll("export default function($$$) { $$$ }");
          if (anonMatches.length > 0) {
            const match = anonMatches[0];
            const range = match.range();
            const newText = match
              .text()
              .replace(
                "export default function",
                "function __defaultServerFunction__",
              );
            s.overwrite(range.start.index, range.end.index, newText);
            s.append("\nexport default __defaultServerFunction__;\n");
          } else {
            const predefinedMatches = root
              .root()
              .findAll("export default $NAME");
            if (predefinedMatches.length > 0) {
              const match = predefinedMatches[0];
              const nameCapture = match.getMatch("NAME")?.text();
              if (nameCapture) {
                s.append(`const __defaultServerFunction__ = ${nameCapture};\n`);
              }
            }
          }
        }
      } catch (err) {
        process.env.VERBOSE &&
          log("Error processing default function: %O", err);
      }
    }

    // Add registration calls at the end
    let registrationCalls = [];
    const registeredFunctions = new Set<string>(); // Track to avoid duplicates

    if (hasDefExport) {
      registrationCalls.push(
        `registerServerReference(__defaultServerFunction__, ${JSON.stringify(normalizedId)}, "default")`,
      );
      registeredFunctions.add("default");
      log(
        "Registered worker server reference for default export in normalizedId=%s",
        normalizedId,
      );
    }

    // Register local functions
    const defaultFunctionName = findDefaultFunctionName(code, normalizedId);
    for (const name of exportInfo.localFunctions) {
      if (
        name === "__defaultServerFunction__" ||
        (name === "default" && !exportInfo.localBindings.has("default")) ||
        name === defaultFunctionName
      )
        continue;
      // Skip if already registered
      if (registeredFunctions.has(name)) continue;

      const binding = exportInfo.localBindings.get(name) ?? name;
      registrationCalls.push(
        `registerServerReference(${binding}, ${JSON.stringify(normalizedId)}, ${JSON.stringify(name)})`,
      );
      registeredFunctions.add(name);
      log(
        "Registered worker server reference for local function: %s in normalizedId=%s",
        name,
        normalizedId,
      );
    }

    // Register re-exported functions
    for (const reExport of exportInfo.reExports) {
      // Skip if already registered
      if (registeredFunctions.has(reExport.localName)) continue;

      registrationCalls.push(
        `registerServerReference(${reExportBinding(reExport)}, ${JSON.stringify(normalizedId)}, ${JSON.stringify(reExport.localName)})`,
      );
      registeredFunctions.add(reExport.localName);
      log(
        "Registered worker server reference for re-exported function: %s in normalizedId=%s",
        reExport.localName,
        normalizedId,
      );
    }

    if (registrationCalls.length > 0) {
      if (!code.endsWith("\n")) s.append("\n");
      s.append(registrationCalls.join("\n") + "\n");
    }

    process.env.VERBOSE &&
      log("Worker transformation complete for normalizedId=%s", normalizedId);
    return {
      code: s.toString(),
      map: s.generateMap({
        source: normalizedId,
        includeContent: true,
        hires: true,
      }),
    };
  }

  process.env.VERBOSE &&
    log(
      "No transformation applied for environment=%s, normalizedId=%s",
      environment,
      normalizedId,
    );
};

export type { TransformResult };
