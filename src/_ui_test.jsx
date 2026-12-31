// The whole app on top of the in-memory backend, signed in as a person who is here for both dating and friends
import { createRoot } from "react-dom/client";
import { createFakeBackend } from "./_sim/fakeSupabase";
import App from "./App.jsx";

const be = createFakeBackend();
be.install();
try { localStorage.removeItem("agape_mode"); Object.keys(localStorage).filter((k) => k.startsWith("agape_tour_")).forEach((k) => localStorage.removeItem(k)); } catch {}

const PHOTO = "data:image/svg+xml;utf8," + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="#D9CDB8"/><circle cx="300" cy="300" r="120" fill="#B8912A"/><rect x="150" y="470" width="300" height="300" rx="140" fill="#B8912A"/></svg>');
const ids = [];
for (let i = 1; i <= 40; i++) {
  const id = `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
  ids.push(id);
  be.seedProfile({
    id, email: `user${i}@sim.test`, name: ["Anna", "Ben", "Clara", "David", "Elena", "Felix", "Grace", "Hannes"][i % 8] + i, age: 22 + (i % 12), gender: i % 2 ? "male" : "female",
    denomination: ["Catholic", "Orthodox", "Protestant"][i % 3], job: "Teacher", school: "", location_city: "London", location_lat: 51.5 + (i % 5) * 0.01, location_lng: -0.13 + (i % 4) * 0.02,
    photos: [PHOTO], prompts: [{ prompt: "My faith means to me", answer: "Everything" }, { prompt: "I go crazy for", answer: "hiking" }, { prompt: "Prayer", answer: "every morning" }],
    interests: ["Hiking", "Cooking"], details: { kids: "want", church: "weekly" }, filters: { minAge: 18, maxAge: 45, maxDistance: 80, denominations: [], details: {} },
    intent: i % 3 === 0 ? "friends" : i % 3 === 1 ? "both" : "date",
  });
}
// Six complete test profiles (women, around London), so "Your week" and "Get to know" have a lot to rate.
// Placeholder photos with an initial only — no real people.
const RICH = [
  { name: "Hannah", age: 27, denomination: "Orthodox", job: "Nurse", city: "Camden", tint: "#7A4B8C", bio: "Nurse on a children's ward, choir on Thursdays, and happiest on a mountain at sunrise. Looking for someone to pray with and laugh with.",
    prompts: [["What my faith means to me", "It carried me through my father's illness. Now it's the first thing I want to share with someone."], ["A perfect Sunday", "Liturgy, a long lunch with family, then a slow walk along the Thames."], ["I'm looking for someone who", "Takes faith seriously but doesn't take himself too seriously."]],
    values: ["Faith", "Kindness", "Loyalty", "Humour", "Family-oriented"], interests: ["Hiking", "Worship Music", "Cooking", "Photography"],
    details: { wantsChildren: "Yes", hasChildren: "No", lookingFor: "Marriage", churchAttendance: "Every week", prayer: "Daily", exercise: "Almost daily", drinking: "On special occasions", smoking: "Non-smoker", pets: "No pets, but I love them", education: "Bachelor's", relocate: "Within my country" } },
  { name: "Miriam", age: 30, denomination: "Catholic", job: "Primary teacher", city: "Islington", tint: "#3B6E8F", bio: "Teaching 8-year-olds keeps me humble. I read too many novels and bake bread on Saturdays.",
    prompts: [["The way to my heart", "Remember the small things I told you weeks ago."], ["My favourite Bible verse", "Lamentations 3:22–23 — new every morning."], ["Together we could", "Volunteer at the food bank and then argue about which café is best."]],
    values: ["Patience", "Honesty", "Generosity", "Prayerful", "Supportive"], interests: ["Reading", "Coffee", "Volunteering", "Board Games"],
    details: { wantsChildren: "Yes", hasChildren: "No", lookingFor: "Marriage", churchAttendance: "Every week", prayer: "Daily", exercise: "Sometimes", drinking: "Socially", smoking: "Non-smoker", pets: "Cat", education: "Master's", relocate: "Yes" } },
  { name: "Lea", age: 25, denomination: "Protestant", job: "Physiotherapist", city: "Hackney", tint: "#4C8A5A", bio: "Trail runner, worship team bass player, terrible at keeping plants alive.",
    prompts: [["What my faith means to me", "Grace I didn't earn, and a reason to keep going on the hard days."], ["I go crazy for", "Long runs on Hampstead Heath that end with a cold swim in the ponds."], ["A green flag for me", "You're kind to waiters and you call your mum."]],
    values: ["Adventurous", "Joyful", "Faith", "Encouraging", "Discipline"], interests: ["Running", "Music", "Swimming", "Camping", "Fitness"],
    details: { wantsChildren: "Open to it", hasChildren: "No", lookingFor: "A serious relationship", churchAttendance: "Every week", prayer: "A few times a week", exercise: "Daily", drinking: "Not for me", smoking: "Non-smoker", pets: "Dog", education: "Bachelor's", relocate: "Within my country" } },
  { name: "Sara", age: 29, denomination: "Orthodox", job: "Architect", city: "Greenwich", tint: "#A3523F", bio: "I design houses and dream about building a home. Big family, bigger dinners.",
    prompts: [["A perfect Sunday", "Church, then cooking for twelve people who all arrive late."], ["My love language", "Quality time — phones away, conversation on."], ["I'm looking for someone who", "Wants a home full of people, prayer and good food."]],
    values: ["Family-oriented", "Hardworking", "Creativity", "Respectful", "Faith"], interests: ["Art", "Cooking", "Travel", "Gardening"],
    details: { wantsChildren: "Yes", hasChildren: "No", lookingFor: "Marriage", churchAttendance: "A few times a month", prayer: "Daily", exercise: "Sometimes", drinking: "Socially", smoking: "Non-smoker", pets: "Pet-free", education: "Master's", relocate: "No" } },
  { name: "Noemi", age: 24, denomination: "Catholic", job: "Social worker", city: "Clapham", tint: "#B8912A", bio: "Pilgrimage walker, youth group leader and the friend who always brings snacks.",
    prompts: [["What my faith means to me", "Night prayer walks across London with friends, singing on the way — that's when I feel closest to God."], ["Together we could", "Lead the youth group camp and survive it."], ["The way to my heart", "Pray for me without being asked."]],
    values: ["Servant-hearted", "Compassion", "Empathy", "Humility", "Joyful"], interests: ["Mission Trips", "Volunteering", "Hiking", "Dancing"],
    details: { wantsChildren: "Yes", hasChildren: "No", lookingFor: "Marriage", churchAttendance: "Every week", prayer: "Daily", exercise: "Sometimes", drinking: "Not for me", smoking: "Non-smoker", pets: "Bird", education: "Bachelor's", relocate: "Yes" } },
  { name: "Ruth", age: 31, denomination: "Protestant", job: "Accountant", city: "Richmond", tint: "#5E6B78", bio: "Calm, organised, secretly funny. I cycle to work along the canal and read the Psalms every morning.",
    prompts: [["My favourite Bible verse", "Ruth 1:16 — obviously. But I mean it."], ["I go crazy for", "A quiet early ride through Richmond Park before the city wakes up."], ["A green flag for me", "You're the same person on Sunday and on Monday."]],
    values: ["Trustworthy", "Intelligence", "Independent", "Loyalty", "Prayerful"], interests: ["Cycling", "Reading", "Podcasts", "Coffee"],
    details: { wantsChildren: "Not sure yet", hasChildren: "No", lookingFor: "A serious relationship", churchAttendance: "A few times a month", prayer: "Daily", exercise: "Almost daily", drinking: "On special occasions", smoking: "Non-smoker", pets: "No pets, but I love them", education: "Bachelor's", relocate: "Within my country" } },
];
const COORDS = { Camden: [51.539, -0.143], Islington: [51.536, -0.103], Hackney: [51.545, -0.055], Greenwich: [51.483, -0.009], Clapham: [51.462, -0.138], Richmond: [51.461, -0.303] };
RICH.forEach((r, k) => {
  const id = `00000000-0000-4000-8000-${String(100 + k).padStart(12, "0")}`;
  const photo = (n) => "data:image/svg+xml;utf8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="${r.tint}"/><text x="300" y="470" font-size="260" font-family="Georgia, serif" text-anchor="middle" fill="white" opacity="${n ? 0.75 : 1}">${r.name[0]}</text></svg>`);
  be.seedProfile({
    id, email: `${r.name.toLowerCase()}@sim.test`, name: r.name, age: r.age, gender: "female", denomination: r.denomination, job: r.job, school: "",
    location_city: r.city, location_lat: COORDS[r.city][0], location_lng: COORDS[r.city][1], photos: [photo(0), photo(1), photo(2)], bio: r.bio,
    prompts: r.prompts.map(([prompt, answer]) => ({ prompt, answer })), traits: r.values, looking_for: r.values, interests: r.interests, details: r.details,
    filters: { minAge: 18, maxAge: 45, maxDistance: 80, denominations: [], details: {} }, intent: "date", created_at: new Date(Date.now() - (k + 2) * 86400e3).toISOString(),
  });
});

