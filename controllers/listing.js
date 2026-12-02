const mongoose = require("mongoose");
const Listing = require("../models/listing");
const ExpressError = require("../utils/ExpressError");
const { geocodeLocation, getKnownCoordinates } = require("../utils/geocode");

const { CATEGORIES, SOURCES, parseCatalogQuery, collectionLink } = require("../utils/catalog");

const { createAsyncCache } = require("../utils/async-cache");
const PAGE_SIZE = 24;
const countryOptions = createAsyncCache(async () => (await Listing.distinct("country", {
  country: { $type: "string", $ne: "" }
})).filter(item => typeof item === "string" && item.trim()).sort((a, b) => a.localeCompare(b)));
const escapeRegex = (value) => value.replace(/[.*+?^\${}()|[\]\\]/g, "\\$&");

module.exports.index = async (req, res) => {
  const { q, country, category, source, sort, page } = parseCatalogQuery(req.query);
  const filters = { q, country, category, source, sort };
  const hasFilters = Boolean(q || country || category || source);
  const showDiscovery = !hasFilters && sort === "recommended" && page === 1;
  res.locals.enableMaps = showDiscovery;
  res.locals.enableRecent = showDiscovery;
  const queryLabel = [q, country, category, SOURCES[source]].filter(Boolean).join(" · ");
  res.locals.pageTitle = (queryLabel ? queryLabel + " · " : "") + "Discover hotels · WanderSite";
  res.locals.metaDescription = queryLabel
    ? "Explore hotels and stays matching " + queryLabel + " on WanderSite."
    : "Discover curated hotel profiles and distinctive stays across the world on WanderSite.";

  const filter = {};
  if (q) {
    const expression = new RegExp(escapeRegex(q), "i");
    filter.$or = [{ title: expression }, { location: expression }, { country: expression }, { description: expression }, { category: expression }];
  }
  if (country) filter.country = new RegExp("^" + escapeRegex(country) + "$", "i");
  if (category) filter.category = category;
  if (source === "editorial") filter.isCurated = true;
  if (source === "hosted") filter.isCurated = { $ne: true };

  const sortOptions = {
    recommended: { featured: -1, isCurated: -1, curationRank: 1, title: 1, _id: 1 },
    name: { title: 1, _id: 1 },
    newest: { _id: -1 }
  };

  const [totalCount, countries] = await Promise.all([
    Listing.countDocuments(filter),
    countryOptions.get()
  ]);
  const pageCount = Math.max(1, Math.ceil(totalCount / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const [allListings, featuredListings] = await Promise.all([
    Listing.find(filter).sort(sortOptions[sort]).skip((currentPage - 1) * PAGE_SIZE).limit(PAGE_SIZE)
      .select("title image.url price location country category isCurated featured rankingYear curationRank").lean(),
    showDiscovery ? Listing.find({ isCurated: true, featured: true }).sort({ curationRank: 1, title: 1 }).limit(6)
      .select("title image.url location country category rankingYear curationRank").lean() : [],
  ]);

  const visiblePages = [];
  for (let n = Math.max(1, currentPage - 2); n <= Math.min(pageCount, currentPage + 2); n += 1) visiblePages.push(n);

  res.render("listings/index.ejs", {
    allListings, featuredListings, allCount: showDiscovery ? totalCount : 0, totalCount, currentPage, pageCount, visiblePages, countries,
    hasPrevious: currentPage > 1, hasNext: currentPage < pageCount, categories: CATEGORIES,
    filters, sources: SOURCES, hasFilters, showDiscovery, collectionLink: (changes) => collectionLink(filters, changes),
    destinationPicks: [
      { name: "Tokyo", country: "Japan", note: "Design, culture & calm" },
      { name: "Paris", country: "France", note: "Classic city escapes" },
      { name: "Bali", country: "Indonesia", note: "Island retreats" },
      { name: "Dubai", country: "United Arab Emirates", note: "Desert & skyline" },
      { name: "Mumbai", country: "India", note: "A city by the sea" },
      { name: "Cape Town", country: "South Africa", note: "Coast & mountain" }
    ]
  });
};

module.exports.recentlyViewed = async (req, res) => {
  const requestedIds = [...new Set(String(req.query.ids || "").split(",").map((id) => id.trim()).filter((id) => mongoose.isValidObjectId(id)))].slice(0, 10);
  if (!requestedIds.length) return res.json({ status: "ok", listings: [] });

  const records = await Listing.find({ _id: { $in: requestedIds } })
    .select("title image.url location country category isCurated rankingYear curationRank")
    .lean();
  const byId = new Map(records.map((listing) => [String(listing._id), listing]));
  const listings = requestedIds.map((id) => byId.get(id)).filter(Boolean).map((listing) => ({
    id: String(listing._id),
    title: listing.title || "WanderSite stay",
    location: listing.location || "",
    country: listing.country || "",
    category: listing.category || "Stay",
    imageUrl: listing.image?.url || "",
    isCurated: Boolean(listing.isCurated),
    rankingYear: listing.rankingYear || null,
    curationRank: listing.curationRank || null
  }));

  res.set("Cache-Control", "private, max-age=30, stale-while-revalidate=60");
  res.json({ status: "ok", listings });
};

module.exports.compareListings = async (req, res) => {
  const requestedIds = [...new Set(String(req.query.ids || "").split(",").map((id) => id.trim()).filter((id) => mongoose.isValidObjectId(id)))].slice(0, 3);
  let compareListings = [];

  if (requestedIds.length) {
    const records = await Listing.find({ _id: { $in: requestedIds } })
      .select("title image.url location country category rankingYear curationRank isCurated price priceCurrency description hotelSearchUrl reviews")
      .populate({ path: "reviews", select: "rating -_id" })
      .lean();
    const recordsById = new Map(records.map((listing) => [String(listing._id), listing]));
    compareListings = requestedIds.map((id) => recordsById.get(id)).filter(Boolean).map((listing) => {
      const ratings = (listing.reviews || []).map((review) => Number(review.rating)).filter((rating) => Number.isFinite(rating) && rating >= 1 && rating <= 5);
      listing.communityReviewCount = ratings.length;
      listing.communityRating = ratings.length
        ? Math.round((ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length) * 10) / 10
        : null;
      return listing;
    });
  }

  res.locals.pageTitle = "Compare stays · WanderSite";
  res.locals.metaDescription = "Compare up to three WanderSite hotel and stay profiles side by side.";
  res.render("listings/compare.ejs", { compareListings });
};

module.exports.renderNewForm = (req, res) => res.render("listings/new.ejs");

module.exports.showListing = async (req, res) => {
  
  const singleListing = await Listing.findById(req.params.id)
    .populate("owner")
    .populate({ path: "reviews", populate: { path: "owner" } });
  if (!singleListing) throw new ExpressError(404, "Listing not found");
  res.locals.pageTitle = singleListing.title + " · WanderSite";
  res.locals.metaDescription = "Explore " + singleListing.title + " in " + [singleListing.location, singleListing.country].filter(Boolean).join(", ") + " on WanderSite.";
  const mapCoordinates = singleListing.locationCoordinates?.coordinates
    || getKnownCoordinates(singleListing.location, singleListing.country);
  res.locals.enableMaps = Array.isArray(mapCoordinates) && mapCoordinates.length === 2;
  res.locals.enableRecent = true;
  const isSaved = Boolean(req.user?.savedListings?.some((id) => String(id) === String(singleListing._id)));
  res.render("listings/show.ejs", { singleListing, mapCoordinates, isSaved });
};

module.exports.createListing = async (req, res) => {
  if (!req.body.listing) throw new ExpressError(400, "Please provide listing details.");
  if (!req.file) throw new ExpressError(400, "Please upload a listing image.");
  const newListing = new Listing(req.body.listing);
  newListing.owner = req.user._id;
  newListing.isCurated = false;
  newListing.image = { url: req.file.path, filename: req.file.filename };
  const coordinates = await geocodeLocation(newListing.location, newListing.country);
  if (coordinates) newListing.locationCoordinates = { type: "Point", coordinates };
  await newListing.save();
  countryOptions.invalidate();
  req.flash("success", "Your stay has been published.");
  res.redirect("/listings");
};

module.exports.renderEditForm = async (req, res) => {
  const listing = await Listing.findById(req.params.id);
  if (!listing) throw new ExpressError(404, "Listing not found");
  res.render("listings/edit.ejs", { listing });
};

module.exports.updateListing = async (req, res) => {
  if (!req.body.listing) throw new ExpressError(400, "Send valid data for listing.");
  const listing = await Listing.findById(req.params.id);
  if (!listing) throw new ExpressError(404, "Listing not found");
  if (listing.isCurated) throw new ExpressError(403, "Editorial hotel profiles cannot be edited as host listings.");
  const locationChanged = listing.location !== req.body.listing.location || listing.country !== req.body.listing.country;
  Object.assign(listing, req.body.listing);
  if (req.file) listing.image = { url: req.file.path, filename: req.file.filename };
  if (locationChanged || !listing.locationCoordinates?.coordinates?.length) {
    const coordinates = await geocodeLocation(listing.location, listing.country);
    listing.locationCoordinates = coordinates ? { type: "Point", coordinates } : undefined;
  }
  await listing.save();
  if (locationChanged) countryOptions.invalidate();
  req.flash("success", "Your listing has been updated.");
  res.redirect("/listings/" + req.params.id);
};

module.exports.destroyListing = async (req, res) => {
  const deleted = await Listing.findOneAndDelete({ _id: req.params.id, isCurated: { $ne: true } });
  if (!deleted) throw new ExpressError(404, "Listing not found or cannot be deleted.");
  countryOptions.invalidate();
  req.flash("success", "Your listing has been deleted.");
  res.redirect("/listings");
};
