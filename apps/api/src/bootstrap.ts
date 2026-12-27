/** 创建 Nest HTTP 应用，供 API 启动入口和集成测试使用。 */
import "reflect-metadata";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { ValidationPipe } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";

/** JSON API 的响应头中间件，预检和错误响应也采用相同的浏览器限制。 */
function securityHeaders(
  _request: IncomingMessage,
  response: ServerResponse,
  next: () => void,
): void {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Referrer-Policy", "no-referrer");
  next();
}

/** 将目录路由挂在 /api/v1 下，设置查询参数校验规则和允许调用 API 的浏览器来源。 */
export function configureApp(app: NestExpressApplication): void {
  app.disable("x-powered-by");
  app.use(securityHeaders);
  app.setGlobalPrefix("api/v1");
  // 查询字符串先按 DTO 转换，例如 showDisabled=false 会变成布尔值。拼错或未声明的参数会被拒绝。
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    }),
  );
  app.enableCors({
    origin: app.get(ConfigService).getOrThrow<string[]>("CORS_ORIGINS"),
    methods: ["GET"],
  });
}
/** 配置好路由的 Nest HTTP 应用，由调用方决定何时开始监听端口。 */
export async function createApp(): Promise<NestExpressApplication> {
  // 不把驱动异常、SQL 或配置路径写到控制台。启动失败由入口输出固定提示。
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: false,
    abortOnError: false,
  });
  configureApp(app);
  // 收到终止信号时执行 Nest 清理流程，包括关闭数据库连接。
  app.enableShutdownHooks();
  return app;
}
