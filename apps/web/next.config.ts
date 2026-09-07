import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@wraithjs/shared", "@wraithjs/rules"],
  serverExternalPackages: ["@prisma/client", "@node-rs/argon2"],
};

export default nextConfig;
