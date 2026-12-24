/**
 * SecureVote - Admin Portal Logic
 * -----------------------------------------
 * Handles Elections CRUD, Positions & Candidates CRUD,
 * Announcements CRUD, and Audit Log search/filter/CSV export.
 * Mutations are submitted to the PHP API and persisted in MySQL.
 */

(function (window, document) {
  "use strict";

  let editingElectionId = null;
  let editingPositionId = null;
  let editingCandidateId = null;
  let candPhotoDataUrl = "";
  let candPhotoWidget = null;
  let editingAnnouncementId = null;
  let activeCandTab = "positions";

  /* ========================================================================
     1. Admin Dashboard Overview
     ======================================================================== */

  /**
   * Populates summary statistics and the active election row on admin/dashboard.html.
   */
  function initAdminDashboard() {
    const statsWrap = document.getElementById("admin-stats-grid");
    if (!statsWrap) return;

    const data = window.SecureVoteData;
    const ui = window.SecureVoteUI;
    const esc = ui.escapeHtml;
    const state = data.getState();

    const openElections = state.elections.filter(function (e) { return e.status === "Open"; });
    const mainElec = openElections[0] || state.elections[0];

    // Sum votes for the primary position of the active election
    const primaryPos = state.positions.find(function (p) { return mainElec && p.electionId === mainElec.id; });
    const votesCast = primaryPos
      ? state.candidates.filter(function (c) { return c.positionId === primaryPos.id; }).reduce(function (s, c) { return s + (c.votes || 0); }, 0)
      : 0;
    const eligible = mainElec && mainElec.eligibleVoters ? mainElec.eligibleVoters : 0;
    const turnout = eligible > 0 ? ((votesCast / eligible) * 100).toFixed(1) : "0.0";

    document.getElementById("stat-total-voters").textContent = String(state.totalVoters || 0);
    document.getElementById("stat-pending-note").textContent = "Approved voter accounts";
    document.getElementById("stat-votes-cast").textContent = votesCast.toLocaleString();
    document.getElementById("stat-turnout").textContent = turnout + "%";
    document.getElementById("stat-active-elections").textContent = String(openElections.length);

    const attentionList = document.getElementById("admin-attention-list");
    if (attentionList) {
      const pendingApplications = state.candidateApplications.filter(function (application) {
        return application.status === "Pending";
      }).length;
      if (state.elections.length === 0) {
        attentionList.innerHTML =
          '<p>No elections have been created yet.</p><a href="elections.html" class="btn btn-secondary">Create an election</a>';
      } else if (pendingApplications > 0) {
        attentionList.innerHTML =
          '<p>' + pendingApplications + ' candidate ' + (pendingApplications === 1 ? 'application' : 'applications') + ' need review.</p><a href="candidates.html" class="btn btn-secondary">Review candidates</a>';
      } else {
        attentionList.innerHTML = "<p>No pending admin tasks.</p>";
      }
    }

    const activeRow = document.getElementById("admin-active-election-row");
    if (activeRow && mainElec) {
      const posCount = state.positions.filter(function (p) { return p.electionId === mainElec.id; }).length;
      const candCount = state.candidates.filter(function (c) { return c.electionId === mainElec.id; }).length;
      activeRow.innerHTML =
        '<div class="election-icon"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 3h10v4H7z"/><path d="M5 7h14v14H5z"/><path d="m9 14 2 2 4-5"/></svg></div>' +
        "<div>" + ui.statusBadgeHtml(mainElec.status) + "<h3>" + esc(mainElec.title) + "</h3><p>" + esc(mainElec.periodLabel) + " · " + posCount + " positions · " + candCount + " candidates</p></div>" +
        '<div class="turnout-mini"><span>TURNOUT</span><strong>' + turnout + '%</strong><div><i style="width:' + Math.min(100, Number(turnout)) + '%;"></i></div></div>' +
        '<a href="elections.html" class="btn btn-secondary">Manage</a>';
    } else if (activeRow) {
      activeRow.innerHTML =
        '<div class="empty-state"><h3>No elections created yet</h3><p>Create an election to start configuring positions and candidates.</p><a href="elections.html" class="btn btn-primary">Create an election</a></div>';
    }
  }

  /* ========================================================================
     2. Admin Elections Management (Create / Edit / Delete)
     ======================================================================== */

  /**
   * Renders the elections table filtered by search query and status.
   */
  function renderElectionsTable() {
    const tbody = document.getElementById("admin-elections-tbody");
    const emptyEl = document.getElementById("elections-empty-state");
    if (!tbody) return;

    const searchVal = (document.getElementById("elections-search-input")?.value || "").trim().toLowerCase();
    const statusVal = document.getElementById("elections-status-filter")?.value || "All";
    const state = window.SecureVoteData.getState();
    const ui = window.SecureVoteUI;
    const esc = ui.escapeHtml;

    const filtered = state.elections.filter(function (e) {
      const matchesSearch = !searchVal || e.title.toLowerCase().indexOf(searchVal) !== -1 || e.type.toLowerCase().indexOf(searchVal) !== -1;
      const matchesStatus = statusVal === "All" || e.status === statusVal;
      return matchesSearch && matchesStatus;
    });

    if (filtered.length === 0) {
      tbody.innerHTML = "";
      if (emptyEl) emptyEl.classList.remove("hidden");
      return;
    }

    if (emptyEl) emptyEl.classList.add("hidden");

    tbody.innerHTML = filtered.map(function (e) {
      const primaryPos = state.positions.find(function (p) { return p.electionId === e.id; });
      const votes = primaryPos
        ? state.candidates.filter(function (c) { return c.positionId === primaryPos.id; }).reduce(function (s, c) { return s + (c.votes || 0); }, 0)
        : 0;
      const eligible = e.eligibleVoters || 0;
      const turnout = votes > 0 && eligible > 0 ? ((votes / eligible) * 100).toFixed(1) + "%" : "—";
      const votesText = e.status === "Upcoming" ? "—" : votes.toLocaleString();

      const scopeText = window.SecureVoteData.getElectionScopeLabel(e);
      const visText = e.resultsVisibility === "after" ? " · Embargoed until close" : "";
      return (
        "<tr>" +
        "<td><strong>" + esc(e.title) + "</strong><br><small>" + esc(e.type) + " · " + esc(scopeText) + esc(visText) + "</small></td>" +
        "<td>" + esc(e.periodLabel) + "</td>" +
        "<td>" + ui.statusBadgeHtml(e.status) + "</td>" +
        "<td>" + votesText + "</td>" +
        "<td>" + (e.status === "Upcoming" ? "—" : turnout) + "</td>" +
        '<td><div class="row-actions">' +
        '<a href="candidates.html?election=' + esc(e.id) + '" class="btn btn-ghost btn-sm">Ballot</a>' +
        '<button type="button" class="btn btn-secondary btn-sm" data-toggle-election="' + esc(e.id) + '">' + (e.status === "Open" ? "Close" : "Open") + "</button>" +
        '<button type="button" class="btn btn-secondary btn-sm" data-edit-election="' + esc(e.id) + '">Edit</button>' +
        '<button type="button" class="btn btn-danger btn-sm" data-delete-election="' + esc(e.id) + '">Delete</button>' +
        "</div></td>" +
        "</tr>"
      );
    }).join("");

    tbody.querySelectorAll("[data-toggle-election]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const id = btn.getAttribute("data-toggle-election");
        const target = window.SecureVoteData.getState().elections.find(function (x) { return x.id === id; });
        if (!target) return;
        window.SecureVoteData.api("election_toggle", { electionId: id }).then(function (result) {
          window.SecureVoteUI.showToast(target.title + " is now " + result.status, "success");
          renderElectionsTable();
        }).catch(function (error) {
          window.SecureVoteUI.showToast(error.message, "error");
        });
      });
    });

    tbody.querySelectorAll("[data-edit-election]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        openElectionModal(btn.getAttribute("data-edit-election"), btn);
      });
    });

    tbody.querySelectorAll("[data-delete-election]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const id = btn.getAttribute("data-delete-election");
        const target = window.SecureVoteData.getState().elections.find(function (x) { return x.id === id; });
        if (!target) return;
        window.SecureVoteData.api("election_delete", { electionId: id }).then(function () {
          window.SecureVoteUI.showToast("Deleted election: " + target.title, "default");
          renderElectionsTable();
        }).catch(function (error) {
          window.SecureVoteUI.showToast(error.message, "error");
        });
      });
    });
  }

  /**
   * Opens the Create/Edit Election modal and populates fields if editing.
   * @param {string|null} electionId - Existing election ID or null for new.
   * @param {HTMLElement} triggerEl - Button that opened the modal.
   */
  function openElectionModal(electionId, triggerEl) {
    editingElectionId = electionId;
    const state = window.SecureVoteData.getState();
    const elec = electionId ? state.elections.find(function (e) { return e.id === electionId; }) : null;

    document.getElementById("election-modal-title").textContent = elec ? "Edit election" : "Create election";
    document.getElementById("election-submit-btn").textContent = elec ? "Save changes" : "Create election";

    document.getElementById("elec-title-input").value = elec ? elec.title : "";
    document.getElementById("elec-desc-input").value = elec ? elec.description : "";
    document.getElementById("elec-type-input").value = elec ? elec.type : "Campus-wide";
    document.getElementById("elec-status-input").value = elec ? elec.status : "Open";
    document.getElementById("elec-start-input").value = elec ? elec.startsAt : "";
    document.getElementById("elec-end-input").value = elec ? elec.endsAt : "";
    document.getElementById("elec-eligible-input").value = elec ? String(elec.eligibleVoters) : "";

    const vis = elec ? elec.resultsVisibility : "live";
    const radio = document.querySelector('input[name="resultsVisibility"][value="' + vis + '"]');
    if (radio) radio.checked = true;

    const allowed = (elec && elec.allowedDepartments) || ["All"];
    document.querySelectorAll('#elec-depts-checklist input[type="checkbox"]').forEach(function (cb) {
      cb.checked = allowed.indexOf(cb.value) !== -1;
    });

    window.SecureVoteUI.openModal("election-modal", triggerEl);
  }

  /**
   * Initializes Admin Elections page controls and modal form.
   */
  function initAdminElections() {
    const tbody = document.getElementById("admin-elections-tbody");
    if (!tbody) return;

    window.SecureVoteUI.withSkeleton(tbody, renderElectionsTable, 140);

    document.getElementById("elections-search-input")?.addEventListener("input", renderElectionsTable);
    document.getElementById("elections-status-filter")?.addEventListener("change", renderElectionsTable);

    const createBtn = document.getElementById("create-election-btn");
    if (createBtn) {
      createBtn.addEventListener("click", function () {
        openElectionModal(null, createBtn);
      });
    }

    const form = document.getElementById("election-modal-form");
    if (form) {
      form.addEventListener("submit", async function (event) {
        event.preventDefault();
        const title = document.getElementById("elec-title-input").value.trim();
        const desc = document.getElementById("elec-desc-input").value.trim();
        const type = document.getElementById("elec-type-input").value;
        const status = document.getElementById("elec-status-input").value;
        const startsAt = document.getElementById("elec-start-input").value;
        const endsAt = document.getElementById("elec-end-input").value;
        const eligible = parseInt(document.getElementById("elec-eligible-input").value, 10);
        const visibility = document.querySelector('input[name="resultsVisibility"]:checked')?.value || "live";
        let allowedDepts = Array.prototype.slice.call(
          document.querySelectorAll('#elec-depts-checklist input[type="checkbox"]:checked')
        ).map(function (cb) { return cb.value; });
        if (allowedDepts.length === 0 || allowedDepts.indexOf("All") !== -1) {
          allowedDepts = ["All"];
        }

        if (!title) {
          window.SecureVoteUI.showToast("Please enter an election name.", "error");
          return;
        }
        if (!Number.isInteger(eligible) || eligible < 1) {
          window.SecureVoteUI.showToast("Enter a valid number of eligible voters.", "error");
          return;
        }
        if (startsAt && endsAt && startsAt > endsAt) {
          window.SecureVoteUI.showToast("End date must be on or after start date.", "error");
          return;
        }

        try {
          await window.SecureVoteData.api("election_save", {
            electionId: editingElectionId,
            title: title,
            description: desc,
            type: type,
            status: status,
            startsAt: startsAt,
            endsAt: endsAt,
            eligibleVoters: eligible,
            allowedDepartments: allowedDepts,
            resultsVisibility: visibility
          });
          window.SecureVoteUI.closeModal("election-modal");
          window.SecureVoteUI.showToast(editingElectionId ? "Election updated" : "Election created", "success");
          renderElectionsTable();
        } catch (error) {
          window.SecureVoteUI.showToast(error.message, "error");
        }
      });
    }
  }

  /* ========================================================================
     3. Admin Positions & Candidates (Create / Edit / Delete)
     ======================================================================== */

  /**
   * Renders the Positions list and Candidates table for the selected election.
   */
  function renderPositionsAndCandidates() {
    const posListEl = document.getElementById("admin-positions-list");
    const candTbody = document.getElementById("admin-candidates-tbody");
    const appTbody = document.getElementById("admin-applications-tbody");
    const elecSelect = document.getElementById("admin-cand-election-select");
    if (!posListEl || !candTbody || !elecSelect) return;

    const state = window.SecureVoteData.getState();
    const ui = window.SecureVoteUI;
    const esc = ui.escapeHtml;

    // Populate election selector once (honoring ?election= query param)
    if (elecSelect.options.length === 0) {
      const params = new URLSearchParams(window.location.search);
      const paramElec = params.get("election");
      state.elections.forEach(function (e) {
        const opt = document.createElement("option");
        opt.value = e.id;
        opt.textContent = e.title;
        elecSelect.appendChild(opt);
      });
      if (paramElec && state.elections.some(function (e) { return e.id === paramElec; })) {
        elecSelect.value = paramElec;
      }
    }

    const electionId = elecSelect.value || (state.elections[0] && state.elections[0].id);
    const positions = state.positions
      .filter(function (p) { return p.electionId === electionId; })
      .sort(function (a, b) { return a.order - b.order; });
    const candSearch = (document.getElementById("admin-cand-search-input")?.value || "").trim().toLowerCase();
    const allElecCandidates = state.candidates.filter(function (c) { return c.electionId === electionId; });
    const candidates = allElecCandidates.filter(function (c) {
      return !candSearch || c.name.toLowerCase().indexOf(candSearch) !== -1 || c.department.toLowerCase().indexOf(candSearch) !== -1;
    });

    const elecApps = (state.candidateApplications || []).filter(function (a) { return a.electionId === electionId; });
    const pendingAppsCount = elecApps.filter(function (a) { return a.status === "Pending"; }).length;

    document.getElementById("positions-tab-count").textContent = String(positions.length);
    document.getElementById("candidates-tab-count").textContent = String(allElecCandidates.length);
    const appTabCountEl = document.getElementById("applications-tab-count");
    if (appTabCountEl) appTabCountEl.textContent = String(pendingAppsCount || elecApps.length);

    posListEl.classList.toggle("hidden", activeCandTab !== "positions");
    document.getElementById("candidates-table-wrap").classList.toggle("hidden", activeCandTab !== "candidates");
    const appWrap = document.getElementById("applications-table-wrap");
    if (appWrap) appWrap.classList.toggle("hidden", activeCandTab !== "applications");
    const candSearchWrap = document.getElementById("admin-cand-search-wrap");
    if (candSearchWrap) candSearchWrap.classList.toggle("hidden", activeCandTab !== "candidates");

    // Render Positions
    if (positions.length === 0) {
      posListEl.innerHTML =
        '<div class="card empty-state">' +
        "<h3>No positions yet</h3>" +
        "<p>Add a position such as President or Vice President to start adding candidates.</p>" +
        "</div>";
    } else {
      posListEl.innerHTML = positions.map(function (pos, idx) {
        const posCands = allElecCandidates.filter(function (c) { return c.positionId === pos.id; });
        const stackHtml = posCands.map(function (c) {
          return '<span style="background-color:' + esc(c.color) + ';" title="' + esc(c.name) + '">' + ui.renderAvatarContent(c, false) + "</span>";
        }).join("");
        const openApplyBadge = pos.acceptingApplications
          ? ' <span class="badge badge-open" style="margin-left:6px;">OPEN TO APPLY</span>'
          : "";

        return (
          '<div class="card manage-position">' +
          '<div class="drag" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7"><circle cx="9" cy="6" r="1"/><circle cx="15" cy="6" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="18" r="1"/><circle cx="15" cy="18" r="1"/></svg></div>' +
          '<div class="position-number">' + String(idx + 1).padStart(2, "0") + "</div>" +
          "<div><h3>" + esc(pos.title) + openApplyBadge + "</h3><p>" + posCands.length + " candidates · Max choices: " + (pos.maxChoices || 1) + "</p></div>" +
          '<div class="candidate-stack">' + stackHtml + "</div>" +
          '<div class="row-actions">' +
          '<button type="button" class="btn btn-ghost btn-sm" data-move-pos="-1" data-pos-id="' + esc(pos.id) + '" ' + (idx === 0 ? "disabled " : "") + 'aria-label="Move position up">↑</button>' +
          '<button type="button" class="btn btn-ghost btn-sm" data-move-pos="1" data-pos-id="' + esc(pos.id) + '" ' + (idx === positions.length - 1 ? "disabled " : "") + 'aria-label="Move position down">↓</button>' +
          '<button type="button" class="btn btn-secondary btn-sm" data-edit-pos="' + esc(pos.id) + '">Edit</button>' +
          '<button type="button" class="btn btn-danger btn-sm" data-delete-pos="' + esc(pos.id) + '">Delete</button>' +
          "</div>" +
          "</div>"
        );
      }).join("");
    }

    // Render Candidates Table
    if (candidates.length === 0) {
      candTbody.innerHTML =
        '<tr><td colspan="5"><div class="empty-state"><h3>No candidates yet</h3><p>Click "Add candidate" to nominate a student for this election.</p></div></td></tr>';
    } else {
      candTbody.innerHTML = candidates.map(function (c) {
        const pos = state.positions.find(function (p) { return p.id === c.positionId; });
        return (
          "<tr>" +
          '<td><div class="student-cell"><span class="avatar-badge" style="background-color:' + esc(c.color) + ';">' + ui.renderAvatarContent(c, false) + "</span><strong>" + esc(c.name) + "</strong></div></td>" +
          "<td>" + esc(pos ? pos.title : "Unassigned") + "</td>" +
          "<td>" + esc(c.department) + " · " + esc(c.year) + "</td>" +
          "<td>" + (c.votes || 0).toLocaleString() + "</td>" +
          '<td><div class="row-actions">' +
          '<button type="button" class="btn btn-secondary btn-sm" data-edit-cand="' + esc(c.id) + '">Edit</button>' +
          '<button type="button" class="btn btn-danger btn-sm" data-delete-cand="' + esc(c.id) + '">Delete</button>' +
          "</div></td>" +
          "</tr>"
        );
      }).join("");
    }

    // Render Student Candidate Applications Table
    if (appTbody) {
      if (elecApps.length === 0) {
        appTbody.innerHTML =
          '<tr><td colspan="5"><div class="empty-state"><h3>No student applications yet</h3><p>Edit a position and check "Post for student applications" to invite students to apply.</p></div></td></tr>';
      } else {
        appTbody.innerHTML = elecApps.map(function (a) {
          const pos = state.positions.find(function (p) { return p.id === a.positionId; });
          const actHtml = a.status === "Pending"
            ? '<button type="button" class="btn btn-secondary btn-sm" data-app-act="Rejected" data-app-id="' + esc(a.id) + '">Reject</button>' +
              '<button type="button" class="btn btn-primary btn-sm" data-app-act="Approved" data-app-id="' + esc(a.id) + '">Approve</button>'
            : ui.statusBadgeHtml(a.status);
          return (
            "<tr>" +
            '<td><div class="student-cell"><span class="avatar-badge">' + ui.renderAvatarContent(a, false) + "</span><div><strong>" + esc(a.name) + "</strong><br><small>" + esc(a.studentId) + "</small></div></div></td>" +
            "<td>" + esc(pos ? pos.title : "Position") + "</td>" +
            "<td>" + esc(a.department) + " · GPA " + esc(a.gpa || "3.50") + "<br><small>" + esc((a.manifesto || "").slice(0, 56)) + "…</small></td>" +
            "<td>" + ui.statusBadgeHtml(a.status) + "</td>" +
            '<td><div class="row-actions">' + actHtml + "</div></td>" +
            "</tr>"
          );
        }).join("");

        appTbody.querySelectorAll("[data-app-act]").forEach(function (btn) {
          btn.addEventListener("click", function () {
            const id = btn.getAttribute("data-app-id");
            const decision = btn.getAttribute("data-app-act");
            window.SecureVoteData.reviewCandidateApplication(id, decision).then(function (updated) {
              if (!updated) return;
              ui.showToast(
                decision === "Approved"
                  ? updated.name + " approved and added to the ballot!"
                  : updated.name + "'s application rejected",
                decision === "Approved" ? "success" : "default"
              );
              renderPositionsAndCandidates();
            }).catch(function (error) {
              ui.showToast(error.message, "error");
            });
          });
        });
      }
    }

    // Bind position Move Up / Down
    posListEl.querySelectorAll("[data-move-pos]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const id = btn.getAttribute("data-pos-id");
        const delta = parseInt(btn.getAttribute("data-move-pos"), 10);
        const st = window.SecureVoteData.getState();
        const ordered = st.positions
          .filter(function (p) { return p.electionId === electionId; })
          .sort(function (a, b) { return a.order - b.order; });
        const idx = ordered.findIndex(function (p) { return p.id === id; });
        const swapIdx = idx + delta;
        if (idx < 0 || swapIdx < 0 || swapIdx >= ordered.length) return;
        const reordered = ordered.slice();
        const temp = reordered[idx];
        reordered[idx] = reordered[swapIdx];
        reordered[swapIdx] = temp;
        window.SecureVoteData.api("position_reorder", {
          electionId: electionId,
          positionIds: reordered.map(function (position) { return position.id; })
        }).then(renderPositionsAndCandidates).catch(function (error) {
          window.SecureVoteUI.showToast(error.message, "error");
        });
      });
    });

    // Bind position Edit / Delete
    posListEl.querySelectorAll("[data-edit-pos]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        openPositionModal(btn.getAttribute("data-edit-pos"), btn);
      });
    });

    posListEl.querySelectorAll("[data-delete-pos]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const id = btn.getAttribute("data-delete-pos");
        const target = window.SecureVoteData.getState().positions.find(function (p) { return p.id === id; });
        if (!target) return;
        window.SecureVoteData.api("position_delete", { positionId: id }).then(function () {
          window.SecureVoteUI.showToast("Position deleted", "default");
          renderPositionsAndCandidates();
        }).catch(function (error) {
          window.SecureVoteUI.showToast(error.message, "error");
        });
      });
    });

    // Bind candidate Edit / Delete
    candTbody.querySelectorAll("[data-edit-cand]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        openCandidateModal(btn.getAttribute("data-edit-cand"), btn);
      });
    });

    candTbody.querySelectorAll("[data-delete-cand]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const id = btn.getAttribute("data-delete-cand");
        const target = window.SecureVoteData.getState().candidates.find(function (c) { return c.id === id; });
        if (!target) return;
        window.SecureVoteData.api("candidate_delete", { candidateId: id }).then(function () {
          window.SecureVoteUI.showToast("Candidate removed", "default");
          renderPositionsAndCandidates();
        }).catch(function (error) {
          window.SecureVoteUI.showToast(error.message, "error");
        });
      });
    });
  }

  /**
   * Opens the Add/Edit Position modal.
   * @param {string|null} posId - Position ID or null for new.
   * @param {HTMLElement} triggerEl - Trigger button.
   */
  function openPositionModal(posId, triggerEl) {
    editingPositionId = posId;
    const state = window.SecureVoteData.getState();
    const pos = posId ? state.positions.find(function (p) { return p.id === posId; }) : null;

    document.getElementById("position-modal-title").textContent = pos ? "Edit position" : "Add position";
    document.getElementById("pos-title-input").value = pos ? pos.title : "";
    document.getElementById("pos-max-input").value = pos ? String(pos.maxChoices || 1) : "1";
    const accBox = document.getElementById("pos-accepting-input");
    const reqInput = document.getElementById("pos-requirements-input");
    if (accBox) accBox.checked = pos ? Boolean(pos.acceptingApplications) : true;
    if (reqInput) reqInput.value = pos ? (pos.applicationRequirements || "") : "Minimum GPA 3.00 · Regular student";
    window.SecureVoteUI.openModal("position-modal", triggerEl);
  }

  /**
   * Opens the Add/Edit Candidate modal and populates the position dropdown and photo preview.
   * @param {string|null} candId - Candidate ID or null for new.
   * @param {HTMLElement} triggerEl - Trigger button.
   */
  function openCandidateModal(candId, triggerEl) {
    editingCandidateId = candId;
    const state = window.SecureVoteData.getState();
    const electionId = document.getElementById("admin-cand-election-select").value;
    const positions = state.positions.filter(function (p) { return p.electionId === electionId; });
    const posSelect = document.getElementById("cand-position-input");
    posSelect.innerHTML = positions.map(function (p) {
      return '<option value="' + window.SecureVoteUI.escapeHtml(p.id) + '">' + window.SecureVoteUI.escapeHtml(p.title) + "</option>";
    }).join("");

    const cand = candId ? state.candidates.find(function (c) { return c.id === candId; }) : null;
    document.getElementById("candidate-modal-title").textContent = cand ? "Edit candidate" : "Add candidate";
    document.getElementById("cand-name-input").value = cand ? cand.name : "";
    if (cand) posSelect.value = cand.positionId;
    document.getElementById("cand-dept-input").value = cand ? cand.department : "Computer Science";
    document.getElementById("cand-year-input").value = cand ? cand.year : "4th year";
    document.getElementById("cand-gpa-input").value = cand ? (cand.gpa || "3.75") : "3.75";
    document.getElementById("cand-manifesto-input").value = cand ? cand.manifesto : "";
    document.getElementById("cand-priorities-input").value = cand ? (cand.priorities || "") : "";

    candPhotoDataUrl = cand && cand.photo ? cand.photo : "";
    const photoInput = document.getElementById("cand-photo-input");
    if (photoInput) photoInput.value = "";
    if (candPhotoWidget) {
      candPhotoWidget.updatePreview(candPhotoDataUrl, cand ? cand.initials : "SV");
    }

    window.SecureVoteUI.openModal("candidate-modal", triggerEl);
  }

  /**
   * Initializes the Admin Positions & Candidates page.
   */
  function initAdminCandidates() {
    const posListEl = document.getElementById("admin-positions-list");
    if (!posListEl) return;

    candPhotoWidget = window.SecureVoteUI.bindPhotoUploadWidget({
      inputId: "cand-photo-input",
      previewId: "cand-photo-preview",
      clearBtnId: "cand-photo-clear",
      onChange: function (url) { candPhotoDataUrl = url; },
      getInitials: function () {
        return window.SecureVoteData.makeInitials(document.getElementById("cand-name-input").value);
      }
    });

    renderPositionsAndCandidates();

    document.getElementById("admin-cand-election-select")?.addEventListener("change", renderPositionsAndCandidates);
    document.getElementById("admin-cand-search-input")?.addEventListener("input", renderPositionsAndCandidates);

    document.querySelectorAll("[data-cand-tab]").forEach(function (tabBtn) {
      tabBtn.addEventListener("click", function () {
        activeCandTab = tabBtn.getAttribute("data-cand-tab");
        document.querySelectorAll("[data-cand-tab]").forEach(function (b) {
          b.classList.toggle("active", b === tabBtn);
        });
        renderPositionsAndCandidates();
      });
    });

    const addPosBtn = document.getElementById("add-position-btn");
    if (addPosBtn) {
      addPosBtn.addEventListener("click", function () {
        openPositionModal(null, addPosBtn);
      });
    }

    const addCandBtn = document.getElementById("add-candidate-btn");
    if (addCandBtn) {
      addCandBtn.addEventListener("click", function () {
        const electionId = document.getElementById("admin-cand-election-select").value;
        const hasPos = window.SecureVoteData.getState().positions.some(function (p) { return p.electionId === electionId; });
        if (!hasPos) {
          window.SecureVoteUI.showToast("Create a position first before adding a candidate.", "error");
          return;
        }
        openCandidateModal(null, addCandBtn);
      });
    }

    document.getElementById("position-modal-form")?.addEventListener("submit", async function (event) {
      event.preventDefault();
      const title = document.getElementById("pos-title-input").value.trim();
      const maxChoices = parseInt(document.getElementById("pos-max-input").value, 10) || 1;
      const acceptingApplications = Boolean(document.getElementById("pos-accepting-input")?.checked);
      const applicationRequirements = (document.getElementById("pos-requirements-input")?.value || "").trim();
      const electionId = document.getElementById("admin-cand-election-select").value;
      if (!title) {
        window.SecureVoteUI.showToast("Position title is required.", "error");
        return;
      }

      try {
        await window.SecureVoteData.api("position_save", {
          positionId: editingPositionId,
          electionId: electionId,
          title: title,
          maxChoices: maxChoices,
          acceptingApplications: acceptingApplications,
          applicationRequirements: applicationRequirements
        });
        window.SecureVoteUI.closeModal("position-modal");
        window.SecureVoteUI.showToast(editingPositionId ? "Position updated" : "Position added", "success");
        renderPositionsAndCandidates();
      } catch (error) {
        window.SecureVoteUI.showToast(error.message, "error");
      }
    });

    document.getElementById("candidate-modal-form")?.addEventListener("submit", async function (event) {
      event.preventDefault();
      const name = document.getElementById("cand-name-input").value.trim();
      const positionId = document.getElementById("cand-position-input").value;
      const department = document.getElementById("cand-dept-input").value;
      const year = document.getElementById("cand-year-input").value;
      const gpa = document.getElementById("cand-gpa-input").value.trim() || "3.75";
      const manifesto = document.getElementById("cand-manifesto-input").value.trim();
      const priorities = document.getElementById("cand-priorities-input").value.trim() || "Student representation and campus service improvements.";
      if (!name || !manifesto) {
        window.SecureVoteUI.showToast("Candidate name and manifesto are required.", "error");
        return;
      }

      const state = window.SecureVoteData.getState();
      const palette = ["#E6F1EE", "#F5EDE2", "#EBEAF0", "#EAF0E3", "#F3E9E5"];
      const existingCandidate = editingCandidateId
        ? state.candidates.find(function (candidate) { return candidate.id === editingCandidateId; })
        : null;
      try {
        await window.SecureVoteData.api("candidate_save", {
          candidateId: editingCandidateId,
          positionId: positionId,
          name: name,
          department: department,
          year: year,
          gpa: gpa,
          color: existingCandidate ? existingCandidate.color : palette[state.candidates.length % palette.length],
          manifesto: manifesto,
          priorities: priorities,
          photo: candPhotoDataUrl
        });
        window.SecureVoteUI.closeModal("candidate-modal");
        window.SecureVoteUI.showToast(editingCandidateId ? "Candidate updated" : "Candidate added", "success");
        activeCandTab = "candidates";
        document.querySelectorAll("[data-cand-tab]").forEach(function (b) {
          b.classList.toggle("active", b.getAttribute("data-cand-tab") === "candidates");
        });
        renderPositionsAndCandidates();
      } catch (error) {
        window.SecureVoteUI.showToast(error.message, "error");
      }
    });
  }

  /* ========================================================================
     5. Admin Announcements
     ======================================================================== */

  /**
   * Renders the list of announcements on admin/announcements.html.
   */
  function renderAnnouncementsList() {
    const listEl = document.getElementById("admin-announcements-list");
    if (!listEl) return;

    const state = window.SecureVoteData.getState();
    const ui = window.SecureVoteUI;
    const esc = ui.escapeHtml;

    if (state.announcements.length === 0) {
      listEl.innerHTML =
        '<div class="card empty-state">' +
        "<h3>No announcements yet</h3>" +
        "<p>Post updates to inform students about voting hours, debates, and deadlines.</p>" +
        "</div>";
      return;
    }

    listEl.innerHTML = state.announcements.map(function (ann) {
      return (
        '<div class="card announcement-row">' +
        '<span class="announce-icon"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 11 16-6v14L3 13z"/><path d="m7 14 1 6h4l-1-7"/></svg></span>' +
        "<div><h3>" + esc(ann.title) + "</h3><p>" + esc(ann.dateLabel) + "</p></div>" +
        ui.statusBadgeHtml(ann.status) +
        '<div class="row-actions">' +
        '<button type="button" class="btn btn-secondary btn-sm" data-edit-ann="' + esc(ann.id) + '">Edit</button>' +
        '<button type="button" class="btn btn-danger btn-sm" data-delete-ann="' + esc(ann.id) + '">Delete</button>' +
        "</div>" +
        "</div>"
      );
    }).join("");

    listEl.querySelectorAll("[data-edit-ann]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        openAnnouncementModal(btn.getAttribute("data-edit-ann"), btn);
      });
    });

    listEl.querySelectorAll("[data-delete-ann]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const id = btn.getAttribute("data-delete-ann");
        const target = window.SecureVoteData.getState().announcements.find(function (a) { return a.id === id; });
        if (!target) return;
        window.SecureVoteData.api("announcement_delete", { announcementId: id }).then(function () {
          window.SecureVoteUI.showToast("Announcement deleted", "default");
          renderAnnouncementsList();
        }).catch(function (error) {
          window.SecureVoteUI.showToast(error.message, "error");
        });
      });
    });
  }

  /**
   * Opens the Create/Edit Announcement modal.
   * @param {string|null} annId - Existing announcement ID or null for new.
   * @param {HTMLElement} triggerEl - Trigger button.
   */
  function openAnnouncementModal(annId, triggerEl) {
    editingAnnouncementId = annId;
    const state = window.SecureVoteData.getState();
    const ann = annId ? state.announcements.find(function (a) { return a.id === annId; }) : null;

    document.getElementById("announcement-modal-title").textContent = ann ? "Edit announcement" : "New announcement";
    document.getElementById("ann-title-input").value = ann ? ann.title : "";
    document.getElementById("ann-body-input").value = ann ? ann.body : "";
    document.getElementById("ann-status-input").value = ann ? ann.status : "Published";
    window.SecureVoteUI.openModal("announcement-modal", triggerEl);
  }

  /**
   * Initializes the Admin Announcements page.
   */
  function initAdminAnnouncements() {
    const listEl = document.getElementById("admin-announcements-list");
    if (!listEl) return;

    renderAnnouncementsList();

    const newBtn = document.getElementById("new-announcement-btn");
    if (newBtn) {
      newBtn.addEventListener("click", function () {
        openAnnouncementModal(null, newBtn);
      });
    }

    document.getElementById("announcement-modal-form")?.addEventListener("submit", async function (event) {
      event.preventDefault();
      const title = document.getElementById("ann-title-input").value.trim();
      const body = document.getElementById("ann-body-input").value.trim();
      const status = document.getElementById("ann-status-input").value;

      if (!title || !body) {
        window.SecureVoteUI.showToast("Please fill in both title and message.", "error");
        return;
      }

      try {
        await window.SecureVoteData.api("announcement_save", {
          announcementId: editingAnnouncementId,
          title: title,
          body: body,
          status: status,
          icon: "megaphone"
        });
        window.SecureVoteUI.closeModal("announcement-modal");
        window.SecureVoteUI.showToast(editingAnnouncementId ? "Announcement updated" : "Announcement saved", "success");
        renderAnnouncementsList();
      } catch (error) {
        window.SecureVoteUI.showToast(error.message, "error");
      }
    });
  }

  /* ========================================================================
     6. Admin Reports & Audit Log (Search, Filter, Export CSV)
     ======================================================================== */

  /**
   * Returns the filtered audit log records based on search, category, and date range inputs.
   * @returns {Array} Filtered audit log entries.
   */
  function getFilteredAuditLogs() {
    const state = window.SecureVoteData.getState();
    const query = (document.getElementById("audit-search-input")?.value || "").trim().toLowerCase();
    const category = document.getElementById("audit-category-filter")?.value || "All";
    const daysLimit = parseInt(document.getElementById("audit-range-filter")?.value || "30", 10);

    return state.auditLogs.filter(function (log) {
      const matchesQuery = !query ||
        log.user.toLowerCase().indexOf(query) !== -1 ||
        log.action.toLowerCase().indexOf(query) !== -1 ||
        log.details.toLowerCase().indexOf(query) !== -1;
      const matchesCat = category === "All" || log.category === category;
      const matchesRange = (log.daysAgo || 0) <= daysLimit;
      return matchesQuery && matchesCat && matchesRange;
    });
  }

  /**
   * Renders the audit log table rows or an empty state if no rows match.
   */
  function renderAuditLogsTable() {
    const tbody = document.getElementById("audit-logs-tbody");
    const emptyEl = document.getElementById("audit-empty-state");
    if (!tbody) return;

    const logs = getFilteredAuditLogs();
    const esc = window.SecureVoteUI.escapeHtml;

    if (logs.length === 0) {
      tbody.innerHTML = "";
      if (emptyEl) emptyEl.classList.remove("hidden");
      return;
    }

    if (emptyEl) emptyEl.classList.add("hidden");

    tbody.innerHTML = logs.map(function (log) {
      return (
        "<tr>" +
        "<td>" + esc(log.timestamp) + "</td>" +
        "<td><strong>" + esc(log.user) + "</strong></td>" +
        "<td>" + esc(log.action) + "</td>" +
        "<td>" + esc(log.details) + "</td>" +
        "</tr>"
      );
    }).join("");
  }

  /**
   * Exports the currently filtered audit log entries as a downloadable CSV file.
   */
  function exportAuditLogsCsv() {
    const logs = getFilteredAuditLogs();
    if (logs.length === 0) {
      window.SecureVoteUI.showToast("No audit log records to export.", "error");
      return;
    }

    const escapeCsv = function (val) {
      return '"' + String(val == null ? "" : val).replace(/"/g, '""') + '"';
    };

    const header = ["Date & time", "User", "Action", "Details", "Category"];
    const rows = logs.map(function (l) {
      return [l.timestamp, l.user, l.action, l.details, l.category].map(escapeCsv).join(",");
    });

    const csvContent = [header.map(escapeCsv).join(",")].concat(rows).join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = window.URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.href = url;
    link.download = "securevote-audit-log.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);

    window.SecureVoteUI.showToast("Exported " + logs.length + " audit records to CSV", "success");
  }

  /**
   * Exports official candidate vote totals across all elections as a CSV file.
   */
  function exportResultsCsv() {
    const state = window.SecureVoteData.getState();
    const escapeCsv = function (val) {
      return '"' + String(val == null ? "" : val).replace(/"/g, '""') + '"';
    };

    const header = ["Election", "Status", "Position", "Candidate", "Department", "Votes"];
    const rows = state.candidates.map(function (c) {
      const elec = state.elections.find(function (e) { return e.id === c.electionId; });
      const pos = state.positions.find(function (p) { return p.id === c.positionId; });
      return [
        elec ? elec.title : c.electionId,
        elec ? elec.status : "",
        pos ? pos.title : c.positionId,
        c.name,
        c.department,
        c.votes || 0
      ].map(escapeCsv).join(",");
    });

    const csvContent = [header.map(escapeCsv).join(",")].concat(rows).join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = window.URL.createObjectURL(blob);

    const link = document.createElement("a");
    link.href = url;
    link.download = "securevote-election-results.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);

    window.SecureVoteUI.showToast("Exported official election results to CSV", "success");
  }

  /**
   * Initializes the Admin Reports & Audit Log page.
   */
  function initAdminReports() {
    const tbody = document.getElementById("audit-logs-tbody");
    if (!tbody) return;

    const state = window.SecureVoteData.getState();
    const elecCountEl = document.getElementById("report-total-elections");
    const recCountEl = document.getElementById("report-total-receipts");
    const logCountEl = document.getElementById("report-total-logs");
    if (elecCountEl) elecCountEl.textContent = String(state.elections.length);
    if (recCountEl) recCountEl.textContent = String(state.receipts.length);
    if (logCountEl) logCountEl.textContent = String(state.auditLogs.length);

    window.SecureVoteUI.withSkeleton(tbody, renderAuditLogsTable, 140);

    document.getElementById("audit-search-input")?.addEventListener("input", renderAuditLogsTable);
    document.getElementById("audit-category-filter")?.addEventListener("change", renderAuditLogsTable);
    document.getElementById("audit-range-filter")?.addEventListener("change", renderAuditLogsTable);
    document.getElementById("export-csv-btn")?.addEventListener("click", exportAuditLogsCsv);
    document.getElementById("export-results-csv-btn")?.addEventListener("click", exportResultsCsv);
  }

  document.addEventListener("DOMContentLoaded", function () {
    Promise.all([
      window.SecureVoteUI.whenSessionReady(),
      window.SecureVoteData.ready
    ]).then(function () {
      initAdminDashboard();
      initAdminElections();
      initAdminCandidates();
      initAdminAnnouncements();
      initAdminReports();
    }).catch(function (error) {
      window.SecureVoteUI.showToast("Could not load election data: " + error.message, "error");
    });
  });
})(window, document);
