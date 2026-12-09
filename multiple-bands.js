// Musicians in several bands store them in a `references` array rather than
// one slash-joined `reference`, so artist.html can match each band exactly.
// page.js renders the rows; this adds the bands after each name.
(function () {
  for (const entity of window.places || []) {
    const references = Array.isArray(entity.references) ? entity.references : [];
    if (!references.length || !entity.key) continue;

    const anchor = document.querySelector(`#app .items a[id="${CSS.escape(entity.key)}"]`);
    if (!anchor) continue;

    const frag = document.createDocumentFragment();
    references.forEach((band, i) => {
      frag.append(document.createTextNode(i ? " / " : " "));
      const link = document.createElement("a");
      link.href = `artist.html?name=${encodeURIComponent(band)}`;
      link.className = "dark";
      link.textContent = band;
      frag.append(link);
    });
    anchor.after(frag);
  }
})();
