(function () {
  var currentLang = localStorage.getItem("lang") || "ar";
  var priceChart = null;
  var priceHistory = JSON.parse(localStorage.getItem("priceHistory") || "[]");

  var staticTranslations = {
    ar: {
      buy_price: "سعر الشراء",
      sell_price: "سعر البيع",
      last_update: "آخر تحديث:",
      price_chart: "مخطط تغير الاسعار",
      dark_mode: "الوضع الداكن",
      light_mode: "الوضع الفاتح",
      announcements: "الإعلانات",
      egp: "جنيه",
      all_prices_approx: "جميع الاسعار تقريبية وقد تختلف عن الاسعار الفعلية",
      gold_prices_egypt: "اسعار الذهب في مصر",
    },
    en: {
      buy_price: "Buy Price",
      sell_price: "Sell Price",
      last_update: "Last Update:",
      price_chart: "Price Change Chart",
      dark_mode: "Dark Mode",
      light_mode: "Light Mode",
      announcements: "Announcements",
      egp: "EGP",
      all_prices_approx: "All prices are approximate and may differ from actual prices",
      gold_prices_egypt: "Gold Prices Egypt",
    },
  };

  function t(key) {
    return (staticTranslations[currentLang] && staticTranslations[currentLang][key]) || key;
  }

  function setDirection() {
    document.documentElement.lang = currentLang;
    document.documentElement.dir = currentLang === "ar" ? "rtl" : "ltr";
  }

  function applyTranslations() {
    document.querySelectorAll("[data-ar][data-en]").forEach(function (el) {
      el.textContent = el.getAttribute("data-" + currentLang);
    });
    var langBtn = document.getElementById("langToggle");
    if (langBtn) {
      langBtn.textContent = currentLang === "ar" ? "EN" : "AR";
    }
  }

  function applyTheme() {
    var theme = localStorage.getItem("theme") || "light";
    document.documentElement.setAttribute("data-theme", theme);
    var sunIcon = document.querySelector(".icon-sun");
    var moonIcon = document.querySelector(".icon-moon");
    if (sunIcon && moonIcon) {
      sunIcon.style.display = theme === "dark" ? "none" : "inline";
      moonIcon.style.display = theme === "dark" ? "inline" : "none";
    }
  }

  function formatPrice(price) {
    return Number(price).toLocaleString(currentLang === "ar" ? "ar-EG" : "en-US", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    });
  }

  function renderPrices(prices) {
    var grid = document.getElementById("pricesGrid");
    grid.innerHTML = "";

    prices.forEach(function (p) {
      var card = document.createElement("div");
      card.className = "price-card";

      var historyEntry = priceHistory.find(function (h) {
        return h.karat === p.karat;
      });
      var change = 0;
      if (historyEntry) {
        change = p.sell_price - historyEntry.sell_price;
      }

      var changeClass = "change-neutral";
      var changeText = "---";
      if (historyEntry) {
        if (change > 0) {
          changeClass = "change-up";
          changeText = "+" + formatPrice(change);
        } else if (change < 0) {
          changeClass = "change-down";
          changeText = formatPrice(change);
        } else {
          changeText = currentLang === "ar" ? "بدون تغيير" : "No change";
        }
      }

      var name = currentLang === "ar" ? p.name_ar : p.name_en;
      var karatLabel = currentLang === "ar" ? "عيار " + p.karat : p.karat;

      card.innerHTML =
        '<div class="karat-label">' +
        karatLabel +
        "</div>" +
        '<div class="gold-name">' +
        name +
        "</div>" +
        '<div class="price-row">' +
        '<span class="price-label">' +
        t("buy_price") +
        "</span>" +
        '<span class="price-value price-buy">' +
        formatPrice(p.buy_price) +
        " " +
        t("egp") +
        "</span>" +
        "</div>" +
        '<div class="price-row">' +
        '<span class="price-label">' +
        t("sell_price") +
        "</span>" +
        '<span class="price-value price-sell">' +
        formatPrice(p.sell_price) +
        " " +
        t("egp") +
        "</span>" +
        "</div>" +
        '<div style="text-align:center;margin-top:8px">' +
        '<span class="price-change ' +
        changeClass +
        '">' +
        changeText +
        "</span>" +
        "</div>";

      grid.appendChild(card);
    });

    priceHistory = prices.map(function (p) {
      return { karat: p.karat, sell_price: p.sell_price, time: new Date().toLocaleTimeString() };
    });
    localStorage.setItem("priceHistory", JSON.stringify(priceHistory.slice(-20)));
  }

  function renderChart(prices, dbHistory) {
    var ctx = document.getElementById("priceChart");
    if (!ctx) return;

    if (priceChart) {
      priceChart.destroy();
    }

    var colors = ["#d4af37", "#c0c0c0", "#cd7f32", "#b87333", "#ffd700", "#daa520"];

    var datasets = prices.slice(0, 6).map(function (p, i) {
      var dataPoints = [];

      if (dbHistory && dbHistory.length > 0) {
        var karatHistory = dbHistory
          .filter(function (h) { return h.karat === p.karat; })
          .reverse();
        dataPoints = karatHistory.map(function (h) { return h.sell_price; });
      }

      if (dataPoints.length === 0) {
        var localHistory = priceHistory.filter(function (h) {
          return h.karat === p.karat;
        });
        dataPoints = localHistory.map(function (h) { return h.sell_price; });
      }

      if (dataPoints.length === 0) {
        dataPoints = [p.sell_price];
      }

      return {
        label: currentLang === "ar" ? p.name_ar : p.name_en,
        data: dataPoints,
        borderColor: colors[i % colors.length],
        backgroundColor: colors[i % colors.length] + "20",
        borderWidth: 2,
        fill: true,
        tension: 0.4,
        pointRadius: 3,
      };
    });

    var maxLen = 0;
    datasets.forEach(function (ds) {
      if (ds.data.length > maxLen) maxLen = ds.data.length;
    });

    var labels = [];
    for (var i = 0; i < maxLen; i++) {
      labels.push(i + 1);
    }

    priceChart = new Chart(ctx, {
      type: "line",
      data: {
        labels: labels,
        datasets: datasets,
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: "bottom",
            labels: {
              color: getComputedStyle(document.documentElement).getPropertyValue("--text-primary").trim(),
              padding: 15,
              usePointStyle: true,
            },
          },
        },
        scales: {
          x: {
            grid: {
              color: "rgba(128,128,128,0.1)",
            },
            ticks: {
              color: getComputedStyle(document.documentElement).getPropertyValue("--text-muted").trim(),
            },
          },
          y: {
            grid: {
              color: "rgba(128,128,128,0.1)",
            },
            ticks: {
              color: getComputedStyle(document.documentElement).getPropertyValue("--text-muted").trim(),
            },
          },
        },
      },
    });
  }

  function renderAnnouncements(announcements) {
    var container = document.getElementById("announcements");
    container.innerHTML = "";

    if (!announcements || announcements.length === 0) return;

    announcements.forEach(function (a) {
      var card = document.createElement("div");
      card.className = "announcement-card";
      var title = currentLang === "ar" ? a.title_ar : a.title_en;
      var content = currentLang === "ar" ? a.content_ar : a.content_en;
      card.innerHTML = "<h3>" + title + "</h3>" + (content ? "<p>" + content + "</p>" : "");
      container.appendChild(card);
    });
  }

  function renderSections(sections) {
    var container = document.getElementById("sections-content");
    if (!container) return;
    container.innerHTML = "";

    if (!sections || sections.length === 0) return;

    sections.forEach(function (s) {
      if (!s.is_active) return;
      var block = document.createElement("div");
      block.className = "section-block";
      var title = currentLang === "ar" ? s.title_ar : s.title_en;
      var content = currentLang === "ar" ? s.content_ar : s.content_en;
      block.innerHTML = "<h3>" + title + "</h3>" + (content ? "<p>" + content + "</p>" : "");
      container.appendChild(block);
    });
  }

  function renderBlocks(blocks) {
    var container = document.getElementById("blocks-content");
    if (!container) return;
    container.innerHTML = "";

    if (!blocks || blocks.length === 0) return;

    blocks.forEach(function (b) {
      if (!b.is_active) return;
      var block = document.createElement("div");
      block.className = "section-block";
      var title = currentLang === "ar" ? b.title_ar : b.title_en;
      var content = currentLang === "ar" ? b.content_ar : b.content_en;
      block.innerHTML = "<h3>" + title + "</h3>" + (content ? "<p>" + content + "</p>" : "");
      container.appendChild(block);
    });
  }

  async function fetchPrices() {
    try {
      var res = await fetch("/api/prices");
      var data = await res.json();

      if (data.prices) {
        renderPrices(data.prices);
      }

      if (data.announcements) {
        renderAnnouncements(data.announcements);
      }

      if (data.sections) {
        renderSections(data.sections);
      }

      if (data.blocks) {
        renderBlocks(data.blocks);
      }

      if (data.lastUpdate) {
        var d = new Date(data.lastUpdate);
        document.getElementById("lastUpdate").textContent = d.toLocaleString(
          currentLang === "ar" ? "ar-EG" : "en-US"
        );
      }

      if (data.settings) {
        document.title =
          (currentLang === "ar"
            ? data.settings.site_title_ar || "اسعار الذهب في مصر"
            : data.settings.site_title_en || "Gold Prices in Egypt") + " | " + new Date().toLocaleDateString();
      }

      renderChart(data.prices || [], data.priceHistory || []);
    } catch (err) {
      console.error("Failed to fetch prices:", err);
    }
  }

  function initEventListeners() {
    document.getElementById("darkModeToggle").addEventListener("click", function () {
      var current = localStorage.getItem("theme") || "light";
      var next = current === "light" ? "dark" : "light";
      localStorage.setItem("theme", next);
      applyTheme();
      if (priceChart) {
        fetchPrices();
      }
    });

    document.getElementById("langToggle").addEventListener("click", function () {
      currentLang = currentLang === "ar" ? "en" : "ar";
      localStorage.setItem("lang", currentLang);
      setDirection();
      applyTranslations();
      fetchPrices();
    });
  }

  function init() {
    setDirection();
    applyTheme();
    applyTranslations();
    initEventListeners();
    fetchPrices();

    setInterval(fetchPrices, 60000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
