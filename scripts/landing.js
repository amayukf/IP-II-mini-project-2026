(function () {
  document.addEventListener("DOMContentLoaded", function () {
    window.SecureVoteData.ready.then(function () {
    var state = window.SecureVoteData.getState();
    var openElections = state.elections.filter(function (e) { return e.status === "Open"; });
    var featured = openElections[0] || state.elections[0];
    var votingStatus = document.getElementById("landing-voting-status");
    var voteCta = document.getElementById("landing-vote-cta");

    var countBadge = document.getElementById("landing-active-count");
    if (countBadge) {
      countBadge.textContent = openElections.length
        ? openElections.length + (openElections.length === 1 ? " active election" : " active elections")
        : "No active elections";
    }

    if (featured) {
      var positionsCount = state.positions.filter(function (p) { return p.electionId === featured.id; }).length;
      var castCount = window.SecureVoteData.getElectionVotesCount(featured.id);
      var eligibleCount = featured.eligibleVoters || 0;
      var turnoutPct = eligibleCount > 0 ? ((castCount / eligibleCount) * 100).toFixed(1) : "0.0";
      var receiptCount = state.receipts.filter(function (receipt) { return receipt.electionId === featured.id; }).length;

      document.getElementById("landing-metric-eligible").textContent = eligibleCount.toLocaleString();
      document.getElementById("landing-metric-votes").textContent = castCount.toLocaleString();
      document.getElementById("landing-metric-turnout").textContent = turnoutPct + "%";
      document.getElementById("landing-metric-receipts").textContent = receiptCount.toLocaleString();

      document.getElementById("landing-election-title").textContent = featured.title;
      document.getElementById("landing-election-desc").textContent = featured.description;
      document.getElementById("landing-election-period").textContent = featured.periodLabel;
      document.getElementById("landing-election-positions").textContent = positionsCount + " positions";
      document.getElementById("landing-election-badge").innerHTML = window.SecureVoteUI.statusBadgeHtml(featured.status);
      window.SecureVoteUI.startCountdown(document.getElementById("landing-countdown"), featured.closesAtIso);
      document.getElementById("landing-election-card").href =
        "voter/election.html?id=" + encodeURIComponent(featured.id);
      if (votingStatus) {
        votingStatus.className = "badge " + (featured.status === "Open"
          ? "badge-live"
          : featured.status === "Closed" ? "badge-closed" : "badge-upcoming");
        votingStatus.textContent = featured.status === "Open" ? "VOTING IS NOW OPEN" : featured.status.toUpperCase();
      }
      document.getElementById("landing-election-card").classList.add("card-clickable");
      document.querySelector("#landing-election-card .card-link").textContent = "View election";
      if (voteCta) {
        voteCta.href = "voter/election.html?id=" + encodeURIComponent(featured.id);
        voteCta.textContent = featured.status === "Open" ? "Vote now" : "View election";
      }
    } else {
      document.getElementById("landing-metric-eligible").textContent = "0";
      document.getElementById("landing-metric-votes").textContent = "0";
      document.getElementById("landing-metric-turnout").textContent = "0%";
      document.getElementById("landing-metric-receipts").textContent = "0";
      document.getElementById("landing-election-title").textContent = "No elections published yet";
      document.getElementById("landing-election-desc").textContent = "Check back when an election is available.";
      document.getElementById("landing-election-period").textContent = "No scheduled election";
      document.getElementById("landing-election-positions").textContent = "0 positions";
      document.getElementById("landing-election-badge").textContent = "No elections";
      document.getElementById("landing-countdown").textContent = "No election scheduled";
      const electionCard = document.getElementById("landing-election-card");
      electionCard.removeAttribute("href");
      electionCard.classList.remove("card-clickable");
      document.querySelector("#landing-election-card .card-link").textContent = "No elections available";
      if (votingStatus) {
        votingStatus.className = "badge badge-closed";
        votingStatus.textContent = "NO ELECTIONS PUBLISHED";
      }
      if (voteCta) {
        voteCta.href = "#current-elections";
        voteCta.textContent = "Check elections";
      }
    }

    var policyBtn = document.getElementById("open-policy-btn");
    var helpBtn = document.getElementById("open-help-btn");
    var titleEl = document.getElementById("landing-modal-title");
    var subEl = document.getElementById("landing-modal-sub");
    var bodyEl = document.getElementById("landing-modal-body");

    if (policyBtn) {
      policyBtn.addEventListener("click", function () {
        titleEl.textContent = "Campus Election Policy";
        subEl.textContent = "Office of Student Affairs · Ambo University Woliso Campus";
        bodyEl.innerHTML = "<p>1. Voter accounts are active after registration.</p><p>2. Each eligible voter may submit one ballot per position while polls are open.</p><p>3. Receipt codes verify ballot inclusion without revealing candidate choices.</p>";
        window.SecureVoteUI.openModal("landing-info-modal", policyBtn);
      });
    }

    if (helpBtn) {
      helpBtn.addEventListener("click", function () {
        titleEl.textContent = "Voter Support & Help";
        subEl.textContent = "Need assistance accessing your ballot?";
        bodyEl.innerHTML = "<p>If you encounter login issues, contact your campus election office for assistance.</p>";
        window.SecureVoteUI.openModal("landing-info-modal", helpBtn);
      });
    }
    }).catch(function (error) {
      window.SecureVoteUI.showToast("Could not load election data: " + error.message, "error");
    });
  });
})();
