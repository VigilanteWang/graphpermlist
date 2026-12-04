import { defineConfig } from "vite";
export default defineConfig(({ command, mode }) => ({
  // VS Code 的 JSON 调试使用本地发布目录，常规构建仍使用默认 public 设置。
  publicDir:
    command === "serve" && mode === "vscode-json"
      ? "../../release/vscode-web"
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
