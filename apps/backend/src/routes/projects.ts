import { readBearerToken } from "@/lib/edit-token";
import { successResponse } from "@/lib/response-helpers";
import { projectService } from "@/services/projectService";
import { ProjectCreateSchema, ProjectQuerySchema } from "@/types/schemas";
import { type Context, Hono } from "hono";
import { HTTPException } from "hono/http-exception";

const app = new Hono();

function requireEditToken(c: Context): string {
  const token = readBearerToken(c.req.header("authorization"));
  if (!token) {
    throw new HTTPException(401, { message: "Edit token required" });
  }
  return token;
}

/**
 * GET all projects with pagination and filters
 */
app.get("/", async (c) => {
  const query = ProjectQuerySchema.parse({
    limit: c.req.query("limit"),
    offset: c.req.query("offset"),
    order: c.req.query("order"),
    qTitle: c.req.query("qTitle"),
  });

  const result = await projectService.getAllProjects(query);
  return successResponse(c, result);
});

/**
 * GET project by ID
 */
app.get("/:id", async (c) => {
  const id = c.req.param("id");
  const result = await projectService.getProjectById(id);
  return successResponse(c, { project: result });
});

/**
 * POST create a new project. The response includes an `editToken` that
 * the client must keep to update or delete the project later.
 */
app.post("/", async (c) => {
  const body = await c.req.json();
  const validatedData = ProjectCreateSchema.parse(body);

  const created = await projectService.createProject(validatedData);

  return successResponse(c, created, "Project created successfully", 201);
});

/**
 * PUT replace a project (requires `Authorization: Bearer <editToken>`)
 */
app.put("/:id", async (c) => {
  const token = requireEditToken(c);
  const validatedData = ProjectCreateSchema.parse(await c.req.json());

  const updated = await projectService.updateProject(c.req.param("id"), token, validatedData);

  return successResponse(c, { project: updated }, "Project updated successfully");
});

/**
 * DELETE a project (requires `Authorization: Bearer <editToken>`)
 */
app.delete("/:id", async (c) => {
  const token = requireEditToken(c);
  await projectService.deleteProject(c.req.param("id"), token);
  return successResponse(c, null, "Project deleted successfully");
});

export { app as projectsRoutes };
