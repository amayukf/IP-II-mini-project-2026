<?php
header("Content-Type: application/json; charset=utf-8");
require_once __DIR__ . "/session.php";

if (($_SERVER["REQUEST_METHOD"] ?? "") !== "POST") {
    header("Allow: POST");
    http_response_code(405);
    echo json_encode(["error" => "Method not allowed."]);
    exit;
}

$_SESSION = [];
$cookie = session_get_cookie_params();
setcookie(session_name(), "", [
    "expires" => time() - 42000,
    "path" => $cookie["path"],
    "domain" => $cookie["domain"],
    "secure" => $cookie["secure"],
    "httponly" => $cookie["httponly"],
    "samesite" => $cookie["samesite"]
]);
session_destroy();

echo json_encode(["ok" => true]);
