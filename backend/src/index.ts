import express from "express";
import { corsMiddleware, securityHeaders } from "./middleware/security";
import { postgres, asyncHandler } from "./database/postgres";
import { apiV1Router } from "./api/v1/adapter";
import { openApiDocument, swaggerUiHtml } from "./docs/openapi";

const PORT = Number(process.env.PORT) || 3000;
async function startServer() {
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(securityHeaders);
  app.use(corsMiddleware);
  app.use(express.json({ limit: "10mb" }));

  app.get("/openapi.json", (_req, res) => {
    res.json(openApiDocument);
  });
  app.get("/docs", (_req, res) => {
    res.type("html").send(swaggerUiHtml);
  });
  app.get("/docs/", (_req, res) => {
    res.type("html").send(swaggerUiHtml);
  });

  app.get(
    "/api/v1/health",
    asyncHandler(async (_req, res) => {
      await postgres.query("SELECT 1");
      res.json({
        ok: true,
        status: "UP",
        database: "postgresql",
        timestamp: new Date().toISOString(),
      });
    }),
  );

  app.use("/api/v1", apiV1Router);

  app.use(
    (
      error: unknown,
      req: express.Request,
      res: express.Response,
      _next: express.NextFunction,
    ) => {
      console.error("Unhandled API error:", error);
      if (req.path.startsWith("/api/v1")) {
        res.status(500).json({
          code: "INTERNAL_ERROR",
          message: "The request could not be completed.",
        });
        return;
      }
      res.status(500).json({ error: "Có lỗi xảy ra khi xử lý yêu cầu." });
    },
  );

  app.use((req, res) => {
    if (req.path.startsWith("/api/v1")) {
      res.status(404).json({
        code: "NOT_FOUND",
        message: `No API route matches ${req.method} ${req.path.replace("/api/v1", "")}.`,
      });
      return;
    }
    res.status(404).json({ error: "Route not found." });
  });

  await postgres.query("SELECT 1");
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`UIT Library API running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start UIT Library server:", err);
  process.exit(1);
});
