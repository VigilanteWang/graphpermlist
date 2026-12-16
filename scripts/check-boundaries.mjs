/** 检查共享包的依赖范围、网站和 SPFx 使用的 React 版本，以及 SPFx 的构建产物。 */
import assert from "node:assert/strict";
import { readFile, readdir, realpath } from "node:fs/promises";
import { createRequire, builtinModules } from "node:module";
import ts from "typescript";

const root = new URL("../", import.meta.url);
const transformPackage = "catalog/etl/src/transform";
const transformOutput = new URL(`${transformPackage}/dist/`, root);
/**
 * 仓库内 JSON 文件的异步读取函数，路径相对于仓库根目录。
 * @param {string} path 文件在仓库中的相对路径。
 * @returns {Promise<object>} 解析后的 JSON 内容。
 */
const json = async (path) =>
  JSON.parse(await readFile(new URL(path, root), "utf8"));
const ui = await json("common/ui/package.json");
// 共享 UI 声明 React 版本要求，实际 React runtime 由独立网站和 SPFx 前端提供。
assert.equal(ui.peerDependencies.react, "18.3.1");
assert.equal(ui.peerDependencies["react-dom"], "18.3.1");
assert.ok(
  !ui.dependencies.react && !ui.dependencies["react-dom"],
  "UI runtime belongs to hosts",
);
const lock = await json("package-lock.json");
for (const name of ["react", "react-dom"]) {
  const copies = Object.entries(lock.packages).filter(
    ([key]) =>
      key.endsWith(`/node_modules/${name}`) || key === `node_modules/${name}`,
  );
  const legacyOwners = [
    "@microsoft/sp-loader",
    "@microsoft/sp-property-pane",
    "@microsoft/sp-webpart-base",
  ];
  for (const [path, pkg] of copies) {
    if (path === `node_modules/${name}`) assert.equal(pkg.version, "18.3.1");
    else {
      assert.ok(
        legacyOwners.some(
          (owner) => path === `node_modules/${owner}/node_modules/${name}`,
        ),
        `Unexpected React copy: ${path}`,
      );
      assert.equal(pkg.version, "17.0.1"); // 已发布的 SPFx 内部依赖；SharePoint 页面上的 runtime 由外部提供。
    }
  }
  // 检查三个包最终解析到同一份 React，避免重复 runtime 影响组件运行。
  const resolved = [];
  for (const pkg of ["apps/web", "apps/spfx", "common/ui"]) {
    resolved.push(
      await realpath(
        createRequire(new URL(`${pkg}/package.json`, root)).resolve(name),
      ),
    );
  }
  assert.equal(
    new Set(resolved).size,
    1,
    `${name} resolves identically across UI and hosts`,
  );
}
// 按角色列出全部允许的外部依赖；新增依赖必须显式审查，避免共享包依赖后端或特定前端。
const hostDependencies = [
  "@graph/api-client",
  "@graph/contracts",
  "@graph/json-client",
  "@graph/ui",
  "react",
  "react-dom",
];
const allowedDependencies = {
  "apps/web": hostDependencies,
  "apps/spfx": [
    ...hostDependencies,
    "@microsoft/sp-component-base",
    "@microsoft/sp-core-library",
    "@microsoft/sp-http",
    "@microsoft/sp-property-pane",
    "@microsoft/sp-webpart-base",
    "tslib",
  ],
  "common/contracts": [],
  "catalog/publication-reader": ["@graph/contracts"],
  "common/ui": [
    "@graph/contracts",
    "@fluentui/react-components",
    "@fluentui/react-icons",
    "react",
    "react-dom",
  ],
  "catalog/query": ["@graph/contracts"],
  "catalog/json-client": [
    "@graph/contracts",
    "@graph/catalog-core",
    "@graph/catalog-publication-reader",
  ],
  "catalog/api-client": ["@graph/contracts"],
  [transformPackage]: ["@graph/contracts"],
};
/** 要检查的源码文件列表，递归收集 JavaScript 和 TypeScript 文件，跳过 transform 的构建产物。 */
async function sourceFiles(directory) {
  const files = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const url = new URL(
      entry.name + (entry.isDirectory() ? "/" : ""),
      directory,
    );
    if (entry.isDirectory() && url.href !== transformOutput.href)
      files.push(...(await sourceFiles(url)));
    else if (/\.[cm]?[jt]sx?$/.test(entry.name)) files.push(url);
  }
  return files;
}
/** 单个依赖路径的检查。相对路径应留在当前源码范围内，包名应出现在允许列表里。 */
function checkSpecifier(specifier, file, directory, allowed) {
  assert.ok(
    !specifier.startsWith("node:") && !builtinModules.includes(specifier),
    `No Node builtin: ${specifier}`,
  );
  if (specifier.startsWith(".")) {
    const target = new URL(specifier, file);
    assert.ok(
      target.href.startsWith(directory.href) &&
        !target.href.startsWith(transformOutput.href),
      `No shared source escape: ${specifier}`,
    );
  } else {
    const name = specifier.startsWith("@")
      ? specifier.split("/").slice(0, 2).join("/")
      : specifier.split("/")[0];
    assert.ok(
      allowed.includes(name),
      `Unapproved shared dependency: ${specifier}`,
    );
  }
}
for (const [pkg, allowed] of Object.entries(allowedDependencies)) {
  const metadata = await json(`${pkg}/package.json`);
  for (const name of Object.keys({
    ...metadata.dependencies,
    ...metadata.peerDependencies,
    ...metadata.optionalDependencies,
  })) {
    assert.ok(
      allowed.includes(name),
      `${pkg} has unapproved runtime dependency ${name}`,
    );
  }
  const directory = new URL(
    pkg === transformPackage ? `${pkg}/` : `${pkg}/src/`,
    root,
  );
  for (const file of await sourceFiles(directory)) {
    const source = await readFile(file, "utf8");
    if (pkg !== "apps/spfx")
      assert.ok(
        !/@microsoft\/sp-|WebPartContext|AadHttpClient|MSGraphClient/.test(
          source,
        ),
        `${pkg} has no SPFx identity/context dependency`,
      );
    const ast = ts.createSourceFile(
      file.pathname,
      source,
      ts.ScriptTarget.Latest,
      true,
    );
    /** 逐个检查 TypeScript 语法节点中的模块引用，包括静态导入、动态导入、require 和类型导入。 */
    function visit(node) {
      let specifier;
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node))
        specifier = node.moduleSpecifier;
      if (
        ts.isImportEqualsDeclaration(node) &&
        ts.isExternalModuleReference(node.moduleReference)
      )
        specifier = node.moduleReference.expression;
      if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument))
        specifier = node.argument.literal;
      if (
        ts.isCallExpression(node) &&
        (node.expression.kind === ts.SyntaxKind.ImportKeyword ||
          (ts.isIdentifier(node.expression) &&
            node.expression.text === "require"))
      ) {
        specifier = node.arguments[0];
        assert.ok(
          specifier && ts.isStringLiteral(specifier),
          "Shared dynamic imports must use explicit paths",
        );
      }
      if (specifier) {
        assert.ok(
          ts.isStringLiteral(specifier),
          "Shared imports must use explicit paths",
        );
        checkSpecifier(specifier.text, file, directory, allowed);
      }
      ts.forEachChild(node, visit);
    }
    visit(ast);
    assert.equal(
      ast.referencedFiles.length,
      0,
      "Shared source cannot escape with triple-slash file references",
    );
    assert.equal(
      ast.typeReferenceDirectives.length,
      0,
      "Shared source cannot inject ambient host/Node types",
    );
  }
}
// 分别检查供 import 和 require 使用的构建产物。分类和发布物校验可读取目录契约中的共享常量。
const dualModules = [
  ["catalog/query", "index", ".", []],
  [
    transformPackage,
    "build-model",
    ".",
    ["./permission-approvals.js", "./resource-classification.js"],
  ],
  [transformPackage, "permission-approvals", undefined, []],
  [transformPackage, "graph-classification", undefined, ["@graph/contracts"]],
  [
    transformPackage,
    "resource-classification",
    undefined,
    ["./graph-classification.js", "@graph/contracts"],
  ],
  [
    "catalog/publication-reader",
    "index",
    ".",
    [
      "./manifest.js",
      "./snapshot.js",
      "./validation-common.js",
      "@graph/contracts",
    ],
  ],
  [
    "catalog/publication-reader",
    "manifest",
    undefined,
    ["./validation-common.js"],
  ],
  [
    "catalog/publication-reader",
    "permission-definition",
    undefined,
    ["./validation-common.js"],
  ],
  [
    "catalog/publication-reader",
    "snapshot",
    undefined,
    [
      "./permission-definition.js",
      "./validation-common.js",
      "@graph/contracts",
    ],
  ],
  ["catalog/publication-reader", "validation-common", undefined, []],
  [
    "catalog/json-client",
    "index",
    ".",
    [
      "./publication-loader.js",
      "@graph/catalog-core",
      "@graph/catalog-publication-reader",
    ],
  ],
  [
    "catalog/json-client",
    "publication-loader",
    undefined,
    ["@graph/catalog-publication-reader"],
  ],
];
for (const [directory, moduleName, entry, allowed] of dualModules) {
  const metadata = await json(`${directory}/package.json`);
  for (const [condition, format] of [
    ["import", "esm"],
    ["require", "cjs"],
  ]) {
    const output = `./dist/${format}/${moduleName}.js`;
    if (entry) assert.equal(metadata.exports[entry][condition].default, output);
    const source = await readFile(
      new URL(`${directory}/${output}`, root),
      "utf8",
    );
    const imports = ts
      .preProcessFile(source, true, true)
      .importedFiles.map((item) => item.fileName);
    assert.deepEqual(
      [...new Set(imports)].sort(),
      allowed,
      `Unexpected emitted dependencies in ${directory}/${output}`,
    );
  }
}
if (process.argv.includes("--shared-only")) {
  console.log("PASS: React 18.3.1 and shared dependency boundaries.");
} else {
  await checkSpfxArtifacts();
  console.log(
    "PASS: React 18.3.1, shared dependency boundaries and SPFx package artifacts.",
  );
}

