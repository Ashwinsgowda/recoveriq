export const siteConfig = {
  name: "RecoverIQ",
  description:
    "AI-powered Revenue Recovery and Orchestration Platform for merchants",
  url: "https://recoveriq.example.com",
  nav: [
    { title: "Dashboard", href: "/dashboard" },
    { title: "Recoveries", href: "/recoveries" },
    { title: "Settings", href: "/settings" },
  ],
} as const;

export type SiteConfig = typeof siteConfig;
