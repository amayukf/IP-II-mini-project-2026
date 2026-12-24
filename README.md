# SecureVote — Online University Election System

SecureVote uses HTML, CSS, and JavaScript with PHP and MySQL. Account registration, election management, candidate management, voting, results, receipts, announcements, and audit logs use the existing `securevote` database. New voter accounts are approved automatically.

---

## How to Run

### Option 1: Open with WAMP Server (Recommended)
1. Start **WampServer** (Apache & MySQL).
2. Open your browser and visit:
   `http://localhost/IP-II/mini-project/html/index.html`

### Option 2: Run with PHP's built-in server
From inside `D:\wamp64\www\IP-II\mini-project\`, run:

```bash
php -S localhost:8080
```

Then open `http://localhost:8080/html/index.html` in your browser.

## Initial PHP/MySQL Connection Check

The PHP connection test is available below. Registration writes approved voter accounts to MySQL, and login uses the `users` table and PHP sessions. The election pages load records from MySQL through PHP JSON endpoints.

With WAMP and MySQL running, open:

```text
http://localhost/IP-II/mini-project/php/test_connection.php
```

The connection settings are in `php/db_connection.php`. Update them if your local MySQL username or password differs from the WAMP defaults. This test uses the `securevote` database and should remain local; do not publish it with root credentials.

## Database Setup (MySQL)

1. Open **phpMyAdmin** (`http://localhost/phpmyadmin`) and import `database/securevote.sql` (it creates the `securevote` database and all 11 tables).
2. With WAMP and MySQL running, verify the connection at:
   `http://localhost/IP-II/mini-project/php/test_connection.php`

## Create the First Admin Account

With WAMP and MySQL running, open `http://localhost/IP-II/mini-project/php/setup_admin.php` and enter the admin name, email, and a password of at least 12 characters. This setup page is restricted to the local computer and disables itself after the first admin account is created. Do not share the password in chat or publish the setup page.

---

## Current Application State

- The project does not seed demo elections, candidates, ballots, announcements, or receipts.
- Registration and login use the MySQL `users` table and PHP sessions. New voter accounts are approved automatically; voter approval is not required.
- Admins can create elections, set department scope and result visibility, manage positions/candidates, review candidate applications, and publish announcements. These changes and their audit entries are stored in MySQL.
- Ballots are accepted only for authenticated, approved voters in an open and eligible election. Submission is transactional; the `voter_participation` table prevents a second ballot for a position, while `votes` stores candidate IDs without a voter ID. Receipts are stored separately in MySQL and can be checked in the public ledger.
- Results and turnout are queried from MySQL. Candidate totals are hidden from voters while an election's results are embargoed. The latest receipt code for a voter is stored in the PHP session (`$_SESSION`).
- The application uses zero `localStorage` or `sessionStorage`; dark-mode preference is saved in a browser cookie. The landing page and portal pages show empty states until an admin creates election records.

---

## Folder Structure & Pages

```text
mini-project/                         (D:\wamp64\www\IP-II\mini-project\)
├── README.md
├── .htaccess                         # Disables stale browser caching for HTML/JS/CSS/PHP
├── database/
│   └── securevote.sql                # MySQL schema for the securevote database
├── html/
│   ├── index.html                    # Public landing page and elections empty state
│   ├── auth/
│   │   ├── login.html                # Role-based sign in with inline validation
│   │   └── register.html             # Student voter registration form
│   ├── voter/
│   │   ├── dashboard.html            # Voter overview, status banner, elections & announcements
│   │   ├── election.html             # Election details, countdown & ballot positions
│   │   ├── candidates.html           # Candidate profiles & 2-candidate side-by-side comparison
│   │   ├── ballot.html               # Interactive ballot, progress tracker, review modal & double-vote lock
│   │   ├── receipt.html              # Generated vote receipt code, QR code & print option
│   │   ├── verify.html               # Receipt code lookup & Public Anonymous Receipt Ledger
│   │   └── results.html              # Live Chart.js candidate, turnout & departmental turnout charts
│   └── admin/
│       ├── dashboard.html            # Admin stats and election setup
│       ├── elections.html            # Elections table with department scopes, embargo & create/edit modal
│       ├── candidates.html           # Positions, candidates (with photos) & applications review tab
│       ├── approvals.html            # Explains that voter registration is automatic
│       ├── announcements.html        # Create, edit & delete campus announcements
│       └── reports.html              # Audit log table with search, filters & CSV exports
├── styles/
│   ├── variables.css                 # Design tokens (colors, spacing, radius, font sizes, dark mode)
│   ├── base.css                      # Resets, typography, focus states, accessibility helpers
│   ├── components.css                # Reusable UI classes (.btn, .card, .badge, .table, .modal, .toast)
│   ├── layout.css                    # Public header, footer, shared sidebar & topbar
│   └── pages.css                     # Page-specific grids and responsive rules (375px, 768px, 1280px)
├── scripts/
│   ├── data.js                       # MySQL API client (no browser storage)
│   ├── ui.js                         # Modals, toasts, countdowns, skeletons, dark mode & sidebar drawer
│   ├── landing.js                    # Landing page dynamic metrics, countdown & policy/help modals
│   ├── voter.js                      # Voter dashboard, election details, candidates, receipt QR & verify ledger
│   ├── auth.js                       # Login & registration form validation
│   ├── ballot.js                     # Ballot selection, review modal & double-vote prevention
│   ├── charts.js                     # Chart.js bar, doughnut, department & activity charts
│   └── admin.js                      # Admin CRUD tables, announcements & CSV export
├── php/                              # MySQL connection, account authentication, and election APIs
└── assets/
    └── img/                          # Campus assets and uploaded candidate photos
```

---

## Data Persistence

MySQL is the source of truth for election workflows. Do not manually edit ballot or receipt rows while an election is running. The project has not imported any demo browser records into the database.
