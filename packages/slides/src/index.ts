// Node/Bun 向けのライブラリ入口。ブラウザでは d2slides/browser を使う。
export { loadDeck, presentationOf, type DeckInput, type LoadOpts, type Loaded } from "./engine.ts";
export { Deck, makeDeck } from "./deck.ts";
export { compileDeck, createRenderer, type Compiled, type CompileOptions, type Presentation, type ResolveImage, type Renderer } from "./browser.ts";
export { toSvg } from "./svg.ts";
export { htmlSlides, imageResolver, toHtml } from "./html.ts";
export { lint, locate, RULES, type Diagnostic, type LintOpts, type RuleId } from "./lint.ts";
export { renderImages, fetchFonts, rasterize, SIZES, type FontFile, type Size } from "./raster.ts";
export { build, cmdPlan } from "./google/build.ts";
export { thumbnails } from "./google/thumbs.ts";
export { saveTemplate } from "./google/pages.ts";
export { compare, googleReference, readReference, structureDiff, TOLERANCE, type Finding, type PageReport, type Reference, type TextBounds, type TextFinding, type TextLine, type TextReport } from "./compare.ts";
export { deckThemeTools } from "./google/tools.ts";
export { template, audit } from "./template.ts";
export { upgradeDeckV2, upgradeThemeV2 } from "./upgrade.ts";
