const { existsSync, readFileSync } = require("node:fs");
const { resolve } = require("node:path");
const { parseEnv } = require("node:util");

module.exports = function (config, _taskSession, _heftConfiguration, webpack) {
  const envFile = resolve(__dirname, "../../../.env");
  const fileEnv = existsSync(envFile)
    ? parseEnv(readFileSync(envFile, "utf8"))
    : {};
  const name =
    process.env.PERMISSIONS_OUTPUT_NAME ?? fileEnv.PERMISSIONS_OUTPUT_NAME;

  (config.plugins ??= []).push(
    new webpack.DefinePlugin({
      PERMISSIONS_OUTPUT_NAME: JSON.stringify(name?.trim() ?? ""),
    }),
  );
};
