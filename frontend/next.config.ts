import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Treat this project as the root so Next does not scan up to the workspace root.
  outputFileTracingRoot: process.cwd(),
};

export default nextConfig;
