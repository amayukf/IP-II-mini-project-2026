/**
 * SecureVote - Authentication Forms
 * ---------------------------------
 * Handles client-side validation and server response messages for authentication.
 */

(function (window, document) {
  "use strict";

  /**
   * Checks whether an email address matches a valid format.
   * @param {string} email - Email input string.
   * @returns {boolean} True if valid email format.
   */
  function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "").trim());
  }

  /**
   * Shows or clears an inline error message for a form field.
   * @param {string} fieldId - Input or select element ID.
   * @param {string} errorId - Error <small> element ID.
   * @param {string} message - Error text (empty string clears the error).
   */
  function setFieldError(fieldId, errorId, message) {
    const inputEl = document.getElementById(fieldId);
    const errorEl = document.getElementById(errorId);
    const wrapEl = inputEl ? inputEl.closest(".input-wrap, .select-wrap") : null;

    if (wrapEl) {
      wrapEl.classList.toggle("has-error", Boolean(message));
    }
    if (inputEl) {
      inputEl.setAttribute("aria-invalid", message ? "true" : "false");
    }
    if (errorEl) {
      errorEl.textContent = message;
      errorEl.classList.toggle("hidden", !message);
    }
  }

  /**
   * Attaches live input listeners so errors clear as soon as the user starts typing.
   * @param {Array<{fieldId: string, errorId: string}>} pairs - Field/error pairs.
   */
  function bindClearOnInput(pairs) {
    pairs.forEach(function (pair) {
      const el = document.getElementById(pair.fieldId);
      if (!el) return;
      const evt = el.tagName === "SELECT" ? "change" : "input";
      el.addEventListener(evt, function () {
        setFieldError(pair.fieldId, pair.errorId, "");
      });
    });
  }

  /**
   * Initializes login form validation and role-based redirection.
   */
  function initLoginForm() {
    const form = document.getElementById("login-form");
    if (!form) return;

    const loginStatus = new URLSearchParams(window.location.search).get("login");
    const loginMessages = {
      invalid: ["Invalid student ID/email or password.", "error"],
      pending: ["Your account is not active. Contact the administrator.", "error"],
      rejected: ["Your account is not active. Contact the administrator.", "error"],
      error: ["Sign in is temporarily unavailable. Please try again later.", "error"]
    };
    if (loginStatus && Object.prototype.hasOwnProperty.call(loginMessages, loginStatus)) {
      const message = loginMessages[loginStatus];
      window.SecureVoteUI.showToast(message[0], message[1]);
      window.history.replaceState(null, document.title, window.location.pathname);
    }

    bindClearOnInput([
      { fieldId: "login-identifier", errorId: "login-identifier-error" },
      { fieldId: "login-password", errorId: "login-password-error" }
    ]);

    form.addEventListener("submit", function (event) {
      const identifier = document.getElementById("login-identifier").value.trim();
      const password = document.getElementById("login-password").value;
      let isValid = true;

      if (!identifier) {
        setFieldError("login-identifier", "login-identifier-error", "Please enter your student ID or university email.");
        isValid = false;
      } else if (identifier.indexOf("@") !== -1 && !isValidEmail(identifier)) {
        setFieldError("login-identifier", "login-identifier-error", "Please enter a valid email address (e.g. name@ambou.edu.et).");
        isValid = false;
      }

      if (!password) {
        setFieldError("login-password", "login-password-error", "Please enter your password.");
        isValid = false;
      } else if (password.length < 8) {
        setFieldError("login-password", "login-password-error", "Password must be at least 8 characters.");
        isValid = false;
      }

      if (!isValid) event.preventDefault();
    });
  }

  /**
   * Enables show/hide password toggle buttons on login and register forms.
   */
  function initPasswordToggles() {
    document.querySelectorAll("[data-pw-toggle]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const targetId = btn.getAttribute("data-pw-toggle");
        const input = document.getElementById(targetId);
        if (!input) return;
        const isHidden = input.type === "password";
        input.type = isHidden ? "text" : "password";
        btn.setAttribute("aria-pressed", String(isHidden));
        btn.setAttribute("aria-label", isHidden ? "Hide password" : "Show password");
      });
    });
  }

  /**
   * Updates the live password strength meter on the registration page.
   */
  function initPasswordStrength() {
    const input = document.getElementById("reg-password");
    const bar = document.getElementById("reg-pw-strength-bar");
    const text = document.getElementById("reg-pw-strength-text");
    if (!input || !bar || !text) return;

    input.addEventListener("input", function () {
      const val = input.value;
      if (!val) {
        bar.style.width = "0%";
        text.textContent = "Minimum 8 characters";
        return;
      }
      let score = 0;
      if (val.length >= 8) score += 1;
      if (/[A-Z]/.test(val) && /[a-z]/.test(val)) score += 1;
      if (/[0-9]/.test(val)) score += 1;
      if (/[^A-Za-z0-9]/.test(val) || val.length >= 12) score += 1;

      const widths = ["25%", "50%", "75%", "100%"];
      const labels = ["Weak (need 8+ chars)", "Fair", "Good", "Strong"];
      const colors = ["var(--danger)", "var(--warning)", "var(--primary)", "var(--success)"];
      const idx = Math.max(0, Math.min(3, score - 1));
      bar.style.width = widths[idx];
      bar.style.backgroundColor = colors[idx];
      text.textContent = labels[idx];
    });
  }

  /**
   * Initializes registration form validation before submitting to the PHP handler.
   */
  function initRegisterForm() {
    const form = document.getElementById("register-form");
    if (!form) return;

    const registrationStatus = new URLSearchParams(window.location.search).get("registration");
    const registrationMessages = {
      success: ["Account created. You can now sign in.", "success"],
      duplicate: ["That student ID or email is already registered.", "error"],
      invalid: ["Check the registration details and try again.", "error"],
      error: ["Registration could not be saved. Please try again later.", "error"]
    };
    if (registrationStatus && Object.prototype.hasOwnProperty.call(registrationMessages, registrationStatus)) {
      const message = registrationMessages[registrationStatus];
      window.SecureVoteUI.showToast(message[0], message[1]);
      window.history.replaceState(null, document.title, window.location.pathname);
    }

    bindClearOnInput([
      { fieldId: "reg-fullname", errorId: "reg-fullname-error" },
      { fieldId: "reg-student-id", errorId: "reg-student-id-error" },
      { fieldId: "reg-department", errorId: "reg-department-error" },
      { fieldId: "reg-email", errorId: "reg-email-error" },
      { fieldId: "reg-password", errorId: "reg-password-error" }
    ]);

    form.addEventListener("submit", function (event) {
      const fullName = document.getElementById("reg-fullname").value.trim();
      const studentId = document.getElementById("reg-student-id").value.trim();
      const department = document.getElementById("reg-department").value;
      const email = document.getElementById("reg-email").value.trim();
      const password = document.getElementById("reg-password").value;

      let isValid = true;

      if (!fullName) {
        setFieldError("reg-fullname", "reg-fullname-error", "Full name is required.");
        isValid = false;
      }

      if (!studentId) {
        setFieldError("reg-student-id", "reg-student-id-error", "Student ID is required.");
        isValid = false;
      }

      if (!department) {
        setFieldError("reg-department", "reg-department-error", "Please select your department.");
        isValid = false;
      }

      if (!email) {
        setFieldError("reg-email", "reg-email-error", "University email is required.");
        isValid = false;
      } else if (!isValidEmail(email)) {
        setFieldError("reg-email", "reg-email-error", "Enter a valid email address (e.g. name@ambou.edu.et).");
        isValid = false;
      }

      if (!password) {
        setFieldError("reg-password", "reg-password-error", "Please choose a password.");
        isValid = false;
      } else if (password.length < 8) {
        setFieldError("reg-password", "reg-password-error", "Password must be at least 8 characters long.");
        isValid = false;
      }

      if (!isValid) event.preventDefault();
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    initPasswordToggles();
    initPasswordStrength();
    initLoginForm();
    initRegisterForm();
  });
})(window, document);