// signed in as user 1 (male, here for both)
be.db.profiles.find((p) => p.id === ids[0]).intent = new URLSearchParams(location.search).get("intent") || "both";
if (new URLSearchParams(location.search).get("old")) be.db.profiles.find((p) => p.id === ids[0]).created_at = "2026-09-01T10:00:00.000Z";
be.db.community_posts.push(
  { id: "11111111-1111-4111-8111-111111111111", author: ids[2], category: "prayer", title: "Prayers for my grandmother", body: "She is in hospital this week. Would be grateful for your prayers.", reply_count: 1, amen_count: 3, created_at: new Date(Date.now() - 3600e3).toISOString(), last_activity: new Date(Date.now() - 600e3).toISOString() },
  { id: "22222222-2222-4222-8222-222222222222", author: ids[4], category: "meetups", title: "Hike + picnic Sunday after mass?", body: "Thinking Mythen, easy pace, bring something to share. Who is in?", reply_count: 0, amen_count: 1, created_at: new Date(Date.now() - 7200e3).toISOString(), last_activity: new Date(Date.now() - 7200e3).toISOString() },
);
be.db.community_groups.push({ id: "44444444-4444-4444-8444-444444444444", name: "London Uni CU", about: "Christian Union for students in London. Bible study on Tuesdays, worship night every other Friday.", city: "London", lat: 51.52, lng: -0.13, created_by: ids[3], member_count: 2, created_at: new Date(Date.now() - 86400e3).toISOString() });
be.db.community_group_members.push({ id: "55555555-5555-4555-8555-555555555551", group_id: "44444444-4444-4444-8444-444444444444", user_id: ids[3], role: "host", created_at: new Date().toISOString() }, { id: "55555555-5555-4555-8555-555555555552", group_id: "44444444-4444-4444-8444-444444444444", user_id: ids[5], role: "member", created_at: new Date().toISOString() });
if (new URLSearchParams(location.search).get("host")) be.db.community_group_hosts.push({ user_id: ids[0], organisation: "St Paul's Youth", added_at: new Date().toISOString() });
be.db.community_replies.push({ id: "33333333-3333-4333-8333-333333333333", post_id: "11111111-1111-4111-8111-111111111111", author: ids[6], body: "Praying for her tonight. 🙏", created_at: new Date(Date.now() - 600e3).toISOString() });
// ?consent=none: signed up before consent was recorded (shows the one-time prompt); ?consent=yes: recorded
{ const c = new URLSearchParams(location.search).get("consent"); const me = be.db.profiles.find((p) => p.id === ids[0]);
  if (c === "none") me.faith_consent_at = null; else if (c === "yes") me.faith_consent_at = "2026-11-01T10:00:00.000Z"; }
