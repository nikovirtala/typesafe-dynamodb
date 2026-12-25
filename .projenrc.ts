import { existsSync, readFileSync } from "node:fs";
import { Vitest } from "@nikovirtala/projen-constructs";
import { github, javascript, JsonPatch, typescript } from "projen";

const peerDeps = [
  "@aws-sdk/client-dynamodb",
  "@aws-sdk/lib-dynamodb",
  "@aws-sdk/types",
  "@aws-sdk/util-dynamodb",
  "@smithy/smithy-client",
  "@types/aws-lambda",
];

// `projen upgrade` raises the peer ranges in package.json. The dev
// dependencies of the peers are given the same range, so that the package
// is built and tested against versions inside its own peer range.
const currentPeerRanges: Record<string, string> = existsSync("package.json")
  ? (JSON.parse(readFileSync("package.json", "utf8")).peerDependencies ?? {})
  : {};

const project = new typescript.TypeScriptProject({
  defaultReleaseBranch: "main",
  name: "@nikovirtala/typesafe-dynamodb",
  projenrcTs: true,
  // typescript-eslint 8 supports TypeScript < 6.1; "latest" is now 7.x
  typescriptVersion: "^5",
  repository: "https://github.com/nikovirtala/typesafe-dynamodb",
  tsconfig: {
    compilerOptions: {
      lib: ["ES2023"],
      module: "NodeNext",
      moduleResolution: javascript.TypeScriptModuleResolution.NODE_NEXT,
      target: "ES2023",
    },
  },
  deps: ["zod"],
  devDeps: [
    "@nikovirtala/projen-constructs",
    // test against the same range that is published as the peer range
    ...peerDeps.map((name) =>
      currentPeerRanges[name] ? `${name}@${currentPeerRanges[name]}` : name,
    ),
  ],
  peerDeps,
  // projen pins a peer's dev dependency once and then keeps that version,
  // so it falls behind the peer range as `projen upgrade` raises it
  peerDependencyOptions: { pinnedDevDependency: false },
  gitignore: [".DS_Store", ".dccache"],
  releaseToNpm: true,
  prettier: true,
  dependabot: false,
  depsUpgradeOptions: {
    workflowOptions: {
      labels: ["auto-approve", "auto-merge"],
    },
  },
  autoApproveOptions: {
    secret: "GITHUB_TOKEN",
    allowedUsernames: ["nikovirtala"],
  },
  githubOptions: {
    pullRequestLintOptions: {
      trigger: github.PullRequestLintTrigger.PULL_REQUEST,
    },
  },
  mergify: true,
  autoMerge: true,
  npmAccess: javascript.NpmAccess.PUBLIC,
  npmTrustedPublishing: true,
  jest: false,
  minNodeVersion: "22.15.0",
  packageManager: javascript.NodePackageManager.PNPM,
});

project.package.addField("type", "module");

project.deps.removeDependency("ts-node");
project.addDevDeps("tsx");
project.defaultTask?.reset();
project.defaultTask?.exec(
  `tsx --tsconfig ${project.tsconfigDev?.file.path} .projenrc.ts`,
);

new Vitest(project, { vitestVersion: "^4" });

// use node.js 24.x to get new enough npm to satisfy: trusted publishing requires npm CLI version 11.5.1 or later.
project.github
  ?.tryFindWorkflow("release")
  ?.file?.patch(
    JsonPatch.replace("/jobs/release_npm/steps/0/with/node-version", "24.x"),
  );

// projen hardcodes the pull_request_target event for auto-approve, which
// GitHub blocks by default in public repositories.
// https://github.com/projen/projen/issues/5118
project.github?.tryFindWorkflow("auto-approve")?.file?.patch(
  JsonPatch.add("/on/pull_request", {
    types: ["labeled", "opened", "synchronize", "reopened", "ready_for_review"],
  }),
  JsonPatch.remove("/on/pull_request_target"),
);

project.synth();
