---
name: site-design
description: Apply when changing EdgePress themes, site pages, content hierarchy, or responsive layouts.
---

# Site design

Use the product's real content and page purpose to choose the layout. Keep the result compact, readable, responsive, and easy to edit in Markdown and CSS.

## Method

1. State the page job, primary action, and essential content before styling.
2. Order content by importance. Use a feature, list, table, or grid only when it helps people scan that content.
3. Reuse Canvas tokens and semantic HTML. Keep site-specific rules in the site's own stylesheet.
4. Start at a narrow width. Reflow at 320, 768, 1024, and 1440 CSS pixels; preserve all content and actions.
5. Check real localized text, keyboard focus, contrast, long links, code, tables, and reduced motion.

## Reject

- Generic hero copy, blank spacer sections, repeated equal-weight card grids, oversized padding, fixed card heights, and decoration that competes with text.
- Unexplained one-off values, chained CSS overrides, layout rules hidden in page copy, and provider-specific deployment code in the generator.

## References

- Addy Osmani, [Frontend UI Engineering](https://github.com/addyosmani/agent-skills/blob/main/skills/frontend-ui-engineering/SKILL.md): reference-led design, responsive behavior, spacing, accessibility, and anti-template guidance.
- GitHub Primer, [Layout](https://primer.style/product/getting-started/foundations/layout/) and [Navigation](https://primer.style/product/ui-patterns/navigation/): focused hierarchy, responsive column changes, and clear location cues.
- Apple, [Layout](https://developer.apple.com/design/human-interface-guidelines/layout) and [Typography](https://developer.apple.com/design/human-interface-guidelines/typography): adaptable hierarchy, readable text, and layouts that survive localization and text scaling.
