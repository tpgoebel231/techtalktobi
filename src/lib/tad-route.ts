import { redirect } from "@tanstack/react-router";

/** German-only TAD rating page: /en/tad-bewertung goes to /de/tad-bewertung. */
export function requireDeTad(locale: string) {
  if (locale !== "de") {
    throw redirect({ to: "/$locale/tad-bewertung", params: { locale: "de" } });
  }
}
