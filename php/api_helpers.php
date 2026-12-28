<?php
// Load the shared session configuration before defining the API helpers.
require_once __DIR__ . "/session.php";

// Send a JSON response, set the HTTP status, and stop script execution.
function secureVoteJsonResponse(array $payload, int $status = 200): void
{
    http_response_code($status);
    header("Content-Type: application/json; charset=utf-8");
    header("Cache-Control: no-store, no-cache, must-revalidate, max-age=0");
    echo json_encode($payload, JSON_HEX_TAG | JSON_HEX_APOS | JSON_HEX_AMP | JSON_HEX_QUOT);
    exit;
}

// Require the specified HTTP method and return 405 Method Not Allowed otherwise.
function secureVoteRequireMethod(string $method): void
{
    if (($_SERVER["REQUEST_METHOD"] ?? "") !== $method) {
        header("Allow: " . $method);
        secureVoteJsonResponse(["error" => "Method not allowed."], 405);
    }
}

// Require an authenticated user and optionally restrict access to allowed roles.
function secureVoteRequireUser(array $roles = []): array
{
    $user = $_SESSION["user"] ?? null;
    if (!is_array($user) || empty($user["id"]) || empty($user["role"])) {
        secureVoteJsonResponse(["error" => "Authentication required."], 401);
    }
    if ($roles && !in_array($user["role"], $roles, true)) {
        secureVoteJsonResponse(["error" => "You are not allowed to perform this action."], 403);
    }
    return $user;
}

// Read and validate a JSON request body with a maximum size of 5 MB.
function secureVoteReadJsonBody(): array
{
    $length = (int) ($_SERVER["CONTENT_LENGTH"] ?? 0);
    if ($length > 5 * 1024 * 1024) {
        secureVoteJsonResponse(["error" => "Request body is too large."], 413);
    }

    $raw = file_get_contents("php://input");
    try {
        $payload = json_decode($raw ?: "{}", true, 64, JSON_THROW_ON_ERROR);
    } catch (JsonException $exception) {
        secureVoteJsonResponse(["error" => "Request body must contain valid JSON."], 400);
    }

    if (!is_array($payload)) {
        secureVoteJsonResponse(["error" => "Request body must be a JSON object."], 400);
    }
    if ($payload !== [] && array_keys($payload) === range(0, count($payload) - 1)) {
        secureVoteJsonResponse(["error" => "Request body must be a JSON object."], 400);
    }
    return $payload;
}

// Reject cross-origin requests unless the request origin matches the current host.
function secureVoteRequireSameOrigin(): void
{
    $origin = $_SERVER["HTTP_ORIGIN"] ?? "";
    $host = $_SERVER["HTTP_HOST"] ?? "";
    if ($origin !== "" && $host !== "") {
        $originHost = parse_url($origin, PHP_URL_HOST);
        if (!is_string($originHost) || strcasecmp($originHost, preg_replace('/:\d+$/', '', $host)) !== 0) {
            secureVoteJsonResponse(["error" => "Cross-origin requests are not allowed."], 403);
        }
    }
}

// Record a user action and its details in the audit log.
function secureVoteWriteAudit(
    mysqli $conn,
    int $actorUserId,
    string $action,
    string $details,
    string $category
): void {
    $statement = $conn->prepare(
        "INSERT INTO audit_logs (actor_user_id, action, details, category)
         VALUES (?, ?, ?, ?)"
    );
    $statement->bind_param("isss", $actorUserId, $action, $details, $category);
    $statement->execute();
    $statement->close();
}
