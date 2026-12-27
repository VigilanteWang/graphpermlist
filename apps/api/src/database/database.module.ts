/** 为 HTTP 服务和命令行入口建立 SQLite 连接，注册目录表及其迁移。 */
import { statSync } from "node:fs";
import { Module, type DynamicModule } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { TypeOrmModule } from "@nestjs/typeorm";
import { CATALOG_ENTITIES } from "../catalog/catalog.entities";
import { CatalogApprovals1796860800000 } from "./catalog-approvals.migration";
import { CatalogBrowseMode1795737600000 } from "./catalog-browse-mode.migration";
import { CatalogSchema1794528000000 } from "./catalog.migration";

/** 连接角色由入口指定，环境变量只能选择文件，不能提升 HTTP 权限。 */
type DatabaseRole = "http" | "migrate" | "import";

/** SQLite 模块。每个进程只注册当前命令所需的连接。 */
@Module({})
export class DatabaseModule {
  /** 为指定入口建立连接。只有迁移命令可以创建数据库及其父目录。 */
  static forRole(role: DatabaseRole): DynamicModule {
    return TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      /** 生成驱动选项。先检查文件，避免 TypeORM 在打开缺失文件前自动创建目录。 */
      useFactory: (config: ConfigService) => {
        const database = config.getOrThrow<string>("SQLITE_PATH");
        const memory = database === ":memory:";
        if (
          !memory &&
          role !== "migrate" &&
          !statSync(database, { throwIfNoEntry: false })?.isFile()
        )
          throw new Error("An existing catalog database is required.");
        return {
          type: "better-sqlite3" as const,
          database,
          readonly: role === "http" && !memory,
          fileMustExist: role !== "migrate" && !memory,
          // 内存库不能用只读文件模式打开。测试夹具用独立写连接初始化数据。
          prepareDatabase:
            role === "http" && memory ? enableQueryOnly : undefined,
          entities: CATALOG_ENTITIES,
          migrations:
            role === "migrate"
              ? [
                  CatalogSchema1794528000000,
                  CatalogBrowseMode1795737600000,
                  CatalogApprovals1796860800000,
                ]
              : [],
          synchronize: false,
          migrationsRun: false,
          retryAttempts: 1,
        };
      },
    });
  }
}

/** 内存 HTTP 连接的写保护。文件库直接由 SQLite 以只读方式打开。 */
function enableQueryOnly(connection: {
  pragma(statement: string): unknown;
}): void {
  connection.pragma("query_only = ON");
}
