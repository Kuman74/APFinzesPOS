"use strict";

(() => {
  const storageKey = "pos.appearance";
  const root = document.documentElement;
  const themeColors = document.querySelectorAll('meta[name="theme-color"]');

  function applyTheme(preference) {
    const theme = preference === "light" || preference === "dark" ? preference : "system";
    if (theme === "system") {
      delete root.dataset.theme;
    } else {
      root.dataset.theme = theme;
    }

    for (const [index, color] of themeColors.entries()) {
      const scheme = index === 0 ? "light" : "dark";
      color.media = theme === "system" ? "(prefers-color-scheme: " + scheme + ")" :
        theme === scheme ? "all" : "not all";
    }
    return theme;
  }

  function savedTheme() {
    try {
      return localStorage.getItem(storageKey);
    } catch {
      return null;
    }
  }

  let theme = applyTheme(savedTheme());
  document.addEventListener("DOMContentLoaded", () => {
    const control = document.getElementById("theme-choice");
    control.value = theme;
    control.closest("label").hidden = false;

    control.addEventListener("change", () => {
      theme = applyTheme(control.value);
      try {
        localStorage.setItem(storageKey, theme);
      } catch {
        // The active page still supports switching when storage is disabled.
      }
    });

    window.addEventListener("storage", (event) => {
      if (event.key === storageKey || event.key === null) {
        control.value = theme = applyTheme(savedTheme());
      }
    });
    window.addEventListener("pageshow", (event) => {
      if (event.persisted) control.value = theme = applyTheme(savedTheme() || theme);
    });
  });
})();
