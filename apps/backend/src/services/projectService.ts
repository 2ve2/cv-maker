import { db } from "@/db";
import { project } from "@/db/schema/project";
import type { ProjectCreate, ProjectQuery } from "@/types/schemas";
import { createId } from "@paralleldrive/cuid2";
import { and, asc, desc, eq, ilike, sql, type SQL } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { digestsMatch, generateEditToken, hashEditToken } from "@/lib/edit-token";

class ProjectService {
  private buildWhereConditions(query: ProjectQuery) {
    const { qTitle } = query;

    return and(
      qTitle ? ilike(project.title, `%${qTitle.trim()}%`) : undefined,
    );
  }

  private buildPagination(total: number, query: ProjectQuery) {
    const { limit, offset } = query;

    return {
      total,
      limit,
      offset,
      hasMore: offset + limit < total,
    };
  }

  private async fetchProjectsAndCount(
    query: ProjectQuery,
    whereConditions: SQL<unknown> | undefined,
  ) {
    const { limit, offset, order } = query;

    return await Promise.all([
      // List view only needs card metadata, not the full CV content.
      db
        .select({
          id: project.id,
          title: project.title,
          template: sql<string>`${project.content}->>'template'`,
          jobTitle: sql<string | null>`${project.content}->'data'->'personal'->>'jobTitle'`,
          createdAt: project.createdAt,
        })
        .from(project)
        .where(whereConditions)
        .orderBy(order === "asc" ? asc(project.createdAt) : desc(project.createdAt))
        .limit(limit)
        .offset(offset),

      db
        .select({ count: sql<number>`count(*)` })
        .from(project)
        .where(whereConditions)
        .then((result) => Number(result[0]?.count) || 0)
    ]);
  }

  async getAllProjects(query: ProjectQuery) {
    const whereConditions = this.buildWhereConditions(query);
    const [projectsData, totalCount] = await this.fetchProjectsAndCount(query, whereConditions);

    return {
      projects: projectsData,
      pagination: this.buildPagination(totalCount, query),
    };
  }

  async getProjectById(id: string) {
    const result = await db
      .select({
        id: project.id,
        title: project.title,
        content: project.content,
        createdAt: project.createdAt,
      })
      .from(project)
      .where(eq(project.id, id))
      .limit(1);

    if (!result.length) {
      throw new HTTPException(404, { message: "Project not found" });
    }

    return result[0];
  }

  /** Creates a project and returns it with its one-time edit token. */
  async createProject(data: ProjectCreate) {
    const editToken = generateEditToken();
    const projectData = {
      id: createId(),
      title: data.title,
      content: data.content,
      editTokenHash: await hashEditToken(editToken),
      createdAt: new Date(),
    } satisfies typeof project.$inferInsert;

    await db.insert(project).values(projectData);

    const { editTokenHash: _omit, ...created } = projectData;
    return { project: created, editToken };
  }

  async updateProject(id: string, editToken: string, data: ProjectCreate) {
    await this.assertCanEdit(id, editToken);

    const [updated] = await db
      .update(project)
      .set({ title: data.title, content: data.content, updatedAt: new Date() })
      .where(eq(project.id, id))
      .returning({
        id: project.id,
        title: project.title,
        content: project.content,
        createdAt: project.createdAt,
      });

    return updated;
  }

  async deleteProject(id: string, editToken: string) {
    await this.assertCanEdit(id, editToken);
    await db.delete(project).where(eq(project.id, id));
  }

  private async assertCanEdit(id: string, editToken: string) {
    const [row] = await db
      .select({ editTokenHash: project.editTokenHash })
      .from(project)
      .where(eq(project.id, id))
      .limit(1);

    if (!row) {
      throw new HTTPException(404, { message: "Project not found" });
    }
    if (!row.editTokenHash || !digestsMatch(row.editTokenHash, await hashEditToken(editToken))) {
      throw new HTTPException(403, { message: "You can't edit this CV" });
    }
  }
}


export const projectService = new ProjectService();
