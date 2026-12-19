// Light or dark theme: the choice saved in this browser, else the system setting.
// Loaded as a classic script in <head> so the page is drawn in the right theme from the start.
(() => {
  const root = document.documentElement;
  const media = matchMedia("(prefers-color-scheme: dark)");

  const saved = () => {
    try {
      const t = localStorage.getItem("theme");
      return t === "light" || t === "dark" ? t : null;
    } catch {
      return null;
    }
  };

  const sync = () => {
    for (const b of document.querySelectorAll("[data-theme-toggle]")) b.setAttribute("aria-pressed", String(root.dataset.theme === "dark"));
  };

  const apply = () => {
    root.dataset.theme = saved() || (media.matches ? "dark" : "light");
    sync();
  };

  apply();
  media.addEventListener("change", apply);
  document.addEventListener("DOMContentLoaded", () => {
    sync();
    for (const b of document.querySelectorAll("[data-theme-toggle]")) {
      b.addEventListener("click", () => {
        try {
          localStorage.setItem("theme", root.dataset.theme === "dark" ? "light" : "dark");
        } catch {
          root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark";
          return sync();
        }
        apply();
      });
    }
  });
})();
