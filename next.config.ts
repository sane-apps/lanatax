import type { NextConfig } from "next";
import { realpathSync } from "node:fs";
import { dirname } from "node:path";

// A worktree can share the installed packages of a sibling checkout.
const dependencyRoot = dirname(realpathSync("node_modules"));
const parent = dirname(process.cwd());

const nextConfig: NextConfig = {
  output: "export",
  ...(dirname(dependencyRoot) === parent && dependencyRoot !== process.cwd()
    ? { turbopack: { root: parent } }
    : {}),
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
