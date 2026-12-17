import { beforeEach, describe, expect, mock, test } from "bun:test";

const calls: { method: string; args: unknown[] }[] = [];

mock.module("@/services/projectService", () => ({
	projectService: {
		updateProject: async (...args: unknown[]) => {
			calls.push({ method: "update", args });
			return { id: args[0] };
		},
		deleteProject: async (...args: unknown[]) => {
			calls.push({ method: "delete", args });
		},
	},
}));

const { projectsRoutes } = await import("./projects");

const validBody = JSON.stringify({ title: "My CV", content: { template: "ats", data: {} } });

describe("project edit routes", () => {
	beforeEach(() => {
		calls.length = 0;
	});

	test("PUT without an edit token is rejected before touching the service", async () => {
		const res = await projectsRoutes.request("/abc", { method: "PUT", body: validBody });
		expect(res.status).toBe(401);
		expect(calls).toEqual([]);
	});

	test("PUT passes the bearer token and validated content to the service", async () => {
		const res = await projectsRoutes.request("/abc", {
			method: "PUT",
			body: validBody,
			headers: { authorization: "Bearer tok123" },
		});
		expect(res.status).toBe(200);
		expect(calls[0]?.method).toBe("update");
		expect(calls[0]?.args[0]).toBe("abc");
		expect(calls[0]?.args[1]).toBe("tok123");
		const data = calls[0]?.args[2] as { content: { data: { skills: unknown[] } } };
		expect(data.content.data.skills).toEqual([]); // defaults applied by the schema
	});

	test("DELETE without an edit token is rejected", async () => {
		const res = await projectsRoutes.request("/abc", { method: "DELETE" });
		expect(res.status).toBe(401);
		expect(calls).toEqual([]);
	});

	test("DELETE passes the bearer token to the service", async () => {
		const res = await projectsRoutes.request("/abc", {
			method: "DELETE",
			headers: { authorization: "Bearer tok123" },
		});
		expect(res.status).toBe(200);
		expect(calls).toEqual([{ method: "delete", args: ["abc", "tok123"] }]);
	});
});
