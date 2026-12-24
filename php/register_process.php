<?php
function redirectToRegistration(string $status): void
{
    header("Location: ../html/auth/register.html?registration=" . rawurlencode($status), true, 303);
    exit;
}

if (($_SERVER["REQUEST_METHOD"] ?? "") !== "POST") {
    header("Allow: POST");
    http_response_code(405);
    exit("Method not allowed.");
}

$fullName = isset($_POST["fullName"]) && is_string($_POST["fullName"])
    ? trim($_POST["fullName"])
    : "";
$studentId = isset($_POST["studentId"]) && is_string($_POST["studentId"])
    ? strtoupper(trim($_POST["studentId"]))
    : "";
$department = isset($_POST["department"]) && is_string($_POST["department"])
    ? trim($_POST["department"])
    : "";
$email = isset($_POST["email"]) && is_string($_POST["email"])
    ? strtolower(trim($_POST["email"]))
    : "";
$password = isset($_POST["password"]) && is_string($_POST["password"])
    ? $_POST["password"]
    : "";

$allowedDepartments = [
    "Computer Science",
    "Civil Engineering",
    "Economics",
    "Information Technology",
    "Mechanical Engineering",
    "Management",
    "Accounting",
    "Agribusiness",
    "Architecture"
];

$validName = preg_match('/\A.{1,150}\z/us', $fullName) === 1;
$validStudentId = $studentId !== "" && strlen($studentId) <= 30;
$validEmail = strlen($email) <= 254 && filter_var($email, FILTER_VALIDATE_EMAIL) !== false;
$validPassword = strlen($password) >= 8;
$validDepartment = in_array($department, $allowedDepartments, true);

if (!$validName || !$validStudentId || !$validEmail || !$validPassword || !$validDepartment) {
    redirectToRegistration("invalid");
}

$passwordHash = password_hash($password, PASSWORD_DEFAULT);
if ($passwordHash === false) {
    error_log("SecureVote could not hash a registration password.");
    redirectToRegistration("error");
}

require_once __DIR__ . "/db_connection.php";

try {
    $statement = $conn->prepare(
        "INSERT INTO users
            (full_name, student_id, department, email, password_hash, role, status)
         VALUES (?, ?, ?, ?, ?, 'voter', 'approved')"
    );
    $statement->bind_param("sssss", $fullName, $studentId, $department, $email, $passwordHash);
    $statement->execute();
    $statement->close();
    $conn->close();
} catch (mysqli_sql_exception $exception) {
    if ($exception->getCode() === 1062) {
        $conn->close();
        redirectToRegistration("duplicate");
    }

    error_log("SecureVote registration insert failed: " . $exception->getMessage());
    $conn->close();
    redirectToRegistration("error");
}

redirectToRegistration("success");
