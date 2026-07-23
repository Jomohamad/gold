(function () {
  var currentLang = localStorage.getItem("lang") || "ar";
  var lastPrices = [];
  var priceChart = null;
  var chartLabels = [];
  var chartDataMap = {};
  var fetchInProgress = false;
  var isFirstLoad = true;
  var pollTimer = null;

  var COLORS = ["#d4af37", "#c0c0c0", "#cd7f32", "#b87333", "#ffd700", "#daa520"];
  var MAX_CHART_POINTS = 30;

  var staticTranslations = {
    ar: {
      buy_price: "سعر الشراء",
      sell_price: "سعر البيع",
      last_update: "آخر تحديث:",
      egp: "جنيه",
      loading: "جاري تحميل الاسعار...",
      error_api: "تعذر الاتصال بالخادم. يتم عرض اسعار اخيرة.",
      no_change: "بدون تغيير",
    },
    en: {
      buy_price: "Buy Price",
      sell_price: "Sell Price",
      last_update: "Last Update:",
      egp: "EGP",
      loading: "Loading prices...",
      error_api: "Could not connect to server. Showing last known prices.",
      no_change: "No change",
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

  function showLoading() {
    var indicator = document.getElementById("loadingIndicator");
    if (indicator) indicator.style.display = "inline-flex";
  }

  function hideLoading() {
    var indicator = document.getElementById("loadingIndicator");
    if (indicator) indicator.style.display = "none";
  }

  function showError(msg) {
    var banner = document.getElementById("errorBanner");
    if (banner) {
      banner.textContent = msg;
      banner.style.display = "block";
    }
  }

  function hideError() {
    var banner = document.getElementById("errorBanner");
    if (banner) {
      banner.style.display = "none";
    }
  }

  function buildPriceMap(prices) {
    var map = {};
    prices.forEach(function (p) {
      map[p.karat] = p;
    });
    return map;
  }

  function renderPrices(prices) {
    var grid = document.getElementById("pricesGrid");
    var newMap = buildPriceMap(prices);
    var oldMap = buildPriceMap(lastPrices);
    var isNewLoad = lastPrices.length === 0;

    if (isNewLoad) {
      grid.innerHTML = "";
    }

    prices.forEach(function (p) {
      var existing = grid.querySelector('[data-karat="' + p.karat + '"]');
      var old = oldMap[p.karat];
      var changed = old && (old.buy_price !== p.buy_price || old.sell_price !== p.sell_price);

      if (existing && !changed && !isNewLoad) {
        return;
      }

      var name = currentLang === "ar" ? p.name_ar : p.name_en;
      var karatLabel = currentLang === "ar" ? "عيار " + p.karat : p.karat;

      var prevSell = old ? old.sell_price : 0;
      var change = p.sell_price - prevSell;
      var changeClass = "change-neutral";
      var changeText = "---";

      if (old) {
        if (change > 0) {
          changeClass = "change-up";
          changeText = "+" + formatPrice(change);
        } else if (change < 0) {
          changeClass = "change-down";
          changeText = formatPrice(change);
        } else {
          changeText = t("no_change");
        }
      }

      var html =
        '<div class="karat-label">' + karatLabel + "</div>" +
        '<div class="gold-name">' + name + "</div>" +
        '<div class="price-row">' +
          '<span class="price-label">' + t("buy_price") + "</span>" +
          '<span class="price-value price-buy">' + formatPrice(p.buy_price) + " " + t("egp") + "</span>" +
        "</div>" +
        '<div class="price-row">' +
          '<span class="price-label">' + t("sell_price") + "</span>" +
          '<span class="price-value price-sell">' + formatPrice(p.sell_price) + " " + t("egp") + "</span>" +
        "</div>" +
        '<div style="text-align:center;margin-top:8px">' +
          '<span class="price-change ' + changeClass + '">' + changeText + "</span>" +
        "</div>";

      if (existing) {
        existing.innerHTML = html;
        existing.classList.remove("updated");
        void existing.offsetWidth;
        existing.classList.add("updated");
        setTimeout(function () {
          existing.classList.remove("updated");
        }, 700);
      } else {
        var card = document.createElement("div");
        card.className = "price-card";
        card.setAttribute("data-karat", p.karat);
        card.innerHTML = html;
        grid.appendChild(card);
      }
    });

    lastPrices = prices.map(function (p) {
      return { karat: p.karat, buy_price: p.buy_price, sell_price: p.sell_price };
    });
  }

  function updateChart(prices) {
    if (!priceChart) return;

    var now = new Date();
    var label = now.getHours() + ":" + String(now.getMinutes()).padStart(2, "0") + ":" + String(now.getSeconds()).padStart(2, "0");
    chartLabels.push(label);
    if (chartLabels.length > MAX_CHART_POINTS) {
      chartLabels.shift();
    }

    prices.slice(0, 6).forEach(function (p, i) {
      if (!chartDataMap[p.karat]) {
        chartDataMap[p.karat] = [];
      }
      chartDataMap[p.karat].push(p.sell_price);
      if (chartDataMap[p.karat].length > MAX_CHART_POINTS) {
        chartDataMap[p.karat].shift();
      }
    });

    priceChart.data.labels = chartLabels.slice();
    priceChart.data.datasets.forEach(function (ds) {
      var karat = ds.karat;
      if (chartDataMap[karat]) {
        ds.data = chartDataMap[karat].slice();
      }
    });

    priceChart.update("none");
  }

  function initChart(prices) {
    var ctx = document.getElementById("priceChart");
    if (!ctx) return;

    var now = new Date();
    var label = now.getHours() + ":" + String(now.getMinutes()).padStart(2, "0") + ":" + String(now.getSeconds()).padStart(2, "0");
    chartLabels = [label];

    var datasets = prices.slice(0, 6).map(function (p, i) {
      chartDataMap[p.karat] = [p.sell_price];
      return {
        karat: p.karat,
        label: currentLang === "ar" ? p.name_ar : p.name_en,
        data: [p.sell_price],
        borderColor: COLORS[i % COLORS.length],
        backgroundColor: COLORS[i % COLORS.length] + "20",
        borderWidth: 2,
        fill: true,
        tension: 0.4,
        pointRadius: 3,
      };
    });

    var textColor = getComputedStyle(document.documentElement).getPropertyValue("--text-primary").trim();
    var mutedColor = getComputedStyle(document.documentElement).getPropertyValue("--text-muted").trim();

    priceChart = new Chart(ctx, {
      type: "line",
      data: { labels: chartLabels.slice(), datasets: datasets },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        animation: false,
        plugins: {
          legend: {
            position: "bottom",
            labels: { color: textColor, padding: 15, usePointStyle: true },
          },
        },
        scales: {
          x: {
            grid: { color: "rgba(128,128,128,0.1)" },
            ticks: { color: mutedColor, maxTicksLimit: 10 },
          },
          y: {
            grid: { color: "rgba(128,128,128,0.1)" },
            ticks: { color: mutedColor },
          },
        },
      },
    });
  }

  function renderAnnouncements(announcements) {
    var container = document.getElementById("announcements");
    if (!container) return;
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

  function updateLastUpdateTime(isoString) {
    var el = document.getElementById("lastUpdate");
    if (el && isoString) {
      var d = new Date(isoString);
      el.textContent = d.toLocaleString(currentLang === "ar" ? "ar-EG" : "en-US");
    }
  }

  async function fetchInitialData() {
    try {
      showLoading();
      var res = await fetch("/api/prices");
      if (!res.ok) {
        throw new Error("Server returned " + res.status);
      }
      var data = await res.json();

      if (data.prices && data.prices.length > 0) {
        renderPrices(data.prices);
        initChart(data.prices);
      }

      if (data.announcements) renderAnnouncements(data.announcements);
      if (data.sections) renderSections(data.sections);
      if (data.blocks) renderBlocks(data.blocks);
      if (data.lastUpdate) updateLastUpdateTime(data.lastUpdate);

      if (data.settings) {
        document.title =
          (currentLang === "ar"
            ? data.settings.site_title_ar || "اسعار الذهب في مصر"
            : data.settings.site_title_en || "Gold Prices in Egypt");
      }

      hideError();
    } catch (err) {
      console.error("Initial load failed:", err);
      showError(t("error_api"));
    } finally {
      hideLoading();
      isFirstLoad = false;
    }
  }

  async function pollGoldPrices() {
    if (fetchInProgress) return;
    fetchInProgress = true;
    showLoading();

    try {
      var res = await fetch("/api/gold");
      if (!res.ok) {
        throw new Error("Server returned " + res.status);
      }
      var data = await res.json();

      if (data.prices && data.prices.length > 0) {
        renderPrices(data.prices);
        updateChart(data.prices);
      }

      if (data.lastUpdate) updateLastUpdateTime(data.lastUpdate);
      hideError();
    } catch (err) {
      console.error("Poll failed:", err);
      showError(t("error_api"));
    } finally {
      fetchInProgress = false;
      hideLoading();
    }
  }

  function initEventListeners() {
    document.getElementById("darkModeToggle").addEventListener("click", function () {
      var current = localStorage.getItem("theme") || "light";
      var next = current === "light" ? "dark" : "light";
      localStorage.setItem("theme", next);
      applyTheme();

      if (priceChart) {
        var textColor = getComputedStyle(document.documentElement).getPropertyValue("--text-primary").trim();
        var mutedColor = getComputedStyle(document.documentElement).getPropertyValue("--text-muted").trim();
        priceChart.options.plugins.legend.labels.color = textColor;
        priceChart.options.scales.x.ticks.color = mutedColor;
        priceChart.options.scales.y.ticks.color = mutedColor;
        priceChart.update("none");
      }
    });

    document.getElementById("langToggle").addEventListener("click", function () {
      currentLang = currentLang === "ar" ? "en" : "ar";
      localStorage.setItem("lang", currentLang);
      setDirection();
      applyTranslations();

      var grid = document.getElementById("pricesGrid");
      if (grid && lastPrices.length > 0) {
        grid.innerHTML = "";
        renderPrices(lastPrices);
      }

      if (priceChart && lastPrices.length > 0) {
        priceChart.data.datasets.forEach(function (ds, i) {
          var p = lastPrices.find(function (lp) { return lp.karat === ds.karat; });
          if (p) {
            ds.label = currentLang === "ar" ? p.name_ar : p.name_en;
          }
        });
        priceChart.update("none");
      }
    });
  }

  function init() {
    setDirection();
    applyTheme();
    applyTranslations();
    initEventListeners();

    fetchInitialData().then(function () {
      pollTimer = setInterval(pollGoldPrices, 10000);
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
