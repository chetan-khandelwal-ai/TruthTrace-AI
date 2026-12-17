# Unslop profile for TruthTrace-AI (fallback)

**This is the fallback, not the unslop output.** The Claude CLI login was skipped, so `unslop` did not generate samples and no `analysis.md` or `skill.md` exists for this domain. This list is the weaker substitute. It combines the existing profile at `~/tools/unslop/profiles/react-design.md` (built from startup SaaS landing pages) with the generic-defaults list in the frontend-design skill. Check every screen against it. It catches common AI-UI tells, but it does not show what fact-checking UIs in this market look like.

## Fonts and type
- Do not use Inter, or any default sans, as the look of the app.
- Do not pair one serif display face with a generic sans and call it editorial. That is the newsroom default.
- Do not use monospace for scores, dates or labels because the product "feels technical".
- Do not set labels in all caps with wide tracking. Use sentence case.
- Do not add small eyebrow labels above headings.
- Do not accent a single word in the headline with italic, colour or gradient text.

## Colour and surfaces
- Do not use a warm cream or off-white page with terracotta or clay accents.
- Do not use near-black `#0b0b0b` or `#111` backgrounds with a single neon accent.
- Do not use gradient washes, radial glows, blurred orbs or frosted glass panels as decoration.
- Do not add grid textures, dot fields or noise to fill space.
- Do not use hairline broadsheet rules and zero radius across the whole page as a "newspaper" style.
- Do not use one border radius and one grey shadow on every element.

## Layout and components
- Do not build the page as identical rounded cards in a grid.
- Do not put every section in the hero, feature, pricing, testimonial, CTA order.
- Do not use icon-in-circle rows as feature lists.
- Do not use the fixed top navbar with logo, three links and a button as the header.
- Do not stretch sparse content into full-height sections. Leave no dead bands.
- Do not use a stock FAQ of hairline rows with a plus icon.
- Do not add a stats row, logo strip or "trusted by" line under the input.

## Copy
- Do not write filler headings such as "Everything you need", "Built for ...", "Simple, honest ...", "Plans that scale".
- Do not use "AI-powered", "unlock", "supercharge", "seamless" or exclamation marks.
- Do not write buttons as "Get started", "Try it free", "Learn more" or "Submit". Use the verb and object of the action: "Check this claim", "Copy link", "Save image".
- Do not use `→` at the end of links or buttons.
- Do not join meta strings with middle dots ("Source · Date · Score").
- Do not write labels as "WORD — fragment" with a spaced em dash.
- Do not invent proof numbers (accuracy rates, number of users, checks per day). Only show numbers the app computes.
- Do not claim the verdict is a fact-check by a person. The UI says it is an evidence-based estimate, next to the score.

## What the app should do instead
- Let the evidence scale be the one memorable element. Keep everything around it quiet.
- Use one type family pair that carries the Latin and Devanagari scripts, with a clear size scale.
- Show the verdict as label word, number and marker together. Colour is never the only cue.
- Use the same structure for every result: verdict, reasoning, fact-checks, sources.
- Use one motion moment, the result reveal, and respect reduced motion.

If a screen reaches for one of these defaults, change the design, not only the wording.
