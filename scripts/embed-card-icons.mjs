/** 共享 UI 的构建步骤，将本地 SVG 和许可证嵌入两个宿主都能打包的模块。 */
import { mkdir, readFile, writeFile } from "node:fs/promises";

/** Graph category key 对应的 Fluent System Icons 原始文件名。 */
const fluentIcons = {
  "security-compliance": "ic_fluent_shield_checkmark_32_regular.svg",
  search: "ic_fluent_search_32_regular.svg",
  education: "ic_fluent_hat_graduation_32_regular.svg",
  tasks: "ic_fluent_clipboard_task_24_regular.svg",
  platform: "ic_fluent_apps_32_regular.svg",
  openid: "ic_fluent_person_key_32_regular.svg",
  uncategorized: "ic_fluent_tag_32_regular.svg",
};

const source = new URL("../common/ui/src/assets/fluent/", import.meta.url);
const output = new URL("../common/ui/dist/assets/", import.meta.url);
const license = await readFile(new URL("LICENSE", source), "utf8");
const icons = await Promise.all(
  Object.entries(fluentIcons).map(async ([category, filename]) => {
    const svg = await readFile(new URL(filename, source), "utf8");
    // SVG 原文件保持不变。输出副本携带版权与许可，以便任一宿主单独分发。
    const encoded = Buffer.from(`${svg}\n<!--\n${license}-->\n`).toString(
      "base64",
    );
    return [category, `data:image/svg+xml;base64,${encoded}`];
  }),
);

await mkdir(output, { recursive: true });
await writeFile(
  new URL("card-icon-sources.js", output),
  `export const categoryCardIcons = new Map(${JSON.stringify(icons, null, 2)});\n`,
);
