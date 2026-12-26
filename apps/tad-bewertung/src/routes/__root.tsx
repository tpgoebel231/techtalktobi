import { createRootRoute, HeadContent, Outlet, Scripts } from "@tanstack/react-router";
import appCss from "../styles.css?url";
import fontsCss from "../fonts.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { title: "TAD-Bewertung · TechTalkTobi" },
      { name: "theme-color", content: "#0B0D11" },
      { property: "og:title", content: "tad-bewertung" },
      { property: "og:image", content: "/og.jpg" },
      { property: "og:image:type", content: "image/jpeg" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
      {
        name: "description",
        content:
          "Schnittstelle für die öffentliche TAD-Bewertung auf techtalktobi.com. Tesla Assisted Driving ist ein überwachtes Fahrerassistenzsystem der Stufe 2.",
      },
    ],
    links: [
      { rel: "icon", type: "image/png", href: "/favicon.png" },
      { rel: "icon", type: "image/x-icon", href: "/favicon.ico" },
      { rel: "apple-touch-icon", href: "/icon-180.png" },
      { rel: "stylesheet", href: appCss },
      { rel: "stylesheet", href: fontsCss },
    ],
  }),
  component: RootDocument,
});

function RootDocument() {
  return (
    <html lang="de" className="antialiased" suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body className="min-h-dvh bg-bg font-sans text-fg">
        <Outlet />
        <Scripts />
      </body>
    </html>
  );
}
