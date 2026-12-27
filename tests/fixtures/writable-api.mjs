import { createRequire } from "node:module";

// 与 API 使用同一份 Nest 和 TypeORM，兼容依赖安装在工作区的情况。
const apiRequire = createRequire(
  new URL("../../apps/api/package.json", import.meta.url),
);

// 在调用方准备测试环境后注册配置，供需要迁移和导入的测试使用。
export function createWritableApiModule() {
  const { Module } = apiRequire("@nestjs/common");
  const { ConfigModule } = apiRequire("@nestjs/config");
  const { HealthController } = apiRequire("./dist/app.module.js");
  const { validateEnvironment } = apiRequire("./dist/configuration.js");
  const { DatabaseModule } = apiRequire("./dist/database/database.module.js");
  const { CatalogModule } = apiRequire("./dist/catalog/catalog.module.js");
  const { CatalogImportService } = apiRequire(
    "./dist/catalog/load/catalog-import.service.js",
  );

  class WritableApiTestModule {}
  Module({
    imports: [
      ConfigModule.forRoot({ isGlobal: true, validate: validateEnvironment }),
      DatabaseModule.forRole("migrate"),
      CatalogModule,
    ],
    controllers: [HealthController],
    providers: [CatalogImportService],
  })(WritableApiTestModule);
  return WritableApiTestModule;
}
