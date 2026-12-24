<?php
require_once __DIR__ . "/api_helpers.php";
require_once __DIR__ . "/db_connection.php";

secureVoteRequireMethod("POST");
secureVoteRequireSameOrigin();

$payload = secureVoteReadJsonBody();
$action = isset($payload["action"]) && is_string($payload["action"])
    ? trim($payload["action"])
    : "";

if ($action === "") {
    secureVoteJsonResponse(["error" => "Action is required."], 400);
}

/**
 * Validates and persists a candidate/applicant image under assets/img/uploads/.
 * Returns null to clear, preserves an existing upload path, or writes a decoded image.
 */
function secureVoteResolvePhotoPath(?string $photoInput): ?string
{
    if ($photoInput === null) {
        return null;
    }
    $trimmed = trim($photoInput);
    if ($trimmed === "") {
        return null;
    }
    if (preg_match('#^assets/img/uploads/[A-Za-z0-9_.-]+\.(?:jpg|jpeg|png|webp)$#', $trimmed) === 1) {
        return $trimmed;
    }
    if (preg_match('#^data:image/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$#i', $trimmed, $matches) !== 1) {
        throw new InvalidArgumentException("Photograph must be a valid JPG, PNG, or WebP image.");
    }

    $binary = base64_decode($matches[2], true);
    if ($binary === false || $binary === "") {
        throw new InvalidArgumentException("Uploaded photograph data is invalid.");
    }
    if (strlen($binary) > 2 * 1024 * 1024) {
        throw new InvalidArgumentException("Uploaded photograph exceeds the 2 MB limit.");
    }
    if (@getimagesizefromstring($binary) === false) {
        throw new InvalidArgumentException("Uploaded file is not a valid image.");
    }

    $extMap = [
        "jpeg" => "jpg",
        "jpg" => "jpg",
        "png" => "png",
        "webp" => "webp"
    ];
    $ext = $extMap[strtolower($matches[1])] ?? "jpg";
    $uploadDir = dirname(__DIR__) . DIRECTORY_SEPARATOR . "assets" . DIRECTORY_SEPARATOR . "img" . DIRECTORY_SEPARATOR . "uploads";
    if (!is_dir($uploadDir) && !mkdir($uploadDir, 0755, true) && !is_dir($uploadDir)) {
        throw new RuntimeException("Could not create upload directory.");
    }

    $filename = "cand_" . bin2hex(random_bytes(8)) . "." . $ext;
    $targetPath = $uploadDir . DIRECTORY_SEPARATOR . $filename;
    if (file_put_contents($targetPath, $binary) === false) {
        throw new RuntimeException("Could not save uploaded photograph.");
    }

    return "assets/img/uploads/" . $filename;
}

function secureVoteDeleteUploadedPhoto(?string $photoPath): void
{
    if (!is_string($photoPath) || preg_match('#^assets/img/uploads/[A-Za-z0-9_.-]+\.(?:jpg|jpeg|png|webp)$#', $photoPath) !== 1) {
        return;
    }
    $fullPath = dirname(__DIR__) . DIRECTORY_SEPARATOR . str_replace("/", DIRECTORY_SEPARATOR, $photoPath);
    if (is_file($fullPath)) {
        @unlink($fullPath);
    }
}

function secureVoteNormalizeDate(?string $dateInput, string $suffix): ?string
{
    if ($dateInput === null) {
        return null;
    }
    $trimmed = trim($dateInput);
    if ($trimmed === "") {
        return null;
    }
    if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $trimmed) !== 1) {
        throw new InvalidArgumentException("Dates must use YYYY-MM-DD format.");
    }
    return $trimmed . " " . $suffix;
}

