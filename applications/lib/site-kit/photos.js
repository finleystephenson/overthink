// The company's photo library for picture posts: the staff photos listed in lib/site/photos/photos.json.
// Returns [{ path, name, photo: true }]; an empty or missing list is fine (the picker then shows only product pictures).
export async function loadPhotos() {
  try {
    const r = await fetch("/apps/lib/site/photos/photos.json");
    const list = await r.json();
    return (Array.isArray(list) ? list : [])
      .filter((x) => x && /^[a-z0-9-]{1,60}\.jpg$/.test(String(x.file)))
      .map((x) => ({ path: `apps/lib/site/photos/${x.file}`, name: String(x.caption || "").slice(0, 120), photo: true }));
  } catch {
    return [];
  }
}
