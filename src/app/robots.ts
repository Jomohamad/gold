import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      // Admin, account, authentication and API routes must never be indexed.
      // These rules are defence in depth only: authorization is enforced
      // server-side, and crawler directives never protect a resource.
      disallow: ["/admin", "/account", "/login", "/register", "/api"],
    },
    sitemap: "https://egoldlive.com/sitemap.xml",
  };
}
