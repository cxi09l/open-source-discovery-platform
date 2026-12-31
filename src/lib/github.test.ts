import { cacheLife } from "next/cache";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { withGitHubDetails } from "@/lib/github";
import type { Project } from "@/lib/projectHelpers";

vi.mock("next/cache", () => ({ cacheLife: vi.fn() }));

const project: Project = {
  id: 1,
  name: "Hello World",
  slug: "hello-world",
  repoUrl: "https://github.com/octocat/hello-world",
  description: "A small example project.",
  addedOn: "2026-12-12",
  helpTypes: ["code"],
  topics: ["example"],
};
const pushed_at = "2026-12-28T01:30:18Z";
const fetchMock = vi.fn<typeof fetch>();

describe("withGitHubDetails", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", fetchMock);
    vi.stubEnv("GITHUB_TOKEN", "");
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    vi.mocked(cacheLife).mockClear();
    fetchMock.mockReset();
  });

  it.each([
    ["MIT", { spdx_id: "MIT", name: "MIT License" }],
    ["Other licence", { spdx_id: "NOASSERTION", name: "Other" }],
    ["No licence", null],
  ])("adds the licence %s and the last update", async (licence, license) => {
    fetchMock.mockResolvedValue(Response.json({ license, pushed_at }));

    expect(await withGitHubDetails(project)).toEqual({
      ...project,
      licence,
      lastUpdated: pushed_at,
    });
    expect(fetchMock.mock.calls[0][0]).toBe(
      "https://api.github.com/repos/octocat/hello-world",
    );
    expect(vi.mocked(cacheLife).mock.calls).toEqual([["days"]]);
  });

  it.each([
    ["the repository is gone", async () => new Response("{}", { status: 404 })],
    [
      "GitHub can't be reached",
      async () => {
        throw new TypeError("fetch failed");
      },
    ],
    ["the answer isn't JSON", async () => new Response("<html>")],
  ])("leaves the project as it is when %s", async (_, answer) => {
    fetchMock.mockImplementation(answer);

    expect(await withGitHubDetails(project)).toEqual(project);
    // Asks again sooner than after a good answer.
    expect(vi.mocked(cacheLife).mock.calls).toEqual([["hours"]]);
  });

  it("sends the token only when there is one", async () => {
    fetchMock.mockImplementation(async () =>
      Response.json({ license: null, pushed_at }),
    );
    const sent = () =>
      new Headers(fetchMock.mock.lastCall?.[1]?.headers).get("authorization");

    await withGitHubDetails(project);
    expect(sent()).toBeNull();

    vi.stubEnv("GITHUB_TOKEN", "a-token");
    await withGitHubDetails(project);
    expect(sent()).toBe("Bearer a-token");
  });
});
