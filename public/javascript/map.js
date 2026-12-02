(() => {
    const tileUrl = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
    const attribution = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors';

    function addBaseTiles(map) {
        L.tileLayer(tileUrl, {
            maxZoom: 19,
            attribution
        }).addTo(map);
    }

    function coordinatesToLatLng(coordinates) {
        if (!Array.isArray(coordinates) || coordinates.length !== 2) return null;

        const longitude = Number(coordinates[0]);
        const latitude = Number(coordinates[1]);

        if (!Number.isFinite(longitude) || !Number.isFinite(latitude)) return null;
        if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null;

        return [latitude, longitude];
    }

    function makePopup(listing) {
        const wrapper = document.createElement("div");
        const title = document.createElement("div");
        const location = document.createElement("div");
        const link = document.createElement("a");

        title.className = "map-popup-title";
        title.textContent = listing.title || "WanderSite stay";

        location.className = "map-popup-location";
        location.textContent = [listing.location, listing.country].filter(Boolean).join(", ");

        link.className = "map-popup-link";
        link.href = "/listings/" + encodeURIComponent(listing.id);
        link.textContent = "View hotel profile";

        wrapper.append(title, location, link);
        return wrapper;
    }

    function makeListItem(listing) {
        const link = document.createElement("a");
        const title = document.createElement("span");
        const location = document.createElement("span");
        const price = document.createElement("span");

        link.className = "map-list-item";
        link.href = "/listings/" + encodeURIComponent(listing.id);

        title.className = "map-list-title";
        title.textContent = listing.title || "WanderSite stay";

        location.className = "map-list-location";
        location.textContent = [listing.location, listing.country].filter(Boolean).join(", ") || "Location not specified";

        price.className = "map-list-price";
        price.textContent = listing.isCurated ? (listing.category || "Curated hotel") : (listing.price != null ? "₹" + Number(listing.price).toLocaleString("en-IN") + " / night" : "View stay");

        link.append(title, location, price);
        return link;
    }

    async function initListingsMap(element) {
        const listContainer = document.getElementById("map-list");
        const countLabel = document.getElementById("map-count");

        const map = L.map(element, { scrollWheelZoom: false }).setView([20, 0], 2);
        addBaseTiles(map);
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 9000);

        try {
            const response = await fetch(element.dataset.api || "/listings/map-data", {
                headers: { "Accept": "application/json" }, signal: controller.signal
            });
            if (!response.ok) throw new Error("Map data request failed");

            const payload = await response.json();
            const listings = Array.isArray(payload.listings) ? payload.listings : [];
            const bounds = [];
            let mappedCount = 0;

            if (listContainer) listContainer.replaceChildren();

            listings.forEach((listing) => {
                if (listContainer) listContainer.appendChild(makeListItem(listing));

                const latLng = coordinatesToLatLng(listing.coordinates);
                if (!latLng) return;

                const marker = L.marker(latLng).addTo(map);
                marker.bindPopup(makePopup(listing));
                bounds.push(latLng);
                mappedCount += 1;
            });

            if (countLabel) {
                countLabel.textContent = mappedCount + " mapped " + (mappedCount === 1 ? "location" : "locations");
            }

            if (listings.length === 0 && listContainer) {
                const empty = document.createElement("p");
                empty.className = "map-empty-state";
                empty.textContent = "No stays yet. Add a listing to start exploring.";
                listContainer.appendChild(empty);
            } else if (mappedCount === 0 && listContainer) {
                const note = document.createElement("p");
                note.className = "map-empty-state";
                note.textContent = "Some stays need a city or area before they can be placed on the map.";
                listContainer.appendChild(note);
            }

            if (bounds.length === 1) {
                map.setView(bounds[0], 10);
            } else if (bounds.length > 1) {
                map.fitBounds(bounds, { padding: [35, 35], maxZoom: 9 });
            }
        } catch (error) {
            map.remove();
            throw error;
        } finally {
            clearTimeout(timeout);
        }
    }

    function initDetailMap(element) {
        const latLng = coordinatesToLatLng(
            String(element.dataset.coordinates || "").split(",").map(Number)
        );

        if (!latLng) {
            element.classList.add("map-unavailable");
            element.textContent = "Map coordinates are not available for this location yet.";
            return;
        }

        const map = L.map(element, { scrollWheelZoom: false }).setView(latLng, 11);
        addBaseTiles(map);

        const marker = L.marker(latLng).addTo(map);
        const popup = document.createElement("div");
        const title = document.createElement("strong");
        const location = document.createElement("div");

        title.textContent = element.dataset.title || "WanderSite stay";
        location.textContent = element.dataset.location || "Approximate location";
        popup.append(title, location);
        marker.bindPopup(popup).openPopup();
    }

    function initTripMap(element) {
        let points;
        try {
            points = JSON.parse(element.dataset.points || "[]");
        } catch (_error) {
            element.classList.add("map-unavailable");
            element.textContent = "The itinerary map could not be loaded.";
            return;
        }

        const mappedPoints = (Array.isArray(points) ? points : [])
            .map((point) => ({ point, latLng: coordinatesToLatLng(point.coordinates) }))
            .filter((entry) => entry.latLng);

        if (!mappedPoints.length) {
            element.classList.add("map-unavailable");
            element.textContent = "Map coordinates are not available for these stops yet.";
            return;
        }

        const map = L.map(element, { scrollWheelZoom: false }).setView(mappedPoints[0].latLng, 9);
        addBaseTiles(map);
        const bounds = [];

        mappedPoints.forEach(({ point, latLng }, index) => {
            const markerIcon = L.divIcon({
                className: "trip-map-marker-shell",
                html: "<span>" + (index + 1) + "</span>",
                iconSize: [34, 34],
                iconAnchor: [17, 17]
            });
            const marker = L.marker(latLng, { icon: markerIcon }).addTo(map);
            const popup = document.createElement("div");
            const title = document.createElement("strong");
            const location = document.createElement("div");
            const link = document.createElement("a");

            title.textContent = point.title || "WanderSite stay";
            location.textContent = [point.location, point.country].filter(Boolean).join(", ");
            link.href = "/listings/" + encodeURIComponent(point.listingId || "");
            link.textContent = "View stay";
            popup.append(title, location, link);
            marker.bindPopup(popup);
            bounds.push(latLng);
        });

        if (bounds.length === 1) {
            map.setView(bounds[0], 10);
        } else {
            map.fitBounds(bounds, { padding: [36, 36], maxZoom: 10 });
        }
    }

    let leafletLoad;
    function loadLeaflet() {
        if (leafletLoad) return leafletLoad;
        leafletLoad = new Promise((resolve, reject) => {
            const css = document.createElement("link");
            css.rel = "stylesheet";
            css.href = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css";
            const script = document.createElement("script");
            script.src = "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js";
            let settled = false, remaining = 2;
            const timeout = setTimeout(() => fail(), 9000);
            function fail() {
                if (settled) return;
                settled = true;
                clearTimeout(timeout);
                css.remove(); script.remove();
                reject(new Error("Map dependency unavailable"));
            }
            function ready() {
                if (settled || --remaining > 0) return;
                if (!window.L) return fail();
                settled = true;
                clearTimeout(timeout);
                resolve();
            }
            css.onload = ready; script.onload = ready;
            css.onerror = fail; script.onerror = fail;
            document.head.append(css, script);
        }).catch(error => {
            leafletLoad = undefined;
            throw error;
        });
        return leafletLoad;
    }

    function revealFailure(map, retry) {
        map.classList.add("map-unavailable");
        const note = document.createElement("p");
        note.textContent = "The map could not load. You can still browse all stays.";
        const action = document.createElement("button");
        action.type = "button";
        action.className = "wander-map-retry";
        action.textContent = "Retry map";
        action.addEventListener("click", retry, { once: true });
        map.replaceChildren(note, action);
        const count = document.getElementById("map-count");
        const list = document.getElementById("map-list");
        if (count) count.textContent = "Map unavailable";
        if (list) list.replaceChildren();
    }

    function initialise() {
        const setups = [
            ["listings-map", initListingsMap],
            ["listing-detail-map", initDetailMap],
            ["trip-itinerary-map", initTripMap]
        ];
        const maps = new Map(setups.map(([id, init]) => [document.getElementById(id), init]).filter(([el]) => el));
        if (!maps.size) return;

        async function start(map) {
            const init = maps.get(map);
            map.classList.remove("map-unavailable");
            map.textContent = "";
            map.setAttribute("aria-busy", "true");
            const count = document.getElementById("map-count");
            if (count) count.textContent = "Loading locations…";
            try {
                await loadLeaflet();
                await init(map);
            } catch (_error) {
                revealFailure(map, () => start(map));
            } finally {
                map.removeAttribute("aria-busy");
            }
        }
        if (!("IntersectionObserver" in window)) {
            maps.forEach((_init, map) => start(map));
            return;
        }
        const observer = new IntersectionObserver(entries => {
            for (const entry of entries) {
                if (!entry.isIntersecting) continue;
                observer.unobserve(entry.target);
                start(entry.target);
            }
        }, { rootMargin: "220px" });
        maps.forEach((_init, map) => observer.observe(map));
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", initialise, { once: true });
    } else initialise();
})();
