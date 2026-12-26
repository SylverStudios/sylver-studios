import type { Html } from "effect/ui/html";
import { AppRoute } from "../routes.ts";

export type Section = "games" | "archive" | "blog";

export const Header = <M>(h: Html.H<M>, section: Section | undefined) => {
  const link = (label: string, href: string, name: Section) =>
    h.a
      .attr("href", href)
      .attr("aria-current", section === name ? "page" : undefined)
      .children(label);
  return h.header.class("head").children(
    h.a
      .class("brand")
      .attr("href", AppRoute.Home.href())
      .children(
        h.img.attrs({ alt: "", src: "/assets/logo/studio-chrome.svg", width: "46", height: "46" }),
        h.span("Sylver Studios"),
      ),
    h.nav
      .attr("aria-label", "Main")
      .children(
        link("Games", AppRoute.Home.href(), "games"),
        link("Archive", AppRoute.GameArchive.href(), "archive"),
        link("Blog", AppRoute.Blog.href(), "blog"),
      ),
  );
};
