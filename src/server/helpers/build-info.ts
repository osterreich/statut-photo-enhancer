import { t } from "@/shared/i18n";
import packageJson from "../../../package.json";

function getShortCommit(): string {
  const commit = process.env.AWS_COMMIT_ID?.trim();

  return commit ? commit.slice(0, 7) : "local";
}

function getBranch(): string {
  return process.env.AWS_BRANCH?.trim() || "local";
}

function getEnvironment(branch: string): "local" | "development" | "production" {
  if (branch === "local") {
    return "local";
  }

  const productionBranch =
    process.env.AMPLIFY_PRODUCTION_BRANCH?.trim() || "production";

  return branch === productionBranch ? "production" : "development";
}

export function getBuildInfo() {
  const version = packageJson.version;
  const commit = getShortCommit();
  const branch = getBranch();
  const environment = getEnvironment(branch);

  return {
    branch,
    commit,
    environment,
    label:
      environment === "local"
        ? t("common.build.local", { version, commit })
        : t("common.build.deployed", { version, environment, branch, commit }),
    version,
  };
}
