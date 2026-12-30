/** 将目录路由、查询服务接入 Nest。 */
import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { CatalogController } from "./catalog.controller";
import { CatalogService } from "./catalog.service";
import { CATALOG_ENTITIES } from "./catalog.entities";
import { CATALOG_READER } from "./read/catalog-reader";
import { TypeOrmCatalogReader } from "./read/typeorm-catalog-reader";
/** 目录模块。注册读取适配器与目录表的 Repository。 */
@Module({
  imports: [TypeOrmModule.forFeature(CATALOG_ENTITIES)],
  controllers: [CatalogController],
  providers: [
    CatalogService,
    { provide: CATALOG_READER, useClass: TypeOrmCatalogReader },
  ],
  exports: [CatalogService],
})
export class CatalogModule {}