// ?review=pending|rejected|noselfie: user 1 is a new profile waiting for the team; ?admin=1: user 1 reviews
{ const rv = new URLSearchParams(location.search).get("review"); const me = be.db.profiles.find((p) => p.id === ids[0]);
  const selfieSvg = "data:image/svg+xml;utf8," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='300' height='400'><rect width='300' height='400' fill='%23cbb8a0'/><circle cx='150' cy='160' r='70' fill='%23f1d9c0'/><text x='150' y='330' font-size='60' text-anchor='middle'>✌️</text></svg>");
  if (rv) { me.review_status = rv === "rejected" ? "rejected" : "pending"; me.is_active = false; me.is_verified = false;
    if (rv === "rejected") me.review_note = "Your face isn't clearly visible in the selfie. Please take it in good light, facing the camera.";
    if (rv !== "noselfie") be.db.photo_verifications.push({ user_id: ids[0], kind: "selfie", url: selfieSvg, pose: "✌️ Hold up two fingers", status: rv === "rejected" ? "rejected" : "pending", note: rv === "rejected" ? me.review_note : null, created_at: new Date(Date.now() - 1800e3).toISOString() }); }
  if (new URLSearchParams(location.search).get("admin")) {
    be.db.app_admins.push({ user_id: ids[0], created_at: new Date().toISOString() });
    const w = be.db.profiles.find((p) => p.id === ids[7]); Object.assign(w, { review_status: "pending", is_active: false, is_verified: false, bio: "New in London, love worship nights and long walks." });
    be.db.photo_verifications.push({ user_id: ids[7], kind: "selfie", url: selfieSvg, pose: "✌️ Hold up two fingers", status: "pending", note: null, created_at: new Date(Date.now() - 5400e3).toISOString() });
  } }
if (new URLSearchParams(location.search).get("premium")) be.db.profiles.find((p) => p.id === ids[0]).subscription_status = "active";
be.db.profiles.find((p) => p.id === ids[0]).email = "simon@example.com";
// ?photos=4 gives every profile several numbered photos, for checking swipeable photo views
const nPhotos = Number(new URLSearchParams(location.search).get("photos") || 0);
if (nPhotos > 1) {
  const tint = ["#B8912A", "#3B6E8F", "#7A4B8C", "#4C8A5A", "#A3523F", "#5E6B78"];
  const mk = (i) => "data:image/svg+xml;utf8," + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800"><rect width="600" height="800" fill="${tint[i % tint.length]}"/><text x="300" y="460" font-size="200" font-family="sans-serif" text-anchor="middle" fill="white">${i + 1}</text></svg>`);
  be.db.profiles.forEach((p) => { p.photos = Array.from({ length: nPhotos }, (_, i) => mk(i)); });
}
be.setUser(ids[0]);
window.__BE = be;

createRoot(document.getElementById("root")).render(<App />);
