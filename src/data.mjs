// Deterministic fake data. Same seed, same data, so screenshots and tests are stable.

export function rng(seed = 1) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

const ADJ = ["Spring", "Summer", "Always-on", "Launch", "Retarget", "Brand", "Search", "Creator", "Holiday", "Loyalty"];
const NOUN = ["push", "wave", "sprint", "burst", "series", "drive", "boost", "story"];
const PLATFORMS = ["Meta", "TikTok", "Google", "YouTube"];
const FIRST = ["An", "Binh", "Chi", "Dung", "Giang", "Ha", "Khanh", "Linh", "Minh", "Nam", "Phuong", "Quan", "Thao", "Trang", "Vy"];
const LAST = ["Tran", "Nguyen", "Le", "Pham", "Hoang", "Vo", "Dang", "Bui"];
const ROLES = ["admin", "editor", "viewer"];

const iso = (d) => d.toISOString().slice(0, 10);

/**
 * @param {{seed?: number, days?: number, campaigns?: number, users?: number, end?: string}} o
 */
export function generate({ seed = 42, days = 90, campaigns = 24, users = 18, end = "2027-01-31" } = {}) {
  const r = rng(seed);
  const pick = (xs) => xs[Math.floor(r() * xs.length)];
  const endDate = new Date(`${end}T00:00:00Z`);

  const camps = Array.from({ length: campaigns }, (_, i) => {
    const platform = PLATFORMS[i % PLATFORMS.length];
    return {
      id: `CP${String(i + 1).padStart(3, "0")}`,
      name: `${pick(ADJ)} ${pick(NOUN)} ${i + 1}`,
      platform,
      status: r() < 0.75 ? "active" : "paused",
      dailyBudget: Math.round((300 + r() * 2700) * 1000),
      cpm: 20000 + r() * 50000,
      ctr: 0.004 + r() * 0.03,
    };
  });

  const daily = [];
  for (let d = days - 1; d >= 0; d--) {
    const date = new Date(endDate);
    date.setUTCDate(endDate.getUTCDate() - d);
    const weekday = date.getUTCDay();
    const seasonal = 1 + 0.15 * Math.sin((days - d) / 9) + (weekday === 0 || weekday === 6 ? -0.12 : 0.04);
    for (const c of camps) {
      if (c.status === "paused" && d < 14) continue;
      const spend = Math.round(c.dailyBudget * seasonal * (0.7 + r() * 0.45));
      const impressions = Math.round((spend / c.cpm) * 1000);
      const clicks = Math.round(impressions * c.ctr * (0.8 + r() * 0.4));
      const conversions = Math.round(clicks * (0.02 + r() * 0.05));
      daily.push({ date: iso(date), campaign: c.id, platform: c.platform, spend, impressions, clicks, conversions });
    }
  }

  const people = Array.from({ length: users }, (_, i) => {
    const first = pick(FIRST);
    const last = pick(LAST);
    const lastSeen = new Date(endDate);
    lastSeen.setUTCDate(endDate.getUTCDate() - Math.floor(r() * 40));
    return {
      id: `U${String(i + 1).padStart(3, "0")}`,
      name: `${first} ${last}`,
      username: `${first}.${last}${i + 1}`.toLowerCase(),
      role: i === 0 ? "admin" : pick(ROLES),
      active: r() > 0.15,
      lastSeen: iso(lastSeen),
    };
  });

  return { campaigns: camps.map(({ cpm: _c, ctr: _t, ...c }) => c), daily, users: people, end };
}
