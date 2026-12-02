(() => {
  const key = "wandersite.pinned-searches.v1";
  const listSection = document.querySelector("#pinned-discovery");
  const list = document.querySelector("#pinned-list");
  const controls = document.querySelector("#catalog-actions");
  if (!listSection || !list) return;

  function localLink(value) {
    try {
      const url = new URL(value, window.location.origin);
      if (url.origin !== window.location.origin || url.pathname !== "/listings" || url.hash !== "#hotel-collection") return null;
      return url.pathname + url.search + url.hash;
    } catch { return null; }
  }

  let pinned;
  try {
    const source = JSON.parse(localStorage.getItem(key) || "[]");
    pinned = Array.isArray(source)
      ? source.filter(x => x && typeof x.label === "string" && typeof x.href === "string" && localLink(x.href)).slice(0, 6)
      : [];
  } catch { pinned = []; }

  function store() {
    try { localStorage.setItem(key, JSON.stringify(pinned)); return true; }
    catch { return false; }
  }

  const status = document.querySelector("#catalog-action-status");
  const newNode = (tag, text) => {
    const node = document.createElement(tag);
    node.textContent = text;
    return node;
  };
  function render() {
    list.replaceChildren();
    for (const item of pinned) {
      const row = newNode("li", ""), link = newNode("a", item.label), remove = newNode("button", "Remove");
      link.href = localLink(item.href);
      remove.type = "button";
      remove.setAttribute("aria-label", "Remove pinned search: " + item.label);
      remove.onclick = () => {
        pinned = pinned.filter(x => x !== item);
        store(); render();
        if (list.firstElementChild) list.firstElementChild.querySelector("a").focus();
        else document.querySelector("#catalog-search input[type=search]").focus();
      };
      row.append(link, remove);
      list.append(row);
    }
    listSection.hidden = !pinned.length;
  }

  if (controls) {
    const url = localLink(controls.dataset.searchPath);
    const pin = document.querySelector("#pin-catalog-search"), share = document.querySelector("#share-catalog-search");
    if (url) {
      controls.hidden = false;
      pin.onclick = () => {
        if (pinned.some(item => item.href === url)) { status.textContent = "This search is already pinned."; return; }
        if (pinned.length >= 6) { status.textContent = "Remove one of your six pinned searches to add a new one."; return; }
        pinned.unshift({ href: url, label: controls.dataset.searchLabel.slice(0, 160) || "Search results" });
        status.textContent = store() ? "Pinned on this device." : "Pinned for this visit only.";
        render();
      };
      share.onclick = async () => {
        const address = new URL(url, window.location.origin).href;
        try { await navigator.clipboard.writeText(address); status.textContent = "Results link copied."; }
        catch {
          const fallback = document.createElement("input");
          fallback.type = "url";
          fallback.readOnly = true;
          fallback.value = address;
          fallback.setAttribute("aria-label", "Shareable search results address");
          status.replaceChildren(fallback);
          fallback.focus(); fallback.select();
        }
      };
    }
  }
  render();
})();
