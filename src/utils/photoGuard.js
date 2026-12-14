// Makes photos hard to save: no long-press or right-click menu and no dragging (the matching styles are in
// index.css). Android also blocks screenshots (MainActivity.java), and the iPhone app covers the screen
// while it is recorded and warns after a screenshot (SceneDelegate.swift). Nothing can stop a photo of the screen.
export function guardPhotos() {
  const isPhoto = (e) => e.target instanceof Element && (e.target.closest("img") || e.target.closest("[data-photo]"));
  for (const type of ["contextmenu", "dragstart"]) document.addEventListener(type, (e) => { if (isPhoto(e)) e.preventDefault(); });
}
