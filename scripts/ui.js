/**
 * SecureVote - Shared UI Utilities (Phase 1)
 * ------------------------------------------
 * Handles dark mode, toast notifications, accessible modals,
 * mobile sidebar drawer, live countdowns, and loading skeletons.
 */

(function (window, document) {
  "use strict";

  const phpDirectory = new URL("../php/", document.currentScript.src);
  let lastModalTrigger = null;
  let activeModalEl = null;
  let resolveSessionReady = null;
  const sessionReadyPromise = new Promise(function (resolve) {
    resolveSessionReady = resolve;
  });

  /**
   * Resolves once the portal PHP session check has completed and populated SecureVoteData.
   * @returns {Promise<object|null>} Session user object or null on public pages.
   */
  function whenSessionReady() {
    return sessionReadyPromise;
  }

  /**
   * Escapes special HTML characters so dynamic text cannot break markup or run scripts.
   * @param {string} value - Any string to display safely in HTML.
   * @returns {string} Escaped string.
   */
  function escapeHtml(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /**
   * Returns the CSS badge HTML for an election or application status.
   * @param {string} status - Status string such as "Open", "Closed", "Pending", or "Approved".
   * @returns {string} HTML string for the badge.
   */
  function statusBadgeHtml(status) {
    const clean = String(status || "Open");
    const lower = clean.toLowerCase();
    if (lower === "open") {
      return '<span class="badge badge-live"><span class="live-dot" aria-hidden="true"></span>OPEN</span>';
    }
    if (lower === "upcoming") {
      return '<span class="badge badge-upcoming">UPCOMING</span>';
    }
    if (lower === "closed") {
      return '<span class="badge badge-closed">CLOSED</span>';
    }
    if (lower === "approved" || lower === "published") {
      return '<span class="badge badge-approved">' + escapeHtml(clean.toUpperCase()) + "</span>";
    }
    if (lower === "rejected") {
      return '<span class="badge badge-rejected">REJECTED</span>';
    }
    return '<span class="badge badge-pending">' + escapeHtml(clean.toUpperCase()) + "</span>";
  }

  /**
   * Reads a browser cookie by name.
   * @param {string} name - Cookie name.
   * @returns {string} Cookie value or empty string.
   */
  function getCookie(name) {
    const prefix = name + "=";
    const parts = document.cookie ? document.cookie.split(";") : [];
    for (let i = 0; i < parts.length; i += 1) {
      const item = parts[i].trim();
      if (item.indexOf(prefix) === 0) {
        return decodeURIComponent(item.slice(prefix.length));
      }
    }
    return "";
  }

  /**
   * Saves a theme preference cookie without using localStorage.
   * @param {string} name - Cookie name.
   * @param {string} value - Cookie value.
   */
  function setCookie(name, value) {
    document.cookie = name + "=" + encodeURIComponent(value) + "; path=/; max-age=31536000; SameSite=Lax";
  }

  /**
   * Reads the saved theme ("light" or "dark") from cookies and applies it to <html>.
   */
  function applySavedTheme() {
    const saved = getCookie("securevote_theme") === "dark" ? "dark" : "light";
    document.documentElement.setAttribute("data-theme", saved);
    updateThemeButtons(saved);
  }

  /**
   * Updates all theme toggle buttons so their aria-pressed state and icon match the active theme.
   * @param {string} theme - "light" or "dark".
   */
  function updateThemeButtons(theme) {
    const isDark = theme === "dark";
    const buttons = document.querySelectorAll("[data-theme-toggle]");
    buttons.forEach(function (btn) {
      btn.setAttribute("aria-pressed", String(isDark));
      btn.setAttribute("title", isDark ? "Switch to light mode" : "Switch to dark mode");
      btn.setAttribute("aria-label", isDark ? "Switch to light mode" : "Switch to dark mode");
      const label = btn.querySelector("[data-theme-label]");
      if (label) {
        label.textContent = isDark ? "Light mode" : "Dark mode";
      }
    });
  }

  /**
   * Toggles between light and dark mode, saves the preference cookie, and notifies the user.
   */
  function toggleTheme() {
    const current = document.documentElement.getAttribute("data-theme") || "light";
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    setCookie("securevote_theme", next);
    updateThemeButtons(next);
    showToast(next === "dark" ? "Dark mode enabled" : "Light mode enabled", "default");
  }

  /**
   * Displays a temporary toast message in the bottom-right corner of the screen.
   * @param {string} message - Message to show.
   * @param {string} variant - "default", "success", or "error".
   */
  function showToast(message, variant) {
    let container = document.getElementById("toast-container");
    if (!container) {
      container = document.createElement("div");
      container.id = "toast-container";
      container.className = "toast-container";
      container.setAttribute("aria-live", "polite");
      document.body.appendChild(container);
    }

    const toast = document.createElement("div");
    toast.className = "toast" + (variant === "success" ? " toast-success" : variant === "error" ? " toast-error" : "");
    toast.setAttribute("role", "status");

    const iconSvg = variant === "error"
      ? '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/></svg>'
      : '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>';

    toast.innerHTML = iconSvg + "<span>" + escapeHtml(message) + "</span>";
    container.appendChild(toast);

    window.setTimeout(function () {
      toast.remove();
    }, 2800);
  }

  /**
   * Finds all focusable elements inside a container (used for modal keyboard focus trapping).
   * @param {HTMLElement} container - Container element.
   * @returns {HTMLElement[]} List of focusable child elements.
   */
  function getFocusableElements(container) {
    return Array.prototype.slice.call(
      container.querySelectorAll(
        'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
      )
    );
  }

  /**
   * Opens an accessible modal dialog by ID and traps keyboard focus inside it.
   * @param {string} modalId - The ID of the .modal-backdrop element.
   * @param {HTMLElement} [triggerEl] - Element to return focus to when the modal closes.
   */
  function openModal(modalId, triggerEl) {
    const backdrop = document.getElementById(modalId);
    if (!backdrop) return;

    lastModalTrigger = triggerEl || document.activeElement;
    activeModalEl = backdrop;
    backdrop.hidden = false;
    document.body.style.overflow = "hidden";

    const focusables = getFocusableElements(backdrop);
    if (focusables.length > 0) {
      focusables[0].focus();
    }
  }

  /**
   * Closes the currently open modal (or a specific modal by ID) and restores keyboard focus.
   * @param {string} [modalId] - Optional ID of the modal backdrop to close.
   */
  function closeModal(modalId) {
    const backdrop = modalId ? document.getElementById(modalId) : activeModalEl;
    if (!backdrop) return;

    backdrop.hidden = true;
    document.body.style.overflow = "";
    activeModalEl = null;

    if (lastModalTrigger && typeof lastModalTrigger.focus === "function") {
      lastModalTrigger.focus();
    }
    lastModalTrigger = null;
  }

  /**
   * Sets up global keyboard handling (Escape to close, Tab trapping) and backdrop clicks for modals.
   */
  function initModals() {
    document.querySelectorAll(".modal-backdrop").forEach(function (backdrop) {
      backdrop.addEventListener("mousedown", function (event) {
        if (event.target === backdrop) {
          closeModal(backdrop.id);
        }
      });
    });

    document.querySelectorAll("[data-close-modal]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const backdrop = btn.closest(".modal-backdrop");
        if (backdrop) closeModal(backdrop.id);
      });
    });

    document.addEventListener("keydown", function (event) {
      if (!activeModalEl || activeModalEl.hidden) return;

      if (event.key === "Escape") {
        event.preventDefault();
        closeModal(activeModalEl.id);
        return;
      }

      if (event.key === "Tab") {
        const focusables = getFocusableElements(activeModalEl);
        if (focusables.length === 0) return;

        const first = focusables[0];
        const last = focusables[focusables.length - 1];

        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    });
  }

  /**
   * Starts a live countdown timer inside the given element until targetIso.
   * @param {HTMLElement} containerEl - Element containing [data-unit="days|hours|minutes|seconds"].
   * @param {string} targetIso - Future ISO timestamp string.
   * @returns {number|null} Interval ID so callers can clear it if needed.
   */
  function startCountdown(containerEl, targetIso) {
    if (!containerEl) return null;

    function update() {
      const targetMs = new Date(targetIso).getTime();
      const diffSec = Math.max(0, Math.floor((targetMs - Date.now()) / 1000));

      const days = Math.floor(diffSec / 86400);
      const hours = Math.floor((diffSec % 86400) / 3600);
      const minutes = Math.floor((diffSec % 3600) / 60);
      const seconds = diffSec % 60;

      const setUnit = function (unit, val) {
        const el = containerEl.querySelector('[data-unit="' + unit + '"]');
        if (el) el.textContent = String(val).padStart(2, "0");
      };

      setUnit("days", days);
      setUnit("hours", hours);
      setUnit("minutes", minutes);
      setUnit("seconds", seconds);
    }

    update();
    return window.setInterval(update, 1000);
  }

  /**
   * Briefly displays a loading skeleton placeholder inside a container, then runs renderFn.
   * @param {HTMLElement} containerEl - Target container element.
   * @param {Function} renderFn - Callback that replaces the skeleton with real content.
   * @param {number} [delayMs=180] - Skeleton display time in milliseconds.
   */
  function withSkeleton(containerEl, renderFn, delayMs) {
    if (!containerEl) {
      renderFn();
      return;
    }

    const wait = typeof delayMs === "number" ? delayMs : 180;
    containerEl.innerHTML =
      '<div class="card skeleton-card" aria-busy="true" aria-label="Loading content">' +
      '<div class="skeleton skeleton-line short"></div>' +
      '<div class="skeleton skeleton-line medium"></div>' +
      '<div class="skeleton skeleton-line"></div>' +
      "</div>";

    window.setTimeout(function () {
      renderFn();
    }, wait);
  }

  /**
   * Initializes the shared sidebar, topbar, active nav link, mobile drawer,
   * user badge and theme toggle buttons.
   */
  function initShell() {
    applySavedTheme();
    initModals();

    // Wire all dark-mode toggle buttons across public, auth, voter, and admin pages
    document.querySelectorAll("[data-theme-toggle]").forEach(function (btn) {
      btn.addEventListener("click", toggleTheme);
    });

    // Highlight active link based on body[data-page]
    const currentPage = document.body.getAttribute("data-page");
    if (currentPage) {
      document.querySelectorAll(".side-nav a[data-nav]").forEach(function (link) {
        if (link.getAttribute("data-nav") === currentPage) {
          link.classList.add("active");
          link.setAttribute("aria-current", "page");
        }
      });
    }

    const portal = document.body.getAttribute("data-portal");
    if (portal === "admin" || portal === "voter") {
      fetch(new URL("current_user.php", phpDirectory), { credentials: "same-origin" })
        .then(function (response) {
          if (response.status === 401) {
            window.location.replace("../auth/login.html");
            return null;
          }
          if (!response.ok) throw new Error("Session validation failed.");
          return response.json();
        })
        .then(function (user) {
          if (!user) return;
          if (user.role !== portal) {
            const destination = user.role === "admin"
              ? "../admin/dashboard.html"
              : "../voter/dashboard.html";
            window.location.replace(destination);
            return;
          }
          if (window.SecureVoteData) window.SecureVoteData.setCurrentUser(user);

          const displaySub = user.role === "admin" ? "Election administrator" : (user.studentId || user.email);
          const initials = String(user.name || "")
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map(function (part) { return part.charAt(0); })
            .join("")
            .toUpperCase();

          document.querySelectorAll("[data-user-name]").forEach(function (el) {
            el.textContent = user.name;
          });
          document.querySelectorAll("[data-user-sub]").forEach(function (el) {
            el.textContent = displaySub;
          });
          document.querySelectorAll("[data-user-initials]").forEach(function (el) {
            el.textContent = initials;
          });
          const greeting = document.getElementById("voter-greeting");
          if (greeting) greeting.textContent = "Welcome, " + String(user.name || "Student").split(" ")[0];
          const voterStatus = document.getElementById("voter-verification-pill");
          if (voterStatus) voterStatus.textContent = "ACCOUNT ACTIVE";
          if (resolveSessionReady) resolveSessionReady(user);
        })
        .catch(function () {
          showToast("Could not verify your sign-in. Check the server and try again.", "error");
        });
    } else if (resolveSessionReady) {
      resolveSessionReady(null);
    }

    // Mobile sidebar drawer controls
    const sidebar = document.getElementById("app-sidebar");
    const overlay = document.getElementById("sidebar-overlay");
    const openBtn = document.getElementById("sidebar-open-btn");
    const closeBtn = document.getElementById("sidebar-close-btn");

    function setDrawer(open) {
      if (!sidebar || !overlay) return;
      sidebar.classList.toggle("mobile-open", open);
      overlay.classList.toggle("active", open);
      if (open && closeBtn) closeBtn.focus();
      if (!open && openBtn) openBtn.focus();
    }

    if (openBtn) openBtn.addEventListener("click", function () { setDrawer(true); });
    if (closeBtn) closeBtn.addEventListener("click", function () { setDrawer(false); });
    if (overlay) overlay.addEventListener("click", function () { setDrawer(false); });

    // Logout button handler
    document.querySelectorAll("[data-logout-btn]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const basePath = document.body.getAttribute("data-base") || "../";
        fetch(new URL("logout.php", phpDirectory), {
          method: "POST",
          credentials: "same-origin"
        })
          .then(function (response) {
            if (!response.ok) throw new Error("Sign out failed.");
            if (window.SecureVoteData) window.SecureVoteData.logoutUser();
            window.location.href = basePath + "index.html";
          })
          .catch(function () {
            showToast("Could not sign out. Please try again.", "error");
          });
      });
    });

    // Topbar notification icon shortcut
    const notifyBtn = document.getElementById("topbar-notify-btn");
    if (notifyBtn) {
      notifyBtn.addEventListener("click", function () {
        if (!window.SecureVoteData) return;
        const anns = window.SecureVoteData.getState().announcements;
        const latest = anns && anns.length > 0 ? anns[0].title : "No new announcements";
        showToast("Latest update: " + latest, "default");
      });
    }
  }

  /**
   * Resolves stored asset paths (e.g. "assets/img/uploads/...") relative to the current HTML page.
   * @param {string} src - Data URL or stored relative asset path.
   * @returns {string} Resolved URL suitable for <img src>.
   */
  function resolveMediaUrl(src) {
    const clean = String(src || "").trim();
    if (!clean) return "";
    if (clean.indexOf("data:") === 0 || clean.indexOf("http://") === 0 || clean.indexOf("https://") === 0 || clean.indexOf("/") === 0 || clean.indexOf("../") === 0) {
      return clean;
    }
    const base = document.body.getAttribute("data-base") || "../";
    return base + "../" + clean;
  }

  /**
   * Returns safe HTML for a candidate or applicant avatar: either their uploaded
   * photograph or their uppercase initials fallback.
   * @param {object} person - Candidate or applicant object with { name, initials, photo }.
   * @param {boolean} [wrapInitials=false] - Wrap initials in a <span> tag (used in .candidate-photo).
   * @returns {string} HTML string for the avatar content.
   */
  function renderAvatarContent(person, wrapInitials) {
    const name = (person && person.name) ? person.name : "Candidate";
    const initials = (person && person.initials) ? person.initials : "SV";
    if (person && person.photo) {
      return '<img src="' + escapeHtml(resolveMediaUrl(person.photo)) + '" alt="Photograph of ' + escapeHtml(name) + '">';
    }
    return wrapInitials ? "<span>" + escapeHtml(initials) + "</span>" : escapeHtml(initials);
  }

  /**
   * Reads an uploaded image file and resizes it onto an off-screen canvas so it
   * stays lightweight for upload to the PHP backend.
   * @param {File} file - Selected image File object from <input type="file">.
   * @param {number} [maxDim=320] - Maximum width or height in pixels.
   * @returns {Promise<string>} Resolves with a compressed JPEG Data URL.
   */
  function readAndResizeImage(file, maxDim) {
    const limit = maxDim || 320;
    return new Promise(function (resolve, reject) {
      if (!file || !file.type || file.type.indexOf("image/") !== 0) {
        reject(new Error("Please select a valid image file (PNG or JPG)."));
        return;
      }

      const reader = new FileReader();
      reader.onerror = function () {
        reject(new Error("Could not read the selected image."));
      };
      reader.onload = function (loadEvt) {
        const img = new Image();
        img.onerror = function () {
          reject(new Error("Invalid image file."));
        };
        img.onload = function () {
          let width = img.width;
          let height = img.height;
          if (width > height && width > limit) {
            height = Math.round((height * limit) / width);
            width = limit;
          } else if (height >= width && height > limit) {
            width = Math.round((width * limit) / height);
            height = limit;
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL("image/jpeg", 0.82));
        };
        img.src = loadEvt.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  /**
   * Connects a file input, preview container, and optional remove button to manage
   * candidate or applicant photograph uploads cleanly.
   * @param {object} config - Element IDs and callbacks.
   */
  function bindPhotoUploadWidget(config) {
    const fileInput = document.getElementById(config.inputId);
    const previewEl = document.getElementById(config.previewId);
    const clearBtn = document.getElementById(config.clearBtnId);
    if (!fileInput || !previewEl) return;

    function updatePreview(photoDataUrl, fallbackInitials) {
      if (photoDataUrl) {
        previewEl.innerHTML = '<img src="' + escapeHtml(resolveMediaUrl(photoDataUrl)) + '" alt="Uploaded candidate photograph preview">';
        if (clearBtn) clearBtn.classList.remove("hidden");
      } else {
        previewEl.textContent = fallbackInitials || "SV";
        if (clearBtn) clearBtn.classList.add("hidden");
      }
    }

    fileInput.addEventListener("change", function () {
      const file = fileInput.files && fileInput.files[0];
      if (!file) return;
      readAndResizeImage(file, 320)
        .then(function (dataUrl) {
          config.onChange(dataUrl);
          updatePreview(dataUrl, config.getInitials ? config.getInitials() : "SV");
          showToast("Photograph ready", "success");
        })
        .catch(function (err) {
          fileInput.value = "";
          showToast(err.message || "Could not process image", "error");
        });
    });

    if (clearBtn) {
      clearBtn.addEventListener("click", function () {
        fileInput.value = "";
        config.onChange("");
        updatePreview("", config.getInitials ? config.getInitials() : "SV");
      });
    }

    return { updatePreview: updatePreview };
  }

  let applyPhotoDataUrl = "";
  let applyPhotoWidget = null;
  let applySuccessCallback = null;

  /**
   * Ensures the shared Student Candidate Application modal exists in the DOM and
   * opens it pre-filled for the chosen posted position.
   * @param {string} [preselectedPosId] - Position ID to pre-select.
   * @param {HTMLElement} [triggerEl] - Button that opened the modal.
   * @param {Function} [onSuccess] - Callback run after successful submission.
   */
  function openCandidateApplyModal(preselectedPosId, triggerEl, onSuccess) {
    if (!window.SecureVoteData) return;

    const openPositions = window.SecureVoteData.getOpenApplicationPositions();
    if (openPositions.length === 0) {
      showToast("No positions are currently open for candidate applications.", "default");
      return;
    }

    applySuccessCallback = typeof onSuccess === "function" ? onSuccess : null;
    applyPhotoDataUrl = "";

    let backdrop = document.getElementById("student-apply-modal");
    if (!backdrop) {
      backdrop = document.createElement("div");
      backdrop.className = "modal-backdrop";
      backdrop.id = "student-apply-modal";
      backdrop.hidden = true;
      backdrop.innerHTML =
        '<div class="modal" role="dialog" aria-modal="true" aria-labelledby="apply-modal-title">' +
        '<div class="modal-head">' +
        '<div><h2 id="apply-modal-title">Apply as a candidate</h2><p id="apply-modal-req">Submit your nomination and photograph for officer review.</p></div>' +
        '<button type="button" class="modal-close" data-close-modal aria-label="Close modal">' +
        '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg>' +
        "</button></div>" +
        '<form id="student-apply-form" name="candidateApplicationForm" action="#" method="POST" enctype="multipart/form-data">' +
        '<div class="modal-body">' +
        '<div class="field"><label for="apply-position-input">Posted position</label><div class="select-wrap"><select id="apply-position-input" name="positionId" required></select>' +
        '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></div></div>' +
        '<div class="field"><label for="apply-photo-input">Candidate photograph</label>' +
        '<div class="photo-upload-row"><div class="photo-preview-box" id="apply-photo-preview">SV</div>' +
        '<div class="photo-upload-controls"><input id="apply-photo-input" name="photo" type="file" accept="image/*" class="input" style="padding:8px 12px; min-height:auto;">' +
        '<div class="row-actions" style="justify-content:flex-start;"><small>JPG or PNG portrait shown to voters on the ballot.</small>' +
        '<button type="button" class="btn btn-ghost btn-sm hidden" id="apply-photo-clear">Remove photo</button></div></div></div></div>' +
        '<div class="form-grid">' +
        '<div class="field"><label for="apply-name-input">Full name</label><div class="input-wrap"><input id="apply-name-input" name="name" type="text" readonly required></div></div>' +
        '<div class="field"><label for="apply-id-input">Student ID</label><div class="input-wrap"><input id="apply-id-input" name="studentId" type="text" readonly required></div></div>' +
        "</div>" +
        '<div class="form-grid">' +
        '<div class="field"><label for="apply-dept-input">Department</label><div class="input-wrap"><input id="apply-dept-input" name="department" type="text" readonly></div></div>' +
        '<div class="field"><label for="apply-year-input">Academic year</label><div class="select-wrap"><select id="apply-year-input" name="year">' +
        '<option value="2nd year">2nd year</option><option value="3rd year">3rd year</option><option value="4th year" selected>4th year</option><option value="5th year">5th year</option>' +
        '</select><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></div></div>' +
        "</div>" +
        '<div class="field"><label for="apply-gpa-input">Current GPA</label><div class="input-wrap"><input id="apply-gpa-input" name="gpa" type="text" placeholder="e.g. 3.65" required></div></div>' +
        '<div class="field"><label for="apply-manifesto-input">Campaign manifesto</label><textarea id="apply-manifesto-input" name="manifesto" class="input" placeholder="Share your goals and why students should vote for you..." required></textarea></div>' +
        '<div class="field"><label for="apply-priorities-input">Key priorities</label><div class="input-wrap"><input id="apply-priorities-input" name="priorities" type="text" placeholder="e.g. Extended library hours, club grants"></div></div>' +
        "</div>" +
        '<div class="modal-actions"><button type="button" class="btn btn-secondary" data-close-modal>Cancel</button><button type="submit" class="btn btn-primary">Submit application</button></div>' +
        "</form></div>";

      document.body.appendChild(backdrop);

      backdrop.addEventListener("mousedown", function (event) {
        if (event.target === backdrop) closeModal("student-apply-modal");
      });
      backdrop.querySelectorAll("[data-close-modal]").forEach(function (btn) {
        btn.addEventListener("click", function () { closeModal("student-apply-modal"); });
      });

      applyPhotoWidget = bindPhotoUploadWidget({
        inputId: "apply-photo-input",
        previewId: "apply-photo-preview",
        clearBtnId: "apply-photo-clear",
        onChange: function (url) { applyPhotoDataUrl = url; },
        getInitials: function () {
          return window.SecureVoteData.makeInitials(document.getElementById("apply-name-input").value);
        }
      });

      document.getElementById("apply-position-input").addEventListener("change", function (e) {
        const list = window.SecureVoteData.getOpenApplicationPositions();
        const found = list.find(function (item) { return item.position.id === e.target.value; });
        const reqEl = document.getElementById("apply-modal-req");
        if (reqEl && found) {
          reqEl.textContent = found.position.applicationRequirements || "Submit your nomination and photograph for officer review.";
        }
      });

      document.getElementById("student-apply-form").addEventListener("submit", async function (event) {
        event.preventDefault();
        const name = document.getElementById("apply-name-input").value.trim();
        const studentId = document.getElementById("apply-id-input").value.trim();
        const positionId = document.getElementById("apply-position-input").value;
        const department = document.getElementById("apply-dept-input").value;
        const year = document.getElementById("apply-year-input").value;
        const gpa = document.getElementById("apply-gpa-input").value.trim();
        const manifesto = document.getElementById("apply-manifesto-input").value.trim();
        const priorities = document.getElementById("apply-priorities-input").value.trim();

        if (!name || !studentId || !manifesto) {
          showToast("Please fill in your name, student ID, and manifesto.", "error");
          return;
        }

        const submitButton = event.currentTarget.querySelector('button[type="submit"]');
        if (submitButton) submitButton.disabled = true;
        try {
          const result = await window.SecureVoteData.submitCandidateApplication({
            positionId: positionId,
            year: year,
            gpa: gpa,
            manifesto: manifesto,
            priorities: priorities,
            photo: applyPhotoDataUrl
          });
          closeModal("student-apply-modal");
          showToast("Candidate application submitted for officer review!", "success");
          if (applySuccessCallback) applySuccessCallback(result.application);
        } catch (error) {
          showToast(error.message || "Unable to submit application.", "error");
        } finally {
          if (submitButton) submitButton.disabled = false;
        }
      });
    }

    const posSelect = document.getElementById("apply-position-input");
    posSelect.innerHTML = openPositions.map(function (item) {
      return '<option value="' + escapeHtml(item.position.id) + '">' + escapeHtml(item.position.title + " (" + item.election.title + ")") + "</option>";
    }).join("");

    if (preselectedPosId && openPositions.some(function (i) { return i.position.id === preselectedPosId; })) {
      posSelect.value = preselectedPosId;
    }

    const selectedItem = openPositions.find(function (i) { return i.position.id === posSelect.value; }) || openPositions[0];
    document.getElementById("apply-modal-req").textContent =
      (selectedItem && selectedItem.position.applicationRequirements) || "Submit your nomination and photograph for officer review.";

    const user = window.SecureVoteData.getCurrentUser();
    document.getElementById("apply-name-input").value = user.name || "";
    document.getElementById("apply-id-input").value = user.studentId || "";
    document.getElementById("apply-dept-input").value = user.department || "";
    document.getElementById("apply-gpa-input").value = "";
    document.getElementById("apply-manifesto-input").value = "";
    document.getElementById("apply-priorities-input").value = "";
    document.getElementById("apply-photo-input").value = "";

    if (applyPhotoWidget) {
      applyPhotoWidget.updatePreview("", user.initials || "SV");
    }

    openModal("student-apply-modal", triggerEl);
  }

  document.addEventListener("DOMContentLoaded", initShell);

  window.SecureVoteUI = {
    escapeHtml: escapeHtml,
    statusBadgeHtml: statusBadgeHtml,
    renderAvatarContent: renderAvatarContent,
    readAndResizeImage: readAndResizeImage,
    bindPhotoUploadWidget: bindPhotoUploadWidget,
    openCandidateApplyModal: openCandidateApplyModal,
    showToast: showToast,
    openModal: openModal,
    closeModal: closeModal,
    startCountdown: startCountdown,
    withSkeleton: withSkeleton,
    toggleTheme: toggleTheme,
    whenSessionReady: whenSessionReady
  };
})(window, document);
