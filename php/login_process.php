<?php
require_once __DIR__ . "/session.php";

function redirectToLogin(string $status): void
{
    header("Location: ../html/auth/login.html?login=" . rawurlencode($status), true, 303);
    exit;
}

if (($_SERVER["REQUEST_METHOD"] ?? "") !== "POST") {
    header("Allow: POST");
    http_response_code(405);
    exit("Method not allowed.");
}

$identifier = isset($_POST["identifier"]) && is_string($_POST["identifier"])
    ? trim($_POST["identifier"])
    : "";
$password = isset($_POST["password"]) && is_string($_POST["password"])
    ? $_POST["password"]
    : "";

if ($identifier === "" || $password === "") {
    redirectToLogin("invalid");
}

$emailIdentifier = strtolower($identifier);
$studentIdentifier = strtoupper($identifier);
require_once __DIR__ . "/db_connection.php";

try {
    $statement = $conn->prepare(
        "SELECT id, full_name, student_id, department, email, password_hash, role, status
         FROM users
         WHERE email = ? OR student_id = ?
         LIMIT 1"
    );
    $statement->bind_param("ss", $emailIdentifier, $studentIdentifier);
    $statement->execute();
    $account = $statement->get_result()->fetch_assoc();
    $statement->close();
    $conn->close();
} catch (mysqli_sql_exception $exception) {
    error_log("SecureVote login lookup failed: " . $exception->getMessage());
    $conn->close();
    redirectToLogin("error");
}

if (!$account || !password_verify($password, $account["password_hash"])) {
    redirectToLogin("invalid");
}

if ($account["status"] !== "approved") {
    redirectToLogin($account["status"] === "pending" ? "pending" : "rejected");
}

if ($account["role"] !== "voter" && $account["role"] !== "admin") {
    redirectToLogin("invalid");
}

session_regenerate_id(true);
$_SESSION["user"] = [
    "id" => (int) $account["id"],
    "name" => $account["full_name"],
    "studentId" => $account["student_id"],
    "department" => $account["department"],
    "email" => $account["email"],
    "role" => $account["role"]
];

$destination = $account["role"] === "admin"
    ? "../html/admin/dashboard.html"
    : "../html/voter/dashboard.html";
header("Location: " . $destination, true, 303);
exit;
