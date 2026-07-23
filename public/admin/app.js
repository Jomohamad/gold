(function () {
  var token = localStorage.getItem("admin_token");
  var currentTab = "prices";

  function apiCall(endpoint, method, body) {
    var opts = {
      method: method || "GET",
      headers: {
        "Content-Type": "application/json",
      },
    };
    if (token) {
      opts.headers["Authorization"] = "Bearer " + token;
    }
    if (body) {
      opts.body = JSON.stringify(body);
    }
    return fetch("/api/admin/" + endpoint, opts).then(function (res) {
      if (res.status === 401) {
        localStorage.removeItem("admin_token");
        token = null;
        showLogin();
        throw new Error("Unauthorized");
      }
      if (!res.ok) {
        return res.json().then(function (data) {
          throw new Error(data.error || "Request failed (" + res.status + ")");
        });
      }
      return res.json();
    });
  }

  function showLogin() {
    document.getElementById("loginScreen").style.display = "flex";
    document.getElementById("adminDashboard").style.display = "none";
  }

  function showDashboard() {
    document.getElementById("loginScreen").style.display = "none";
    document.getElementById("adminDashboard").style.display = "flex";
    loadTab(currentTab);
  }

  function initLogin() {
    document.getElementById("loginForm").addEventListener("submit", function (e) {
      e.preventDefault();
      var username = document.getElementById("loginUsername").value;
      var password = document.getElementById("loginPassword").value;
      var errorEl = document.getElementById("loginError");
      errorEl.textContent = "";

      apiCall("login", "POST", { username: username, password: password })
        .then(function (data) {
          if (data.error) {
            errorEl.textContent = data.error;
            return;
          }
          token = data.token;
          localStorage.setItem("admin_token", token);
          showDashboard();
        })
        .catch(function (err) {
          errorEl.textContent = "Login failed: " + err.message;
        });
    });
  }

  function initNav() {
    document.querySelectorAll(".nav-item").forEach(function (btn) {
      btn.addEventListener("click", function () {
        document.querySelectorAll(".nav-item").forEach(function (b) {
          b.classList.remove("active");
        });
        btn.classList.add("active");
        currentTab = btn.getAttribute("data-tab");
        document.getElementById("currentTab").textContent = btn.textContent;
        loadTab(currentTab);
      });
    });

    document.getElementById("logoutBtn").addEventListener("click", function () {
      apiCall("logout", "POST").then(function () {
        localStorage.removeItem("admin_token");
        token = null;
        showLogin();
      });
    });

    document.getElementById("menuToggle").addEventListener("click", function () {
      document.querySelector(".sidebar").classList.toggle("open");
    });
  }

  function loadTab(tab) {
    var content = document.getElementById("tabContent");
    content.innerHTML = "<p style='text-align:center;color:#888'>Loading...</p>";

    switch (tab) {
      case "prices":
        loadPrices(content);
        break;
      case "announcements":
        loadAnnouncements(content);
        break;
      case "sections":
        loadSections(content);
        break;
      case "translations":
        loadTranslations(content);
        break;
      case "blocks":
        loadBlocks(content);
        break;
      case "settings":
        loadSettings(content);
        break;
    }
  }

  function loadPrices(container) {
    apiCall("prices").then(function (data) {
      var prices = data.prices || [];
      var html = '<div class="card"><h3>Gold Prices</h3>';
      html += '<table><thead><tr><th>Karat</th><th>Name (AR)</th><th>Name (EN)</th><th>Buy</th><th>Sell</th><th>Active</th><th>Order</th><th>Actions</th></tr></thead><tbody>';
      prices.forEach(function (p) {
        html += '<tr data-id="' + p.id + '">';
        html += "<td><input value='" + (p.karat || "") + "' class='edit-field' data-field='karat' style='width:60px'></td>";
        html += "<td><input value='" + (p.name_ar || "") + "' class='edit-field' data-field='name_ar' style='width:120px'></td>";
        html += "<td><input value='" + (p.name_en || "") + "' class='edit-field' data-field='name_en' style='width:120px'></td>";
        html += "<td><input type='number' value='" + (p.buy_price || 0) + "' class='edit-field' data-field='buy_price' style='width:80px'></td>";
        html += "<td><input type='number' value='" + (p.sell_price || 0) + "' class='edit-field' data-field='sell_price' style='width:80px'></td>";
        html += "<td><select class='edit-field' data-field='is_active'><option value='1'" + (p.is_active ? " selected" : "") + ">Yes</option><option value='0'" + (!p.is_active ? " selected" : "") + ">No</option></select></td>";
        html += "<td><input type='number' value='" + (p.sort_order || 0) + "' class='edit-field' data-field='sort_order' style='width:50px'></td>";
        html += "<td><button class='btn btn-success btn-sm save-btn'>Save</button> <button class='btn btn-danger btn-sm delete-btn'>Delete</button></td>";
        html += "</tr>";
      });
      html += "</tbody></table>";
      html += '<div style="margin-top:16px"><button class="btn btn-primary btn-sm" id="addPriceBtn">+ Add Price</button></div>';
      html += "</div>";
      container.innerHTML = html;

      container.querySelectorAll(".save-btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var row = btn.closest("tr");
          var id = row.getAttribute("data-id");
          var fields = {};
          row.querySelectorAll(".edit-field").forEach(function (f) {
            fields[f.getAttribute("data-field")] = f.value;
          });
          fields.id = parseInt(id);
          fields.buy_price = parseFloat(fields.buy_price) || 0;
          fields.sell_price = parseFloat(fields.sell_price) || 0;
          fields.sort_order = parseInt(fields.sort_order) || 0;
          fields.is_active = parseInt(fields.is_active) || 0;

          apiCall("manage-prices", "PUT", fields).then(function () {
            alert("Saved!");
            loadTab("prices");
          });
        });
      });

      container.querySelectorAll(".delete-btn").forEach(function (btn) {
        btn.addEventListener("click", function () {
          if (!confirm("Delete this price?")) return;
          var row = btn.closest("tr");
          var id = row.getAttribute("data-id");
          apiCall("manage-prices?id=" + id, "DELETE").then(function () {
            loadTab("prices");
          });
        });
      });

      document.getElementById("addPriceBtn").addEventListener("click", function () {
        var karat = prompt("Enter karat (e.g. 24K):");
        if (!karat) return;
        var nameAr = prompt("Enter Arabic name:");
        if (!nameAr) return;
        var nameEn = prompt("Enter English name:");
        if (!nameEn) return;

        apiCall("manage-prices", "POST", {
          karat: karat,
          name_ar: nameAr,
          name_en: nameEn,
          buy_price: 0,
          sell_price: 0,
          is_active: 1,
          sort_order: 10,
        }).then(function () {
          loadTab("prices");
        });
      });
    });
  }

  function loadAnnouncements(container) {
    apiCall("announcements").then(function (data) {
      var items = data.announcements || [];
      var html = '<div class="card"><h3>Announcements</h3>';
      items.forEach(function (a) {
        html += '<div class="card" style="margin-bottom:12px;background:#161b22">';
        html += '<div class="card-grid">';
        html += '<div class="form-group"><label>Title (AR)</label><input class="edit-field" data-field="title_ar" value="' + (a.title_ar || "") + '"></div>';
        html += '<div class="form-group"><label>Title (EN)</label><input class="edit-field" data-field="title_en" value="' + (a.title_en || "") + '"></div>';
        html += '<div class="form-group"><label>Content (AR)</label><textarea class="edit-field" data-field="content_ar">' + (a.content_ar || "") + "</textarea></div>";
        html += '<div class="form-group"><label>Content (EN)</label><textarea class="edit-field" data-field="content_en">' + (a.content_en || "") + "</textarea></div>";
        html += '<div class="form-group"><label>Active</label><select class="edit-field" data-field="is_active"><option value="1"' + (a.is_active ? " selected" : "") + '>Yes</option><option value="0"' + (!a.is_active ? " selected" : "") + ">No</option></select></div>";
        html += '<div class="form-group"><label>Priority</label><input type="number" class="edit-field" data-field="priority" value="' + (a.priority || 0) + '"></div>';
        html += "</div>";
        html += '<div class="card-actions">';
        html += '<button class="btn btn-success btn-sm save-announce" data-id="' + a.id + '">Save</button>';
        html += '<button class="btn btn-danger btn-sm delete-announce" data-id="' + a.id + '">Delete</button>';
        html += "</div></div>";
      });
      html += '<button class="btn btn-primary btn-sm" id="addAnnounceBtn">+ Add Announcement</button>';
      html += "</div>";
      container.innerHTML = html;

      container.querySelectorAll(".save-announce").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var card = btn.closest(".card");
          var id = btn.getAttribute("data-id");
          var fields = {};
          card.querySelectorAll(".edit-field").forEach(function (f) {
            fields[f.getAttribute("data-field")] = f.value;
          });
          fields.id = parseInt(id);
          fields.is_active = parseInt(fields.is_active) || 0;
          fields.priority = parseInt(fields.priority) || 0;

          apiCall("announcements", "PUT", fields).then(function () {
            alert("Saved!");
          });
        });
      });

      container.querySelectorAll(".delete-announce").forEach(function (btn) {
        btn.addEventListener("click", function () {
          if (!confirm("Delete?")) return;
          apiCall("announcements?id=" + btn.getAttribute("data-id"), "DELETE").then(function () {
            loadTab("announcements");
          });
        });
      });

      document.getElementById("addAnnounceBtn").addEventListener("click", function () {
        var titleAr = prompt("Title (AR):");
        if (!titleAr) return;
        var titleEn = prompt("Title (EN):");
        if (!titleEn) return;
        apiCall("announcements", "POST", {
          title_ar: titleAr,
          title_en: titleEn,
          content_ar: "",
          content_en: "",
          is_active: 1,
          priority: 0,
        }).then(function () {
          loadTab("announcements");
        });
      });
    });
  }

  function loadSections(container) {
    apiCall("sections").then(function (data) {
      var items = data.sections || [];
      var html = '<div class="card"><h3>Sections</h3>';
      items.forEach(function (s) {
        html += '<div class="card" style="margin-bottom:12px;background:#161b22">';
        html += '<div class="card-grid">';
        html += '<div class="form-group"><label>Key</label><input class="edit-field" data-field="key" value="' + (s.key || "") + '"></div>';
        html += '<div class="form-group"><label>Title (AR)</label><input class="edit-field" data-field="title_ar" value="' + (s.title_ar || "") + '"></div>';
        html += '<div class="form-group"><label>Title (EN)</label><input class="edit-field" data-field="title_en" value="' + (s.title_en || "") + '"></div>';
        html += '<div class="form-group"><label>Content (AR)</label><textarea class="edit-field" data-field="content_ar">' + (s.content_ar || "") + "</textarea></div>";
        html += '<div class="form-group"><label>Content (EN)</label><textarea class="edit-field" data-field="content_en">' + (s.content_en || "") + "</textarea></div>";
        html += '<div class="form-group"><label>Active</label><select class="edit-field" data-field="is_active"><option value="1"' + (s.is_active ? " selected" : "") + '>Yes</option><option value="0"' + (!s.is_active ? " selected" : "") + ">No</option></select></div>";
        html += '<div class="form-group"><label>Order</label><input type="number" class="edit-field" data-field="sort_order" value="' + (s.sort_order || 0) + '"></div>';
        html += "</div>";
        html += '<div class="card-actions">';
        html += '<button class="btn btn-success btn-sm save-section" data-id="' + s.id + '">Save</button>';
        html += '<button class="btn btn-danger btn-sm delete-section" data-id="' + s.id + '">Delete</button>';
        html += "</div></div>";
      });
      html += '<button class="btn btn-primary btn-sm" id="addSectionBtn">+ Add Section</button>';
      html += "</div>";
      container.innerHTML = html;

      container.querySelectorAll(".save-section").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var card = btn.closest(".card");
          var id = btn.getAttribute("data-id");
          var fields = {};
          card.querySelectorAll(".edit-field").forEach(function (f) {
            fields[f.getAttribute("data-field")] = f.value;
          });
          fields.id = parseInt(id);
          fields.is_active = parseInt(fields.is_active) || 0;
          fields.sort_order = parseInt(fields.sort_order) || 0;

          apiCall("sections", "PUT", fields).then(function () {
            alert("Saved!");
          });
        });
      });

      container.querySelectorAll(".delete-section").forEach(function (btn) {
        btn.addEventListener("click", function () {
          if (!confirm("Delete?")) return;
          apiCall("sections?id=" + btn.getAttribute("data-id"), "DELETE").then(function () {
            loadTab("sections");
          });
        });
      });

      document.getElementById("addSectionBtn").addEventListener("click", function () {
        var key = prompt("Section key:");
        if (!key) return;
        var titleAr = prompt("Title (AR):");
        if (!titleAr) return;
        var titleEn = prompt("Title (EN):");
        if (!titleEn) return;
        apiCall("sections", "POST", {
          key: key,
          title_ar: titleAr,
          title_en: titleEn,
          content_ar: "",
          content_en: "",
          is_active: 1,
          sort_order: 0,
        }).then(function () {
          loadTab("sections");
        });
      });
    });
  }

  function loadTranslations(container) {
    apiCall("translations").then(function (data) {
      var items = data.translations || [];
      var html = '<div class="card"><h3>Translations</h3>';
      html += '<table><thead><tr><th>Key</th><th>Arabic</th><th>English</th><th>Actions</th></tr></thead><tbody>';
      items.forEach(function (t) {
        html += '<tr>';
        html += "<td><code>" + t.key + "</code></td>";
        html += "<td><input value='" + (t.value_ar || "") + "' class='edit-field' data-field='value_ar' data-key='" + t.key + "' style='width:200px'></td>";
        html += "<td><input value='" + (t.value_en || "") + "' class='edit-field' data-field='value_en' data-key='" + t.key + "' style='width:200px'></td>";
        html += '<td><button class="btn btn-success btn-sm save-trans" data-key="' + t.key + '">Save</button></td>';
        html += "</tr>";
      });
      html += "</tbody></table>";
      html += "</div>";
      container.innerHTML = html;

      container.querySelectorAll(".save-trans").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var key = btn.getAttribute("data-key");
          var row = btn.closest("tr");
          var valueAr = row.querySelector("[data-field='value_ar']").value;
          var valueEn = row.querySelector("[data-field='value_en']").value;

          apiCall("translations", "PUT", { key: key, value_ar: valueAr, value_en: valueEn }).then(function () {
            alert("Saved!");
          });
        });
      });
    });
  }

  function loadBlocks(container) {
    apiCall("blocks").then(function (data) {
      var items = data.blocks || [];
      var html = '<div class="card"><h3>Homepage Blocks</h3>';
      items.forEach(function (b) {
        html += '<div class="card" style="margin-bottom:12px;background:#161b22">';
        html += '<div class="card-grid">';
        html += '<div class="form-group"><label>Key</label><input class="edit-field" data-field="key" value="' + (b.key || "") + '"></div>';
        html += '<div class="form-group"><label>Title (AR)</label><input class="edit-field" data-field="title_ar" value="' + (b.title_ar || "") + '"></div>';
        html += '<div class="form-group"><label>Title (EN)</label><input class="edit-field" data-field="title_en" value="' + (b.title_en || "") + '"></div>';
        html += '<div class="form-group"><label>Content (AR)</label><textarea class="edit-field" data-field="content_ar">' + (b.content_ar || "") + "</textarea></div>";
        html += '<div class="form-group"><label>Content (EN)</label><textarea class="edit-field" data-field="content_en">' + (b.content_en || "") + "</textarea></div>";
        html += '<div class="form-group"><label>Active</label><select class="edit-field" data-field="is_active"><option value="1"' + (b.is_active ? " selected" : "") + '>Yes</option><option value="0"' + (!b.is_active ? " selected" : "") + ">No</option></select></div>";
        html += '<div class="form-group"><label>Order</label><input type="number" class="edit-field" data-field="sort_order" value="' + (b.sort_order || 0) + '"></div>';
        html += "</div>";
        html += '<div class="card-actions">';
        html += '<button class="btn btn-success btn-sm save-block" data-id="' + b.id + '">Save</button>';
        html += '<button class="btn btn-danger btn-sm delete-block" data-id="' + b.id + '">Delete</button>';
        html += "</div></div>";
      });
      html += '<button class="btn btn-primary btn-sm" id="addBlockBtn">+ Add Block</button>';
      html += "</div>";
      container.innerHTML = html;

      container.querySelectorAll(".save-block").forEach(function (btn) {
        btn.addEventListener("click", function () {
          var card = btn.closest(".card");
          var id = btn.getAttribute("data-id");
          var fields = {};
          card.querySelectorAll(".edit-field").forEach(function (f) {
            fields[f.getAttribute("data-field")] = f.value;
          });
          fields.id = parseInt(id);
          fields.is_active = parseInt(fields.is_active) || 0;
          fields.sort_order = parseInt(fields.sort_order) || 0;

          apiCall("blocks", "PUT", fields).then(function () {
            alert("Saved!");
          });
        });
      });

      container.querySelectorAll(".delete-block").forEach(function (btn) {
        btn.addEventListener("click", function () {
          if (!confirm("Delete?")) return;
          apiCall("blocks?id=" + btn.getAttribute("data-id"), "DELETE").then(function () {
            loadTab("blocks");
          });
        });
      });

      document.getElementById("addBlockBtn").addEventListener("click", function () {
        var key = prompt("Block key:");
        if (!key) return;
        var titleAr = prompt("Title (AR):");
        if (!titleAr) return;
        var titleEn = prompt("Title (EN):");
        if (!titleEn) return;
        apiCall("blocks", "POST", {
          key: key,
          title_ar: titleAr,
          title_en: titleEn,
          content_ar: "",
          content_en: "",
          is_active: 1,
          sort_order: 0,
        }).then(function () {
          loadTab("blocks");
        });
      });
    });
  }

  function loadSettings(container) {
    apiCall("settings").then(function (data) {
      var settings = data.settings || {};
      var html = '<div class="card"><h3>Site Settings</h3>';
      html += '<div class="card-grid">';
      Object.keys(settings).forEach(function (key) {
        if (key === "gold_api_key") {
          html += '<div class="form-group"><label>' + key + '</label><input class="edit-setting" data-key="' + key + '" value="' + (settings[key] || "") + '" type="password"></div>';
        } else {
          html += '<div class="form-group"><label>' + key + '</label><input class="edit-setting" data-key="' + key + '" value="' + (settings[key] || "") + '"></div>';
        }
      });
      html += "</div>";
      html += '<div class="card-actions"><button class="btn btn-success" id="saveSettingsBtn">Save All Settings</button></div>';
      html += "</div>";

      html += '<div class="card"><h3>Change Password</h3>';
      html += '<div class="form-group"><label>Current Password</label><input type="password" id="currentPassword"></div>';
      html += '<div class="form-group"><label>New Password</label><input type="password" id="newPassword"></div>';
      html += '<div class="card-actions"><button class="btn btn-primary" id="changePassBtn">Change Password</button></div>';
      html += '<div id="passResult"></div>';
      html += "</div>";

      container.innerHTML = html;

      document.getElementById("saveSettingsBtn").addEventListener("click", function () {
        var settingsObj = {};
        container.querySelectorAll(".edit-setting").forEach(function (input) {
          settingsObj[input.getAttribute("data-key")] = input.value;
        });

        apiCall("settings", "POST", { settings: settingsObj }).then(function () {
          alert("Settings saved!");
        });
      });

      document.getElementById("changePassBtn").addEventListener("click", function () {
        var current = document.getElementById("currentPassword").value;
        var newPass = document.getElementById("newPassword").value;
        var resultEl = document.getElementById("passResult");

        apiCall("change-password", "POST", { currentPassword: current, newPassword: newPass })
          .then(function (data) {
            resultEl.innerHTML = '<div class="success">' + (data.message || data.error || "Done") + "</div>";
          })
          .catch(function (err) {
            resultEl.innerHTML = '<div class="error">' + err.message + "</div>";
          });
      });
    });
  }

  function init() {
    initLogin();
    initNav();
    if (token) {
      showDashboard();
    } else {
      showLogin();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
