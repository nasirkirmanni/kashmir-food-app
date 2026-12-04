import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { RESTAURANTS } from "../data/srinagarRestaurants";
import { RESTAURANT_PHOTOS, placePhotoFor } from "../data/restaurantPhotos";
import { directoryCards, isFeatured, listedStreetOf, restaurantBySlug, sameStreet, streetOf, streets } from "./srinagarRestaurants";

// Wazwan e Karvan sent its own details and photographs (3 Dec 2026). Wazwan Way shows it third in
// the street-by-street list, marked Featured; nowhere may that placement pass for its location or
// for research findings.

const FRONTEND = join(__dirname, "..");
const place = restaurantBySlug("wazwan-e-karvan");

describe("the featured restaurant", () => {
  it("is the only featured place, and comes third in the street-by-street list", () => {
    expect(RESTAURANTS.filter(isFeatured).map((p) => p.slug)).toEqual(["wazwan-e-karvan"]);
    const listed = streets().flatMap((street) => street.places.map((p) => p.slug));
    expect(listed.slice(0, 3)).toEqual(["ahdoos", "mughal-darbar-upstairs", "wazwan-e-karvan"]);
    expect(new Set(listed).size).toBe(RESTAURANTS.length);
  });

  it("is listed in the first chapter but keeps its own area everywhere else", () => {
    expect(listedStreetOf(place).id).toBe("residency-road");
    expect(streetOf(place).id).toBe("elsewhere");
    const card = directoryCards().find((c) => c.slug === place.slug);
    expect(card).toMatchObject({ featured: true, street: "residency-road", area: "Old Chanapora" });
    expect(directoryCards().filter((c) => c.featured)).toHaveLength(1);
    // Residency Road's places do not count it as a neighbour, and its own page does not call them near.
    expect(sameStreet(restaurantBySlug("ahdoos")).map((p) => p.slug)).not.toContain(place.slug);
    expect(sameStreet(place).map((p) => p.slug)).not.toContain("ahdoos");
  });

  it("leaves the first chapter's opening count to the places really on Residency Road", () => {
    const first = streets()[0];
    const own = first.places.filter((p) => !isFeatured(p));
    expect(first.intro).toMatch(new RegExp(`^${["No", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight"][own.length]} places`));
  });

  it("is marked Featured on its row, and the directory says what Featured means", () => {
    const row = readFileSync(join(FRONTEND, "components/restaurants/PlaceRow.js"), "utf8");
    expect(row).toContain("card.featured ? (");
    expect(row).toMatch(/>\s*Featured\s*</);
    const page = readFileSync(join(FRONTEND, "app/restaurants/page.js"), "utf8");
    expect(page).toContain("The one exception is marked");
    expect(page).toContain("Wazwan Way chose to show it third");
    expect(page).not.toContain("no place paid to be here");
  });

  it("says where its information comes from, and that nobody has checked it", () => {
    expect(place.evidence).toEqual(["owner"]);
    expect(place.checked).toBe("2026-12-03");
    const notes = place.facts.find((f) => f.label === "Notes and caveats").text;
    expect(notes).toContain("comes from the restaurant itself");
    expect(notes).toContain("has not visited or phoned it");
    expect(notes).toContain("marked Featured");
    expect(place.otherNames).toContain("Wazwan e Karwaan");
  });

  it("shows the restaurant's own photographs, credited to it, with the shopfront first", () => {
    const photos = RESTAURANT_PHOTOS["wazwan-e-karvan"];
    expect(photos).toHaveLength(3);
    for (const photo of photos) {
      expect(photo.credit.author).toBe("Wazwan e Karvan");
      expect(photo.credit.permission).toMatch(/Sent by the restaurant/);
      expect(photo.caption).toContain("Photograph from the restaurant.");
    }
    expect(placePhotoFor("wazwan-e-karvan").src).toContain("shopfront");
  });
});
