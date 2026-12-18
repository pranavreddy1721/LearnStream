(function () {
  try {
    var pref = window.localStorage.getItem("learnstream_theme_preference");
    var active = pref === "light" || pref === "dark" ? pref : null;
    if (!active) {
      var hour =
        Number(
          new Intl.DateTimeFormat("en-US", {
            timeZone: "Asia/Kolkata",
            hour: "numeric",
            hour12: false,
          }).format(new Date())
        ) % 24;
      active = hour >= 5 && hour < 12 ? "light" : "dark";
    }
    document.documentElement.dataset.theme = active;
    document.documentElement.classList.toggle("dark", active === "dark");
    document.documentElement.style.colorScheme = active;
  } catch {
    document.documentElement.dataset.theme = "dark";
    document.documentElement.classList.add("dark");
  }
})();
