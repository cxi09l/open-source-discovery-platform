import "server-only";
import { cacheLife } from "next/cache";
import type { Project } from "@/lib/projectHelpers";

type GitHubDetails = Pick<Project, "licence" | "lastUpdated">;

async function getGitHubDetails(repoUrl: string): Promise<GitHubDetails> {
  "use cache";

  const token = process.env.GITHUB_TOKEN;
  try {
    const response = await fetch(
      repoUrl.replace("https://github.com/", "https://api.github.com/repos/"),
      {
        headers: {
          Accept: "application/vnd.github+json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        signal: AbortSignal.timeout(10_000),
      },
    );
    if (!response.ok) {
      throw new Error(`GitHub answered ${response.status}`);
    }
    const { license, pushed_at } = await response.json();
    let licence = "No licence";
    if (license) {
      // GitHub calls a licence that it doesn't recognise NOASSERTION.
      licence =
        license.spdx_id === "NOASSERTION" ? "Other licence" : license.spdx_id;
    }
    cacheLife("days");
    return { licence, lastUpdated: pushed_at };
  } catch (error) {
    console.warn(`No GitHub details for ${repoUrl}:`, error);
    // Leave them out for an hour rather than a day.
    cacheLife("hours");
    return {};
  }
}

/** The project with its licence and last update, or as it was if GitHub doesn't give them. */
export async function withGitHubDetails(project: Project): Promise<Project> {
  return { ...project, ...(await getGitHubDetails(project.repoUrl)) };
}
