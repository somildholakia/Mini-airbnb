const CATEGORIES = [
  "Urban luxury", "Resort", "Island resort", "Historic", "Boutique",
  "Safari", "Nature retreat", "Nature lodge", "Wellness", "Country house", "Heritage"
];
const SORTS = ["recommended", "name", "newest"];
const normalize = (value, limit) => typeof value === "string" ? value.trim().slice(0, limit) : "";
function parseCatalogQuery(query = {}) {
  const q = normalize(query.q, 80);
  const country = normalize(query.country, 50);
  const category = CATEGORIES.includes(query.category) ? query.category : "";
  const sort = SORTS.includes(query.sort) ? query.sort : "recommended";
  const rawPage = normalize(query.page, 16);
  const n = /^[1-9][0-9]*$/.test(rawPage) ? Number(rawPage) : 1;
  const page = Number.isSafeInteger(n) ? n : 1;
  return { q, country, category, sort, page };
}
function collectionLink(filters, changes = {}) {
  const state = { ...filters, ...changes };
  const query = new URLSearchParams();
  for (const field of ["q", "country", "category"]) if (state[field]) query.set(field, state[field]);
  if (state.sort && state.sort !== "recommended") query.set("sort", state.sort);
  if (state.page && state.page > 1) query.set("page", String(state.page));
  const encoded = query.toString();
  return "/listings" + (encoded ? "?" + encoded : "") + "#hotel-collection";
}
module.exports = { CATEGORIES, parseCatalogQuery, collectionLink };
