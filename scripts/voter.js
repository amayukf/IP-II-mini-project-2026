/**
 * SecureVote - Voter Portal Logic
 * -----------------------------------------
 * External script handling the Voter Dashboard, Election Details,
 * Candidates & Compare, Vote Receipt + QR Code, and Verify + Public Ledger pages.
 */

(function (window, document) {
  "use strict";

  /* ========================================================================
     1. Voter Dashboard (html/voter/dashboard.html)
     ======================================================================== */

  /**
   * Initializes the Voter Dashboard: greeting, active/upcoming
   * elections, open candidate applications, and campus announcements.
   */
  function initVoterDashboard() {
    const activeWrap = document.getElementById("voter-active-elections");
    const otherWrap = document.getElementById("voter-other-elections");
    if (!activeWrap || !otherWrap) return;

    const data = window.SecureVoteData;
    const ui = window.SecureVoteUI;
    const esc = ui.escapeHtml;
    const user = data.getCurrentUser();
    const state = data.getState();

    const firstName = String(user.name || "Student").split(" ")[0];
    const greetingEl = document.getElementById("voter-greeting");
    if (greetingEl) greetingEl.textContent = "Welcome, " + firstName;

    const pill = document.getElementById("voter-verification-pill");
    if (pill) pill.textContent = "ACCOUNT ACTIVE";

    // Update the status banner for a completed ballot or an empty election list.
    const openElection = state.elections.find(function (e) { return e.status === "Open"; });
    if (openElection && data.hasCompletedElection(openElection.id)) {
      document.getElementById("status-banner-eyebrow").textContent = "VOTE RECORDED";
      document.getElementById("status-banner-title").textContent = "Your ballot has been recorded";
      document.getElementById("status-banner-desc").textContent =
        "You have already voted in " + openElection.title + ". Keep your receipt code to verify inclusion.";
      const cta = document.getElementById("status-banner-cta");
      const latestReceipt = data.getLatestUserReceipt();
      cta.textContent = "View receipt";
      cta.href = latestReceipt ? "receipt.html?code=" + encodeURIComponent(latestReceipt.code) : "receipt.html";
    } else if (!openElection) {
      document.getElementById("status-banner-eyebrow").textContent = "NO CURRENT ELECTIONS";
      document.getElementById("status-banner-title").textContent =
        state.elections.length === 0 ? "No elections are available" : "No election is open right now";
      document.getElementById("status-banner-desc").textContent =
        state.elections.length === 0
          ? "Check back later for elections published by the election office."
          : "Upcoming and past elections are listed below.";
      const cta = document.getElementById("status-banner-cta");
      cta.textContent = "Browse elections";
      cta.href = "election.html";
    }

    /**
     * Renders open candidate application calls and the student's own applications.
     */
    function renderApplicationSections() {
      const currentUser = data.getCurrentUser();
      const currentState = data.getState();
      const openApps = data.getOpenApplicationPositions();
      const appsWrap = document.getElementById("voter-open-applications");
      const myAppsWrap = document.getElementById("voter-my-applications");
      const myAppsHeading = document.getElementById("my-applications-heading");
      if (!appsWrap || !myAppsWrap || !myAppsHeading) return;

      if (openApps.length === 0) {
        appsWrap.innerHTML =
          '<div class="card empty-state"><h3>No open position calls</h3><p>Check back later when the election office posts new positions for student nominations.</p></div>';
      } else {
        appsWrap.innerHTML = openApps.map(function (item) {
          return (
            '<div class="card apply-card">' +
            "<div>" +
            '<span class="badge badge-open">ACCEPTING APPLICATIONS</span>' +
            "<h3>" + esc(item.position.title) + "</h3>" +
            "<p>" + esc(item.election.title) + " · " + esc(item.position.applicationRequirements || "Open to eligible AUWC students") + "</p>" +
            "</div>" +
            '<button type="button" class="btn btn-primary btn-sm" data-apply-pos="' + esc(item.position.id) + '">Apply now</button>' +
            "</div>"
          );
        }).join("");

        appsWrap.querySelectorAll("[data-apply-pos]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            ui.openCandidateApplyModal(btn.getAttribute("data-apply-pos"), btn, renderApplicationSections);
          });
        });
      }

      const mine = (currentState.candidateApplications || []).filter(function (a) {
        return a.studentId.toUpperCase() === String(currentUser.studentId || "").toUpperCase();
      });
      myAppsHeading.classList.toggle("hidden", mine.length === 0);
      myAppsWrap.classList.toggle("hidden", mine.length === 0);

      if (mine.length > 0) {
        myAppsWrap.innerHTML = mine.map(function (a) {
          const pos = currentState.positions.find(function (p) { return p.id === a.positionId; });
          return (
            '<div class="card apply-card">' +
            '<div class="apply-item-row">' +
            '<div class="mini-avatar tint-bg">' + ui.renderAvatarContent(a, false) + "</div>" +
            "<div>" + ui.statusBadgeHtml(a.status) + "<h3>" + esc(pos ? pos.title : "Position") + "</h3><p>Submitted " + esc(a.submittedAt) + "</p></div>" +
            "</div>" +
            "</div>"
          );
        }).join("");
      }
    }

    // Render active and upcoming elections with skeleton loading
    ui.withSkeleton(activeWrap, function () {
      const openList = state.elections.filter(function (e) { return e.status === "Open"; });
      if (openList.length === 0) {
        activeWrap.innerHTML = '<div class="card empty-state"><h3>No open elections</h3><p>Check back later or view upcoming elections below.</p></div>';
      } else {
        activeWrap.innerHTML = openList.map(function (e) {
          const posCount = state.positions.filter(function (p) { return p.electionId === e.id; }).length;
          return (
            '<a href="election.html?id=' + esc(e.id) + '" class="card card-clickable election-card">' +
            '<div class="election-top">' +
            '<div class="election-icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3h10v4H7z"/><path d="M5 7h14v14H5z"/><path d="m9 14 2 2 4-5"/></svg></div>' +
            ui.statusBadgeHtml(e.status) +
            "</div>" +
            "<h3>" + esc(e.title) + "</h3>" +
            "<p>" + esc(e.description) + "</p>" +
            '<div class="election-meta">' +
            '<span><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/></svg> ' + esc(e.periodLabel) + "</span>" +
            '<span><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M16 20v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg> ' + posCount + " positions</span>" +
            "</div>" +
            '<span class="card-link">View election <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg></span>' +
            "</a>"
          );
        }).join("");
      }

      const otherList = state.elections.filter(function (e) { return e.status !== "Open"; });
      otherWrap.innerHTML = otherList.length === 0
        ? '<div class="card empty-state"><h3>No other elections</h3><p>Upcoming and past elections will appear here.</p></div>'
        : otherList.map(function (e) {
        const dayNum = e.startsAt ? e.startsAt.split("-")[2] : "22";
        const scopeCheck = data.canVoterVoteInElection(e);
        const scopeNote = scopeCheck.code === "department" ? " · Restricted to " + data.getElectionScopeLabel(e) : "";
        return (
          '<a href="election.html?id=' + esc(e.id) + '" class="card card-clickable upcoming-card">' +
          '<div class="date-block"><strong>' + esc(dayNum) + '</strong><span>DEC</span></div>' +
          "<div>" + ui.statusBadgeHtml(e.status) + "<h3>" + esc(e.title) + "</h3><p>" + esc(e.periodLabel) + " · " + esc(e.type) + esc(scopeNote) + "</p></div>" +
          '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>' +
          "</a>"
        );
      }).join("");

      renderApplicationSections();
    }, 140);

    // Render published announcements
    const annList = document.getElementById("voter-announcements-list");
    const published = state.announcements.filter(function (a) { return a.status === "Published"; });
    if (annList) {
      if (published.length === 0) {
        annList.innerHTML = '<div class="empty-state"><p>No announcements published yet.</p></div>';
      } else {
        annList.innerHTML = published.map(function (a) {
          return (
            '<button type="button" data-ann-id="' + esc(a.id) + '">' +
            '<span class="announce-icon"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 11 16-6v14L3 13z"/><path d="m7 14 1 6h4l-1-7"/></svg></span>' +
            "<span><strong>" + esc(a.title) + "</strong><small>" + esc(a.dateLabel) + "</small></span>" +
            '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg>' +
            "</button>"
          );
        }).join("");

        annList.querySelectorAll("[data-ann-id]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            const id = btn.getAttribute("data-ann-id");
            const item = state.announcements.find(function (x) { return x.id === id; });
            if (!item) return;
            document.getElementById("voter-modal-title").textContent = item.title;
            document.getElementById("voter-modal-date").textContent = item.dateLabel;
            document.getElementById("voter-modal-body").innerHTML = "<p>" + esc(item.body) + "</p>";
            ui.openModal("voter-info-modal", btn);
          });
        });
      }
    }

    // Voter guide modal
    const guideBtn = document.getElementById("open-voter-guide-btn");
    if (guideBtn) {
      guideBtn.addEventListener("click", function () {
        document.getElementById("voter-modal-title").textContent = "How to Vote in SecureVote";
        document.getElementById("voter-modal-date").textContent = "Ambo University Woliso Campus · Student Election Guide";
        document.getElementById("voter-modal-body").innerHTML =
          "<p>1. Open <strong>Elections</strong> and review candidate manifestos.</p>" +
          "<p>2. Select one candidate per position on your ballot and click <strong>Review ballot</strong>.</p>" +
          "<p>3. Confirm your choices to receive a unique receipt code for independent verification.</p>";
        ui.openModal("voter-info-modal", guideBtn);
      });
    }
  }

  /* ========================================================================
     2. Election Details Page (html/voter/election.html)
     ======================================================================== */

  let electionCountdownTimer = null;

  /**
   * Renders the selected election's details, countdown, positions, and eligibility CTA.
   * @param {string} electionId - Target election ID.
   */
  function renderElectionDetails(electionId) {
    const data = window.SecureVoteData;
    const ui = window.SecureVoteUI;
    const esc = ui.escapeHtml;
    const state = data.getState();

    const tabsEl = document.getElementById("election-switcher-tabs");
    const election = state.elections.find(function (e) { return e.id === electionId; }) || state.elections[0];
    if (!election) {
      if (tabsEl) tabsEl.innerHTML = "";
      document.getElementById("detail-badge").textContent = "No elections";
      document.getElementById("detail-title").textContent = "No elections published yet";
      document.getElementById("detail-description").textContent = "Check back later when an election is available.";
      document.getElementById("info-period").textContent = "Not scheduled";
      document.getElementById("info-eligible").textContent = "0 students";
      document.getElementById("info-type").textContent = "Not specified";
      document.getElementById("info-departments").textContent = "Not specified";
      document.getElementById("detail-countdown-label").textContent = "NO SCHEDULED ELECTION";
      document.getElementById("detail-countdown").textContent = "No election scheduled";
      document.getElementById("positions-count-label").textContent = "0 positions";
      document.getElementById("detail-positions-list").innerHTML =
        '<div class="card empty-state"><h3>No ballot positions yet</h3><p>Positions will appear when an election is created.</p></div>';
      const emptyCta = document.getElementById("detail-primary-cta");
      emptyCta.href = "dashboard.html";
      emptyCta.textContent = "Return to dashboard";
      return;
    }

    if (tabsEl) {
      tabsEl.innerHTML = state.elections.map(function (e) {
        const activeClass = e.id === election.id ? ' class="active"' : "";
        return '<button type="button"' + activeClass + ' role="tab" aria-selected="' + (e.id === election.id) + '" data-elec-id="' + esc(e.id) + '">' + esc(e.title) + "</button>";
      }).join("");

      tabsEl.querySelectorAll("button").forEach(function (btn) {
        btn.addEventListener("click", function () {
          renderElectionDetails(btn.getAttribute("data-elec-id"));
        });
      });
    }

    document.getElementById("detail-badge").innerHTML = ui.statusBadgeHtml(election.status);
    document.getElementById("detail-title").textContent = election.title;
    document.getElementById("detail-description").textContent = election.description;
    document.getElementById("info-period").textContent = election.periodLabel;
    document.getElementById("info-eligible").textContent = (election.eligibleVoters || 0).toLocaleString() + " students";
    document.getElementById("info-type").textContent = election.type;
    document.getElementById("info-departments").textContent = data.getElectionScopeLabel(election);

    const countdownLabel = document.getElementById("detail-countdown-label");
    if (electionCountdownTimer) clearInterval(electionCountdownTimer);

    if (election.status === "Closed") {
      countdownLabel.textContent = "POLLS CLOSED";
      ui.startCountdown(document.getElementById("detail-countdown"), new Date(Date.now() - 1000).toISOString());
    } else {
      countdownLabel.textContent = election.status === "Upcoming" ? "VOTING OPENS IN" : "VOTING CLOSES IN";
      electionCountdownTimer = ui.startCountdown(document.getElementById("detail-countdown"), election.closesAtIso);
    }

    const positions = state.positions
      .filter(function (p) { return p.electionId === election.id; })
      .sort(function (a, b) { return a.order - b.order; });

    document.getElementById("positions-count-label").textContent =
      positions.length + (positions.length === 1 ? " position" : " positions");

    const listEl = document.getElementById("detail-positions-list");
    if (positions.length === 0) {
      listEl.innerHTML =
        '<div class="card empty-state">' +
        "<h3>No ballot positions yet</h3>" +
        "<p>Positions and candidates for this election have not been finalized yet.</p>" +
        "</div>";
    } else {
      listEl.innerHTML = positions.map(function (pos, i) {
        const candCount = state.candidates.filter(function (c) { return c.positionId === pos.id; }).length;
        const canApply = Boolean(pos.acceptingApplications) && election.status !== "Closed";
        const applyBadge = canApply ? ' <span class="badge badge-open badge-inline">OPEN TO APPLY</span>' : "";
        const applyBtn = canApply
          ? '<button type="button" class="btn btn-secondary btn-sm" data-apply-pos="' + esc(pos.id) + '">Apply</button>'
          : "";
        return (
          '<div class="card position-row">' +
          '<span class="position-number">' + String(i + 1).padStart(2, "0") + "</span>" +
          "<div><h3>" + esc(pos.title) + applyBadge + "</h3><p>" + candCount + " candidates · Select one</p></div>" +
          applyBtn +
          '<a href="candidates.html?election=' + esc(election.id) + "&position=" + esc(pos.id) + '">View candidates <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 18 6-6-6-6"/></svg></a>' +
          "</div>"
        );
      }).join("");

      listEl.querySelectorAll("[data-apply-pos]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          ui.openCandidateApplyModal(btn.getAttribute("data-apply-pos"), btn, function () {
            renderElectionDetails(election.id);
          });
        });
      });
    }

    const cta = document.getElementById("detail-primary-cta");
    const eligibility = data.canVoterVoteInElection(election);
    cta.classList.remove("btn-secondary");
    cta.classList.add("btn-primary");
    if (election.status === "Closed") {
      cta.href = "results.html?election=" + encodeURIComponent(election.id);
      cta.textContent = "View published results";
    } else if (election.status === "Upcoming") {
      cta.href = "candidates.html?election=" + encodeURIComponent(election.id);
      cta.textContent = "Preview candidates";
    } else if (data.hasCompletedElection(election.id)) {
      const latestReceipt = data.getLatestUserReceipt();
      cta.href = latestReceipt ? "receipt.html?code=" + encodeURIComponent(latestReceipt.code) : "receipt.html";
      cta.textContent = "Already voted · View receipt";
    } else if (!eligibility.allowed) {
      cta.href = "ballot.html?election=" + encodeURIComponent(election.id);
      cta.classList.remove("btn-primary");
      cta.classList.add("btn-secondary");
      cta.textContent = "Restricted to other departments";
    } else {
      cta.href = "ballot.html?election=" + encodeURIComponent(election.id);
      cta.textContent = "Start voting";
    }
  }

  /**
   * Initializes the Election Details page.
   */
  function initElectionDetails() {
    if (!document.getElementById("detail-positions-list")) return;
    const params = new URLSearchParams(window.location.search);
    const requestedId = params.get("id") || "";
    renderElectionDetails(requestedId);
  }

  /* ========================================================================
     3. Candidates & Comparison Page (html/voter/candidates.html)
     ======================================================================== */

  let selectedElectionId = "";
  let selectedPositionId = "";
  let compareIds = [];

  /**
   * Initializes the Candidate Profiles, Search, Application, and Side-by-Side Compare page.
   */
  function initCandidatesPage() {
    const gridEl = document.getElementById("candidates-grid");
    if (!gridEl) return;

    function updateCompareButton() {
      const state = window.SecureVoteData.getState();
      const btn = document.getElementById("compare-btn");
      const bar = document.getElementById("compare-bar");
      const barTitle = document.getElementById("compare-bar-title");
      const barNames = document.getElementById("compare-bar-names");
      const barOpen = document.getElementById("compare-bar-open");

      if (btn) {
        btn.classList.toggle("hidden", compareIds.length === 0);
        btn.textContent = compareIds.length === 2 ? "Compare selected (2)" : "Select 1 more to compare";
      }
      if (bar) {
        bar.classList.toggle("hidden", compareIds.length === 0);
        const names = compareIds.map(function (id) {
          const c = state.candidates.find(function (x) { return x.id === id; });
          return c ? c.name : "";
        }).filter(Boolean);
        barTitle.textContent = compareIds.length + " of 2 candidates selected for comparison";
        barNames.textContent = compareIds.length === 2
          ? names.join(" vs. ")
          : (names[0] ? names[0] + " selected — pick one more candidate." : "");
        barOpen.disabled = compareIds.length < 2;
      }
    }

    function openCompareModal(trigger) {
      if (compareIds.length < 2) {
        window.SecureVoteUI.showToast("Select two candidates to compare side by side.", "default");
        return;
      }
      const state = window.SecureVoteData.getState();
      const ui = window.SecureVoteUI;
      const esc = ui.escapeHtml;
      const picked = compareIds.map(function (id) {
        return state.candidates.find(function (c) { return c.id === id; });
      }).filter(Boolean);

      document.getElementById("compare-grid-body").innerHTML = picked.map(function (c) {
        const pos = state.positions.find(function (p) { return p.id === c.positionId; });
        return (
          '<div class="compare-column">' +
          '<div class="compare-photo" style="background-color:' + esc(c.color) + ';">' + ui.renderAvatarContent(c, false) + "</div>" +
          "<h3>" + esc(c.name) + "</h3>" +
          "<p>" + esc(pos ? pos.title : "") + "</p>" +
          "<dl>" +
          "<div><dt>Department</dt><dd>" + esc(c.department) + "</dd></div>" +
          "<div><dt>Year of study</dt><dd>" + esc(c.year) + "</dd></div>" +
          "<div><dt>Academic GPA</dt><dd>" + esc(c.gpa || "Not provided") + "</dd></div>" +
          "<div><dt>Manifesto</dt><dd>" + esc(c.manifesto) + "</dd></div>" +
          "<div><dt>Key priorities</dt><dd>" + esc(c.priorities || "Not provided") + "</dd></div>" +
          "</dl>" +
          "</div>"
        );
      }).join("");

      ui.openModal("compare-modal", trigger);
    }

    function renderCandidates() {
      const data = window.SecureVoteData;
      const ui = window.SecureVoteUI;
      const esc = ui.escapeHtml;
      const state = data.getState();

      const elecSelect = document.getElementById("candidate-election-select");
      if (elecSelect && elecSelect.options.length === 0) {
        if (state.elections.length === 0) {
          const opt = document.createElement("option");
          opt.value = "";
          opt.textContent = "No elections available";
          elecSelect.appendChild(opt);
        }
        state.elections.forEach(function (e) {
          const opt = document.createElement("option");
          opt.value = e.id;
          opt.textContent = e.title;
          elecSelect.appendChild(opt);
        });
        elecSelect.value = selectedElectionId;
      }

      const ballotCta = document.getElementById("candidates-ballot-cta");
      if (ballotCta) {
        ballotCta.href = "ballot.html?election=" + encodeURIComponent(selectedElectionId);
      }

      const positions = state.positions
        .filter(function (p) { return p.electionId === selectedElectionId; })
        .sort(function (a, b) { return a.order - b.order; });

      if (!selectedElectionId || state.elections.length === 0) {
        document.getElementById("candidates-eyebrow").textContent = "CANDIDATES";
        document.getElementById("candidate-position-tabs").innerHTML = "";
        gridEl.innerHTML = '<div class="card empty-state grid-full"><h3>No elections or candidates yet</h3><p>Candidate profiles will appear after an election and its candidates are published.</p></div>';
        if (ballotCta) {
          ballotCta.href = "election.html";
          ballotCta.textContent = "Browse elections";
        }
        return;
      }

      if (!positions.some(function (p) { return p.id === selectedPositionId; })) {
        selectedPositionId = positions[0] ? positions[0].id : "";
      }

      const activePos = positions.find(function (p) { return p.id === selectedPositionId; }) || positions[0];
      document.getElementById("candidates-eyebrow").textContent = activePos ? activePos.title.toUpperCase() : "CANDIDATES";

      const tabsEl = document.getElementById("candidate-position-tabs");
      tabsEl.innerHTML = positions.map(function (pos) {
        const isActive = pos.id === selectedPositionId;
        const count = state.candidates.filter(function (c) { return c.positionId === pos.id; }).length;
        return '<button type="button" role="tab" aria-selected="' + isActive + '" class="' + (isActive ? "active" : "") + '" data-pos-id="' + esc(pos.id) + '">' + esc(pos.title) + " <span>" + count + "</span></button>";
      }).join("");

      tabsEl.querySelectorAll("button").forEach(function (btn) {
        btn.addEventListener("click", function () {
          selectedPositionId = btn.getAttribute("data-pos-id");
          renderCandidates();
        });
      });

      const query = (document.getElementById("candidate-search-input")?.value || "").trim().toLowerCase();
      const list = state.candidates.filter(function (c) {
        const matchesPos = selectedPositionId ? c.positionId === selectedPositionId : c.electionId === selectedElectionId;
        const matchesSearch = !query ||
          c.name.toLowerCase().indexOf(query) !== -1 ||
          c.department.toLowerCase().indexOf(query) !== -1 ||
          c.manifesto.toLowerCase().indexOf(query) !== -1;
        return matchesPos && matchesSearch;
      });

      if (list.length === 0) {
        gridEl.innerHTML = '<div class="card empty-state grid-full"><h3>No matching candidates</h3><p>Try clearing your search filter or choosing another position.</p></div>';
        return;
      }

      gridEl.innerHTML = list.map(function (c) {
        const isChecked = compareIds.indexOf(c.id) !== -1;
        return (
          '<article class="card candidate-card">' +
          '<div class="candidate-photo" style="background-color:' + esc(c.color) + ';">' + ui.renderAvatarContent(c, true) + "</div>" +
          '<div class="candidate-body">' +
          '<div class="candidate-title">' +
          "<div><h2>" + esc(c.name) + "</h2><p>" + esc(c.department) + " · " + esc(c.year) + "</p></div>" +
          '<label class="compare-check" for="cmp-' + esc(c.id) + '"><input id="cmp-' + esc(c.id) + '" type="checkbox" data-compare-id="' + esc(c.id) + '" ' + (isChecked ? "checked" : "") + "> Compare</label>" +
          "</div>" +
          '<span class="eyebrow">MANIFESTO</span>' +
          "<p>" + esc(c.manifesto) + "</p>" +
          '<button type="button" data-profile-id="' + esc(c.id) + '">View full profile <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m13 6 6 6-6 6"/></svg></button>' +
          "</div>" +
          "</article>"
        );
      }).join("");

      gridEl.querySelectorAll("[data-compare-id]").forEach(function (checkbox) {
        checkbox.addEventListener("change", function () {
          const id = checkbox.getAttribute("data-compare-id");
          if (checkbox.checked) {
            if (compareIds.length >= 2) {
              checkbox.checked = false;
              ui.showToast("You can compare 2 candidates at a time.", "default");
              return;
            }
            compareIds.push(id);
          } else {
            compareIds = compareIds.filter(function (x) { return x !== id; });
          }
          updateCompareButton();
        });
      });

      gridEl.querySelectorAll("[data-profile-id]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          const id = btn.getAttribute("data-profile-id");
          const cand = state.candidates.find(function (c) { return c.id === id; });
          if (!cand) return;
          const pos = state.positions.find(function (p) { return p.id === cand.positionId; });
          document.getElementById("profile-modal-name").textContent = cand.name;
          document.getElementById("profile-modal-meta").textContent = (pos ? pos.title + " · " : "") + cand.department + " · " + cand.year;
          document.getElementById("profile-modal-body").innerHTML =
            '<div class="profile-hero"><div class="photo-preview-box" style="background-color:' + esc(cand.color) + ';">' + ui.renderAvatarContent(cand, false) + '</div><div><strong>' + esc(cand.name) + "</strong><p>" + esc(cand.department) + " · " + esc(cand.year) + "</p></div></div>" +
            '<div><span class="eyebrow">ACADEMIC STANDING</span><p class="mt-2">GPA: <strong>' + esc(cand.gpa || "Not provided") + "</strong></p></div>" +
            '<div><span class="eyebrow">FULL MANIFESTO</span><p class="mt-2">' + esc(cand.manifesto) + "</p></div>" +
            '<div><span class="eyebrow">KEY PRIORITIES</span><p class="mt-2">' + esc(cand.priorities || "Not provided") + "</p></div>";
          ui.openModal("candidate-profile-modal", btn);
        });
      });
    }

    const params = new URLSearchParams(window.location.search);
    selectedElectionId = params.get("election") || "";
    selectedPositionId = params.get("position") || "";

    window.SecureVoteUI.withSkeleton(gridEl, renderCandidates, 140);

    document.getElementById("candidate-search-input")?.addEventListener("input", renderCandidates);
    document.getElementById("candidate-election-select")?.addEventListener("change", function (e) {
      selectedElectionId = e.target.value;
      selectedPositionId = "";
      renderCandidates();
    });

    const compareBtn = document.getElementById("compare-btn");
    if (compareBtn) compareBtn.addEventListener("click", function () { openCompareModal(compareBtn); });

    const applyBtn = document.getElementById("apply-candidate-btn");
    if (applyBtn) {
      const openApps = window.SecureVoteData.getOpenApplicationPositions();
      applyBtn.classList.toggle("hidden", openApps.length === 0);
      applyBtn.addEventListener("click", function () {
        window.SecureVoteUI.openCandidateApplyModal(selectedPositionId, applyBtn, renderCandidates);
      });
    }

    const barOpen = document.getElementById("compare-bar-open");
    if (barOpen) barOpen.addEventListener("click", function () { openCompareModal(barOpen); });

    function clearCompare() {
      compareIds = [];
      updateCompareButton();
      renderCandidates();
    }

    document.getElementById("compare-bar-clear")?.addEventListener("click", clearCompare);
    document.getElementById("clear-compare-btn")?.addEventListener("click", function () {
      clearCompare();
      window.SecureVoteUI.closeModal("compare-modal");
    });
  }

  /* ========================================================================
     4. Vote Receipt & QR Code Page (html/voter/receipt.html)
     ======================================================================== */

  /**
   * Renders a scannable SVG QR code via qrcode-generator (with an offline
   * deterministic SVG matrix fallback if the CDN is unavailable).
   * @param {HTMLElement} container - Target .qr-wrap container.
   * @param {string} text - Verification URL to encode.
   */
  function renderReceiptQr(container, text) {
    if (!container) return;
    if (typeof window.qrcode === "function") {
      try {
        const qr = window.qrcode(0, "M");
        qr.addData(text);
        qr.make();
        container.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 0, scalable: true });
        return;
      } catch (err) {
        // Fall through to deterministic SVG matrix
      }
    }

    const size = 21;
    let rects = "";
    let seed = 0;
    for (let k = 0; k < text.length; k += 1) {
      seed = (seed * 31 + text.charCodeAt(k)) % 99991;
    }
    function isFinder(r, c) {
      const inTopLeft = r < 7 && c < 7;
      const inTopRight = r < 7 && c >= size - 7;
      const inBotLeft = r >= size - 7 && c < 7;
      if (!inTopLeft && !inTopRight && !inBotLeft) return false;
      const lr = r >= size - 7 ? r - (size - 7) : r;
      const lc = c >= size - 7 ? c - (size - 7) : c;
      return lr === 0 || lr === 6 || lc === 0 || lc === 6 || (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4);
    }
    for (let r = 0; r < size; r += 1) {
      for (let c = 0; c < size; c += 1) {
        const fill = isFinder(r, c) || ((seed + r * 17 + c * 29) % 3 === 0);
        if (fill) {
          rects += '<rect x="' + c + '" y="' + r + '" width="1" height="1" fill="#1B1F23"/>';
        }
      }
    }
    container.innerHTML = '<svg viewBox="0 0 21 21" role="img" aria-label="Receipt QR Code">' + rects + "</svg>";
  }

  /**
   * Initializes the Vote Receipt page with code display, QR code, copy, and print actions.
   */
  function initReceiptPage() {
    const codeDisplay = document.getElementById("receipt-code-display");
    if (!codeDisplay) return;

    const params = new URLSearchParams(window.location.search);
    const urlCode = params.get("code");
    const latest = window.SecureVoteData.getLatestUserReceipt();
    const code = urlCode || (latest && latest.code) || "";

    const contentEl = document.getElementById("receipt-content");
    const emptyEl = document.getElementById("receipt-empty-state");

    if (!code) {
      contentEl.classList.add("hidden");
      emptyEl.classList.remove("hidden");
      return;
    }

    contentEl.classList.remove("hidden");
    emptyEl.classList.add("hidden");
    const receiptObj = window.SecureVoteData.findReceipt(code);
    codeDisplay.textContent = code;
    if (receiptObj) {
      document.getElementById("receipt-meta").textContent =
        receiptObj.electionTitle + " · Recorded " + receiptObj.recordedAt + ". Scan or keep this code to verify inclusion.";
    }
    const verifyUrl = new URL("verify.html?code=" + encodeURIComponent(code), window.location.href).href;
    renderReceiptQr(document.getElementById("receipt-qr-box"), verifyUrl);
    document.getElementById("verify-receipt-link").href = "verify.html?code=" + encodeURIComponent(code);

    const copyBtn = document.getElementById("copy-receipt-btn");
    if (copyBtn) {
      copyBtn.addEventListener("click", function () {
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(code).catch(function () {});
        }
        window.SecureVoteUI.showToast("Receipt code copied: " + code, "success");
      });
    }

    const printBtn = document.getElementById("print-receipt-btn");
    if (printBtn) {
      printBtn.addEventListener("click", function () {
        window.print();
      });
    }
  }

  /* ========================================================================
     5. Verify Receipt & Public Ledger Page (html/voter/verify.html)
     ======================================================================== */

  /**
   * Initializes single receipt verification and the public ledger.
   */
  function initVerifyPage() {
    const form = document.getElementById("verify-form");
    const input = document.getElementById("receipt-code-input");
    if (!form || !input) return;

    function runVerification(code) {
      const successBox = document.getElementById("verify-success-box");
      const errorBox = document.getElementById("verify-error-box");
      const clean = String(code || "").trim().toUpperCase();

      successBox.classList.add("hidden");
      errorBox.classList.add("hidden");

      if (!clean) {
        document.getElementById("verify-error-details").textContent = "Please enter a receipt code.";
        errorBox.classList.remove("hidden");
        return;
      }

      const match = window.SecureVoteData.findReceipt(clean);
      if (match) {
        const esc = window.SecureVoteUI.escapeHtml;
        document.getElementById("verify-success-details").innerHTML =
          "Receipt <strong>" + esc(match.code) + "</strong> for <strong>" +
          esc(match.electionTitle) + "</strong> was recorded on " +
          esc(match.recordedAt) + ".";
        document.getElementById("verify-ledger-meta").innerHTML =
          "<div><span>Ballot status</span><strong>Verified in ledger</strong></div>" +
          "<div><span>Privacy check</span><strong>Anonymous (unlinked)</strong></div>";
        successBox.classList.remove("hidden");
      } else {
        document.getElementById("verify-error-details").textContent =
          'Code "' + clean + '" was not found in the ballot ledger. Please verify your code and try again.';
        errorBox.classList.remove("hidden");
      }
    }

    function renderPublicLedger() {
      const tbody = document.getElementById("public-ledger-tbody");
      const badge = document.getElementById("ledger-total-badge");
      const query = (document.getElementById("ledger-search-input")?.value || "").trim().toLowerCase();
      if (!tbody) return;

      const esc = window.SecureVoteUI.escapeHtml;
      const allReceipts = window.SecureVoteData.getState().receipts || [];
      if (badge) badge.textContent = allReceipts.length + (allReceipts.length === 1 ? " receipt recorded" : " receipts recorded");

      const filtered = allReceipts.filter(function (r) {
        return !query || r.code.toLowerCase().indexOf(query) !== -1 || r.electionTitle.toLowerCase().indexOf(query) !== -1;
      });

      if (filtered.length === 0) {
        const emptyTitle = allReceipts.length === 0 ? "No receipts recorded yet" : "No matching receipt codes";
        const emptyMessage = allReceipts.length === 0
          ? "Recorded ballots will appear here."
          : "Try clearing your search filter.";
        tbody.innerHTML = '<tr><td colspan="5"><div class="empty-state"><h3>' + emptyTitle + '</h3><p>' + emptyMessage + "</p></div></td></tr>";
        return;
      }

      tbody.innerHTML = filtered.map(function (r) {
        return (
          "<tr>" +
          "<td><strong>" + esc(r.code) + "</strong></td>" +
          "<td>" + esc(r.electionTitle) + "</td>" +
          "<td>" + esc(r.recordedAt) + "</td>" +
          '<td><span class="badge badge-approved">RECORDED</span></td>' +
          '<td class="text-right"><button type="button" class="btn btn-secondary btn-sm" data-ledger-verify="' + esc(r.code) + '">Verify</button></td>' +
          "</tr>"
        );
      }).join("");

      tbody.querySelectorAll("[data-ledger-verify]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          const c = btn.getAttribute("data-ledger-verify");
          input.value = c;
          runVerification(c);
          window.scrollTo({ top: 0, behavior: "smooth" });
        });
      });
    }

    renderPublicLedger();
    document.getElementById("ledger-search-input")?.addEventListener("input", renderPublicLedger);

    const params = new URLSearchParams(window.location.search);
    const urlCode = params.get("code");
    if (urlCode) {
      input.value = urlCode;
      runVerification(urlCode);
    }

    form.addEventListener("submit", function (event) {
      event.preventDefault();
      runVerification(input.value);
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    Promise.all([
      window.SecureVoteUI.whenSessionReady(),
      window.SecureVoteData.ready
    ]).then(function () {
      initVoterDashboard();
      initElectionDetails();
      initCandidatesPage();
      initReceiptPage();
      initVerifyPage();
    }).catch(function (error) {
      window.SecureVoteUI.showToast("Could not load election data: " + error.message, "error");
    });
  });
})(window, document);
