<?php
require_once __DIR__ . "/api_helpers.php";
require_once __DIR__ . "/db_connection.php";

secureVoteRequireMethod("POST");
secureVoteRequireSameOrigin();
$user = secureVoteRequireUser(["voter"]);
$payload = secureVoteReadJsonBody();

$electionId = (int) ($payload["electionId"] ?? 0);
$selections = $payload["selections"] ?? null;

if ($electionId <= 0 || !is_array($selections) || $selections === []) {
    secureVoteJsonResponse(["error" => "Election ID and ballot selections are required."], 400);
}

function secureVoteGenerateReceiptCode(mysqli $conn): string
{
    $chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    $check = $conn->prepare("SELECT id FROM receipts WHERE receipt_code = ? LIMIT 1");
    try {
        for ($attempt = 0; $attempt < 20; $attempt++) {
            $suffix = "";
            for ($i = 0; $i < 6; $i++) {
                $suffix .= $chars[random_int(0, strlen($chars) - 1)];
            }
            $code = "VC-" . $suffix;
            $check->bind_param("s", $code);
            $check->execute();
            $exists = $check->get_result()->fetch_assoc();
            if (!$exists) {
                return $code;
            }
        }
    } finally {
        $check->close();
    }
    throw new RuntimeException("Could not generate a unique receipt code.");
}

try {
    $elecStmt = $conn->prepare(
        "SELECT id, title, status, is_campus_wide FROM elections WHERE id = ? LIMIT 1"
    );
    $elecStmt->bind_param("i", $electionId);
    $elecStmt->execute();
    $election = $elecStmt->get_result()->fetch_assoc();
    $elecStmt->close();

    if (!$election) {
        secureVoteJsonResponse(["error" => "Election not found."], 404);
    }
    if ($election["status"] !== "open") {
        secureVoteJsonResponse(["error" => "Voting is not currently open for this election."], 409);
    }

    if ((int) $election["is_campus_wide"] !== 1) {
        $deptStmt = $conn->prepare(
            "SELECT department_name FROM election_departments WHERE election_id = ?"
        );
        $deptStmt->bind_param("i", $electionId);
        $deptStmt->execute();
        $deptRes = $deptStmt->get_result();
        $allowedDepts = [];
        while ($row = $deptRes->fetch_assoc()) {
            $allowedDepts[] = $row["department_name"];
        }
        $deptStmt->close();

        $voterDept = (string) ($user["department"] ?? "");
        if (!in_array($voterDept, $allowedDepts, true)) {
            secureVoteJsonResponse([
                "error" => "This election is restricted to: " . implode(", ", $allowedDepts) . ". Your department is " . $voterDept . "."
            ], 403);
        }
    }

    // Load valid positions and candidates for this election
    $posStmt = $conn->prepare("SELECT id FROM positions WHERE election_id = ?");
    $posStmt->bind_param("i", $electionId);
    $posStmt->execute();
    $posRes = $posStmt->get_result();
    $validPositions = [];
    while ($row = $posRes->fetch_assoc()) {
        $validPositions[(int) $row["id"]] = true;
    }
    $posStmt->close();

    $candStmt = $conn->prepare(
        "SELECT c.id, c.position_id
         FROM candidates c
         INNER JOIN positions p ON p.id = c.position_id
         WHERE p.election_id = ?"
    );
    $candStmt->bind_param("i", $electionId);
    $candStmt->execute();
    $candRes = $candStmt->get_result();
    $candidatePositions = [];
    while ($row = $candRes->fetch_assoc()) {
        $candidatePositions[(int) $row["id"]] = (int) $row["position_id"];
    }
    $candStmt->close();

    $cleanSelections = [];
    foreach ($selections as $posIdRaw => $candIdRaw) {
        $posId = (int) $posIdRaw;
        $candId = (int) $candIdRaw;
        if (!isset($validPositions[$posId])) {
            secureVoteJsonResponse(["error" => "Invalid ballot position selected."], 400);
        }
        if (!isset($candidatePositions[$candId]) || $candidatePositions[$candId] !== $posId) {
            secureVoteJsonResponse(["error" => "Invalid candidate selection for position."], 400);
        }
        $cleanSelections[$posId] = $candId;
    }

    if ($cleanSelections === []) {
        secureVoteJsonResponse(["error" => "At least one valid position selection is required."], 400);
    }

    $userId = (int) $user["id"];
    $conn->begin_transaction();

    // Verify and lock voter participation per position
    $partCheck = $conn->prepare("SELECT 1 FROM voter_participation WHERE user_id = ? AND position_id = ? LIMIT 1");
    $partInsert = $conn->prepare("INSERT INTO voter_participation (user_id, position_id) VALUES (?, ?)");
    $voteInsert = $conn->prepare("INSERT INTO votes (candidate_id) VALUES (?)");

    foreach ($cleanSelections as $posId => $candId) {
        $partCheck->bind_param("ii", $userId, $posId);
        $partCheck->execute();
        if ($partCheck->get_result()->fetch_assoc()) {
            $partCheck->close();
            $partInsert->close();
            $voteInsert->close();
            $conn->rollback();
            secureVoteJsonResponse(["error" => "You have already voted for one or more of these positions."], 409);
        }

        $partInsert->bind_param("ii", $userId, $posId);
        $partInsert->execute();

        $voteInsert->bind_param("i", $candId);
        $voteInsert->execute();
    }

    $partCheck->close();
    $partInsert->close();
    $voteInsert->close();

    $receiptCode = secureVoteGenerateReceiptCode($conn);
    $recStmt = $conn->prepare("INSERT INTO receipts (election_id, receipt_code) VALUES (?, ?)");
    $recStmt->bind_param("is", $electionId, $receiptCode);
    $recStmt->execute();
    $recId = (int) $conn->insert_id;
    $recStmt->close();

    $recTimeStmt = $conn->prepare("SELECT recorded_at FROM receipts WHERE id = ? LIMIT 1");
    $recTimeStmt->bind_param("i", $recId);
    $recTimeStmt->execute();
    $recRow = $recTimeStmt->get_result()->fetch_assoc();
    $recTimeStmt->close();

    $conn->commit();
    $_SESSION["latest_receipt_code"] = $receiptCode;

    $recordedAtTs = $recRow ? strtotime($recRow["recorded_at"]) : time();
    secureVoteJsonResponse([
        "ok" => true,
        "receipt" => [
            "code" => $receiptCode,
            "electionId" => (string) $electionId,
            "electionTitle" => $election["title"],
            "recordedAt" => date("F j, Y", $recordedAtTs) . " at " . date("g:i A", $recordedAtTs)
        ]
    ]);
} catch (mysqli_sql_exception $exception) {
    @$conn->rollback();
    if ((int) $exception->getCode() === 1062) {
        secureVoteJsonResponse(["error" => "You have already voted for one or more of these positions."], 409);
    }
    error_log("SecureVote ballot submission failed: " . $exception->getMessage());
    secureVoteJsonResponse(["error" => "Could not record your ballot. Please try again."], 500);
} catch (Throwable $exception) {
    @$conn->rollback();
    error_log("SecureVote ballot submission failed: " . $exception->getMessage());
    secureVoteJsonResponse(["error" => "Could not record your ballot. Please try again."], 500);
} finally {
    $conn->close();
}