try {
    switch ($action) {
        case "election_save": {
            $user = secureVoteRequireUser(["admin"]);
            $electionId = isset($payload["electionId"]) && $payload["electionId"] !== null && $payload["electionId"] !== ""
                ? (int) $payload["electionId"]
                : 0;
            $title = trim((string) ($payload["title"] ?? ""));
            $description = trim((string) ($payload["description"] ?? ""));
            $type = trim((string) ($payload["type"] ?? "Campus-wide"));
            $status = strtolower(trim((string) ($payload["status"] ?? "open")));
            $startsAt = secureVoteNormalizeDate($payload["startsAt"] ?? null, "00:00:00");
            $endsAt = secureVoteNormalizeDate($payload["endsAt"] ?? null, "23:59:59");
            $eligibleVoters = (int) ($payload["eligibleVoters"] ?? 0);
            $visibility = strtolower(trim((string) ($payload["resultsVisibility"] ?? "live")));
            $allowedDepts = is_array($payload["allowedDepartments"] ?? null)
                ? array_values(array_filter(array_map(static fn ($d): string => trim((string) $d), $payload["allowedDepartments"])))
                : ["All"];

            if ($title === "") {
                secureVoteJsonResponse(["error" => "Election title is required."], 400);
            }
            if (!in_array($status, ["upcoming", "open", "closed"], true)) {
                secureVoteJsonResponse(["error" => "Invalid election status."], 400);
            }
            if (!in_array($visibility, ["live", "after"], true)) {
                secureVoteJsonResponse(["error" => "Invalid results visibility setting."], 400);
            }
            if ($eligibleVoters < 1) {
                secureVoteJsonResponse(["error" => "Eligible voters must be at least 1."], 400);
            }
            if ($startsAt !== null && $endsAt !== null && substr($startsAt, 0, 10) > substr($endsAt, 0, 10)) {
                secureVoteJsonResponse(["error" => "End date must be on or after start date."], 400);
            }

            $isCampusWide = ($allowedDepts === [] || in_array("All", $allowedDepts, true)) ? 1 : 0;

            $conn->begin_transaction();
            if ($electionId > 0) {
                $stmt = $conn->prepare(
                    "UPDATE elections
                     SET title = ?, description = ?, election_type = ?, status = ?,
                         starts_at = ?, closes_at = ?, eligible_voters = ?,
                         is_campus_wide = ?, results_visibility = ?
                     WHERE id = ?"
                );
                $stmt->bind_param(
                    "ssssssiisi",
                    $title,
                    $description,
                    $type,
                    $status,
                    $startsAt,
                    $endsAt,
                    $eligibleVoters,
                    $isCampusWide,
                    $visibility,
                    $electionId
                );
                $stmt->execute();
                $stmt->close();
                $auditAction = "Updated election";
            } else {
                $stmt = $conn->prepare(
                    "INSERT INTO elections (title, description, election_type, status, starts_at, closes_at, eligible_voters, is_campus_wide, results_visibility)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
                );
                $stmt->bind_param(
                    "ssssssiis",
                    $title,
                    $description,
                    $type,
                    $status,
                    $startsAt,
                    $endsAt,
                    $eligibleVoters,
                    $isCampusWide,
                    $visibility
                );
                $stmt->execute();
                $electionId = (int) $conn->insert_id;
                $stmt->close();
                $auditAction = "Created election";
            }

            $delDept = $conn->prepare("DELETE FROM election_departments WHERE election_id = ?");
            $delDept->bind_param("i", $electionId);
            $delDept->execute();
            $delDept->close();

            if ($isCampusWide === 0) {
                $insDept = $conn->prepare("INSERT INTO election_departments (election_id, department_name) VALUES (?, ?)");
                foreach ($allowedDepts as $deptName) {
                    if ($deptName === "" || $deptName === "All") {
                        continue;
                    }
                    $insDept->bind_param("is", $electionId, $deptName);
                    $insDept->execute();
                }
                $insDept->close();
            }

            secureVoteWriteAudit($conn, (int) $user["id"], $auditAction, $title, "Election changes");
            $conn->commit();
            secureVoteJsonResponse(["ok" => true, "electionId" => (string) $electionId]);
        }

        case "election_toggle": {
            $user = secureVoteRequireUser(["admin"]);
            $electionId = (int) ($payload["electionId"] ?? 0);
            if ($electionId <= 0) {
                secureVoteJsonResponse(["error" => "Election ID is required."], 400);
            }

            $stmt = $conn->prepare("SELECT title, status FROM elections WHERE id = ? LIMIT 1");
            $stmt->bind_param("i", $electionId);
            $stmt->execute();
            $row = $stmt->get_result()->fetch_assoc();
            $stmt->close();
            if (!$row) {
                secureVoteJsonResponse(["error" => "Election not found."], 404);
            }

            $nextStatus = $row["status"] === "open" ? "closed" : "open";
            $conn->begin_transaction();
            $upd = $conn->prepare("UPDATE elections SET status = ? WHERE id = ?");
            $upd->bind_param("si", $nextStatus, $electionId);
            $upd->execute();
            $upd->close();
            secureVoteWriteAudit($conn, (int) $user["id"], "Updated election status", $row["title"] . " -> " . ucfirst($nextStatus), "Election changes");
            $conn->commit();
            secureVoteJsonResponse(["ok" => true, "status" => ucfirst($nextStatus)]);
        }

        case "election_delete": {
            $user = secureVoteRequireUser(["admin"]);
            $electionId = (int) ($payload["electionId"] ?? 0);
            if ($electionId <= 0) {
                secureVoteJsonResponse(["error" => "Election ID is required."], 400);
            }

            $stmt = $conn->prepare("SELECT title FROM elections WHERE id = ? LIMIT 1");
            $stmt->bind_param("i", $electionId);
            $stmt->execute();
            $row = $stmt->get_result()->fetch_assoc();
            $stmt->close();
            if (!$row) {
                secureVoteJsonResponse(["error" => "Election not found."], 404);
            }

            $conn->begin_transaction();
            $queries = [
                "DELETE v FROM votes v INNER JOIN candidates c ON c.id = v.candidate_id INNER JOIN positions p ON p.id = c.position_id WHERE p.election_id = ?",
                "DELETE c FROM candidates c INNER JOIN positions p ON p.id = c.position_id WHERE p.election_id = ?",
                "DELETE a FROM candidate_applications a INNER JOIN positions p ON p.id = a.position_id WHERE p.election_id = ?",
                "DELETE vp FROM voter_participation vp INNER JOIN positions p ON p.id = vp.position_id WHERE p.election_id = ?",
                "DELETE FROM positions WHERE election_id = ?",
                "DELETE FROM election_departments WHERE election_id = ?",
                "DELETE FROM receipts WHERE election_id = ?",
                "DELETE FROM elections WHERE id = ?"
            ];
            foreach ($queries as $sql) {
                $del = $conn->prepare($sql);
                $del->bind_param("i", $electionId);
                $del->execute();
                $del->close();
            }
            secureVoteWriteAudit($conn, (int) $user["id"], "Deleted election", $row["title"], "Election changes");
            $conn->commit();
            secureVoteJsonResponse(["ok" => true]);
        }

        case "position_save": {
            $user = secureVoteRequireUser(["admin"]);
            $positionId = isset($payload["positionId"]) && $payload["positionId"] !== null && $payload["positionId"] !== ""
                ? (int) $payload["positionId"]
                : 0;
            $electionId = (int) ($payload["electionId"] ?? 0);
            $title = trim((string) ($payload["title"] ?? ""));
            $maxChoices = max(1, (int) ($payload["maxChoices"] ?? 1));
            $accepting = !empty($payload["acceptingApplications"]) ? 1 : 0;
            $requirements = trim((string) ($payload["applicationRequirements"] ?? ""));

            if ($title === "") {
                secureVoteJsonResponse(["error" => "Position title is required."], 400);
            }

            $conn->begin_transaction();
            if ($positionId > 0) {
                $stmt = $conn->prepare(
                    "UPDATE positions
                     SET title = ?, max_choices = ?, accepting_applications = ?, application_requirements = ?
                     WHERE id = ?"
                );
                $stmt->bind_param("siisi", $title, $maxChoices, $accepting, $requirements, $positionId);
                $stmt->execute();
                $stmt->close();
                $auditAction = "Updated position";
            } else {
                if ($electionId <= 0) {
                    $conn->rollback();
                    secureVoteJsonResponse(["error" => "Election ID is required."], 400);
                }
                $ordStmt = $conn->prepare("SELECT COALESCE(MAX(display_order), 0) + 1 AS next_order FROM positions WHERE election_id = ?");
                $ordStmt->bind_param("i", $electionId);
                $ordStmt->execute();
                $nextOrder = (int) ($ordStmt->get_result()->fetch_assoc()["next_order"] ?? 1);
                $ordStmt->close();

                $stmt = $conn->prepare(
                    "INSERT INTO positions (election_id, title, max_choices, display_order, accepting_applications, application_requirements)
                     VALUES (?, ?, ?, ?, ?, ?)"
                );
                $stmt->bind_param("isiiis", $electionId, $title, $maxChoices, $nextOrder, $accepting, $requirements);
                $stmt->execute();
                $positionId = (int) $conn->insert_id;
                $stmt->close();
                $auditAction = "Added position";
            }

            secureVoteWriteAudit($conn, (int) $user["id"], $auditAction, $title, "Election changes");
            $conn->commit();
            secureVoteJsonResponse(["ok" => true, "positionId" => (string) $positionId]);
        }

        case "position_reorder": {
            $user = secureVoteRequireUser(["admin"]);
            $electionId = (int) ($payload["electionId"] ?? 0);
            $positionIds = $payload["positionIds"] ?? null;
            if ($electionId <= 0 || !is_array($positionIds) || $positionIds === []) {
                secureVoteJsonResponse(["error" => "Election ID and position order are required."], 400);
            }

            $conn->begin_transaction();
            $stmt = $conn->prepare("UPDATE positions SET display_order = ? WHERE id = ? AND election_id = ?");
            foreach (array_values($positionIds) as $idx => $posIdRaw) {
                $order = $idx + 1;
                $posId = (int) $posIdRaw;
                $stmt->bind_param("iii", $order, $posId, $electionId);
                $stmt->execute();
            }
            $stmt->close();
            secureVoteWriteAudit($conn, (int) $user["id"], "Reordered positions", "Election #" . $electionId, "Election changes");
            $conn->commit();
            secureVoteJsonResponse(["ok" => true]);
        }

        case "position_delete": {
            $user = secureVoteRequireUser(["admin"]);
            $positionId = (int) ($payload["positionId"] ?? 0);
            if ($positionId <= 0) {
                secureVoteJsonResponse(["error" => "Position ID is required."], 400);
            }

            $stmt = $conn->prepare("SELECT title FROM positions WHERE id = ? LIMIT 1");
            $stmt->bind_param("i", $positionId);
            $stmt->execute();
            $row = $stmt->get_result()->fetch_assoc();
            $stmt->close();
            if (!$row) {
                secureVoteJsonResponse(["error" => "Position not found."], 404);
            }

            $conn->begin_transaction();
            $queries = [
                "DELETE v FROM votes v INNER JOIN candidates c ON c.id = v.candidate_id WHERE c.position_id = ?",
                "DELETE FROM candidates WHERE position_id = ?",
                "DELETE FROM candidate_applications WHERE position_id = ?",
                "DELETE FROM voter_participation WHERE position_id = ?",
                "DELETE FROM positions WHERE id = ?"
            ];
            foreach ($queries as $sql) {
                $del = $conn->prepare($sql);
                $del->bind_param("i", $positionId);
                $del->execute();
                $del->close();
            }
            secureVoteWriteAudit($conn, (int) $user["id"], "Deleted position", $row["title"], "Election changes");
            $conn->commit();
            secureVoteJsonResponse(["ok" => true]);
        }

        case "candidate_save": {
            $user = secureVoteRequireUser(["admin"]);
            $candidateId = isset($payload["candidateId"]) && $payload["candidateId"] !== null && $payload["candidateId"] !== ""
                ? (int) $payload["candidateId"]
                : 0;
            $positionId = (int) ($payload["positionId"] ?? 0);
            $name = trim((string) ($payload["name"] ?? ""));
            $department = trim((string) ($payload["department"] ?? ""));
            $year = trim((string) ($payload["year"] ?? ""));
            $gpaRaw = trim((string) ($payload["gpa"] ?? ""));
            $gpa = $gpaRaw !== "" ? number_format((float) $gpaRaw, 2, ".", "") : null;
            $color = trim((string) ($payload["color"] ?? "#E6F1EE"));
            $manifesto = trim((string) ($payload["manifesto"] ?? ""));
            $priorities = trim((string) ($payload["priorities"] ?? ""));
            $photoPath = secureVoteResolvePhotoPath(isset($payload["photo"]) ? (string) $payload["photo"] : null);

            if ($positionId <= 0 || $name === "" || $manifesto === "") {
                secureVoteJsonResponse(["error" => "Position, candidate name, and manifesto are required."], 400);
            }
            if (preg_match('/^#[0-9A-Fa-f]{6}$/', $color) !== 1) {
                $color = "#E6F1EE";
            }

            $conn->begin_transaction();
            if ($candidateId > 0) {
                $oldStmt = $conn->prepare("SELECT photo_path FROM candidates WHERE id = ? LIMIT 1");
                $oldStmt->bind_param("i", $candidateId);
                $oldStmt->execute();
                $oldRow = $oldStmt->get_result()->fetch_assoc();
                $oldStmt->close();

                $stmt = $conn->prepare(
                    "UPDATE candidates
                     SET position_id = ?, name = ?, department = ?, study_year = ?,
                         gpa = ?, color = ?, manifesto = ?, priorities = ?, photo_path = ?
                     WHERE id = ?"
                );
                $stmt->bind_param(
                    "issssssssi",
                    $positionId,
                    $name,
                    $department,
                    $year,
                    $gpa,
                    $color,
                    $manifesto,
                    $priorities,
                    $photoPath,
                    $candidateId
                );
                $stmt->execute();
                $stmt->close();

                if ($oldRow && !empty($oldRow["photo_path"]) && $oldRow["photo_path"] !== $photoPath) {
                    secureVoteDeleteUploadedPhoto($oldRow["photo_path"]);
                }
                $auditAction = "Updated candidate";
            } else {
                $stmt = $conn->prepare(
                    "INSERT INTO candidates (position_id, name, department, study_year, gpa, color, manifesto, priorities, photo_path)
                     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)"
                );
                $stmt->bind_param(
                    "issssssss",
                    $positionId,
                    $name,
                    $department,
                    $year,
                    $gpa,
                    $color,
                    $manifesto,
                    $priorities,
                    $photoPath
                );
                $stmt->execute();
                $candidateId = (int) $conn->insert_id;
                $stmt->close();
                $auditAction = "Added candidate";
            }

            secureVoteWriteAudit($conn, (int) $user["id"], $auditAction, $name, "Election changes");
            $conn->commit();
            secureVoteJsonResponse(["ok" => true, "candidateId" => (string) $candidateId]);
        }

        case "candidate_delete": {
            $user = secureVoteRequireUser(["admin"]);
            $candidateId = (int) ($payload["candidateId"] ?? 0);
            if ($candidateId <= 0) {
                secureVoteJsonResponse(["error" => "Candidate ID is required."], 400);
            }

            $stmt = $conn->prepare("SELECT name, photo_path FROM candidates WHERE id = ? LIMIT 1");
            $stmt->bind_param("i", $candidateId);
            $stmt->execute();
            $row = $stmt->get_result()->fetch_assoc();
            $stmt->close();
            if (!$row) {
                secureVoteJsonResponse(["error" => "Candidate not found."], 404);
            }

            $conn->begin_transaction();
            $delVotes = $conn->prepare("DELETE FROM votes WHERE candidate_id = ?");
            $delVotes->bind_param("i", $candidateId);
            $delVotes->execute();
            $delVotes->close();

            $delCand = $conn->prepare("DELETE FROM candidates WHERE id = ?");
            $delCand->bind_param("i", $candidateId);
            $delCand->execute();
            $delCand->close();

            secureVoteWriteAudit($conn, (int) $user["id"], "Removed candidate", $row["name"], "Election changes");
            $conn->commit();
            secureVoteDeleteUploadedPhoto($row["photo_path"] ?? null);
            secureVoteJsonResponse(["ok" => true]);
        }

        case "announcement_save": {
            $user = secureVoteRequireUser(["admin"]);
            $announcementId = isset($payload["announcementId"]) && $payload["announcementId"] !== null && $payload["announcementId"] !== ""
                ? (int) $payload["announcementId"]
                : 0;
            $title = trim((string) ($payload["title"] ?? ""));
            $body = trim((string) ($payload["body"] ?? ""));
            $status = strtolower(trim((string) ($payload["status"] ?? "published")));
            $icon = trim((string) ($payload["icon"] ?? "megaphone"));

            if ($title === "" || $body === "") {
                secureVoteJsonResponse(["error" => "Announcement title and message are required."], 400);
            }
            if (!in_array($status, ["published", "draft"], true)) {
                secureVoteJsonResponse(["error" => "Invalid announcement status."], 400);
            }

            $conn->begin_transaction();
            if ($announcementId > 0) {
                $stmt = $conn->prepare(
                    "UPDATE announcements SET title = ?, body = ?, status = ?, icon = ? WHERE id = ?"
                );
                $stmt->bind_param("ssssi", $title, $body, $status, $icon, $announcementId);
                $stmt->execute();
                $stmt->close();
                $auditAction = "Updated announcement";
            } else {
                $authorId = (int) $user["id"];
                $stmt = $conn->prepare(
                    "INSERT INTO announcements (title, body, status, icon, created_by) VALUES (?, ?, ?, ?, ?)"
                );
                $stmt->bind_param("ssssi", $title, $body, $status, $icon, $authorId);
                $stmt->execute();
                $announcementId = (int) $conn->insert_id;
                $stmt->close();
                $auditAction = "Posted announcement";
            }

            secureVoteWriteAudit($conn, (int) $user["id"], $auditAction, $title, "Election changes");
            $conn->commit();
            secureVoteJsonResponse(["ok" => true, "announcementId" => (string) $announcementId]);
        }

        case "announcement_delete": {
            $user = secureVoteRequireUser(["admin"]);
            $announcementId = (int) ($payload["announcementId"] ?? 0);
            if ($announcementId <= 0) {
                secureVoteJsonResponse(["error" => "Announcement ID is required."], 400);
            }

            $stmt = $conn->prepare("SELECT title FROM announcements WHERE id = ? LIMIT 1");
            $stmt->bind_param("i", $announcementId);
            $stmt->execute();
            $row = $stmt->get_result()->fetch_assoc();
            $stmt->close();
            if (!$row) {
                secureVoteJsonResponse(["error" => "Announcement not found."], 404);
            }

            $conn->begin_transaction();
            $del = $conn->prepare("DELETE FROM announcements WHERE id = ?");
            $del->bind_param("i", $announcementId);
            $del->execute();
            $del->close();
            secureVoteWriteAudit($conn, (int) $user["id"], "Deleted announcement", $row["title"], "Election changes");
            $conn->commit();
            secureVoteJsonResponse(["ok" => true]);
        }

        case "application_submit": {
            $user = secureVoteRequireUser(["voter"]);
            $positionId = (int) ($payload["positionId"] ?? 0);
            $year = trim((string) ($payload["year"] ?? ""));
            $gpaRaw = trim((string) ($payload["gpa"] ?? ""));
            $gpa = $gpaRaw !== "" ? number_format((float) $gpaRaw, 2, ".", "") : null;
            $manifesto = trim((string) ($payload["manifesto"] ?? ""));
            $priorities = trim((string) ($payload["priorities"] ?? "Student representation and campus improvements."));
            $photoPath = secureVoteResolvePhotoPath(isset($payload["photo"]) ? (string) $payload["photo"] : null);

            if ($positionId <= 0 || $manifesto === "") {
                secureVoteJsonResponse(["error" => "Position and manifesto are required."], 400);
            }

            $posStmt = $conn->prepare(
                "SELECT p.id, p.title, p.election_id, p.accepting_applications, e.status AS election_status
                 FROM positions p
                 INNER JOIN elections e ON e.id = p.election_id
                 WHERE p.id = ?
                 LIMIT 1"
            );
            $posStmt->bind_param("i", $positionId);
            $posStmt->execute();
            $posRow = $posStmt->get_result()->fetch_assoc();
            $posStmt->close();
            if (!$posRow) {
                secureVoteJsonResponse(["error" => "Position not found."], 404);
            }
            if ((int) $posRow["accepting_applications"] !== 1 || $posRow["election_status"] === "closed") {
                secureVoteJsonResponse(["error" => "Applications are not open for this position."], 409);
            }

            $userId = (int) $user["id"];
            $dupStmt = $conn->prepare(
                "SELECT id FROM candidate_applications
                 WHERE applicant_user_id = ? AND position_id = ? AND status IN ('pending', 'approved')
                 LIMIT 1"
            );
            $dupStmt->bind_param("ii", $userId, $positionId);
            $dupStmt->execute();
            $dupRow = $dupStmt->get_result()->fetch_assoc();
            $dupStmt->close();
            if ($dupRow) {
                secureVoteJsonResponse(["error" => "You already have an active application for this position."], 409);
            }

            $conn->begin_transaction();
            $ins = $conn->prepare(
                "INSERT INTO candidate_applications (applicant_user_id, position_id, study_year, gpa, manifesto, priorities, photo_path, status)
                 VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')"
            );
            $ins->bind_param("iisssss", $userId, $positionId, $year, $gpa, $manifesto, $priorities, $photoPath);
            $ins->execute();
            $applicationId = (int) $conn->insert_id;
            $ins->close();

            secureVoteWriteAudit(
                $conn,
                $userId,
                "Applied for candidate position",
                $posRow["title"] . " (" . $user["studentId"] . ")",
                "Election changes"
            );
            $conn->commit();

            secureVoteJsonResponse([
                "ok" => true,
                "application" => [
                    "id" => (string) $applicationId,
                    "electionId" => (string) $posRow["election_id"],
                    "positionId" => (string) $positionId,
                    "name" => $user["name"],
                    "studentId" => $user["studentId"],
                    "status" => "Pending"
                ]
            ]);
        }

        case "application_review": {
            $user = secureVoteRequireUser(["admin"]);
            $applicationId = (int) ($payload["applicationId"] ?? 0);
            $decisionRaw = strtolower(trim((string) ($payload["decision"] ?? "")));
            if ($applicationId <= 0 || !in_array($decisionRaw, ["approved", "rejected"], true)) {
                secureVoteJsonResponse(["error" => "Valid application ID and decision are required."], 400);
            }

            $stmt = $conn->prepare(
                "SELECT a.id, a.position_id, a.study_year, a.gpa, a.manifesto, a.priorities, a.photo_path, a.status,
                        p.election_id, p.title AS position_title,
                        u.full_name, u.department, u.student_id
                 FROM candidate_applications a
                 INNER JOIN positions p ON p.id = a.position_id
                 INNER JOIN users u ON u.id = a.applicant_user_id
                 WHERE a.id = ?
                 LIMIT 1"
            );
            $stmt->bind_param("i", $applicationId);
            $stmt->execute();
            $app = $stmt->get_result()->fetch_assoc();
            $stmt->close();
            if (!$app) {
                secureVoteJsonResponse(["error" => "Application not found."], 404);
            }

            $reviewerId = (int) $user["id"];
            $conn->begin_transaction();
            $upd = $conn->prepare(
                "UPDATE candidate_applications SET status = ?, reviewed_by = ?, reviewed_at = NOW() WHERE id = ?"
            );
            $upd->bind_param("sii", $decisionRaw, $reviewerId, $applicationId);
            $upd->execute();
            $upd->close();

            if ($decisionRaw === "approved") {
                $existsStmt = $conn->prepare("SELECT id FROM candidates WHERE application_id = ? LIMIT 1");
                $existsStmt->bind_param("i", $applicationId);
                $existsStmt->execute();
                $exists = $existsStmt->get_result()->fetch_assoc();
                $existsStmt->close();

                if (!$exists) {
                    $palette = ["#E6F1EE", "#F5EDE2", "#EBEAF0", "#EAF0E3", "#F3E9E5"];
                    $countRow = $conn->query("SELECT COUNT(*) AS cnt FROM candidates")->fetch_assoc();
                    $color = $palette[((int) ($countRow["cnt"] ?? 0)) % count($palette)];
                    $positionId = (int) $app["position_id"];
                    $gpaStr = $app["gpa"] === null ? "3.50" : (string) $app["gpa"];
                    $insCand = $conn->prepare(
                        "INSERT INTO candidates (position_id, application_id, name, department, study_year, gpa, color, manifesto, priorities, photo_path)
                         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
                    );
                    $insCand->bind_param(
                        "iissssssss",
                        $positionId,
                        $applicationId,
                        $app["full_name"],
                        $app["department"],
                        $app["study_year"],
                        $gpaStr,
                        $color,
                        $app["manifesto"],
                        $app["priorities"],
                        $app["photo_path"]
                    );
                    $insCand->execute();
                    $insCand->close();
                }
            }

            secureVoteWriteAudit(
                $conn,
                $reviewerId,
                $decisionRaw === "approved" ? "Approved candidate application" : "Rejected candidate application",
                $app["full_name"] . " for " . $app["position_title"],
                "Election changes"
            );
            $conn->commit();

            secureVoteJsonResponse([
                "ok" => true,
                "application" => [
                    "id" => (string) $applicationId,
                    "name" => $app["full_name"],
                    "status" => ucfirst($decisionRaw)
                ]
            ]);
        }

        default:
            secureVoteJsonResponse(["error" => "Unknown action."], 400);
    }
} catch (InvalidArgumentException $exception) {
    if ($conn->errno === 0) {
        @$conn->rollback();
    }
    secureVoteJsonResponse(["error" => $exception->getMessage()], 400);
} catch (Throwable $exception) {
    @$conn->rollback();
    error_log("SecureVote election action failed (" . $action . "): " . $exception->getMessage());
    secureVoteJsonResponse(["error" => "Could not save changes to the database."], 500);
} finally {
    $conn->close();
}
