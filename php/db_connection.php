<?php
$dbHost = "localhost";
$dbUser = "root";
$dbPassword = "";
$dbName = "securevote";

mysqli_report(MYSQLI_REPORT_ERROR | MYSQLI_REPORT_STRICT);

try {
    $conn = new mysqli($dbHost, $dbUser, $dbPassword, $dbName);
    $conn->set_charset("utf8mb4");
} catch (mysqli_sql_exception $exception) {
    error_log("SecureVote database connection failed: " . $exception->getMessage());
    http_response_code(500);
    exit("The database is currently unavailable.");
}
