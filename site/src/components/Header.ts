import type { Html } from "effect/ui/html";
import { AppRoute } from "../routes.ts";

export type Section = "games" | "blog";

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
      // A press that slides a few pixels is still a click, not the start of dragging the link away.
      .attr("draggable", "false")
      .children(
        h.span
          .class("mark")
          .children(
            ["studio-chrome", "vaporwave-chrome"].map((name) =>
              h.img
                .key(name)
                .attrs({ alt: "", src: `/assets/logo/${name}.svg`, width: "46", height: "46" }),
            ),
          ),
        h.span.class("name").children("Sylver Studios"),
      ),
    h.nav
      .attr("aria-label", "Main")
      .children(
        link("Games", AppRoute.Home.href(), "games"),
        link("Blog", AppRoute.Blog.href(), "blog"),
      ),
  );
};
