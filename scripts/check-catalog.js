const assert = require("node:assert/strict");
const path = require("node:path");
const ejsMate = require("ejs-mate");
const Listing = require("../models/listing");
const { index, compareListings } = require("../controllers/listing");
const { parseCatalogQuery, collectionLink } = require("../utils/catalog");
const views = path.join(__dirname, "..", "views");
const row = { _id: "507f1f77bcf86cd799439011", title: "Hotel Fixture", image: {}, category: "Boutique", location: "Paris", country: "France", isCurated: true };
const render = (template, locals) => new Promise((resolve, reject) => {
  ejsMate(path.join(views, template), {
    ...locals, currUser: null, success: [], error: [], settings: { views, "view engine": "ejs" }
  }, (error, html) => error ? reject(error) : resolve(html));
});

async function run() {
  assert.deepEqual(parseCatalogQuery({ q: ["Paris", "Bali"], country: {}, category: "invalid", sort: "x", page: "9a" }),
    { q: "", country: "", category: "", source: "", sort: "recommended", page: 1 });
  assert.deepEqual(parseCatalogQuery({ q: " Tokyo ", country: " Japan ", category: "Boutique", sort: "name", page: "3" }),
    { q: "Tokyo", country: "Japan", category: "Boutique", source: "", sort: "name", page: 3 });
  assert.equal(parseCatalogQuery({ q: "x".repeat(100), page: "9999999999999999" }).q.length, 80);
  assert.equal(parseCatalogQuery({ page: "9999999999999999" }).page, 1);
  assert.equal(collectionLink({ q: "Café & Coast", country: "France", sort: "name" }, { page: 2 }), "/listings?q=Caf%C3%A9+%26+Coast&country=France&sort=name&page=2#hotel-collection");
  assert.equal(collectionLink({ q: "Paris", sort: "recommended" }, { q: "", page: 1 }), "/listings#hotel-collection");

  const operations = [];
  Listing.find = filter => {
    const query = {
      sort(value) { operations.push(["sort", value]); return query; },
      skip(value) { operations.push(["skip", value]); return query; },
      limit() { return query; },
      select(value) { operations.push(["select", value]); return query; },
      populate(value) { operations.push(["populate", value]); return query; },
      lean() { return Promise.resolve([row]); }
    };
    operations.push(["find", filter]); return query;
  };
  Listing.countDocuments = filter => { operations.push(["count", filter]); return Promise.resolve(70); };
  let countriesReads = 0;
  Listing.distinct = () => { countriesReads += 1; return Promise.resolve(["France", "Japan"]); };
  async function fixture(query) {
    const response = { locals: {}, render(template, locals) { response.view = [template, { ...response.locals, ...locals }]; } };
    await index({ query }, response);
    return { html: await render(...response.view), locals: response.view[1] };
  }
  const filtered = await fixture({ q: "Paris", country: "France", sort: "name", page: "2" });
  assert.equal(filtered.locals.showDiscovery, false);
  assert.equal(filtered.locals.currentPage, 2);
  assert.equal(filtered.locals.allListings[0].title, row.title);
  assert.equal(operations.filter(([name]) => name === "find").length, 1);
  assert.equal(operations.filter(([name]) => name === "count").length, 1);
  assert.deepEqual(operations.find(([name]) => name === "sort")[1], { title: 1, _id: 1 });
  assert.ok(operations.some(([name, n]) => name === "skip" && n === 24));
  assert.match(filtered.html, /Matching stays/);
  assert.match(filtered.html, /aria-label="Remove country France"/);
  assert.match(filtered.html, /<button type="submit" class="catalog-sort-submit">Apply<\/button>/);
  assert.match(filtered.html, /q=Paris&amp;country=France&amp;sort=name&amp;page=3#hotel-collection/);
  assert.doesNotMatch(filtered.html, /Standout stays|Explore the collection on a map|onchange=/);
  const countryOnly = await fixture({ country: "Japan" });
  assert.equal(countryOnly.locals.hasFilters, true);
  assert.match(countryOnly.html, /Matching stays/);
  assert.equal(parseCatalogQuery({ source: "__proto__" }).source, "");
  assert.equal(parseCatalogQuery({ source: "hosted" }).source, "hosted");
  assert.equal(collectionLink({ source: "hosted", sort: "name" }, { page: 2 }), "/listings?source=hosted&sort=name&page=2#hotel-collection");
  operations.length = 0;
  const editorial = await fixture({ source: "editorial" });
  assert.equal(operations.find(([name]) => name === "find")[1].isCurated, true);
  assert.match(editorial.html, /aria-label="Remove listing type Editorial hotels"/);
  assert.match(editorial.html, /name="source" value="editorial"/);
  assert.match(editorial.html, /Pin this search/);
  assert.match(editorial.html, /Share results/);
  operations.length = 0;
  const hosted = await fixture({ source: "hosted", sort: "name" });
  assert.deepEqual(operations.find(([name]) => name === "find")[1].isCurated, { $ne: true });
  assert.match(hosted.html, /aria-label="Remove listing type Host stays"/);
  operations.length = 0;
  const discovery = await fixture({});
  assert.equal(operations.filter(([name]) => name === "count").length, 1);
  assert.equal(discovery.locals.allCount, 70);
  assert.equal(countriesReads, 1);
  assert.match(discovery.html, /\/javascript\/map\.js\?v=2/);
  assert.doesNotMatch(discovery.html, /href="https:\/\/unpkg\.com\/leaflet/);
  assert.doesNotMatch(filtered.html, /\/javascript\/(map|recent)\.js/);
  assert.equal(discovery.locals.showDiscovery, true);
  assert.match(discovery.html, /Explore by destination/);
  assert.match(discovery.html, /Standout stays/);
  assert.match(discovery.html, /Explore the collection on a map/);
  if (process.env.CATALOG_FIXTURES) {
    const fs = require("node:fs");
    fs.writeFileSync(path.join(process.env.CATALOG_FIXTURES, "index.html"), discovery.html);
    fs.writeFileSync(path.join(process.env.CATALOG_FIXTURES, "filtered.html"), filtered.html);
    fs.writeFileSync(path.join(process.env.CATALOG_FIXTURES, "editorial.html"), editorial.html);
    fs.writeFileSync(path.join(process.env.CATALOG_FIXTURES, "hosted.html"), hosted.html);
  }
  operations.length = 0;
  const compareResponse = { locals: {}, render(template, locals) { this.view=[template, {...this.locals,...locals}]; } };
  await compareListings({query:{ids:row._id}}, compareResponse);
  assert.match(operations.find(([name])=>name==="select")[1], /description hotelSearchUrl reviews/);
  assert.doesNotMatch(operations.find(([name])=>name==="select")[1], /owner/);
  assert.equal(operations.find(([name])=>name==="populate")[1].select, "rating -_id");
  assert.equal(compareResponse.view[1].compareListings[0].title, row.title);
  console.log("Validated state parsing, stable pagination, cached query economy, view projections and filtered/discovery workflows.");
}
run().catch(error => { console.error(error); process.exitCode = 1; });
