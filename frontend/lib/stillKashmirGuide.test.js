import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { blogPosts } from "../data/blogPosts";
import { wazwanGuides } from "../data/wazwanGuides";
import { RESTAURANTS } from "../data/srinagarRestaurants";
import destinations from "../data/destinations.json";
import redirects from "../seo-redirects.json";
import {
  STILL_KASHMIR_ACCOUNTS,
  STILL_KASHMIR_CHECKED,
  STILL_KASHMIR_CONTACT,
  STILL_KASHMIR_ENTITY,
  STILL_KASHMIR_GUIDE_HREF,
  STILL_KASHMIR_GUIDE_SLUG,
} from "../data/stillKashmir";
import { buildArticleSchema, buildFaqSchema } from "../components/JsonLd";
import { parseContentDate } from "./contentDate";
import { faqsFromMarkdown } from "./markdownFaq";
import { STILL_KASHMIR_SITE } from "./stillKashmir";
import { countWords, readMinutes, sectionHeadings, sourcesFromMarkdown, splitIntro } from "./storyStructure";
import { buildWazaKnowledge } from "./wazaKnowledge";

// The Journal's guide to Still Kashmir, Wazwan Way's own travel agency. Because the site is writing
// about its own agency, the post may say only what stillkashmir.com said on the day it was checked,
// has to say whose agency it is, and has to keep its facts in step with the Visit Kashmir page.

const FRONTEND = join(__dirname, "..");
const read = (path) => readFileSync(join(FRONTEND, path), "utf8");
const post = blogPosts.find((p) => p.slug === STILL_KASHMIR_GUIDE_SLUG);
const content = post?.content || "";
const linkTargets = [...content.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]);
const external = linkTargets.filter((href) => /^(https?:|mailto:|tel:)/.test(href));
const internal = linkTargets.filter((href) => href.startsWith("/"));

// Every page in stillkashmir.com's sitemap on 29 November 2026, the day the post was written.
const AGENCY_PAGES = new Set([
  "/",
  "/about",
  "/contact",
  "/destinations",
  "/destinations/aharbal",
  "/destinations/aru-valley",
  "/destinations/bangus-valley",
  "/destinations/daksum-sinthan",
  "/destinations/doodhpathri",
  "/destinations/gulmarg",
  "/destinations/gurez",
  "/destinations/keran-machil",
  "/destinations/kokernag-achabal-verinag",
  "/destinations/lolab-drangyari",
  "/destinations/manasbal-wular",
  "/destinations/naranag-gangbal",
  "/destinations/pahalgam",
  "/destinations/sonamarg",
  "/destinations/srinagar",
  "/destinations/tangmarg",
  "/destinations/teetwal-karnah",
  "/destinations/tulail",
  "/destinations/yusmarg",
  "/experiences",
  "/faq",
  "/journal",
  "/journal/aru-valley-guide",
  "/journal/best-time-to-visit-kashmir",
  "/journal/dal-lake-houseboats-guide",
  "/journal/gulmarg-gondola-guide",
  "/journal/gurez-valley-travel-guide",
  "/journal/kashmir-in-winter",
  "/journal/kashmiri-food-guide",
  "/journal/what-to-pack-for-kashmir",
  "/journeys/corporate-travel",
  "/journeys/curated-journeys",
  "/journeys/honeymoon-couples",
  "/journeys/offbeat-kashmir",
  "/journeys/weddings",
  "/packages",
  "/packages/autumn-in-kashmir",
  "/packages/gulmarg-snow-ski",
  "/packages/gurez-valley-explorer",
  "/packages/kashmir-complete",
  "/packages/kashmir-essentials",
  "/packages/kashmir-for-two",
  "/packages/kashmirs-far-north",
  "/packages/lidder-valley-walking",
  "/packages/springs-of-the-south",
  "/packages/tulip-season-kashmir",
  "/plan-your-journey",
  "/privacy",
  "/private-cars",
  "/terms",
  "/ways-to-travel",
]);

