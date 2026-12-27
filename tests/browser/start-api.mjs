import { createRequire } from "node:module";
import { createWritableApiModule } from "../fixtures/writable-api.mjs";

// 浏览器验收始终从默认真实资源清单或专用测试清单构造隔离内存数据库。
process.env.SQLITE_PATH = ":memory:";
process.env.PERMISSIONS_CONFIG = process.env.CATALOG_TEST_RESOURCE_CONFIG ?? "";
const require = createRequire(import.meta.url);
// 与 API 共用同一份 Nest 和 TypeORM，避免依赖 npm 将工作区依赖提升到根目录。
const apiRequire = createRequire(
  new URL("../../apps/api/package.json", import.meta.url),
);
const { configureApp } = require("../../apps/api/dist/bootstrap.js");
const { NestFactory } = apiRequire("@nestjs/core");
const { DataSource } = apiRequire("typeorm");
const { ConfigService } = apiRequire("@nestjs/config");
const {
  CatalogImportService,
} = require("../../apps/api/dist/catalog/load/catalog-import.service.js");
const app = await NestFactory.create(createWritableApiModule());
try {
  configureApp(app);
  app.enableShutdownHooks();
  const database = app.get(DataSource);
  if (database.options.database !== ":memory:")
    throw new Error("Browser tests require an in-memory catalog.");
  await database.runMigrations();
  await app.get(CatalogImportService).importFile();
  const config = app.get(ConfigService);
  await app.listen(config.getOrThrow("PORT"), config.getOrThrow("HOST"));
} catch (error) {
  await app.close();
  throw error;
}
