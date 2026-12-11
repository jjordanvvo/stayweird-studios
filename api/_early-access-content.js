/*
  MEMBERS-ONLY CONTENT — edit this file to change what signed-in members see on /early-access.
  It's served by the API only to logged-in members, so it stays hidden from everyone else.

  - nextDrop.date: "YYYY-MM-DD" (shows a countdown), or "" to show "Date coming soon".
  - nextDrop.items: sneak-peek pieces. image is a path under /images (or "" for a gray placeholder).
  - perks: the list of member benefits shown at the top.
*/
module.exports = {
  perks: [
    "See every new drop before the public",
    "Shop drops early, before they open to everyone",
    "Members-only restocks and announcements"
  ],
  nextDrop: {
    name: "The next drop",
    date: "",
    note: "Details are coming soon. Members hear about it first.",
    items: []
  }
};
