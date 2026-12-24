/**
 * SecureVote - MySQL-backed application data (Phase 2, no localStorage).
 */

(function (window, document) {
  "use strict";

  const THEME_KEY = "securevote_theme";
  const scriptUrl = document.currentScript
    ? document.currentScript.src
    : window.location.href;
  const phpDirectory = new URL("../php/", scriptUrl);
  let currentUser = {};
  let lastReceiptCode = "";
  let state = createEmptyData();

  function createEmptyData() {
    return {
      elections: [],
      positions: [],
      candidates: [],
      voters: [],
      announcements: [],
      auditLogs: [],
      receipts: [],
      votedByUser: {},
      candidateApplications: [],
      activitySeries: [],
      departmentTurnout: [],
      totalVoters: 0,
      latestReceiptCode: ""
    };
  }

  async function requestJson(url, options) {
    const response = await window.fetch(url, Object.assign({
      credentials: "same-origin",
      headers: { "Accept": "application/json" }
    }, options || {}));
    let payload;
    try {
      payload = await response.json();
    } catch (error) {
      throw new Error("The server returned an invalid response.");
    }
    if (!response.ok) {
      throw new Error(payload && payload.error ? payload.error : "The request failed.");
    }
    return payload;
  }

  async function refreshState() {
    const payload = await requestJson(new URL("election_data.php", phpDirectory));
    if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
      throw new Error("The server returned invalid election data.");
    }
    const nextState = createEmptyData();
    Object.keys(nextState).forEach(function (key) {
      const value = payload[key];
      if (Array.isArray(nextState[key])) {
        nextState[key] = Array.isArray(value) ? value : [];
      } else if (typeof nextState[key] === "number") {
        nextState[key] = typeof value === "number" ? value : 0;
      } else if (typeof nextState[key] === "string") {
        nextState[key] = typeof value === "string" ? value : "";
      } else {
        nextState[key] = value && typeof value === "object" && !Array.isArray(value) ? value : {};
      }
    });
    if (nextState.latestReceiptCode) {
      lastReceiptCode = nextState.latestReceiptCode;
    }
    state = nextState;
    return state;
  }

  async function api(action, payload) {
    const result = await requestJson(new URL("election_action.php", phpDirectory), {
      method: "POST",
      headers: { "Accept": "application/json", "Content-Type": "application/json" },
      body: JSON.stringify(Object.assign({}, payload || {}, { action: action }))
    });
    await refreshState();
    return result;
  }

  function makeInitials(name) {
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return "SV";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function getState() {
    return state;
  }

  function getCurrentUser() {
    return currentUser;
  }

  function getCurrentVoterRecord() {
    return currentUser.role === "voter" ? currentUser : null;
  }

  function getElectionScopeLabel(election) {
    const departments = election && Array.isArray(election.allowedDepartments)
      ? election.allowedDepartments
      : ["All"];
    return departments.length === 0 || departments.indexOf("All") !== -1
      ? "All departments (Campus-wide)"
      : departments.join(", ");
  }

  function canVoterVoteInElection(election) {
    if (!election) {
      return { allowed: false, code: "missing", reason: "No election is currently available." };
    }
    const departments = election.allowedDepartments || ["All"];
    const userDepartment = currentUser.department || "";
    if (departments.indexOf("All") === -1 && departments.indexOf(userDepartment) === -1) {
      return {
        allowed: false,
        code: "department",
        reason: "This election is restricted to: " + departments.join(", ") + ". Your department is " + userDepartment + "."
      };
    }
    return { allowed: true, code: "ok", reason: "" };
  }

  function setCurrentUser(user) {
    currentUser = user && typeof user === "object" ? user : {};
  }

  function logoutUser() {
    currentUser = {};
  }

  function getVotedPositions(electionId) {
    return state.votedByUser[String(electionId)] || {};
  }

  function hasCompletedElection(electionId) {
    const positions = state.positions.filter(function (position) {
      return position.electionId === String(electionId);
    });
    if (positions.length === 0) return false;
    const voted = getVotedPositions(electionId);
    return positions.every(function (position) {
      return Boolean(voted[position.id]);
    });
  }

  async function submitBallot(electionId, selections) {
    const result = await requestJson(new URL("ballot_api.php", phpDirectory), {
      method: "POST",
      headers: { "Accept": "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ electionId: electionId, selections: selections })
    });
    if (!result || !result.receipt || !result.receipt.code) {
      throw new Error("The server did not return a ballot receipt.");
    }
    lastReceiptCode = result.receipt.code;
    await refreshState();
    return { ok: true, receipt: result.receipt };
  }

  function getLatestUserReceipt() {
    const code = lastReceiptCode || state.latestReceiptCode || "";
    return findReceipt(code);
  }

  function findReceipt(code) {
    const clean = String(code || "").trim().toUpperCase();
    if (!clean) return null;
    return state.receipts.find(function (receipt) {
      return String(receipt.code || "").toUpperCase() === clean;
    }) || null;
  }

  function getElectionVotesCount(electionId) {
    const election = state.elections.find(function (item) {
      return item.id === String(electionId);
    });
    if (election) return Number(election.votesCast) || 0;
    const positions = state.positions
      .filter(function (position) { return position.electionId === String(electionId); })
      .sort(function (first, second) { return first.order - second.order; });
    if (positions.length === 0) return 0;
    return state.candidates
      .filter(function (candidate) { return candidate.positionId === positions[0].id; })
      .reduce(function (sum, candidate) { return sum + (candidate.votes || 0); }, 0);
  }

  function getOpenApplicationPositions() {
    return state.positions
      .filter(function (position) { return Boolean(position.acceptingApplications); })
      .map(function (position) {
        return {
          position: position,
          election: state.elections.find(function (election) {
            return election.id === position.electionId;
          })
        };
      })
      .filter(function (item) {
        return item.election && item.election.status !== "Closed";
      });
  }

  async function submitCandidateApplication(application) {
    const result = await api("application_submit", application);
    return { ok: true, application: result.application };
  }

  async function reviewCandidateApplication(applicationId, decision) {
    const result = await api("application_review", {
      applicationId: applicationId,
      decision: decision
    });
    return result.application || null;
  }

  const isAuthPage = /\/html\/auth\/(?:login|register)\.html$/i.test(window.location.pathname);
  const ready = isAuthPage ? Promise.resolve(state) : refreshState();
  window.SecureVoteData = {
    THEME_KEY: THEME_KEY,
    ready: ready,
    refreshState: refreshState,
    api: api,
    getState: getState,
    getElectionVotesCount: getElectionVotesCount,
    getOpenApplicationPositions: getOpenApplicationPositions,
    submitCandidateApplication: submitCandidateApplication,
    reviewCandidateApplication: reviewCandidateApplication,
    getCurrentVoterRecord: getCurrentVoterRecord,
    getElectionScopeLabel: getElectionScopeLabel,
    canVoterVoteInElection: canVoterVoteInElection,
    makeInitials: makeInitials,
    getCurrentUser: getCurrentUser,
    setCurrentUser: setCurrentUser,
    logoutUser: logoutUser,
    getVotedPositions: getVotedPositions,
    hasCompletedElection: hasCompletedElection,
    submitBallot: submitBallot,
    getLatestUserReceipt: getLatestUserReceipt,
    findReceipt: findReceipt
  };
})(window, document);
