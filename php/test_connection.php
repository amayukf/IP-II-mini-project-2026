<?php
require_once __DIR__ . "/db_connection.php";

echo "Connection is successful: " . htmlspecialchars($dbName, ENT_QUOTES, "UTF-8");

$conn->close();
