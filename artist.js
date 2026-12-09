(async function main() {
  const params    = new URLSearchParams(location.search);
  // ?name= is a display name ("Foo Fighters") and works for bands with no
  // artists entity; ?id= (and the older aliases) is an artists key.
  const nameParam = (params.get("name") || "").trim();
  const artistKey = (params.get("artist") || params.get("key") || params.get("id") || "").trim();

  const headlineEl = document.getElementById("headline");
  const captionEl  = document.getElementById("caption");

  if (!artistKey && !nameParam) {
    document.title         = "Missing artist";
    headlineEl.textContent = "Missing artist";
    captionEl.textContent  = "Use ?name=Pink%20Floyd or ?id=pink-floyd";
    return;
  }

  try {
    const url = nameParam
      ? `${Results.API_BASE}/artists?name=${encodeURIComponent(nameParam)}`
      : `${Results.API_BASE}/artists/${encodeURIComponent(artistKey)}`;

    let pages, data;
    try {
      ({ pages, data } = await Results.fetchPagesAndData(url));
    } catch (err) {
      if (!nameParam || !String(err?.message).endsWith(": 404")) throw err;
      Results.renderHeader(headlineEl, captionEl, { name: nameParam, icons: null, been: null });
      Results.renderEmpty(captionEl);
      return;
    }

    const artist = data.artist || null;

    if (!artist && !nameParam) throw new Error(`Missing artist entity for ${artistKey}`);

    const artistName = artist?.name || data.name || nameParam;
    // Drop this artist from references (e.g. Multiple Bands) so only the other bands show.
    const entities   = Results.withPageIcons(data.entities || [], pages).map((entity) => ({
      ...entity,
      reference:  entity.reference === artistName ? null : entity.reference,
      references: Array.isArray(entity.references) ? entity.references.filter((ref) => ref !== artistName) : entity.references,
    }));
    const artistPages = (pages || []).map((page) => ({
      ...page,
      name: String(page?.name || "").replace(/^Music\s+/, "") || page?.name || page?.key,
    }));

    Results.renderHeader(headlineEl, captionEl, {
      name:  artistName,
      icons: artist?.icons,
      been:  null,
    });

    if (artist?.link) {
      captionEl.appendChild(document.createTextNode("🌍 "));
      captionEl.appendChild(UI.el("a", { href: artist.link, target: "_blank", rel: "noopener noreferrer" }, document.createTextNode("Wikipedia")));
      captionEl.appendChild(UI.br());
    }

    captionEl.appendChild(UI.smallSpace());

    const byList = Results.bucketByList(entities, artistPages);
    const any    = Results.renderSections(captionEl, artistPages, byList, {
      pageName: artistName,
      sort: "alphabetical",
    });

    if (!any) Results.renderEmpty(captionEl);
    await Results.enableAdminControls({ headlineEl, storageKey: `artist:${artist?.key || artistKey || artistName}`, infoPageId: "artists" });

  } catch (err) {
    Results.renderError(headlineEl, captionEl, err);
  }
})();
