<?php
require_once __DIR__ . "/session.php";

$remoteAddress = $_SERVER["REMOTE_ADDR"] ?? "";
if (!in_array($remoteAddress, ["127.0.0.1", "::1"], true)) {
    http_response_code(403);
    exit("Admin setup is available only from this computer.");
}

require_once __DIR__ . "/db_connection.php";
$adminResult = $conn->query("SELECT id FROM users WHERE role = 'admin' LIMIT 1");
$adminExists = $adminResult->num_rows > 0;
$message = "";
$messageType = "error";
$created = false;

if (!$adminExists && empty($_SESSION["admin_setup_token"])) {
    $_SESSION["admin_setup_token"] = bin2hex(random_bytes(32));
}

if (!$adminExists && ($_SERVER["REQUEST_METHOD"] ?? "") === "POST") {
    $token = isset($_POST["csrf_token"]) && is_string($_POST["csrf_token"])
        ? $_POST["csrf_token"]
        : "";
    $fullName = isset($_POST["fullName"]) && is_string($_POST["fullName"])
        ? trim($_POST["fullName"])
        : "";
    $email = isset($_POST["email"]) && is_string($_POST["email"])
        ? strtolower(trim($_POST["email"]))
        : "";
    $password = isset($_POST["password"]) && is_string($_POST["password"])
        ? $_POST["password"]
        : "";

    $validName = preg_match('/\A.{1,150}\z/us', $fullName) === 1;
    $validEmail = strlen($email) <= 254 && filter_var($email, FILTER_VALIDATE_EMAIL) !== false;
    $validPassword = strlen($password) >= 12 && strlen($password) <= 255;

    if (!hash_equals($_SESSION["admin_setup_token"], $token)) {
        $message = "The setup form expired. Refresh this page and try again.";
    } elseif (!$validName || !$validEmail || !$validPassword) {
        $message = "Enter a name, valid email address, and password of at least 12 characters.";
    } else {
        $studentId = "ADMIN-" . strtoupper(bin2hex(random_bytes(6)));
        $passwordHash = password_hash($password, PASSWORD_DEFAULT);

        if ($passwordHash === false) {
            error_log("SecureVote could not hash the first administrator password.");
            $message = "The administrator account could not be created.";
        } else {
            try {
                $statement = $conn->prepare(
                    "INSERT INTO users
                        (full_name, student_id, department, email, password_hash, role, status)
                     VALUES (?, ?, 'Administration', ?, ?, 'admin', 'approved')"
                );
                $statement->bind_param("ssss", $fullName, $studentId, $email, $passwordHash);
                $statement->execute();
                $statement->close();
                unset($_SESSION["admin_setup_token"]);
                $created = true;
                $messageType = "success";
                $message = "Admin account created. You can now sign in with the email and password you entered.";
            } catch (mysqli_sql_exception $exception) {
                if ($exception->getCode() === 1062) {
                    $message = "That email address is already registered. Use a different admin email.";
                } else {
                    error_log("SecureVote first administrator creation failed: " . $exception->getMessage());
                    $message = "The administrator account could not be created.";
                }
            }
        }
    }
}

$conn->close();
$csrfToken = htmlspecialchars($_SESSION["admin_setup_token"] ?? "", ENT_QUOTES, "UTF-8");
$escapedMessage = htmlspecialchars($message, ENT_QUOTES, "UTF-8");
?>
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Create first admin — SecureVote</title>
  <link rel="stylesheet" href="../styles/variables.css">
  <link rel="stylesheet" href="../styles/base.css">
  <link rel="stylesheet" href="../styles/components.css">
  <link rel="stylesheet" href="../styles/pages.css">
</head>
<body>
  <main class="auth-page">
    <section class="auth-form">
      <span class="eyebrow">ONE-TIME LOCAL SETUP</span>
      <h1>Create the first admin account</h1>
      <?php if ($adminExists): ?>
        <p>An admin account already exists. This setup page is now disabled.</p>
        <p><a href="../html/auth/login.html">Go to sign in</a></p>
      <?php else: ?>
        <p>This page works only from this computer and becomes unavailable after the first admin is created.</p>
        <?php if ($message !== ""): ?>
          <p class="auth-note <?= $messageType === "success" ? "toast-success" : "toast-error" ?>" role="status"><?= $escapedMessage ?></p>
        <?php endif; ?>
        <?php if (!$created): ?>
          <form method="POST" action="setup_admin.php">
            <input type="hidden" name="csrf_token" value="<?= $csrfToken ?>">
            <div class="field">
              <label for="admin-name">Admin name</label>
              <input id="admin-name" name="fullName" type="text" maxlength="150" required>
            </div>
            <div class="field">
              <label for="admin-email">Admin email</label>
              <input id="admin-email" name="email" type="email" maxlength="254" autocomplete="email" required>
            </div>
            <div class="field">
              <label for="admin-password">Password (at least 12 characters)</label>
              <input id="admin-password" name="password" type="password" minlength="12" maxlength="255" autocomplete="new-password" required>
            </div>
            <button class="btn btn-primary full-width" type="submit">Create admin account</button>
          </form>
        <?php else: ?>
          <p><a class="btn btn-primary" href="../html/auth/login.html">Continue to sign in</a></p>
        <?php endif; ?>
      <?php endif; ?>
    </section>
  </main>
</body>
</html>
