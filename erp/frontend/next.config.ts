import path from "node:path";
import type { NextConfig } from "next";

const backend = process.env.BACKEND_URL ?? "http://localhost:5000";

const config: NextConfig = {
  agentRules: false, // stops `next dev` writing AGENTS.md into the folder
  // Pages are shells without data (that is fetched in the browser), so a visited one can be reused.
  experimental: { agentUpgrade: false, staleTimes: { dynamic: 300 } },
  turbopack: { root: path.join(process.cwd(), "../..") },
  // The browser only talks to this origin, so auth cookies stay first-party.
  rewrites: async () => [{ source: "/api/:path*", destination: `${backend}/api/:path*` }],
  headers: async () => [
    {
      source: "/:path*",
      headers: [
        { key: "X-Frame-Options", value: "DENY" },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "Referrer-Policy", value: "same-origin" },
      ],
    },
  ],
};

export default config;
