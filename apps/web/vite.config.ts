import { defineConfig } from "vite";
export default defineConfig(({ command, mode }) => ({
  // VS Code 的 JSON 调试从网站根路径提供 export:json 默认目录里的发布文件。
  publicDir:
    command === "serve" && mode === "vscode-json"
      ? "../../release/permissions/catalog"
      : undefined,
  resolve: { dedupe: ["react", "react-dom"] },
  build: {
    target: ["chrome107", "edge107", "firefox104", "safari16"],
    rollupOptions: {
      onwarn(warning, warn) {
        // Fluent v9 marks browser modules for React Server Components. This is a client-only app.
        if (
          warning.code === "MODULE_LEVEL_DIRECTIVE" &&
          warning.message.includes('"use client"')
        )
          return;
        warn(warning);
      },
    },
  },
}));