/** SPFx 产物校验。检查包身份、宿主提供的 React 和 bundle 中的 client 依赖。 */
async function checkSpfxArtifacts() {
  // SPFx 的 manifest 应声明由 SharePoint 提供的 React 组件；bundle 应含共享界面的提示文案。
  // 再检查 bundle 中是否出现已知 React runtime 文件名。
  const manifest = await json(
    "apps/spfx/dist/125b85bf-862e-4c47-b499-c56fc875169c.manifest.json",
  );
  const spfx = await json("apps/spfx/config/package-solution.json");
  assert.equal(spfx.solution.id, "6b548792-d67e-40d6-8bea-9050d4a80656");
  assert.equal(
    spfx.paths.zippedPackage,
    "solution/graph-permissions-explorer.sppkg",
  );
  assert.equal(manifest.id, "125b85bf-862e-4c47-b499-c56fc875169c");
  assert.equal(manifest.preconfiguredEntries.length, 1);
  assert.equal(
    manifest.preconfiguredEntries[0].properties.apiBaseUrl,
    "http://localhost:3000/api/v1",
  );
  const targetPackages = await readdir(
    new URL("apps/spfx/sharepoint/solution/", root),
  );
  assert.deepEqual(
    targetPackages.filter((name) => name.endsWith(".sppkg")),
    ["graph-permissions-explorer.sppkg"],
  );
  assert.equal(
    manifest.loaderConfig.scriptResources["@microsoft/sp-http"].type,
    "component",
  );
  for (const name of ["react", "react-dom", "react-dom/client"]) {
    assert.equal(manifest.loaderConfig.scriptResources[name].type, "component");
    assert.equal(manifest.loaderConfig.scriptResources[name].version, "18.3.1");
  }
  const bundle =
    manifest.loaderConfig.scriptResources["permissions-explorer-web-part"].path;
  const text = await readFile(
    new URL(`apps/spfx/dist/${bundle}`, root),
    "utf8",
  );
  assert.ok(
    text.includes("No catalog imported yet."),
    "SPFx includes shared shell",
  );
  // 两种 client 的校验分支都必须进入生产 bundle，Node 写入端留在离线工具或 API 内。
  for (const message of [
    "Invalid catalog API response.",
    "Catalog schema version is not supported.",
  ])
    assert.ok(text.includes(message), "Missing catalog client in SPFx bundle");
  for (const serverModule of [
    "@nestjs/",
    "better-sqlite3",
    "@graph/catalog-source",
    "csv-parse",
    "typeorm",
    "node:fs",
  ])
    assert.ok(
      !text.includes(serverModule),
      "Unexpected server code in SPFx bundle: " + serverModule,
    );
  assert.ok(
    !text.includes("react.production.min.js"),
    "SPFx does not embed a React runtime",
  );
}
