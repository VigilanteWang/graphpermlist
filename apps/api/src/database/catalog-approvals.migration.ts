/** 为目录快照增加审批结果和用于活动版本复用的审批摘要。 */
import type { MigrationInterface, QueryRunner } from "typeorm";

const APPROVAL_COLUMNS = [
  "DPApprovalRequired",
  "securityApprovalRequired",
  "OwnerApprovalRequired",
];

/** 添加可空审批列的 SQLite 迁移，已有 definitions 和导入版本的新增字段均为 NULL。 */
export class CatalogApprovals1796860800000 implements MigrationInterface {
  /** 新增三项业务审批和独立于源 JSON 的有效结果摘要。 */
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(
      "ALTER TABLE catalog_import ADD COLUMN approvalHash text",
    );
    for (const column of APPROVAL_COLUMNS) {
      await runner.query(
        `ALTER TABLE catalog_definition ADD COLUMN ${column} boolean CHECK (${column} IN (0, 1))`,
      );
    }
  }

  /** 撤销审批列和摘要，同时保留原来的 definition JSON 和来源。 */
  async down(runner: QueryRunner): Promise<void> {
    for (const column of APPROVAL_COLUMNS) {
      await runner.query(
        `ALTER TABLE catalog_definition DROP COLUMN ${column}`,
      );
    }
    await runner.query("ALTER TABLE catalog_import DROP COLUMN approvalHash");
  }
}
