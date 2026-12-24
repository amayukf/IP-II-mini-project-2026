/**
 * SecureVote - Ballot Voting & Review Logic
 * ----------------------------------------------------
 * Renders ballot positions and candidates for the active or requested election,
 * tracks selections, requires final confirmation pledge, and prevents double voting
 */

(function (window, document) {
  "use strict";

  let activeElectionId = "";
  let currentSelections = {};

  /**
   * Resolves which election is currently loaded based on ?election=... or default Open election.
   * @returns {object|null} Election object.
   */
  function getTargetElection() {
    const state = window.SecureVoteData.getState();
    const params = new URLSearchParams(window.location.search);
    const paramId = params.get("election");
    if (paramId) {
      const found = state.elections.find(function (e) { return e.id === paramId; });
      if (found) return found;
    }
    return state.elections.find(function (e) { return e.status === "Open"; }) || state.elections[0] || null;
  }

  /**
   * Renders all positions and candidate radio options into the ballot form.
   */
  function renderBallot() {
    const sectionsEl = document.getElementById("ballot-sections");
    const checklistEl = document.getElementById("ballot-checklist");
    const lockedBanner = document.getElementById("already-voted-banner");
    const reviewBtn = document.getElementById("open-review-btn");
    const eyebrowEl = document.getElementById("ballot-election-eyebrow");
    const backLinkEl = document.getElementById("ballot-back-link");
    if (!sectionsEl || !checklistEl) return;

    const state = window.SecureVoteData.getState();
    const election = getTargetElection();
    if (!election) {
      activeElectionId = "";
      if (eyebrowEl) eyebrowEl.textContent = "NO ELECTIONS AVAILABLE";
      if (lockedBanner) lockedBanner.classList.add("hidden");
      sectionsEl.innerHTML =
        '<div class="card empty-state"><h3>No elections are available</h3><p>Check back later when an election is published.</p></div>';
      checklistEl.innerHTML = "";
      const countEl = document.getElementById("ballot-progress-count");
      const barEl = document.getElementById("ballot-progress-bar");
      if (countEl) countEl.textContent = "0 of 0";
      if (barEl) barEl.style.width = "0%";
      if (reviewBtn) {
        reviewBtn.disabled = true;
        reviewBtn.textContent = "No election available";
      }
      return;
    }

    activeElectionId = election.id;
    if (eyebrowEl) eyebrowEl.textContent = election.title.toUpperCase();
    if (backLinkEl) backLinkEl.href = "election.html?id=" + encodeURIComponent(election.id);

    const positions = state.positions
      .filter(function (p) { return p.electionId === election.id; })
      .sort(function (a, b) { return a.order - b.order; });

    const alreadyVotedMap = window.SecureVoteData.getVotedPositions(election.id);
    const eligibility = window.SecureVoteData.canVoterVoteInElection(election);
    const isElectionClosed = election.status !== "Open";
    const isGateBlocked = !eligibility.allowed;
    const isBallotBlocked = isElectionClosed || isGateBlocked;
    const allLocked = positions.length > 0 && positions.every(function (p) {
      return Boolean(alreadyVotedMap[p.id]);
    });

    if (lockedBanner) {
      lockedBanner.classList.toggle("hidden", !allLocked && !isBallotBlocked);
      const bannerEyebrow = lockedBanner.querySelector(".eyebrow");
      const bannerBtn = lockedBanner.querySelector("a.btn");
      if (isGateBlocked && !allLocked) {
        if (bannerEyebrow) {
          bannerEyebrow.textContent = eligibility.code === "department" ? "DEPARTMENT RESTRICTED" : "VOTING UNAVAILABLE";
        }
        lockedBanner.querySelector("h3").textContent =
          eligibility.code === "department" ? "You are not eligible for this faculty ballot" : "Voting is currently unavailable";
        lockedBanner.querySelector("p").textContent = eligibility.reason;
        if (bannerBtn) {
          bannerBtn.textContent = "Back to dashboard";
          bannerBtn.href = "dashboard.html";
        }
      } else if (isElectionClosed && !allLocked) {
        if (bannerEyebrow) bannerEyebrow.textContent = "POLLS " + election.status.toUpperCase();
        lockedBanner.querySelector("h3").textContent = "Voting is currently " + election.status.toLowerCase();
        lockedBanner.querySelector("p").textContent = "Ballots can only be submitted while an election is open.";
        if (bannerBtn) {
          bannerBtn.textContent = "View elections";
          bannerBtn.href = "election.html";
        }
      }
    }

    if ((allLocked || isBallotBlocked) && reviewBtn) {
      reviewBtn.disabled = true;
      reviewBtn.textContent = allLocked ? "Ballot already submitted" : "Voting unavailable";
    }

    const esc = window.SecureVoteUI.escapeHtml;

    if (positions.length === 0) {
      sectionsEl.innerHTML =
        '<div class="card empty-state">' +
        "<h3>No ballot positions configured</h3>" +
        "<p>This election does not have positions or candidates yet.</p>" +
        "</div>";
      updateProgressUI(positions, alreadyVotedMap, isBallotBlocked);
      return;
    }

    sectionsEl.innerHTML = positions.map(function (pos, index) {
      const posCandidates = state.candidates.filter(function (c) {
        return c.positionId === pos.id;
      });
      const lockedCandidateId = alreadyVotedMap[pos.id];
      const chosenId = lockedCandidateId || currentSelections[pos.id] || "";
      const numLabel = String(index + 1).padStart(2, "0");
      const isDisabled = Boolean(lockedCandidateId) || isBallotBlocked;

      const optionsHtml = posCandidates.map(function (cand) {
        const isSelected = chosenId === cand.id;
        const disabledAttr = isDisabled ? "disabled" : "";
        const lockedClass = isDisabled ? " locked" : "";
        const selectedClass = isSelected ? " selected" : "";

        return (
          '<label class="ballot-option' + selectedClass + lockedClass + '" for="opt-' + esc(cand.id) + '">' +
          '<input id="opt-' + esc(cand.id) + '" type="radio" name="position_' + esc(pos.id) + '" value="' + esc(cand.id) + '" data-position-id="' + esc(pos.id) + '" ' + (isSelected ? "checked " : "") + disabledAttr + ">" +
          '<span class="mini-avatar" style="background-color:' + esc(cand.color) + ';">' + window.SecureVoteUI.renderAvatarContent(cand, false) + "</span>" +
          "<span><strong>" + esc(cand.name) + "</strong><small>" + esc(cand.department) + " · " + esc(cand.year) + "</small></span>" +
          '<i aria-hidden="true"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 4 4L19 6"/></svg></i>' +
          "</label>"
        );
      }).join("");

      const statusBadge = lockedCandidateId
        ? '<span class="badge badge-approved">VOTED</span>'
        : (chosenId ? '<span class="badge badge-approved">SELECTED</span>' : "");

      const clearBtnHtml = !isDisabled && chosenId
        ? '<button type="button" class="btn btn-ghost btn-sm" data-clear-pos="' + esc(pos.id) + '">Clear</button>'
        : "";

      return (
        '<fieldset class="card ballot-position" id="pos-card-' + esc(pos.id) + '">' +
        '<legend class="sr-only">' + esc(pos.title) + "</legend>" +
        '<div class="ballot-position-head">' +
        "<span>" + numLabel + "</span>" +
        "<div><h2>" + esc(pos.title) + "</h2><p>" + (lockedCandidateId ? "Vote already recorded for this position" : "Select one candidate") + "</p></div>" +
        clearBtnHtml +
        statusBadge +
        "</div>" +
        '<div class="ballot-options">' + (optionsHtml || "<p>No candidates nominated for this position.</p>") + "</div>" +
        "</fieldset>"
      );
    }).join("");

    // Bind radio change handlers
    sectionsEl.querySelectorAll('input[type="radio"]').forEach(function (radio) {
      radio.addEventListener("change", function () {
        const posId = radio.getAttribute("data-position-id");
        currentSelections[posId] = radio.value;
        renderBallot();
      });
    });

    // Bind per-position Clear selection buttons
    sectionsEl.querySelectorAll("[data-clear-pos]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const posId = btn.getAttribute("data-clear-pos");
        delete currentSelections[posId];
        renderBallot();
      });
    });

    updateProgressUI(positions, alreadyVotedMap, isBallotBlocked);
  }

  /**
   * Updates the sticky ballot progress sidebar and Review button state.
   * @param {Array} positions - Ordered list of ballot positions.
   * @param {object} alreadyVotedMap - Positions already recorded for this voter.
   * @param {boolean} isElectionClosed - Whether the election is closed/upcoming.
   */
  function updateProgressUI(positions, alreadyVotedMap, isElectionClosed) {
    const countEl = document.getElementById("ballot-progress-count");
    const barEl = document.getElementById("ballot-progress-bar");
    const checklistEl = document.getElementById("ballot-checklist");
    const reviewBtn = document.getElementById("open-review-btn");
    const esc = window.SecureVoteUI.escapeHtml;

    let completed = 0;
    const listHtml = positions.map(function (pos) {
      const done = Boolean(alreadyVotedMap[pos.id] || currentSelections[pos.id]);
      if (done) completed += 1;
      const mark = done
        ? '<span class="done" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 4 4L19 6"/></svg></span>'
        : '<span aria-hidden="true">–</span>';
      return "<li>" + mark + esc(pos.title) + "</li>";
    }).join("");

    if (checklistEl) checklistEl.innerHTML = listHtml;
    if (countEl) countEl.textContent = completed + " of " + positions.length;
    if (barEl) {
      const pct = positions.length > 0 ? Math.round((completed / positions.length) * 100) : 0;
      barEl.style.width = pct + "%";
    }

    const allLocked = positions.length > 0 && positions.every(function (p) { return Boolean(alreadyVotedMap[p.id]); });
    if (reviewBtn && !allLocked && !isElectionClosed) {
      reviewBtn.disabled = positions.length === 0 || completed < positions.length;
    }
  }

  /**
   * Populates and opens the Review Ballot modal before final vote submission.
   * @param {HTMLElement} triggerBtn - Button that triggered the modal.
   */
  function openReviewModal(triggerBtn) {
    const state = window.SecureVoteData.getState();
    const positions = state.positions
      .filter(function (p) { return p.electionId === activeElectionId; })
      .sort(function (a, b) { return a.order - b.order; });

    const reviewListEl = document.getElementById("review-selections-list");
    const stepBar2 = document.getElementById("ballot-step-2");
    const stepText = document.getElementById("ballot-step-text");
    const pledgeBox = document.getElementById("ballot-pledge-checkbox");
    const confirmBtn = document.getElementById("confirm-submit-ballot-btn");
    const esc = window.SecureVoteUI.escapeHtml;

    if (!reviewListEl) return;

    reviewListEl.innerHTML = positions.map(function (pos) {
      const candId = currentSelections[pos.id];
      const cand = state.candidates.find(function (c) { return c.id === candId; });
      if (!cand) return "";

      return (
        '<div class="review-row">' +
        '<span class="review-avatar" style="background-color:' + esc(cand.color) + ';">' + window.SecureVoteUI.renderAvatarContent(cand, false) + "</span>" +
        "<div><small>" + esc(pos.title) + "</small><strong>" + esc(cand.name) + "</strong><span>" + esc(cand.department) + "</span></div>" +
        '<button type="button" class="btn btn-ghost btn-sm" data-edit-position="' + esc(pos.id) + '">Change</button>' +
        "</div>"
      );
    }).join("");

    reviewListEl.querySelectorAll("[data-edit-position]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const posId = btn.getAttribute("data-edit-position");
        window.SecureVoteUI.closeModal("review-ballot-modal");
        const target = document.getElementById("pos-card-" + posId);
        if (target) target.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    });

    if (pledgeBox && confirmBtn) {
      pledgeBox.checked = false;
      confirmBtn.disabled = true;
    }

    if (stepBar2) stepBar2.classList.add("complete");
    if (stepText) stepText.textContent = "Step 2 of 2: Review";

    window.SecureVoteUI.openModal("review-ballot-modal", triggerBtn);
  }

  /**
   * Initializes ballot page event listeners.
   */
  function initBallotPage() {
    const form = document.getElementById("ballot-form");
    if (!form) return;

    const sectionsEl = document.getElementById("ballot-sections");
    window.SecureVoteUI.withSkeleton(sectionsEl, renderBallot, 160);

    const reviewBtn = document.getElementById("open-review-btn");
    if (reviewBtn) {
      reviewBtn.addEventListener("click", function () {
        openReviewModal(reviewBtn);
      });
    }

    const pledgeBox = document.getElementById("ballot-pledge-checkbox");
    const confirmBtn = document.getElementById("confirm-submit-ballot-btn");
    if (pledgeBox && confirmBtn) {
      pledgeBox.addEventListener("change", function () {
        confirmBtn.disabled = !pledgeBox.checked;
      });
    }

    if (confirmBtn) {
      confirmBtn.addEventListener("click", function () {
        confirmBtn.disabled = true;
        window.SecureVoteData.submitBallot(activeElectionId, currentSelections).then(function (result) {
          window.SecureVoteUI.closeModal("review-ballot-modal");
          window.SecureVoteUI.showToast("Vote recorded! Generating your receipt...", "success");
          window.setTimeout(function () {
            window.location.href = "receipt.html?code=" + encodeURIComponent(result.receipt.code);
          }, 450);
        }).catch(function (error) {
          window.SecureVoteUI.showToast(error.message || "Unable to submit ballot", "error");
          window.SecureVoteUI.closeModal("review-ballot-modal");
          renderBallot();
        }).finally(function () {
          confirmBtn.disabled = !pledgeBox || !pledgeBox.checked;
        });
      });
    }
  }

  document.addEventListener("DOMContentLoaded", function () {
    Promise.all([
      window.SecureVoteUI.whenSessionReady(),
      window.SecureVoteData.ready
    ]).then(initBallotPage).catch(function (error) {
      window.SecureVoteUI.showToast("Could not load ballot data: " + error.message, "error");
    });
  });
})(window, document);