describe("the Still Kashmir guide", () => {
  it("is a Journal post, dated the day the agency's site was checked", () => {
    expect(post).toBeTruthy();
    expect(STILL_KASHMIR_GUIDE_HREF).toBe(`/blog/${post.slug}`);
    expect(post.author).toBe("Wazwan Way Team");
    expect(post.category).toBe("Travel & Food Guides");
    expect(parseContentDate(post.date).getTime()).toBe(parseContentDate(STILL_KASHMIR_CHECKED).getTime());
    expect(content).toContain(`as it stood on ${STILL_KASHMIR_CHECKED}`);
    expect(content).toContain(`checked on ${STILL_KASHMIR_CHECKED}`);
  });

  it("gives the read time its length works out to", () => {
    expect(post.readTime).toBe(`${readMinutes(countWords(content))} min read`);
  });

  it("says whose agency it is before anything else, and that it is not a review", () => {
    const { intro } = splitIntro(content);
    expect(intro).toContain("It is Wazwan Way's own agency.");
    expect(intro).toContain("not as an independent review");
    expect(intro).toContain("[stillkashmir.com](https://stillkashmir.com/)");
  });

  it("links out only to the agency: its site, its WhatsApp, its e-mail and its accounts", () => {
    const allowed = new Set([STILL_KASHMIR_CONTACT.whatsapp.href, `mailto:${STILL_KASHMIR_CONTACT.email}`, ...STILL_KASHMIR_ACCOUNTS.map((a) => a.href)]);
    for (const href of external) {
      expect(href.startsWith(`${STILL_KASHMIR_SITE}/`) || allowed.has(href), href).toBe(true);
    }
  });

  it("links only to pages that were on the agency's site that day", () => {
    const paths = external.filter((href) => href.startsWith(`${STILL_KASHMIR_SITE}/`)).map((href) => href.slice(STILL_KASHMIR_SITE.length));
    expect(paths.length).toBeGreaterThan(30);
    for (const path of paths) expect(AGENCY_PAGES.has(path), path).toBe(true);
    // All ten journeys, each by its own page.
    expect(new Set(paths.filter((path) => path.startsWith("/packages/"))).size).toBe(10);
  });

  it("gives the same contact details as the Visit Kashmir page", () => {
    const { whatsapp, email, office, hours } = STILL_KASHMIR_CONTACT;
    expect(content).toContain(`[${whatsapp.label}](${whatsapp.href})`);
    expect(content).toContain(`[${email}](mailto:${email})`);
    expect(content).toContain(office);
    const [opens, closes] = hours.match(/\d\d:\d\d/g);
    expect(content).toContain(`daily from ${opens} to ${closes}`);
  });

  it("writes every e-mail address as a link of its own", () => {
    // Cloudflare rewrites addresses on the live site; one left inside a sentence breaks the page's
    // first render there (see the address handling on the restaurant pages).
    const withoutLinks = content.replace(/\[[^\]]+@[^\]]+\]\(mailto:[^)]+\)/g, "");
    expect(withoutLinks).not.toMatch(/[\w.+-]+@[\w-]+\.\w+/);
  });

  it("links within the site only to pages that exist, and to none that redirect", () => {
    const dishSlugs = new Set(JSON.parse(read("dishes-static-ids.json")).map((d) => d.slug));
    const pages = new Set([
      ...blogPosts.map((p) => `/blog/${p.slug}`),
      ...wazwanGuides.map((g) => `/kashmiri-food/${g.category}/guide/${g.slug}`),
      ...[...dishSlugs].map((slug) => `/dishes/${slug}`),
      ...RESTAURANTS.map((place) => `/restaurants/${place.slug}`),
      ...destinations.map((place) => `/destinations/${place.slug}`),
    ]);
    const redirected = new Set(redirects.map((r) => r.source));
    expect(internal.length).toBeGreaterThan(10);
    for (const href of internal) {
      const exists = pages.has(href) || existsSync(join(FRONTEND, "app", href, "page.js"));
      expect(exists, href).toBe(true);
      expect(redirected.has(href), href).toBe(false);
    }
  });

  it("repeats nothing from the parts of the agency's site that were unfinished or absent that day", () => {
    // Its About page's team and its terms' company details were placeholders, and it listed no prices.
    expect(content).not.toMatch(/Private Limited|\bCIN\b|GSTIN|founder|founded|Abdul|₹|\bRs\.?\s?\d|\bINR\b|per person|per couple/i);
    expect(content).toContain("The site publishes no prices.");
    // Not a review either: no rating, no ranking, no claim to be the best.
    expect(content).not.toMatch(/\bbest travel agency\b|\btop-rated\b|\b\d(\.\d)? ?stars?\b|award/i);
  });

  it("answers the questions people ask about the agency, in words that stand on their own", () => {
    const faqs = faqsFromMarkdown(content);
    expect(faqs.length).toBeGreaterThanOrEqual(10);
    expect(faqs[0].question).toBe("What is Still Kashmir?");
    for (const faq of faqs) {
      expect(faq.question, faq.question).toMatch(/Still Kashmir/);
      expect(faq.answer.split(/\s+/).length, faq.question).toBeLessThanOrEqual(70);
      expect(faq.answer, faq.question).not.toMatch(/@|\babove\b|\bbelow\b/);
    }
    const schema = buildFaqSchema(faqs);
    expect(schema.mainEntity).toHaveLength(faqs.length);
  });

  it("lists its sources, all of them the agency's own pages", () => {
    const sources = sourcesFromMarkdown(content);
    expect(sources.length).toBeGreaterThanOrEqual(15);
    for (const source of sources) expect(source.url.startsWith(`${STILL_KASHMIR_SITE}/`), source.url).toBe(true);
  });

  it("has distinct sections, enough of them for a contents list", () => {
    const ids = sectionHeadings(content).map((h) => h.id);
    expect(ids.length).toBeGreaterThanOrEqual(12);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("how the guide is marked up and found", () => {
  it("names the agency in the page's structured data exactly as the agency's own site does", () => {
    const page = read("app/blog/[slug]/page.js");
    expect(page).toMatch(/\[STILL_KASHMIR_GUIDE_SLUG\]: \{\s+about: STILL_KASHMIR_ENTITY,/);
    expect(page).toContain("...(subject?.about && { about: subject.about }),");
    expect(STILL_KASHMIR_ENTITY["@id"]).toBe("https://stillkashmir.com/#agency");
    expect(STILL_KASHMIR_ENTITY["@type"]).toBe("TravelAgency");
    const schema = buildArticleSchema({ title: post.title, path: STILL_KASHMIR_GUIDE_HREF, about: STILL_KASHMIR_ENTITY });
    expect(schema.about).toEqual(STILL_KASHMIR_ENTITY);
  });

  it("shows on the page everything that structured data states", () => {
    expect(content).toContain(STILL_KASHMIR_ENTITY.name);
    expect(content).toContain(`](${STILL_KASHMIR_ENTITY.url})`);
    expect(content).toContain(STILL_KASHMIR_ENTITY.address.addressLocality);
    for (const account of STILL_KASHMIR_ACCOUNTS) expect(content, account.name).toContain(`[${account.name}](${account.href})`);
    expect(STILL_KASHMIR_ENTITY.sameAs).toEqual(STILL_KASHMIR_ACCOUNTS.map((a) => a.href));
  });

  it("is shared with the Visit Kashmir page's picture, which exists at the size stated", () => {
    const page = read("app/blog/[slug]/page.js");
    const gateway = read("app/still-kashmir/page.js");
    const src = "/images/still-kashmir/og.jpg";
    expect(page).toContain(`src: "${src}",`);
    expect(gateway).toContain(`url: "${src}",`);
    expect(existsSync(join(FRONTEND, "public", src))).toBe(true);
    // A JPEG's size is in its first frame header: [FF C0|C2] length precision height width.
    const bytes = readFileSync(join(FRONTEND, "public", src));
    let at = 2;
    while (at < bytes.length && !(bytes[at] === 0xff && (bytes[at + 1] === 0xc0 || bytes[at + 1] === 0xc2))) at += 2 + bytes.readUInt16BE(at + 2);
    expect([bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5)]).toEqual([1200, 630]);
  });

  it("has a search title short enough to show whole", () => {
    const page = read("app/blog/[slug]/page.js");
    const title = page.match(/\[STILL_KASHMIR_GUIDE_SLUG\]: "([^"]+)"/)[1];
    expect(title).toMatch(/^Still Kashmir/);
    expect(`${title} | Wazwan Way`.length).toBeLessThanOrEqual(60);
  });

  it("is linked from the Visit Kashmir page and announced in llms.txt", () => {
    const gateway = read("app/still-kashmir/page.js");
    expect(gateway).toContain("href: STILL_KASHMIR_GUIDE_HREF,");
    expect(read("public/llms.txt")).toContain(`(https://wazwanway.com${STILL_KASHMIR_GUIDE_HREF})`);
  });

  it("reaches Waza AI as the site's own text about its agency, not as independently verified", () => {
    const built = buildWazaKnowledge({ dishRecords: [], destinations: [], backgroundMarkdown: "" });
    const mine = (chunk) => chunk.id.startsWith(`story:${STILL_KASHMIR_GUIDE_SLUG}#`);
    const chunks = built.chunks.filter(mine);
    expect(chunks.length).toBeGreaterThan(10);
    for (const chunk of chunks) expect(chunk.tier, chunk.id).toBe("site");
    // Every other post keeps the tier its own sources earn.
    expect(built.chunks.some((chunk) => chunk.id.startsWith("story:") && !mine(chunk) && chunk.tier === "verified")).toBe(true);
  });
});
