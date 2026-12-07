import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../../../",
);
const catalogPath = path.join(repositoryRoot, "docs", "API_CATALOG.md");
const catalog = readFileSync(catalogPath, "utf8");

type ApiMethod = "get" | "post" | "put" | "patch" | "delete";
type OpenApiOperation = {
  tags: string[];
  summary: string;
  description: string;
  operationId: string;
  security?: { bearerAuth: string[] }[];
  requestBody?: {
    description: string;
    required: boolean;
    content: Record<string, { schema: { type: string; format?: string } }>;
  };
  parameters?: {
    name: string;
    in: "path" | "query";
    required: boolean;
    schema: { type: "string" };
  }[];
  responses: Record<string, { description: string }>;
};

const paths: Record<string, Partial<Record<ApiMethod, OpenApiOperation>>> = {};
let currentTag = "General";
const operations = new Set<string>();
const englishTags: Record<string, string> = {
  "1": "Health and Authentication",
  "2": "Public Catalog and Portal",
  "3": "Catalog Management",
  "4": "Readers and Library Cards",
  "5": "Loans, Returns, and Reservations",
  "6": "Reports and Dashboard",
  "7": "Accounts and Administration",
  "8": "Branches and Operations",
  "9": "Portal Features and Chatbot",
};

for (const line of catalog.split(/\r?\n/)) {
  const heading = /^##\s+(?:(\d+)\.\s+)?(.+)$/.exec(line);
  if (heading) currentTag = englishTags[heading[1] ?? ""] ?? "General";

  const row =
    /^\|\s*(GET|POST|PUT|PATCH|DELETE)\s*\|\s*`([^`]+)`\s*\|\s*([^|]+)\|\s*(.*?)\s*\|$/.exec(
      line,
    );
  if (!row) continue;

  const method = row[1].toLowerCase() as ApiMethod;
  const endpoint = row[2].trim();
  const description = row[4].trim();
  const [rawPath, rawQuery] = endpoint.split("?", 2);
  const openApiPath = rawPath.replace(/:([\w-]+)/g, "{$1}");
  const pathParams = [...openApiPath.matchAll(/\{([^}]+)\}/g)].map(
    (match) => match[1],
  );
  const queryParams = rawQuery
    ? [
        ...new Set(
          [...rawQuery.matchAll(/([\w-]+)=/g)].map((match) => match[1]),
        ),
      ]
    : [];
  const parameters: NonNullable<OpenApiOperation["parameters"]> = [
    ...pathParams.map((name) => ({
      name,
      in: "path" as const,
      required: true,
      schema: { type: "string" as const },
    })),
    ...queryParams.map((name) => ({
      name,
      in: "query" as const,
      required: false,
      schema: { type: "string" as const },
    })),
  ];
  const operationId = `${method}_${openApiPath
    .replace(/[{}]/g, "")
    .split("/")
    .filter(Boolean)
    .join("_")}`;
  const key = `${method} ${openApiPath}`;
  if (operations.has(key)) continue;
  operations.add(key);

  const access = row[3].trim();
  const operation: OpenApiOperation = {
    tags: [currentTag],
    summary: `${row[1]} ${rawPath}`,
    description,
    operationId,
    ...(!/công khai/i.test(access) && { security: [{ bearerAuth: [] }] }),
    ...(method === "post" && rawPath === "/api/v1/admin/book-covers"
      ? {
          requestBody: {
            description: "Gửi nội dung ảnh bìa dạng nhị phân; giới hạn 8 MB mỗi ảnh.",
            required: true,
            content: Object.fromEntries(
              ["image/jpeg", "image/png", "image/webp", "image/gif"].map(
                (contentType) => [
                  contentType,
                  { schema: { type: "string", format: "binary" } },
                ],
              ),
            ),
          },
        }
      : {}),
    ...(parameters.length > 0 && { parameters }),
    responses: {
      "200": { description: "Request completed successfully." },
      "400": { description: "The request is invalid." },
      "401": { description: "Authentication is required or invalid." },
      "403": { description: "The user is not allowed to perform this action." },
      "500": { description: "The request could not be completed." },
    },
  };

  paths[openApiPath] ??= {};
  paths[openApiPath][method] = operation;
}

export const openApiDocument = {
  openapi: "3.0.3",
  info: {
    title: "UIT Library API",
    version: "1.0.0",
    description:
      "API v1 cho hệ thống quản lý thư viện. Đường dẫn và contract API dùng tiếng Anh.",
  },
  servers: [{ url: "http://localhost:3000", description: "Local backend" }],
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
    },
  },
  paths,
};

export const swaggerUiHtml = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>UIT Library API Documentation</title>
    <link rel="stylesheet" href="https://unpkg.com/swagger-ui-dist@5/swagger-ui.css" />
  </head>
  <body>
    <div id="swagger-ui"></div>
    <script src="https://unpkg.com/swagger-ui-dist@5/swagger-ui-bundle.js"></script>
    <script>
      window.onload = () => SwaggerUIBundle({ url: "/openapi.json", dom_id: "#swagger-ui" });
    </script>
  </body>
</html>`;
