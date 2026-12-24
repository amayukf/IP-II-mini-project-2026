<?php
require_once __DIR__ . "/api_helpers.php";
require_once __DIR__ . "/db_connection.php";

secureVoteRequireMethod("GET");

$user = $_SESSION["user"] ?? null;
$isAdmin = is_array($user) && ($user["role"] ?? "") === "admin";
$isVoter = is_array($user) && ($user["role"] ?? "") === "voter";
$state = [
    "elections" => [],
    "positions" => [],
    "candidates" => [],
    "voters" => [],
    "announcements" => [],
    "auditLogs" => [],
    "receipts" => [],
    "votedByUser" => [],
    "candidateApplications" => [],
    "activitySeries" => [],
    "departmentTurnout" => [],
    "totalVoters" => 0,
    "latestReceiptCode" => ($isVoter && isset($_SESSION["latest_receipt_code"]))
        ? (string) $_SESSION["latest_receipt_code"]
        : ""
];

try {
    $electionResult = $conn->query(
        "SELECT e.id, e.title, e.description, e.election_type, e.status, e.starts_at,
                e.closes_at, e.eligible_voters, e.is_campus_wide, e.results_visibility,
                (SELECT COUNT(*)
                 FROM voter_participation vp
                 WHERE vp.position_id = (
                     SELECT p.id FROM positions p
                     WHERE p.election_id = e.id
                     ORDER BY p.display_order, p.id LIMIT 1
                 )) AS votes_cast
         FROM elections e
         ORDER BY e.starts_at DESC, e.id DESC"
    );
    $departmentResult = $conn->query(
        "SELECT election_id, department_name
         FROM election_departments
         ORDER BY department_name"
    );
    $departmentsByElection = [];
    while ($department = $departmentResult->fetch_assoc()) {
        $departmentsByElection[(int) $department["election_id"]][] = $department["department_name"];
    }

    $electionRows = [];
    while ($row = $electionResult->fetch_assoc()) {
        $electionId = (int) $row["id"];
        $status = ucfirst($row["status"]);
        $startsAt = $row["starts_at"] ? date("Y-m-d", strtotime($row["starts_at"])) : "";
        $endsAt = $row["closes_at"] ? date("Y-m-d", strtotime($row["closes_at"])) : "";
        $periodLabel = $startsAt !== "" && $endsAt !== ""
            ? date("M j, Y", strtotime($row["starts_at"])) . " to " . date("M j, Y", strtotime($row["closes_at"]))
            : "Dates not set";
        $closesAtIso = $row["closes_at"]
            ? (new DateTimeImmutable($row["closes_at"]))->format(DateTimeInterface::ATOM)
            : "";

        $electionRows[$electionId] = [
            "id" => (string) $electionId,
            "title" => $row["title"],
            "description" => $row["description"],
            "type" => $row["election_type"],
            "status" => $status,
            "startsAt" => $startsAt,
            "endsAt" => $endsAt,
            "closesAtIso" => $closesAtIso,
            "periodLabel" => $periodLabel,
            "eligibleVoters" => (int) $row["eligible_voters"],
            "votesCast" => (int) $row["votes_cast"],
            "allowedDepartments" => (int) $row["is_campus_wide"] === 1
                ? ["All"]
                : ($departmentsByElection[$electionId] ?? []),
            "resultsVisibility" => $row["results_visibility"]
        ];
    }
    $state["elections"] = array_values($electionRows);

    $positionResult = $conn->query(
        "SELECT id, election_id, title, max_choices, display_order,
                accepting_applications, application_requirements
         FROM positions
         ORDER BY election_id, display_order, id"
    );
    $positionElectionIds = [];
    while ($row = $positionResult->fetch_assoc()) {
        $positionId = (int) $row["id"];
        $electionId = (int) $row["election_id"];
        $positionElectionIds[$positionId] = $electionId;
        $state["positions"][] = [
            "id" => (string) $positionId,
            "electionId" => (string) $electionId,
            "title" => $row["title"],
            "maxChoices" => (int) $row["max_choices"],
            "order" => (int) $row["display_order"],
            "acceptingApplications" => (bool) $row["accepting_applications"],
            "applicationRequirements" => $row["application_requirements"] ?? ""
        ];
    }

    $candidateResult = $conn->query(
        "SELECT c.id, c.position_id, c.name, c.department, c.study_year, c.gpa,
                c.color, c.manifesto, c.priorities, c.photo_path,
                COUNT(v.id) AS vote_count
         FROM candidates c
         LEFT JOIN votes v ON v.candidate_id = c.id
         GROUP BY c.id, c.position_id, c.name, c.department, c.study_year, c.gpa,
                  c.color, c.manifesto, c.priorities, c.photo_path
         ORDER BY c.position_id, c.id"
    );
    while ($row = $candidateResult->fetch_assoc()) {
        $positionId = (int) $row["position_id"];
        $electionId = $positionElectionIds[$positionId] ?? 0;
        $election = $electionRows[$electionId] ?? null;
        $embargoed = $election &&
            $election["resultsVisibility"] === "after" &&
            $election["status"] !== "Closed" &&
            !$isAdmin;
        $name = $row["name"];
        $parts = preg_split('/\s+/', trim($name), -1, PREG_SPLIT_NO_EMPTY);
        $initials = count($parts) > 1
            ? strtoupper(substr($parts[0], 0, 1) . substr($parts[count($parts) - 1], 0, 1))
            : strtoupper(substr($name, 0, 2));
        $state["candidates"][] = [
            "id" => (string) $row["id"],
            "electionId" => (string) $electionId,
            "positionId" => (string) $positionId,
            "name" => $name,
            "initials" => $initials,
            "department" => $row["department"],
            "year" => $row["study_year"] ?? "",
            "gpa" => $row["gpa"] === null ? "" : (string) $row["gpa"],
            "color" => $row["color"] ?? "#E6F1EE",
            "manifesto" => $row["manifesto"] ?? "",
            "priorities" => $row["priorities"] ?? "",
            "photo" => $row["photo_path"] ?? "",
            "votes" => $embargoed ? 0 : (int) $row["vote_count"]
        ];
    }

    $announcementSql = $isAdmin
        ? "SELECT id, title, body, status, icon, created_at FROM announcements ORDER BY created_at DESC, id DESC"
        : "SELECT id, title, body, status, icon, created_at FROM announcements WHERE status = 'published' ORDER BY created_at DESC, id DESC";
    $announcementResult = $conn->query($announcementSql);
    while ($row = $announcementResult->fetch_assoc()) {
        $state["announcements"][] = [
            "id" => (string) $row["id"],
            "title" => $row["title"],
            "body" => $row["body"],
            "status" => ucfirst($row["status"]),
            "icon" => $row["icon"] ?? "megaphone",
            "dateLabel" => date("M j, Y", strtotime($row["created_at"]))
        ];
    }

    $receiptResult = $conn->query(
        "SELECT r.receipt_code, r.election_id, r.recorded_at, e.title AS election_title
         FROM receipts r
         INNER JOIN elections e ON e.id = r.election_id
         ORDER BY r.recorded_at DESC, r.id DESC"
    );
    while ($row = $receiptResult->fetch_assoc()) {
        $state["receipts"][] = [
            "code" => $row["receipt_code"],
            "electionId" => (string) $row["election_id"],
            "electionTitle" => $row["election_title"],
            "recordedAt" => date("F j, Y", strtotime($row["recorded_at"])) . " at " . date("g:i A", strtotime($row["recorded_at"]))
        ];
    }

    if ($isVoter) {
        $userId = (int) $user["id"];
        $statement = $conn->prepare(
            "SELECT p.election_id, vp.position_id
             FROM voter_participation vp
             INNER JOIN positions p ON p.id = vp.position_id
             WHERE vp.user_id = ?"
        );
        $statement->bind_param("i", $userId);
        $statement->execute();
        $participationResult = $statement->get_result();
        while ($row = $participationResult->fetch_assoc()) {
            $electionId = (string) $row["election_id"];
            $positionId = (string) $row["position_id"];
            $state["votedByUser"][$electionId][$positionId] = "submitted";
        }
        $statement->close();

        $applicationStatement = $conn->prepare(
            "SELECT a.id, a.position_id, a.study_year, a.gpa, a.manifesto,
                    a.priorities, a.photo_path, a.status, a.submitted_at,
                    p.election_id, p.title AS position_title
             FROM candidate_applications a
             INNER JOIN positions p ON p.id = a.position_id
             WHERE a.applicant_user_id = ?
             ORDER BY a.submitted_at DESC, a.id DESC"
        );
        $applicationStatement->bind_param("i", $userId);
        $applicationStatement->execute();
        $applicationResult = $applicationStatement->get_result();
        while ($row = $applicationResult->fetch_assoc()) {
            $state["candidateApplications"][] = [
                "id" => (string) $row["id"],
                "electionId" => (string) $row["election_id"],
                "positionId" => (string) $row["position_id"],
                "positionTitle" => $row["position_title"],
                "name" => $user["name"],
                "initials" => implode("", array_map(
                    static fn (string $part): string => strtoupper(substr($part, 0, 1)),
                    array_slice(preg_split('/\s+/', trim($user["name"]), -1, PREG_SPLIT_NO_EMPTY), 0, 2)
                )),
                "studentId" => $user["studentId"],
                "department" => $user["department"],
                "year" => $row["study_year"],
                "gpa" => $row["gpa"] === null ? "" : (string) $row["gpa"],
                "manifesto" => $row["manifesto"],
                "priorities" => $row["priorities"] ?? "",
                "photo" => $row["photo_path"] ?? "",
                "status" => ucfirst($row["status"]),
                "submittedAt" => date("M j, Y · g:i A", strtotime($row["submitted_at"]))
            ];
        }
        $applicationStatement->close();
    }

    if ($isAdmin) {
        $voterCountRow = $conn->query(
            "SELECT COUNT(*) AS total FROM users WHERE role = 'voter' AND status = 'approved'"
        )->fetch_assoc();
        $state["totalVoters"] = (int) ($voterCountRow["total"] ?? 0);

        $applicationResult = $conn->query(
            "SELECT a.id, a.position_id, a.study_year, a.gpa, a.manifesto,
                    a.priorities, a.photo_path, a.status, a.submitted_at,
                    p.election_id, p.title AS position_title,
                    u.id AS applicant_id, u.full_name, u.student_id, u.department, u.email
             FROM candidate_applications a
             INNER JOIN positions p ON p.id = a.position_id
             INNER JOIN users u ON u.id = a.applicant_user_id
             ORDER BY a.submitted_at DESC, a.id DESC"
        );
        while ($row = $applicationResult->fetch_assoc()) {
            $parts = preg_split('/\s+/', trim($row["full_name"]), -1, PREG_SPLIT_NO_EMPTY);
            $state["candidateApplications"][] = [
                "id" => (string) $row["id"],
                "electionId" => (string) $row["election_id"],
                "positionId" => (string) $row["position_id"],
                "positionTitle" => $row["position_title"],
                "applicantUserId" => (string) $row["applicant_id"],
                "name" => $row["full_name"],
                "initials" => count($parts) > 1
                    ? strtoupper(substr($parts[0], 0, 1) . substr($parts[count($parts) - 1], 0, 1))
                    : strtoupper(substr($row["full_name"], 0, 2)),
                "studentId" => $row["student_id"],
                "email" => $row["email"],
                "department" => $row["department"],
                "year" => $row["study_year"],
                "gpa" => $row["gpa"] === null ? "" : (string) $row["gpa"],
                "manifesto" => $row["manifesto"],
                "priorities" => $row["priorities"] ?? "",
                "photo" => $row["photo_path"] ?? "",
                "status" => ucfirst($row["status"]),
                "submittedAt" => date("M j, Y · g:i A", strtotime($row["submitted_at"]))
            ];
        }

        $auditResult = $conn->query(
            "SELECT l.id, l.action, l.details, l.category, l.created_at, u.full_name
             FROM audit_logs l
             LEFT JOIN users u ON u.id = l.actor_user_id
             ORDER BY l.created_at DESC, l.id DESC
             LIMIT 500"
        );
        while ($row = $auditResult->fetch_assoc()) {
            $state["auditLogs"][] = [
                "id" => (string) $row["id"],
                "timestamp" => date("M j, g:i A", strtotime($row["created_at"])),
                "user" => $row["full_name"] ?? "System",
                "action" => $row["action"],
                "details" => $row["details"] ?? "",
                "category" => $row["category"],
                "daysAgo" => max(0, (int) floor((time() - strtotime($row["created_at"])) / 86400))
            ];
        }
    }

    $activityResult = $conn->query(
        "SELECT DATE(cast_at) AS activity_date, COUNT(*) AS vote_count
         FROM votes
         WHERE cast_at >= CURRENT_DATE - INTERVAL 6 DAY
         GROUP BY DATE(cast_at)
         ORDER BY activity_date"
    );
    $activityByDate = [];
    while ($row = $activityResult->fetch_assoc()) {
        $activityByDate[$row["activity_date"]] = (int) $row["vote_count"];
    }
    for ($offset = 6; $offset >= 0; $offset--) {
        $date = date("Y-m-d", strtotime("-" . $offset . " days"));
        $state["activitySeries"][] = [
            "label" => date("D", strtotime($date)),
            "votes" => $activityByDate[$date] ?? 0
        ];
    }

    foreach ($electionRows as $electionId => $election) {
        $firstPosition = $conn->prepare(
            "SELECT id FROM positions WHERE election_id = ? ORDER BY display_order, id LIMIT 1"
        );
        $firstPosition->bind_param("i", $electionId);
        $firstPosition->execute();
        $positionRow = $firstPosition->get_result()->fetch_assoc();
        $firstPosition->close();
        if (!$positionRow) {
            continue;
        }

        $positionId = (int) $positionRow["id"];
        $departmentStatement = $conn->prepare(
            "SELECT u.department, COUNT(DISTINCT u.id) AS eligible,
                    COUNT(DISTINCT vp.user_id) AS voted
             FROM users u
             LEFT JOIN voter_participation vp
               ON vp.user_id = u.id AND vp.position_id = ?
             WHERE u.role = 'voter' AND u.status = 'approved'
               AND (? = 1 OR u.department IN (
                   SELECT department_name FROM election_departments WHERE election_id = ?
               ))
             GROUP BY u.department
             ORDER BY u.department"
        );
        $campusWide = in_array("All", $election["allowedDepartments"], true) ? 1 : 0;
        $departmentStatement->bind_param("iii", $positionId, $campusWide, $electionId);
        $departmentStatement->execute();
        $turnoutResult = $departmentStatement->get_result();
        while ($row = $turnoutResult->fetch_assoc()) {
            $state["departmentTurnout"][] = [
                "electionId" => (string) $electionId,
                "department" => $row["department"],
                "eligible" => (int) $row["eligible"],
                "voted" => (int) $row["voted"]
            ];
        }
        $departmentStatement->close();
    }
} catch (mysqli_sql_exception $exception) {
    error_log("SecureVote election data query failed: " . $exception->getMessage());
    secureVoteJsonResponse(["error" => "Could not load election data."], 500);
}

$conn->close();
secureVoteJsonResponse($state);
