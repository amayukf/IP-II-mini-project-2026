/**
 * SecureVote - Chart.js Visualizations (Phase 1)
 * ----------------------------------------------
 * Renders candidate bar charts, voter turnout doughnut chart, departmental
 * turnout breakdown, results embargo enforcement, and winner/tie certification.
 */

(function (window, document) {
  "use strict";

  let barChartInstance = null;
  let pieChartInstance = null;
  let deptChartInstance = null;
  let activityChartInstance = null;

  /**
   * Reads the current CSS variables so Chart.js labels and bars match light or dark mode.
   * @returns {object} Theme color tokens.
   */
  function getThemeColors() {
    const styles = window.getComputedStyle(document.documentElement);
    return {
      primary: styles.getPropertyValue("--primary").trim() || "#0F5C4D",
      accent: styles.getPropertyValue("--accent").trim() || "#D9A441",
      warning: styles.getPropertyValue("--warning").trim() || "#B7791F",
      muted: styles.getPropertyValue("--muted").trim() || "#5C6370",
      text: styles.getPropertyValue("--text").trim() || "#1B1F23",
      border: styles.getPropertyValue("--border").trim() || "#E5E3DD",
      surfaceMuted: styles.getPropertyValue("--surface-muted").trim() || "#F1F1EF",
      tint: styles.getPropertyValue("--primary-tint").trim() || "#E6F1EE"
    };
  }

  /**
   * Updates the Winner / Tie / Embargo certification banner at the top of results.html.
   * @param {object} election - Active election object.
   * @param {object|null} position - Selected position object.
   * @param {Array} sortedCandidates - Candidates sorted descending by votes.
   * @param {number} totalVotes - Total votes for the selected position.
   * @param {boolean} isEmbargoed - True when resultsVisibility === "after" and election is not Closed.
   */
  function updateCertificationBanner(election, position, sortedCandidates, totalVotes, isEmbargoed) {
    const banner = document.getElementById("results-certification-banner");
    const eyebrow = document.getElementById("cert-banner-eyebrow");
    const title = document.getElementById("cert-banner-title");
    const desc = document.getElementById("cert-banner-desc");
    if (!banner || !eyebrow || !title || !desc) return;

    banner.classList.remove("tie", "embargo", "hidden");

    if (isEmbargoed) {
      banner.classList.add("embargo");
      eyebrow.textContent = "RESULTS EMBARGO ACTIVE";
      title.textContent = "Candidate standings are hidden until polls close";
      desc.textContent = "This election is configured to release candidate totals only after voting closes (" + election.periodLabel + ").";
      return;
    }

    if (election.status === "Closed" && sortedCandidates.length > 0 && totalVotes > 0) {
      const top = sortedCandidates[0];
      const second = sortedCandidates[1];
      if (second && (top.votes || 0) === (second.votes || 0)) {
        banner.classList.add("tie");
        eyebrow.textContent = "TIE DETECTED · RUNOFF REQUIRED";
        title.textContent = "Tied for " + (position ? position.title : "Position");
        desc.textContent = top.name + " and " + second.name + " are tied at " + (top.votes || 0).toLocaleString() + " votes each. A runoff election is required.";
      } else {
        const pct = ((top.votes / totalVotes) * 100).toFixed(1);
        const margin = second ? ((top.votes || 0) - (second.votes || 0)) : (top.votes || 0);
        eyebrow.textContent = "OFFICIAL WINNER CERTIFIED";
        title.textContent = top.name + " elected " + (position ? position.title : "");
        desc.textContent = "Won with " + (top.votes || 0).toLocaleString() + " votes (" + pct + "%), leading by " + margin.toLocaleString() + " votes.";
      }
      return;
    }

    banner.classList.add("hidden");
  }

  /**
   * Renders the Chart.js horizontal bar chart for turnout across campus departments.
   */
  function renderDepartmentTurnoutChart(electionId) {
    const canvas = document.getElementById("results-dept-chart");
    if (!canvas) return;

    const state = window.SecureVoteData.getState();
    const rows = (state.departmentTurnout || []).filter(function (row) {
      return electionId != null && row.electionId === String(electionId);
    }).slice().sort(function (a, b) {
      const pctA = a.eligible > 0 ? (a.voted / a.eligible) : 0;
      const pctB = b.eligible > 0 ? (b.voted / b.eligible) : 0;
      return pctB - pctA;
    });

    const chartWrap = document.getElementById("department-turnout-chart-wrap");
    const emptyState = document.getElementById("department-turnout-empty");
    const countBadge = document.getElementById("department-count-badge");
    if (countBadge) countBadge.textContent = rows.length + (rows.length === 1 ? " department" : " departments");
    if (rows.length === 0 || typeof window.Chart === "undefined") {
      if (deptChartInstance) {
        deptChartInstance.destroy();
        deptChartInstance = null;
      }
      if (chartWrap) chartWrap.classList.add("hidden");
      if (emptyState) {
        emptyState.classList.remove("hidden");
        if (typeof window.Chart === "undefined" && rows.length > 0) {
          emptyState.innerHTML = "<p>The chart could not be loaded.</p>";
        }
      }
      return;
    }
    if (chartWrap) chartWrap.classList.remove("hidden");
    if (emptyState) emptyState.classList.add("hidden");

    const colors = getThemeColors();
    const labels = rows.map(function (r) { return r.department; });
    const pcts = rows.map(function (r) {
      return r.eligible > 0 ? Number(((r.voted / r.eligible) * 100).toFixed(1)) : 0;
    });

    if (deptChartInstance) deptChartInstance.destroy();
    deptChartInstance = new window.Chart(canvas.getContext("2d"), {
      type: "bar",
      data: {
        labels: labels,
        datasets: [
          {
            label: "Turnout %",
            data: pcts,
            backgroundColor: colors.primary,
            borderRadius: 5,
            barThickness: 18
          }
        ]
      },
      options: {
        indexAxis: "y",
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: function (ctx) {
                const row = rows[ctx.dataIndex];
                return " " + ctx.parsed.x + "% (" + row.voted.toLocaleString() + " / " + row.eligible.toLocaleString() + " students)";
              }
            }
          }
        },
        scales: {
          x: {
            beginAtZero: true,
            max: 100,
            grid: { color: colors.border },
            ticks: {
              color: colors.muted,
              font: { family: "Inter", size: 11 },
              callback: function (val) { return val + "%"; }
            }
          },
          y: {
            grid: { display: false },
            ticks: { color: colors.text, font: { family: "Inter", size: 11 } }
          }
        }
      }
    });
  }

  /**
   * Populates the Election selector and Position selector on results.html,
   * then draws the Bar Chart, Doughnut Turnout Chart, Department Turnout Chart,
   * and ranked breakdown (respecting results embargo).
   * @param {boolean} [resetPosition=false] - Whether to reset position dropdown to first position.
   */
  function renderResultsPage(resetPosition) {
    const barCanvas = document.getElementById("results-bar-chart");
    const pieCanvas = document.getElementById("results-pie-chart");
    const posSelect = document.getElementById("results-position-select");
    const elecSelect = document.getElementById("results-election-select");
    if (!barCanvas || !pieCanvas || !posSelect) return;

    const state = window.SecureVoteData.getState();
    const esc = window.SecureVoteUI.escapeHtml;

    // Populate Election selector once
    if (elecSelect && elecSelect.options.length === 0) {
      const params = new URLSearchParams(window.location.search);
      const paramElecId = params.get("election");
      if (state.elections.length === 0) {
        const emptyOption = document.createElement("option");
        emptyOption.value = "";
        emptyOption.textContent = "No elections available";
        elecSelect.appendChild(emptyOption);
        elecSelect.disabled = true;
      }
      state.elections.forEach(function (e) {
        const opt = document.createElement("option");
        opt.value = e.id;
        opt.textContent = e.title + " (" + e.status + ")";
        elecSelect.appendChild(opt);
      });
      if (paramElecId && state.elections.some(function (e) { return e.id === paramElecId; })) {
        elecSelect.value = paramElecId;
      } else {
        const openElec = state.elections.find(function (e) { return e.status === "Open"; }) || state.elections[0];
        if (openElec) elecSelect.value = openElec.id;
      }
    }

    const selectedElecId = elecSelect ? elecSelect.value : "";
    const election = state.elections.find(function (e) { return e.id === selectedElecId; }) || state.elections[0];
    if (!election) {
      const subtitleEl = document.getElementById("results-subtitle");
      const eyebrowEl = document.getElementById("results-eyebrow");
      const badgeEl = document.getElementById("results-status-badge");
      const breakdownEl = document.getElementById("results-breakdown");
      const barWrapEl = document.getElementById("results-bar-wrap");
      const pieWrapEl = document.getElementById("results-pie-wrap");
      const pieEmptyEl = document.getElementById("results-pie-empty");
      const turnoutLegendEl = document.getElementById("results-turnout-legend");
      const embargoPanel = document.getElementById("results-embargo-panel");
      const certificationBanner = document.getElementById("results-certification-banner");
      if (subtitleEl) subtitleEl.textContent = "Results will appear after an election is created.";
      if (eyebrowEl) eyebrowEl.textContent = "NO ELECTIONS";
      if (badgeEl) badgeEl.textContent = "No elections";
      if (document.getElementById("results-votes-cast")) document.getElementById("results-votes-cast").textContent = "0";
      if (document.getElementById("results-eligible")) document.getElementById("results-eligible").textContent = "No voter data available";
      if (document.getElementById("results-closes")) document.getElementById("results-closes").textContent = "—";
      if (document.getElementById("results-closes-note")) document.getElementById("results-closes-note").textContent = "Not scheduled";
      if (document.getElementById("results-turnout-pct")) document.getElementById("results-turnout-pct").textContent = "0%";
      if (document.getElementById("legend-voted-count")) document.getElementById("legend-voted-count").textContent = "0";
      if (document.getElementById("legend-not-voted-count")) document.getElementById("legend-not-voted-count").textContent = "0";
      if (document.getElementById("results-position-eyebrow")) document.getElementById("results-position-eyebrow").textContent = "NO POSITIONS";
      if (posSelect) {
        posSelect.innerHTML = '<option value="">No positions available</option>';
        posSelect.disabled = true;
      }
      if (barWrapEl) barWrapEl.classList.add("hidden");
      if (pieWrapEl) pieWrapEl.classList.add("hidden");
      if (pieEmptyEl) pieEmptyEl.classList.remove("hidden");
      if (turnoutLegendEl) turnoutLegendEl.classList.add("hidden");
      if (embargoPanel) embargoPanel.classList.add("hidden");
      if (certificationBanner) certificationBanner.classList.add("hidden");
      if (breakdownEl) {
        breakdownEl.classList.remove("hidden");
        breakdownEl.innerHTML = '<div class="empty-state"><h3>No results available</h3><p>Election results will appear here after an election is created and ballots are recorded.</p></div>';
      }
      if (barChartInstance) {
        barChartInstance.destroy();
        barChartInstance = null;
      }
      if (pieChartInstance) {
        pieChartInstance.destroy();
        pieChartInstance = null;
      }
      renderDepartmentTurnoutChart(null);
      return;
    }
    if (posSelect) posSelect.disabled = false;
    const pieWrapEl = document.getElementById("results-pie-wrap");
    const pieEmptyEl = document.getElementById("results-pie-empty");
    const turnoutLegendEl = document.getElementById("results-turnout-legend");
    if (pieWrapEl) pieWrapEl.classList.remove("hidden");
    if (pieEmptyEl) pieEmptyEl.classList.add("hidden");
    if (turnoutLegendEl) turnoutLegendEl.classList.remove("hidden");
    const positions = state.positions
      .filter(function (p) { return p.electionId === election.id; })
      .sort(function (a, b) { return a.order - b.order; });

    const isEmbargoed = election.resultsVisibility === "after" && election.status !== "Closed";

    // Update page subtitle & badge
    const subtitleEl = document.getElementById("results-subtitle");
    const eyebrowEl = document.getElementById("results-eyebrow");
    const badgeEl = document.getElementById("results-status-badge");
    if (subtitleEl) subtitleEl.textContent = election.title + " · " + election.periodLabel;
    if (eyebrowEl) eyebrowEl.textContent = election.status === "Closed" ? "FINAL CERTIFIED RESULTS" : (isEmbargoed ? "TURNOUT ONLY · EMBARGOED" : "LIVE RESULTS");
    if (badgeEl) badgeEl.innerHTML = window.SecureVoteUI.statusBadgeHtml(election.status);
    if (document.getElementById("results-closes")) {
      document.getElementById("results-closes").textContent = election.status === "Closed" ? "Closed" : "Scheduled";
    }
    if (document.getElementById("results-closes-note")) {
      document.getElementById("results-closes-note").textContent = election.periodLabel;
    }

    // Populate or refresh Position selector when election changes
    if (resetPosition || posSelect.options.length === 0) {
      posSelect.innerHTML = "";
      positions.forEach(function (pos) {
        const opt = document.createElement("option");
        opt.value = pos.id;
        opt.textContent = pos.title;
        posSelect.appendChild(opt);
      });
    }

    const selectedPosId = posSelect.value || (positions[0] && positions[0].id);
    const selectedPos = positions.find(function (p) { return p.id === selectedPosId; }) || positions[0];
    const posCandidates = selectedPos
      ? state.candidates
          .filter(function (c) { return c.positionId === selectedPos.id; })
          .slice()
          .sort(function (a, b) { return (b.votes || 0) - (a.votes || 0); })
      : [];

    const candidateVotesForPosition = posCandidates.reduce(function (sum, c) {
      return sum + (c.votes || 0);
    }, 0);
    const totalVotesForPos = isEmbargoed
      ? (Number(election.votesCast) || 0)
      : candidateVotesForPosition;

    const eligible = election.eligibleVoters || 0;
    const turnoutPct = eligible > 0 ? ((totalVotesForPos / eligible) * 100).toFixed(1) : "0.0";
    const remainingVoters = Math.max(0, eligible - totalVotesForPos);

    // Update summary KPIs
    const castEl = document.getElementById("results-votes-cast");
    const eligibleEl = document.getElementById("results-eligible");
    const turnoutEl = document.getElementById("results-turnout-pct");
    const votedLegendEl = document.getElementById("legend-voted-count");
    const notVotedLegendEl = document.getElementById("legend-not-voted-count");
    const posHeadingEl = document.getElementById("results-position-eyebrow");

    if (castEl) castEl.textContent = totalVotesForPos.toLocaleString();
    if (eligibleEl) eligibleEl.textContent = "of " + eligible.toLocaleString() + " eligible";
    if (turnoutEl) turnoutEl.textContent = turnoutPct + "%";
    if (votedLegendEl) votedLegendEl.textContent = totalVotesForPos.toLocaleString();
    if (notVotedLegendEl) notVotedLegendEl.textContent = remainingVoters.toLocaleString();
    if (posHeadingEl) posHeadingEl.textContent = selectedPos ? selectedPos.title.toUpperCase() : "NO POSITIONS";

    updateCertificationBanner(election, selectedPos, posCandidates, totalVotesForPos, isEmbargoed);

    // Toggle embargo state on standings card
    const barWrapEl = document.getElementById("results-bar-wrap");
    const breakdownEl = document.getElementById("results-breakdown");
    const embargoPanel = document.getElementById("results-embargo-panel");

    if (barWrapEl) barWrapEl.classList.toggle("hidden", isEmbargoed);
    if (breakdownEl) breakdownEl.classList.toggle("hidden", isEmbargoed);
    if (embargoPanel) embargoPanel.classList.toggle("hidden", !isEmbargoed);

    if (!isEmbargoed && breakdownEl) {
      if (posCandidates.length === 0) {
        breakdownEl.innerHTML = '<div class="empty-state"><h3>No results yet</h3><p>No candidates or votes recorded for this election.</p></div>';
      } else {
        breakdownEl.innerHTML = posCandidates.map(function (cand, idx) {
          const pct = totalVotesForPos > 0 ? Math.round(((cand.votes || 0) / totalVotesForPos) * 100) : 0;
          return (
            '<div>' +
            '<div class="result-row-summary">' +
            '<span class="result-rank">' + (idx + 1) + "</span>" +
            "<strong>" + esc(cand.name) + "</strong>" +
            '<span style="color:var(--muted);">' + (cand.votes || 0).toLocaleString() + " votes</span>" +
            "<strong>" + pct + "%</strong>" +
            "</div>" +
            '<div class="progress-bar" style="margin:6px 0 4px;"><i style="width:' + pct + '%;"></i></div>' +
            "</div>"
          );
        }).join("");
      }
    }

    renderDepartmentTurnoutChart(election.id);

    if (typeof window.Chart === "undefined") {
      return;
    }

    const colors = getThemeColors();

    if (!isEmbargoed) {
      const labels = posCandidates.map(function (c) { return c.name; });
      const voteValues = posCandidates.map(function (c) { return c.votes || 0; });
      const barColors = posCandidates.map(function (_, index) {
        if (index === 0) return colors.primary;
        if (index === 1) return colors.accent;
        return colors.muted;
      });

      if (barChartInstance) barChartInstance.destroy();
      barChartInstance = new window.Chart(barCanvas.getContext("2d"), {
        type: "bar",
        data: {
          labels: labels,
          datasets: [
            {
              label: "Votes",
              data: voteValues,
              backgroundColor: barColors,
              borderRadius: 6,
              maxBarThickness: 48
            }
          ]
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                label: function (ctx) {
                  const val = ctx.parsed.y || 0;
                  const pct = totalVotesForPos > 0 ? ((val / totalVotesForPos) * 100).toFixed(1) : "0.0";
                  return " " + val.toLocaleString() + " votes (" + pct + "%)";
                }
              }
            }
          },
          scales: {
            x: {
              grid: { display: false },
              ticks: { color: colors.text, font: { family: "Inter", size: 12 } }
            },
            y: {
              beginAtZero: true,
              grid: { color: colors.border },
              ticks: { color: colors.muted, font: { family: "Inter", size: 11 } }
            }
          }
        }
      });
    }

    if (pieChartInstance) pieChartInstance.destroy();
    pieChartInstance = new window.Chart(pieCanvas.getContext("2d"), {
      type: "doughnut",
      data: {
        labels: ["Voted", "Not yet voted"],
        datasets: [
          {
            data: [totalVotesForPos, remainingVoters],
            backgroundColor: [colors.primary, colors.surfaceMuted],
            borderColor: colors.border,
            borderWidth: 1
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: "66%",
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              label: function (ctx) {
                const val = ctx.parsed || 0;
                const pct = eligible > 0 ? ((val / eligible) * 100).toFixed(1) : "0.0";
                return " " + ctx.label + ": " + val.toLocaleString() + " (" + pct + "%)";
              }
            }
          }
        }
      }
    });
  }

  /**
   * Renders the 7-day voting activity chart on the Admin Dashboard using Chart.js.
   */
  function renderAdminActivityChart() {
    const canvas = document.getElementById("admin-activity-chart");
    if (!canvas) return;

    const state = window.SecureVoteData.getState();
    const series = state.activitySeries || [];
    const chartWrap = document.getElementById("admin-activity-chart-wrap");
    const emptyState = document.getElementById("admin-activity-empty");
    if (series.length === 0 || typeof window.Chart === "undefined") {
      if (activityChartInstance) {
        activityChartInstance.destroy();
        activityChartInstance = null;
      }
      if (chartWrap) chartWrap.classList.add("hidden");
      if (emptyState) {
        emptyState.classList.remove("hidden");
        if (typeof window.Chart === "undefined" && series.length > 0) {
          emptyState.innerHTML = "<p>The chart could not be loaded.</p>";
        }
      }
      return;
    }
    if (chartWrap) chartWrap.classList.remove("hidden");
    if (emptyState) emptyState.classList.add("hidden");
    const colors = getThemeColors();

    if (activityChartInstance) activityChartInstance.destroy();
    activityChartInstance = new window.Chart(canvas.getContext("2d"), {
      type: "line",
      data: {
        labels: series.map(function (pt) { return pt.label; }),
        datasets: [
          {
            label: "Votes cast",
            data: series.map(function (pt) { return pt.votes; }),
            borderColor: colors.primary,
            backgroundColor: colors.tint,
            borderWidth: 2.5,
            tension: 0.35,
            fill: true,
            pointRadius: 3,
            pointBackgroundColor: colors.primary
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false }
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { color: colors.muted, font: { family: "Inter", size: 11 } }
          },
          y: {
            beginAtZero: true,
            grid: { color: colors.border },
            ticks: { color: colors.muted, font: { family: "Inter", size: 11 } }
          }
        }
      }
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    Promise.all([
      window.SecureVoteUI.whenSessionReady(),
      window.SecureVoteData.ready
    ]).then(function () {
      const posSelect = document.getElementById("results-position-select");
      const elecSelect = document.getElementById("results-election-select");

      if (posSelect) {
        renderResultsPage(true);
        posSelect.addEventListener("change", function () { renderResultsPage(false); });
      }
      if (elecSelect) {
        elecSelect.addEventListener("change", function () { renderResultsPage(true); });
      }

      const printBtn = document.getElementById("print-results-btn");
      if (printBtn) {
        printBtn.addEventListener("click", function () { window.print(); });
      }

      if (document.getElementById("admin-activity-chart")) {
        renderAdminActivityChart();
      }

      // Redraw charts when dark mode is toggled so axes and colors update cleanly
      document.querySelectorAll("[data-theme-toggle]").forEach(function (btn) {
        btn.addEventListener("click", function () {
          window.setTimeout(function () {
            if (document.getElementById("results-bar-chart")) renderResultsPage(false);
            if (document.getElementById("admin-activity-chart")) renderAdminActivityChart();
          }, 40);
        });
      });
    }).catch(function (error) {
      window.SecureVoteUI.showToast("Could not load chart data: " + error.message, "error");
    });
  });
})(window, document);
