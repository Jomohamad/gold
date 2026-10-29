const res = await fetch("http://localhost:3212/item/21K");
const html = await res.text();
// Strip tags around a date-looking block and print surrounding text
const idx = html.indexOf("آخر تحديث");
console.log("index:", idx);
if (idx >= 0) {
  const slice = html.slice(Math.max(0, idx - 200), idx + 500);
  console.log(slice.replace(/<[^>]+>/g, "|").replace(/\|+/g, "|"));
}
const matches = [...html.matchAll(/[٠-٩]{1,2}[‏‎]?\/[٠-٩]{1,2}[‏‎]?\/[٠-٩]{4}،[^<]{0,20}/g)];
console.log("date strings:", matches.slice(0, 6).map((m) => m[0]));
